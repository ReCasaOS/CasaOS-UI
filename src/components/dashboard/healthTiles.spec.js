import { describe, expect, it } from 'vitest'
import { attentionItems, backupTarget, backupTile, cpuFrequency, cpuWatts, createRates, diskRows, fleetPanel, followedInterface, monitorReading, monitorsPanel, netSpeed, percent, runBatch, snapraidTile, usbPercent } from './healthTiles'
import { backupDays } from './metricCards'

const t = key => key

describe('percent', () => {
	it('rounds down, stays within 0 and 100, and reads a missing size as 0', () => {
		expect(percent(40, 100)).toBe(40)
		expect(percent(1, 3)).toBe(33)
		expect(percent(500, 100)).toBe(100)
		expect(percent(5, 0)).toBe(0)
		expect(percent(undefined, undefined)).toBe(0)
	})
})

describe('followedInterface', () => {
	const card = (name, bytes, extra) => ({ name, bytesSent: bytes, bytesRecv: 0, ...extra })
	const net = [card('eno1', 30), card('enp2s0', 14e6), card('wlan0', 0)]
	const rates = values => new Map(Object.entries(values))

	it('follows the card picked by name, wherever it is in the list', () => {
		expect(followedInterface(net, 'eno1')).toBe(0)
		expect(followedInterface(net, 'wlan0')).toBe(2)
		expect(followedInterface([...net].reverse(), 'wlan0')).toBe(0)
	})
	it('reads a picked card that is gone as Automatic', () => {
		expect(followedInterface(net, 'usb0')).toBe(1)
	})
	it('in Automatic, follows the card of the default route, over the one followed so far and the busiest (CasaOS#291)', () => {
		const marked = [net[0], net[1], card('wlan0', 0, { default: true })]
		expect(followedInterface(marked, '', 'enp2s0', rates({ enp2s0: 5e6 }))).toBe(2)
		expect(followedInterface(marked, 'eno1')).toBe(0)
	})
	it('with no card marked, starts on the busiest now, else since boot', () => {
		expect(followedInterface(net, '', '', rates({ wlan0: 2000, enp2s0: 100 }))).toBe(2)
		expect(followedInterface(net, '')).toBe(1)
		expect(followedInterface(net, null, 'gone0')).toBe(1)
	})
	it('with no card marked, keeps the one it follows until another one moves clearly more (#270)', () => {
		// twice as much and 10 KB/s over: not for two busy ports taking the lead in turn, nor for the chatter of an idle box
		expect(followedInterface(net, '', 'eno1', rates({ eno1: 1e6, enp2s0: 2e6 }))).toBe(0)
		expect(followedInterface(net, '', 'eno1', rates({ eno1: 10, wlan0: 5000 }))).toBe(0)
		expect(followedInterface(net, '', 'eno1', rates({ eno1: 1e6, enp2s0: 2.1e6 }))).toBe(1)
		expect(followedInterface(net, '', 'eno1', rates({ wlan0: 50000 }))).toBe(2)
		expect(followedInterface(net, '', 'eno1')).toBe(0)
	})
	it('reads 0 on an empty list', () => {
		expect(followedInterface([], '')).toBe(0)
		expect(followedInterface(undefined, 'eth0')).toBe(0)
	})
})

