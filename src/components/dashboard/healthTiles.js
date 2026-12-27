// What the beta dashboard's health strip and its attention list say. The data is what
// the classic widgets already read (the utilization payload, the backup runs, the
// SnapRAID state); this only decides the wording and the severity, so it is tested
// without a component.
import { wasStopped } from '@/components/backup/liveBackup.js'
import { snapraidTag, snapraidWhen } from '@/components/Storage/snapraid'
import { lastRunsByDay } from './metricCards.js'
import { chosenName, driveIds, driveKey, duplicateSerials } from './shownDevices.js'

export function percent(used, total) {
	const u = Number(used)
	const t = Number(total)
	if (!Number.isFinite(u) || !Number.isFinite(t) || t <= 0) {
		return 0
	}
	return Math.min(100, Math.floor(u * 100 / t))
}

// how much more another card has to move before the figures leave the one they follow: twice as much, and this over it
const CLEARLY = 10 * 1024

// The card the network figures follow, as an index in the list. `pick` is the owner's choice, kept by name ('' is Automatic), and
// counts while its card is listed. Automatic is the card of the box's default route (CasaOS#291). With none marked (an older core,
// a route on a bridge), the card followed so far (`kept`) stays while it is listed, until another moves clearly more: two busy
// ports taking the lead in turn would otherwise switch the figures and the curves back and forth (#270). `rates` is createRates'.
export function followedInterface(list, pick, kept, rates) {
	const items = Array.isArray(list) ? list : []
	const named = name => (name ? items.findIndex(item => item?.name === name) : -1)
	if (named(pick) >= 0) {
		return named(pick)
	}
	const marked = items.findIndex(item => item?.default)
	if (marked >= 0) {
		return marked
	}
	const rate = index => rates?.get(items[index]?.name) || 0
	const carried = index => (Number(items[index]?.bytesSent) || 0) + (Number(items[index]?.bytesRecv) || 0)
	// the busiest now, else since boot
	const busiest = items.reduce((best, _, index) => ((rate(index) - rate(best) || carried(index) - carried(best)) > 0 ? index : best), 0)
	const still = named(kept)
	return still >= 0 && rate(busiest) <= rate(still) * 2 + CLEARLY ? still : busiest
}

// The bytes per second each card moved over its last reads, by name. A card that left starts afresh: no figure mixes two cards.
export function createRates(size = 6) {
	let reads = new Map()
	return (list) => {
		const next = new Map()
		const rates = new Map()
		for (const item of Array.isArray(list) ? list : []) {
			const read = { time: Number(item?.time), bytes: (Number(item?.bytesSent) || 0) + (Number(item?.bytesRecv) || 0) }
			const seen = reads.get(item?.name) || []
			// a read that lands late (the first GET after the bus's) leaves the newer ones; further back, the box's clock moved
			const late = seen.length && read.time < seen.at(-1).time && seen.at(-1).time - read.time < 60
			// the same read again (the store, then the bus) takes the place of the first
			const last = late ? seen : [...seen.filter(one => one.time < read.time), read].slice(-size)
			const gap = last.at(-1).time - last[0].time
			next.set(item?.name, last)
			rates.set(item?.name, gap > 0 ? Math.max(0, last.at(-1).bytes - last[0].bytes) / gap : 0)
		}
		reads = next
		return rates
	}
}

// bytes per second between two samples of one interface, null until there are two
// (a counter that went back, an interface that was reset, reads as no traffic)
export function netSpeed(prev, cur) {
	if (!prev || !cur) {
		return null
	}
	const gap = Number(cur.time) - Number(prev.time)
	if (!(gap > 0)) {
		return null
	}
	return {
		up: Math.max(0, (cur.bytesSent - prev.bytesSent) / gap),
		down: Math.max(0, (cur.bytesRecv - prev.bytesRecv) / gap),
	}
}

// Watts between two samples of the CPU energy counter (microjoules, Intel RAPL). A box
// without the counter sends 0, and a counter that wrapped goes back: both read as no figure.
export function cpuWatts(prev, cur) {
	const before = Number(prev?.value)
	const after = Number(cur?.value)
	const gap = Number(cur?.timestamp) - Number(prev?.timestamp)
	if (!(before > 0) || !(after >= before) || !(gap > 0)) {
		return null
	}
	return (after - before) / gap / 1e6
}

// "3.4 GHz" from MHz; null when the core sends no frequency
export function cpuFrequency(mhz) {
	const value = Number(mhz)
	if (!(value > 0)) {
		return null
	}
	return value >= 1000 ? `${(value / 1000).toFixed(1)} GHz` : `${Math.round(value)} MHz`
}

// where Back up now sends the box: where the last backup went, else the first destination
export function backupTarget(destinations, last) {
	return destinations.includes(last) ? last : (destinations[0] || '')
}