describe('createRates', () => {
	const read = (time, ...cards) => cards.map(([name, bytes]) => ({ name, time, bytesSent: bytes, bytesRecv: 0 }))

	it('says what each card moved per second over its last reads', () => {
		const rates = createRates(3)
		expect(rates(read(10, ['a', 0])).get('a')).toBe(0)
		expect(rates(read(15, ['a', 500])).get('a')).toBe(100)
		expect(rates(read(20, ['a', 500])).get('a')).toBe(50)
		// the fourth read pushes the first one out
		expect(rates(read(25, ['a', 500])).get('a')).toBe(0)
	})
	it('does not count the same read twice, nor a counter that went back', () => {
		const rates = createRates()
		rates(read(10, ['a', 1000]))
		expect(rates(read(15, ['a', 2000])).get('a')).toBe(200)
		expect(rates(read(15, ['a', 2000])).get('a')).toBe(200)
		expect(rates(read(20, ['a', 0])).get('a')).toBe(0)
	})
	// the first answer of GET /utilization can land after two samples of the bus
	it('keeps the newer reads when an older one arrives late', () => {
		const rates = createRates()
		rates(read(10, ['a', 0]))
		rates(read(15, ['a', 1000]))
		expect(rates(read(12, ['a', 0])).get('a')).toBe(200)
	})
	it('starts afresh when the box\'s clock went far back', () => {
		const rates = createRates()
		rates(read(1000, ['a', 0]))
		expect(rates(read(100, ['a', 500])).get('a')).toBe(0)
		expect(rates(read(105, ['a', 1000])).get('a')).toBe(100)
	})
	it('starts a card that left afresh, and mixes no two cards', () => {
		const rates = createRates()
		rates(read(10, ['a', 9e9], ['b', 0]))
		rates(read(15, ['b', 0]))
		expect(rates(read(20, ['a', 0], ['b', 100])).get('a')).toBe(0)
		expect(rates([]).size).toBe(0)
		expect(rates(undefined).size).toBe(0)
	})
})

describe('netSpeed', () => {
	it('is the bytes between two samples over the time between them', () => {
		const prev = { bytesSent: 1000, bytesRecv: 5000, time: 100 }
		const cur = { bytesSent: 3000, bytesRecv: 9000, time: 102 }

		expect(netSpeed(prev, cur)).toEqual({ up: 1000, down: 2000 })
	})

	it('says nothing before a second sample, or when no time went by', () => {
		const sample = { bytesSent: 1, bytesRecv: 1, time: 100 }

		expect(netSpeed(undefined, sample)).toBeNull()
		expect(netSpeed(sample, sample)).toBeNull()
	})

	it('reads a counter that went back as no traffic, not a negative speed', () => {
		const prev = { bytesSent: 9000, bytesRecv: 9000, time: 100 }
		const cur = { bytesSent: 10, bytesRecv: 10, time: 102 }

		expect(netSpeed(prev, cur)).toEqual({ up: 0, down: 0 })
	})
})

describe('backupTarget', () => {
	it('keeps where the last backup went, else the first destination, else none', () => {
		expect(backupTarget(['usb', 'nas'], 'nas')).toBe('nas')
		expect(backupTarget(['usb', 'nas'], 'gone')).toBe('usb')
		expect(backupTarget([], '')).toBe('')
	})
})

describe('backupTile', () => {
	it('has nothing to say without a backup, a restore is not one', () => {
		expect(backupTile([]).status).toBe('none')
		expect(backupTile(undefined).status).toBe('none')
		expect(backupTile([{ restore: true, started_at: '2026-11-01T03:00:00Z' }]).status).toBe('none')
	})

	it('is ok on a last backup that worked', () => {
		const runs = [{ started_at: '2026-11-02T03:00:00Z', destination: 'nas' }, { started_at: '2026-11-01T03:00:00Z', error: 'x' }]

		expect(backupTile(runs)).toEqual({ status: 'ok', at: '2026-11-02T03:00:00Z', destination: 'nas', error: '', batch: [runs[0]], tried: '', good: true, failed: [], partial: false })
	})

	it('fails on a failed last backup and still dates the last good copy', () => {
		const runs = [
			{ started_at: '2026-11-03T03:00:00Z', error: 'no route to host' },
			{ started_at: '2026-11-02T03:00:00Z' },
		]

		expect(backupTile(runs)).toEqual({ status: 'failed', at: '2026-11-02T03:00:00Z', destination: '', error: 'no route to host', batch: [runs[1]], tried: '2026-11-03T03:00:00Z', good: true, failed: [runs[0]], partial: false })
	})

	it('leaves the runs that failed out of the go of the last good backup', () => {
		const run = (started_at, more = {}) => ({ destination: 'nas', scheduled: true, started_at, ...more })
		const good = run('2026-11-02T03:04:00Z')
		// one app failed in the same go, another within the minute after it
		const runs = [run('2026-11-02T03:04:30Z', { error: 'x' }), good, run('2026-11-02T03:00:00Z', { error: 'y' })]

		expect(backupTile(runs)).toMatchObject({ status: 'failed', at: good.started_at, batch: [good], tried: '2026-11-02T03:04:30Z', good: true })
	})

	it('dates a backup somebody stopped, the latest of several failures, and takes no restore for an attempt', () => {
		const good = { started_at: '2026-11-01T03:00:00Z' }
		const stopped = { started_at: '2026-11-04T03:00:00Z', error: 'stopped from the interface: context canceled' }

		expect(backupTile([stopped, good])).toMatchObject({ status: 'stopped', at: good.started_at, tried: stopped.started_at, good: true })
		expect(backupTile([{ started_at: '2026-11-03T03:00:00Z', error: 'b' }, { started_at: '2026-11-02T03:00:00Z', error: 'a' }, good]))
			.toMatchObject({ status: 'failed', error: 'b', at: good.started_at, tried: '2026-11-03T03:00:00Z', good: true })
		// a restore after the failure is not the last backup
		expect(backupTile([{ restore: true, started_at: '2026-11-05T03:00:00Z' }, { started_at: '2026-11-03T03:00:00Z', error: 'b' }, good]))
			.toMatchObject({ status: 'failed', tried: '2026-11-03T03:00:00Z', good: true })
	})

	it('knows that no backup ever went well, and dates the one that failed', () => {
		expect(backupTile([{ started_at: '2026-11-03T03:00:00Z', error: 'no route to host' }])).toMatchObject({ status: 'failed', at: '2026-11-03T03:00:00Z', tried: '2026-11-03T03:00:00Z', good: false })
	})

	// the owner's box on 2026-12-06: radarr failed in the middle of the night's go, the last app went well. The chip said
	// "Succeeded" beside a red block for the day; the go failed for one app, and both say so now.
	describe('one app failed among good ones', () => {
		const run = (app, h, m, more = {}) => ({ app, destination: 'GDrive', scheduled: true, started_at: new Date(2026, 11, 6, h, m).toISOString(), ...more })
		const radarr = run('linuxserver-radarr', 3, 49, { error: 'copying /DATA/AppData/radarr/config: restic exited with 1' })
		const night = [
			run('yourprojectname', 4, 28),
			run('marvelous_chorok', 4, 25),
			run('linuxserver-sonarr', 4, 18),
			radarr,
			run('linuxserver-prowlarr', 3, 45),
			run('casaos-system', 3, 0),
			// the night before, jellyfin failed: redone since, it is no failure of this go
			run('linuxserver-jellyfin', 3, 34, { started_at: new Date(2026, 11, 5, 3, 32).toISOString(), error: 'rateLimitExceeded' }),
		]
		const now = new Date(2026, 11, 6, 14, 0).getTime()

		it('fails the go, with the app that failed, and dates the last good copy', () => {
			const tile = backupTile(night)

			expect(tile).toMatchObject({ status: 'failed', partial: true, failed: [radarr], error: radarr.error, tried: radarr.started_at, at: night[0].started_at, good: true })
			expect(backupDays(night, now).at(-1).state).toBe('failed')
		})

		it('is ok again, chip and day, once the app is backed up after it', () => {
			const redone = [run('linuxserver-radarr', 14, 5), ...night]

			expect(backupTile(redone)).toMatchObject({ status: 'ok', partial: false, failed: [], error: '', tried: '' })
			expect(backupDays(redone, now).at(-1).state).toBe('ok')
		})

		it('a failure of the go outweighs a backup stopped after it', () => {
			const stopped = run('yourprojectname', 13, 0, { error: 'stopped from the interface: context canceled' })

			expect(backupTile([stopped, ...night])).toMatchObject({ status: 'failed', failed: [radarr], tried: radarr.started_at })
		})

		it('is no partial failure when every app of the go failed', () => {
			expect(backupTile([radarr])).toMatchObject({ status: 'failed', partial: false, failed: [radarr] })
		})
	})

	it('takes as one go the runs to one destination, set off the same way, within six hours before the last', () => {
		const run = (started_at, more = {}) => ({ destination: 'nas', scheduled: true, started_at, ...more })
		const last = run('2026-11-02T03:12:00Z')
		const runs = [
			last,
			run('2026-11-02T03:04:00Z'),
			// by hand, elsewhere, or the night before: not this go
			run('2026-11-02T03:00:00Z', { scheduled: false }),
			run('2026-11-02T03:00:00Z', { destination: 'usb' }),
			run('2026-11-01T03:00:00Z'),
		]

		expect(runBatch(runs, last)).toEqual([last, runs[1]])
	})
})