// From GET /backup/runs, newest first, failures included: a restore is not a backup.
// `at` is the last backup that worked, so a failed one still says how old the last
// good copy is.
export function backupTile(runs) {
	const own = (Array.isArray(runs) ? runs : []).filter(run => !run.restore)
	const last = own[0]
	if (!last) {
		return { status: 'none', at: '', destination: '', error: '' }
	}
	const lastOk = own.find(run => !run.error) || last
	// the latest day decides, as its block of the 7-day row does: an app that failed among good ones fails the go,
	// even when the app backed up last went well
	// shortcut: a go that crosses midnight is judged by its runs after midnight only, as the row splits it; group runs by go if owners see it
	const byDay = lastRunsByDay(own)
	const decided = [...(byDay.get([...byDay.keys()].sort().at(-1))?.values() ?? [])]
	const failed = decided.filter(run => run.error).sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at))
	// the run the chip speaks of: the latest that failed, else the last one
	const said = failed[0] || last
	// a backup somebody stopped did not fail: it wears neither the red chip nor the error
	return {
		status: failed.length || (last.error && !wasStopped(last.error)) ? 'failed' : (last.error ? 'stopped' : 'ok'),
		at: lastOk.started_at,
		destination: lastOk.destination || '',
		error: said.error || '',
		// the go of a good backup is told by its good runs: one that failed beside it is not in the figures of "Last:"
		batch: runBatch(lastOk.error ? own : own.filter(run => !run.error), lastOk),
		// when the last one erred: its own date, which `at` is not as soon as an older backup went well
		tried: said.error ? said.started_at : '',
		good: !lastOk.error,
		// the runs that failed that day, newest first; partial when others went well beside them
		failed,
		partial: failed.length > 0 && failed.length < decided.length,
	}
}

// The runs one go set off, around `last`: one per app, sequential, to the same destination
// the same way (scheduled or by hand), started within six hours before it. shortcut: the
// records carry no batch id, so time and destination stand in; two goes are a day apart at least.
export function runBatch(runs, last) {
	const anchor = Date.parse(last.started_at)

	return runs.filter((run) => {
		const started = Date.parse(run.started_at)

		return run.destination === last.destination && !!run.scheduled === !!last.scheduled
			&& started >= anchor - 6 * 3600000 && started <= anchor + 60000
	})
}

// A USB disk of the utilization payload: `used` where the box gives it, size - avail
// where it does not (the Storage widget reads it the same way)
export function usbPercent(disk) {
	const used = Number(disk.used)
	return percent(Number.isFinite(used) && used >= 0 ? used : Number(disk.size) - Number(disk.avail), disk.size)
}

const LEVELS = { 'is-success': 'ok', 'is-info': 'info', 'is-warning': 'warning', 'is-danger': 'danger' }

// null when there is no SnapRAID to talk about (an older box, or none set up)
export function snapraidTile(state, t) {
	if (!state || !state.configured) {
		return null
	}
	const tag = snapraidTag(state, t)
	return { level: LEVELS[tag.type] || 'info', text: tag.text, at: snapraidWhen(state.last && state.last.sync && state.last.sync.at) }
}

// What needs a person, worst first. `health` is the system drive's SMART answer
// ('passed' | 'failed' | 'unavailable'): no SMART data is not a failure.
// The fleet panel of a master: the boxes, each one online, gone (seen before) or never come (its code may be
// on its way). Null on a box that is not a master, or on a core that has no fleet.
export function fleetPanel(status) {
	if (status?.role !== 'master') {
		return null
	}
	const boxes = (status.master?.boxes || []).map(box => ({
		key: box.id,
		name: box.name,
		state: box.online ? 'online' : (box.last_seen ? 'offline' : 'never'),
		lastSeen: box.last_seen,
	}))
	return { total: boxes.length, online: boxes.filter(box => box.state === 'online').length, boxes }
}

// When an outage began, as a card says it: the hour, with the day when it is not today's.
export function since(value, now) {
	const date = new Date(value)
	if (Number.isNaN(date.getTime()))
		return ''
	const hour = { hour: '2-digit', minute: '2-digit' }
	return date.toDateString() === new Date(now).toDateString() ? date.toLocaleTimeString([], hour) : date.toLocaleString([], { day: 'numeric', month: 'short', ...hour })
}

// What the last read of a watched address said (GET /v1/sys/monitors), as { level, text }: its status and the time to the answer, or
// that it does not answer. An address is down after three failed reads: one or two are said as they are, in orange.
export function monitorReading(monitor, t, now = Date.now()) {
	const code = Number.isInteger(monitor?.code) && monitor.code > 0 ? monitor.code : 0
	if (monitor?.status === 'down') {
		const from = since(monitor.since, now)
		return { level: 'danger', text: from ? t('No answer since {time}', { time: from }) : t('No answer') }
	}
	if (!monitor?.checked)
		return { level: 'none', text: t('Waiting for the first read') }
	if (monitor.error)
		return { level: 'warning', text: code ? t('Answered {code}', { code }) : t('No answer') }
	return { level: 'ok', text: `${code} · ${Number.isFinite(monitor.ms) ? Math.round(monitor.ms) : 0} ms` }
}