describe('usbPercent', () => {
	it('reads used where the box gives it, size - avail where it does not', () => {
		expect(usbPercent({ size: 100, used: 25, avail: 75 })).toBe(25)
		expect(usbPercent({ size: 100, avail: 40 })).toBe(60)
		expect(usbPercent({ size: 0, used: 5 })).toBe(0)
	})
})

describe('snapraidTile', () => {
	it('is absent on a box without SnapRAID, or one it is not set up on', () => {
		expect(snapraidTile(null, t)).toBeNull()
		expect(snapraidTile({ configured: false }, t)).toBeNull()
	})

	it('reads the protection as ok, late, or broken', () => {
		const ok = { configured: true, last: { sync: { at: '2026-11-02T03:00:00Z', ok: true } } }
		const late = { configured: true, last: {} }
		const broken = { configured: true, missing: ['d2'], last: {} }

		expect(snapraidTile(ok, t)).toMatchObject({ level: 'ok', text: 'Protected' })
		expect(snapraidTile(late, t)).toMatchObject({ level: 'warning', text: 'Not synced yet' })
		expect(snapraidTile(broken, t)).toMatchObject({ level: 'danger', text: 'A disk is missing' })
	})
})

describe('attentionItems', () => {
	const healthy = { health: 'passed', snapraid: null, backup: { status: 'ok' } }

	it('has nothing when everything is fine, and a drive with no SMART data is not a failure', () => {
		expect(attentionItems(healthy, t)).toEqual([])
		expect(attentionItems({ ...healthy, health: 'unavailable' }, t)).toEqual([])
	})

	it('lists what needs a person, the failures before the lateness', () => {
		const items = attentionItems({
			health: 'failed',
			snapraid: { configured: true, last: {} },
			backup: { status: 'failed' },
		}, t)

		expect(items.map(item => item.key)).toEqual(['disk', 'backup', 'snapraid'])
		expect(items.find(item => item.key === 'snapraid')).toMatchObject({ level: 'warning', text: 'SnapRAID: Not synced yet' })
	})

	it('lists an open rebuild, which holds the scheduled tasks', () => {
		expect(attentionItems({ ...healthy, rebuild: true }, t)).toEqual([{ key: 'rebuild', level: 'warning', text: 'A rebuild of this box is open.' }])
		expect(attentionItems({ ...healthy, rebuild: true, clone: true }, t)).toEqual([{ key: 'rebuild', level: 'warning', text: 'A clone of a box is open.' }])
		expect(attentionItems({ ...healthy, rebuild: false }, t)).toEqual([])
	})

	it('says nothing of a SnapRAID that is protecting, or at work', () => {
		const working = { configured: true, job: { action: 'sync', percent: 40 }, last: {} }

		expect(attentionItems({ ...healthy, snapraid: working }, t)).toEqual([])
	})
})

describe('fleetPanel', () => {
	const boxes = [
		{ id: 'a', name: 'Home', online: true, last_seen: '2026-11-03T10:00:00Z' },
		{ id: 'b', name: 'Cabin', online: false, last_seen: '2026-11-03T08:00:00Z' },
		{ id: 'c', name: 'New', online: false },
	]

	it('is the master’s: a plain box, a member and a core with no fleet have none', () => {
		expect(fleetPanel(undefined)).toBeNull()
		expect(fleetPanel({ role: 'none' })).toBeNull()
		expect(fleetPanel({ role: 'member', member: { connected: true } })).toBeNull()
	})

	it('counts the boxes online, and tells a box that went from one that never came', () => {
		const panel = fleetPanel({ role: 'master', master: { boxes } })

		expect(panel).toMatchObject({ total: 3, online: 1 })
		expect(panel.boxes.map(box => [box.name, box.state])).toEqual([['Home', 'online'], ['Cabin', 'offline'], ['New', 'never']])
	})

	it('is an empty fleet for a master with no box yet', () => {
		expect(fleetPanel({ role: 'master', master: { boxes: [] } })).toMatchObject({ total: 0, online: 0, boxes: [] })
	})
})

describe('attentionItems and the fleet', () => {
	const tp = (key, params = {}) => key.replace(/\{(\w+)\}/g, (_, name) => params[name])
	const healthy = { health: 'passed', snapraid: null, backup: { status: 'ok' } }
	const fleet = {
		role: 'master',
		master: {
			boxes: [
				{ id: 'a', name: 'Home', online: true, last_seen: '2026-11-03T10:00:00Z' },
				{ id: 'b', name: 'Cabin', online: false, last_seen: '2026-11-03T08:00:00Z' },
				{ id: 'c', name: 'Shed', online: false, last_seen: '2026-11-03T09:55:00Z' },
				{ id: 'd', name: 'New', online: false },
			],
		},
	}
	const now = Date.parse('2026-11-03T10:00:00Z')

	it('names a box gone for ten minutes, and not one that is online, back for a moment or yet to come', () => {
		const items = attentionItems({ ...healthy, fleet }, tp, now)

		expect(items).toEqual([{ key: 'fleet_b', level: 'warning', text: 'The box Cabin is offline' }])
	})

	it('says nothing of a fleet when the box is not a master', () => {
		expect(attentionItems({ ...healthy, fleet: { role: 'none' } }, tp, now)).toEqual([])
		expect(attentionItems({ ...healthy, fleet: null }, tp, now)).toEqual([])
	})
})

describe('attentionItems and the mounts df cannot read', () => {
	const tp = (key, params = {}) => key.replace(/\{(\w+)\}/g, (_, name) => params[name])
	const healthy = { health: 'passed', snapraid: null, backup: { status: 'ok' } }

	it('names each dead mount with its complaint, and says so when df itself hangs', () => {
		const items = attentionItems({ ...healthy, mounts: [{ mount_point: '/media/ser/fotos', error: 'Stale file handle' }, { mount_point: '', error: 'df did not answer within 15 s' }] }, tp)

		expect(items).toEqual([
			{ key: 'mount_/media/ser/fotos', level: 'warning', text: 'The mount /media/ser/fotos cannot be read (Stale file handle): check /etc/fstab or the server it comes from' },
			{ key: 'mount_hung', level: 'warning', text: 'A mount does not answer: check /etc/fstab or the servers of the network shares' },
		])
	})

	it('says nothing without dead mounts, or on a LocalStorage without the route', () => {
		expect(attentionItems({ ...healthy, mounts: [] }, tp)).toEqual([])
		expect(attentionItems({ ...healthy, mounts: undefined }, tp)).toEqual([])
	})
})

describe('attentionItems and the protection of shared apps', () => {
	const tp = (key, params = {}) => key.replace(/\{(\w+)\}/g, (_, name) => params[name])
	const healthy = { health: 'passed', snapraid: null, backup: { status: 'ok' } }
	const app = mode => ({ access: 'code', override: null, effective: { countries: { mode } } })

	it('names a ban wave on a shared app, danger, and says nothing without a guard (older core)', () => {
		const items = attentionItems({ ...healthy, guard: { apps: { jellyfin: app('none') }, waves: [{ app: 'jellyfin', bans: 23 }] } }, tp)

		expect(items).toEqual([{ key: 'share-wave-jellyfin', level: 'danger', text: 'jellyfin: 23 addresses banned in 10 minutes' }])
		expect(attentionItems({ ...healthy, guard: { waves: [{ app: 'jellyfin', bans: 23 }] } }, tp)).toHaveLength(1)
		expect(attentionItems({ ...healthy, guard: null }, tp)).toEqual([])
		expect(attentionItems(healthy, tp)).toEqual([])
	})

	it('skips a wave on an app that is not shared any more', () => {
		expect(attentionItems({ ...healthy, guard: { apps: { nextcloud: app('none') }, waves: [{ app: 'jellyfin', bans: 23 }] } }, tp)).toEqual([])
	})

	it('says the protection settings were reset, danger', () => {
		expect(attentionItems({ ...healthy, guard: { reset: true } }, tp)).toEqual([expect.objectContaining({ key: 'share-reset', level: 'danger' })])
		expect(attentionItems({ ...healthy, guard: { reset: false } }, tp)).toEqual([])
	})

	it('warns of country filtering without data only when protection is on and a country list applies', () => {
		const view = { protection: true, apps: { jellyfin: app('block') }, geo: { country: false } }

		expect(attentionItems({ ...healthy, guard: view }, tp)).toEqual([{ key: 'share-geo', level: 'warning', text: 'Country filtering of shared apps is not working' }])
		expect(attentionItems({ ...healthy, guard: { ...view, protection: false } }, tp)).toEqual([])
		expect(attentionItems({ ...healthy, guard: { ...view, apps: { jellyfin: app('none') } } }, tp)).toEqual([])
		expect(attentionItems({ ...healthy, guard: { ...view, geo: { country: true } } }, tp)).toEqual([])
	})

	it('puts the dangers before the warnings', () => {
		const view = { reset: true, protection: true, apps: { jellyfin: app('allow') }, geo: { country: false } }

		expect(attentionItems({ ...healthy, guard: view }, tp).map(item => item.key)).toEqual(['share-reset', 'share-geo'])
	})
})