// The same reading in a word, as a link's card and its icon on the desktop say it: { level, text }.
export function linkReading(monitor, t, now = Date.now()) {
	const reading = monitorReading(monitor, t, now)
	if (reading.level === 'danger') {
		const time = since(monitor.since, now)
		return { level: 'danger', text: time ? t('Unreachable since {time}', { time }) : t('Unreachable') }
	}
	return { level: reading.level, text: reading.level === 'ok' ? t('Online') : reading.level === 'none' ? t('Pending') : reading.text }
}

// The card of the watched addresses: null when none is watched.
export function monitorsPanel(list, t, now = Date.now()) {
	const rows = (Array.isArray(list) ? list : [])
		.filter(monitor => monitor && typeof monitor.id === 'string')
		.map(monitor => ({ key: monitor.id, name: monitor.name, ...monitorReading(monitor, t, now) }))
	return rows.length ? { total: rows.length, up: rows.filter(row => row.level === 'ok').length, rows } : null
}

// the core raises its own alert for a box after as long
const FLEET_GONE_MS = 10 * 60 * 1000

// `mounts` are the mounts df cannot read (GET /v1/disks/unreadable), an empty mount point when df itself hangs.
// `rebuild`: a rebuild of this box is open and the account may open it; `clone`: it is a clone of another box.
// What a RAID array asks of a person, from GET /v1/disks/raid (mdadm arrays and Btrfs mirrors): a lost disk or an array that does not run is a danger, a disk
// that reports errors or a mirror to resync a warning. The disk a Btrfs mirror lost is named as LocalStorage kept it.
// The disk a mirror lost: by its model and serial, which stay, its kernel name (which a reboot may give another disk) only as a hint.
function lostDisk(lost, t) {
	if (!lost) {
		return t('a disk')
	}
	const named = [lost.model, lost.serial].filter(Boolean).join(' ')
	return named ? t('{disk} (was {name})', { disk: named, name: lost.disk }) : lost.disk
}

function raidItems(arrays, t) {
	const items = []
	for (const array of Array.isArray(arrays) ? arrays : []) {
		const key = `raid_${array.name}`
		const members = array.members || []
		if (array.state === 'inactive') {
			items.push({ key, level: 'danger', text: t('The RAID {name} cannot be read', { name: array.name }) })
		} else if (array.missing > 0) {
			const lost = members.find(m => m.state === 'missing' && m.disk)
			items.push({ key, level: 'danger', text: t('The RAID {name} lost a disk: replace {disk}', { name: array.name, disk: lostDisk(lost, t) }) })
		} else if (array.state === 'degraded' && array.engine === 'btrfs') {
			items.push({ key, level: 'warning', text: t('The RAID {name} needs a resync', { name: array.name }) })
		} else if (array.state === 'degraded') {
			items.push({ key, level: 'danger', text: t('The RAID {name} lost a disk: replace {disk}', { name: array.name, disk: t('a disk') }) })
		} else if (array.scrub_uncorrectable > 0) {
			items.push({ key, level: 'danger', text: t('The last check of the RAID {name} found {count} errors it could not repair', { name: array.name, count: array.scrub_uncorrectable }) })
		} else {
			const faulty = members.find(m => m.state === 'faulty')
			if (faulty) {
				items.push({ key, level: 'warning', text: t('A disk of the RAID {name} reports errors ({disk})', { name: array.name, disk: faulty.disk }) })
			} else if (array.scrub_errors > 0) {
				items.push({ key, level: 'warning', text: t('The last check of the RAID {name} repaired {count} errors from the other copy', { name: array.name, count: array.scrub_errors }) })
			}
		}
	}
	return items
}