describe('diskRows', () => {
	const storages = [
		{ path: '/dev/sda', disk_name: 'System', disk_model: 'Samsung SSD', children: [{ mount_point: '/', size: '100', used: '40' }] },
		{ path: '/dev/sdb', disk_name: 'Disk1', disk_model: 'WD Red', children: [{ mount_point: '/media/a', size: '1000', used: '250' }, { mount_point: '/media/b', size: '1000', used: '250' }] },
		{ path: '/dev/sdc', disk_name: 'Disk2', disk_model: '', children: [{ mount_point: '/media/p', size: '2000', used: '0' }] },
		{ path: '/dev/sdd', disk_name: 'Disk3', disk_model: 'Stick', children: [] },
	]
	const drives = [{ path: '/dev/sdb', temperature: 38, smart_status: 'passed' }]
	const held = { '/media/a': 'data', '/media/p': 'parity' }

	it('says the role of each disk, adds up its volumes and finds its drive by path', () => {
		const rows = diskRows(storages, drives, held)

		expect(rows.map(row => row.role)).toEqual(['system', 'data', 'parity', ''])
		expect(rows[1]).toMatchObject({ name: 'WD Red', size: 2000, used: 500, drive: drives[0] })
		expect(rows[0].drive).toBeNull()
		expect(rows[2].name).toBe('Disk2')
		expect(rows[3]).toMatchObject({ size: 0, used: 0 })
	})

	it('names a disk by what the account typed, else the volume label, and keeps the ids it is hidden under', () => {
		const withSerial = [{ path: '/dev/sdb', model: 'WD Red', serial: 'SN9', children: [{ label: 'Photos' }] }]
		expect(diskRows(storages, withSerial, held)[1]).toMatchObject({ name: 'Photos', id: 'SN9', ids: ['SN9', 'SN9|WD Red|sdb', 'WD Red|sdb'] })
		expect(diskRows(storages, withSerial, held, { SN9: 'Mine' })[1].name).toBe('Mine')
		// the system disk keeps its own name
		expect(diskRows(storages, withSerial, held, { 'Samsung SSD|sda': 'Mine' })[0].name).toBe('Samsung SSD')
	})

	it('is empty when the box answers something else than a list', () => {
		expect(diskRows(undefined, undefined, {})).toEqual([])
	})
})

describe('cpuWatts', () => {
	it('is the energy between two samples over the time between them', () => {
		const prev = { timestamp: '100', value: '1000000' }
		const cur = { timestamp: '102', value: '31000000' }

		expect(cpuWatts(prev, cur)).toBe(15)
	})

	it('gives no figure without a counter, before a second sample, or after a wrap', () => {
		const sample = { timestamp: '100', value: '5000000' }

		expect(cpuWatts({ timestamp: '100', value: '0' }, { timestamp: '102', value: '0' })).toBeNull()
		expect(cpuWatts(undefined, sample)).toBeNull()
		expect(cpuWatts(sample, sample)).toBeNull()
		expect(cpuWatts(sample, { timestamp: '102', value: '1000' })).toBeNull()
	})
})