export function attentionItems({ health, snapraid, backup, fleet, mounts, guard, rebuild, clone, raid, monitors }, t, now = Date.now()) {
	const items = []
	if (health === 'failed') {
		items.push({ key: 'disk', level: 'danger', text: t('The system drive reports a failure') })
	}
	const parity = snapraidTile(snapraid, t)
	if (parity && (parity.level === 'danger' || parity.level === 'warning')) {
		items.push({ key: 'snapraid', level: parity.level, text: `SnapRAID: ${parity.text}` })
	}
	if (backup && backup.status === 'failed') {
		// failedApps: the names HealthStrip gives the apps of backup.failed
		items.push({ key: 'backup', level: 'danger', text: backup.partial ? t('Backup failed for {apps}', { apps: backup.failedApps }) : t('The last backup failed') })
	}
	// the scheduled tasks wait until its report is closed
	if (rebuild) {
		items.push({ key: 'rebuild', level: 'warning', text: clone ? t('A clone of a box is open.') : t('A rebuild of this box is open.') })
	}
	for (const mount of Array.isArray(mounts) ? mounts : []) {
		items.push(mount.mount_point
			? { key: `mount_${mount.mount_point}`, level: 'warning', text: t('The mount {path} cannot be read ({error}): check /etc/fstab or the server it comes from', { path: mount.mount_point, error: mount.error }) }
			: { key: 'mount_hung', level: 'warning', text: t('A mount does not answer: check /etc/fstab or the servers of the network shares') })
	}
	for (const box of fleetPanel(fleet)?.boxes || []) {
		if (box.state === 'offline' && now - Date.parse(box.lastSeen) >= FLEET_GONE_MS) {
			items.push({ key: `fleet_${box.key}`, level: 'warning', text: t('The box {name} is offline', { name: box.name }) })
		}
	}
	for (const monitor of Array.isArray(monitors) ? monitors : []) {
		if (monitor?.status === 'down')
			items.push({ key: `monitor_${monitor.id}`, level: 'warning', text: t('The address {name} does not answer', { name: monitor.name }) })
	}
	items.push(...guardItems(guard, t))
	items.push(...raidItems(raid, t))
	return items.sort((a, b) => (a.level === 'danger' ? 0 : 1) - (b.level === 'danger' ? 0 : 1))
}

// `guard` is the view of GET /v1/share/guard, null on a core without it. `apps` lists the shared apps only:
// a wave on an app that is not shared any more is history.
function guardItems(guard, t) {
	if (!guard) {
		return []
	}
	const items = []
	if (guard.reset) {
		items.push({ key: 'share-reset', level: 'danger', text: t('Protection settings of shared apps were reset: every shared app asks for a code, people must be added again') })
	}
	for (const { app, bans } of guard.waves || []) {
		if (!guard.apps || Object.hasOwn(guard.apps, app)) {
			items.push({ key: `share-wave-${app}`, level: 'danger', text: t('{app}: {n} addresses banned in 10 minutes', { app, n: bans }) })
		}
	}
	const filters = Object.values(guard.apps || {}).some(app => app.effective?.countries?.mode && app.effective.countries.mode !== 'none')
	if (guard.protection && filters && guard.geo?.country === false) {
		items.push({ key: 'share-geo', level: 'warning', text: t('Country filtering of shared apps is not working') })
	}
	return items
}

// The Storage panel's rows of the ZFS pools (GET /v1/disks/zfs): their disks hold no mounted volume, so
// GET /v1/storage never lists them. ONLINE is healthy, any other state read is not; an unread one says nothing.
export function zfsPoolRows(pools) {
	return (Array.isArray(pools) ? pools : []).map(pool => ({
		key: `zfs_${pool.name}`,
		name: pool.name,
		role: 'zfs',
		known: pool.known,
		state: pool.state,
		health: pool.known ? (pool.state === 'ONLINE' ? 'passed' : 'failed') : '',
		size: pool.size,
		used: pool.allocated,
	}))
}

// The Storage panel's rows, one per disk, from GET /v1/storage (the disks with their volumes, the
// system one among them), GET /v1/disks (the drives: SMART and temperature) and the volumes
// SnapRAID holds by mount point ('data' | 'parity', see snapraidHeld). The system disk may not
// be among the drives: its SMART comes from the utilization payload, the caller's business.
// `names` is what the account called its drives (shownDevices.chosenName); a row keeps the ids it is hidden under.
export function diskRows(storages, drives, held, names) {
	const shared = duplicateSerials(drives)
	const byPath = new Map((Array.isArray(drives) ? drives : []).map(drive => [drive.path, drive]))
	return (Array.isArray(storages) ? storages : []).map((disk) => {
		const volumes = disk.children || []
		const sum = field => volumes.reduce((total, volume) => total + (Number(volume[field]) || 0), 0)
		const system = disk.disk_name === 'System'
		// the drive as the other lists name it (shownDevices.driveKey); `disk_name` here is the storage's label, not the kernel name
		const drive = { ...byPath.get(disk.path), model: byPath.get(disk.path)?.model ?? disk.disk_model, name: String(disk.path || '').split('/').pop(), role: system ? 'system' : '' }
		return {
			key: disk.path,
			id: driveKey(drive, shared),
			ids: driveIds(drive, shared),
			name: chosenName(drive, names, shared) || disk.disk_model || disk.disk_name || disk.path,
			role: system ? 'system' : (volumes.map(volume => held[volume.mount_point]).find(Boolean) || ''),
			size: sum('size'),
			used: sum('used'),
			drive: byPath.get(disk.path) || null,
		}
	})
}