describe('cpuFrequency', () => {
	it('reads MHz as GHz from 1000 up, and says nothing without a reading', () => {
		expect(cpuFrequency(3400)).toBe('3.4 GHz')
		expect(cpuFrequency(800)).toBe('800 MHz')
		expect(cpuFrequency(0)).toBeNull()
		expect(cpuFrequency(undefined)).toBeNull()
	})
})

describe('a backup somebody stopped', () => {
	it('is told apart from one that failed', () => {
		expect(backupTile([{ app: 'happy_rik', started_at: '2026-11-09T07:00:00Z', error: 'stopped from the interface: copying /DATA/AppData/overseerr/config: context canceled' }]).status).toBe('stopped')
	})
})

describe('a RAID in attentionItems', () => {
	const healthy = { health: 'passed', snapraid: null, backup: { status: 'ok' } }
	const tr = (key, values = {}) => Object.keys(values).reduce((text, k) => text.replace(`{${k}}`, values[k]), key)
	const md = { engine: 'md', name: 'md0', state: 'degraded', missing: 1, members: [{ name: 'sdb1', disk: 'sdb', state: 'active' }] }
	const mirror = over => ({ engine: 'btrfs', managed: true, name: 'btrfs-f7820445', state: 'ok', missing: 0, members: [{ name: 'sdb1', disk: 'sdb', state: 'active', errors: 0 }, { name: 'sdc1', disk: 'sdc', state: 'active', errors: 0 }], ...over })

	it('says nothing of arrays that are fine, or when there is no list', () => {
		expect(attentionItems({ ...healthy, raid: [mirror()] }, tr)).toEqual([])
		expect(attentionItems({ ...healthy, raid: undefined }, tr)).toEqual([])
	})

	it('says an mdadm array lost a disk', () => {
		expect(attentionItems({ ...healthy, raid: [md] }, tr)).toEqual([{ key: 'raid_md0', level: 'danger', text: 'The RAID md0 lost a disk: replace a disk' }])
	})

	it('names the disk a Btrfs mirror lost, as it was kept', () => {
		const lost = mirror({ state: 'degraded', missing: 1, members: [{ name: 'sdb1', disk: 'sdb', state: 'active' }, { name: 'missing', disk: 'sdc', state: 'missing' }] })
		expect(attentionItems({ ...healthy, raid: [lost] }, tr)).toEqual([{ key: 'raid_btrfs-f7820445', level: 'danger', text: 'The RAID btrfs-f7820445 lost a disk: replace sdc' }])
	})

	it('says an array that does not run cannot be read', () => {
		expect(attentionItems({ ...healthy, raid: [mirror({ state: 'inactive' })] }, tr)[0]).toEqual({ key: 'raid_btrfs-f7820445', level: 'danger', text: 'The RAID btrfs-f7820445 cannot be read' })
	})

	it('warns of a disk with errors, and of a disk that came back', () => {
		const errors = mirror({ members: [{ name: 'sdb1', disk: 'sdb', state: 'active', errors: 0 }, { name: 'sdc1', disk: 'sdc', state: 'faulty', errors: 12 }] })
		expect(attentionItems({ ...healthy, raid: [errors] }, tr)).toEqual([{ key: 'raid_btrfs-f7820445', level: 'warning', text: 'A disk of the RAID btrfs-f7820445 reports errors (sdc)' }])
		const back = mirror({ state: 'degraded', reason: 'a disk came back: the mirror needs a resync' })
		expect(attentionItems({ ...healthy, raid: [back] }, tr)).toEqual([{ key: 'raid_btrfs-f7820445', level: 'warning', text: 'The RAID btrfs-f7820445 needs a resync' }])
	})
})

describe('a Btrfs mirror in attentionItems, after the review', () => {
	const healthy = { health: 'passed', snapraid: null, backup: { status: 'ok' } }
	const tr = (key, values = {}) => Object.keys(values).reduce((text, k) => text.replace(`{${k}}`, values[k]), key)
	const mirror = over => ({ engine: 'btrfs', managed: true, name: 'btrfs-f7820445', state: 'ok', missing: 0, members: [{ name: 'sdb1', disk: 'sdb', state: 'active', errors: 0 }, { name: 'sdc1', disk: 'sdc', state: 'active', errors: 0 }], ...over })

	it('names a lost disk by its model and serial, its old name being only a hint', () => {
		const lost = mirror({ state: 'degraded', missing: 1, members: [{ name: 'sdb1', disk: 'sdb', state: 'active' }, { name: 'missing', disk: 'sdc', model: 'WDC WD40EFRX', serial: 'WD-1', state: 'missing' }] })
		expect(attentionItems({ ...healthy, raid: [lost] }, tr)[0].text).toBe('The RAID btrfs-f7820445 lost a disk: replace WDC WD40EFRX WD-1 (was sdc)')
	})

	it('says what the last check could not repair, and what it repaired', () => {
		expect(attentionItems({ ...healthy, raid: [mirror({ scrub_errors: 10, scrub_uncorrectable: 6 })] }, tr))
			.toEqual([{ key: 'raid_btrfs-f7820445', level: 'danger', text: 'The last check of the RAID btrfs-f7820445 found 6 errors it could not repair' }])
		expect(attentionItems({ ...healthy, raid: [mirror({ scrub_errors: 12, scrub_uncorrectable: 0 })] }, tr))
			.toEqual([{ key: 'raid_btrfs-f7820445', level: 'warning', text: 'The last check of the RAID btrfs-f7820445 repaired 12 errors from the other copy' }])
	})
})

describe('the watched addresses', () => {
	const say = (key, params) => (params ? key.replace(/\{(\w+)\}/g, (_, k) => params[k]) : key)
	const now = new Date(2026, 11, 4, 15, 0).getTime()
	const up = { id: 'a', name: 'Immich', status: 'up', code: 200, ms: 84.4, checked: '2026-12-04T14:59:00Z' }
	const down = { id: 'b', name: 'Vault', status: 'down', error: 'no answer in time', since: new Date(2026, 11, 4, 14, 2).toISOString(), checked: '2026-12-04T14:59:00Z' }

	it('says the status and the time of an address that answers', () => {
		expect(monitorReading(up, say, now)).toEqual({ level: 'ok', text: '200 · 84 ms' })
	})

	it('says since when an address is down, with the day when it is not today', () => {
		const reading = monitorReading(down, say, now)
		expect(reading.level).toBe('danger')
		expect(reading.text).toMatch(/^No answer since \D*\d{1,2}.\d{2}/)
		expect(monitorReading({ ...down, since: new Date(2026, 11, 2, 9, 30).toISOString() }, say, now).text).toMatch(/2/)
		expect(monitorReading({ ...down, since: 'nonsense' }, say, now).text).toBe('No answer')
	})

	it('says one failed read as it is, before the address is down', () => {
		expect(monitorReading({ ...up, code: 503, error: 'the address answered 503' }, say, now)).toEqual({ level: 'warning', text: 'Answered 503' })
		expect(monitorReading({ ...up, code: 0, error: 'no answer in time' }, say, now)).toEqual({ level: 'warning', text: 'No answer' })
		expect(monitorReading({ id: 'c', name: 'New', status: 'pending' }, say, now)).toEqual({ level: 'none', text: 'Waiting for the first read' })
	})

	it('makes no card while no address is watched, and counts the ones that answer', () => {
		expect(monitorsPanel([], say, now)).toBeNull()
		expect(monitorsPanel(undefined, say, now)).toBeNull()
		expect(monitorsPanel([up, down, null], say, now)).toMatchObject({ total: 2, up: 1, rows: [{ key: 'a', name: 'Immich', level: 'ok' }, { key: 'b', name: 'Vault', level: 'danger' }] })
	})

	it('asks for attention for an address that is down, and for no other', () => {
		expect(attentionItems({ monitors: [up, down, { ...up, id: 'c', code: 503, error: 'x' }] }, say, now)).toEqual([{ key: 'monitor_b', level: 'warning', text: 'The address Vault does not answer' }])
		expect(attentionItems({}, say, now)).toEqual([])
	})
})
