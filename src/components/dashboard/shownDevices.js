// What an account chooses about its drives (CasaOS#354): which ones the dashboard and the desktop hide, and the name it gives them.
// One store for every screen, kept in the account's custom storage. Only what is shown changes: a hidden drive still counts in the
// totals, the health dot, the bell and the alerts, and the Storage manager lists everything. A name is display only: nothing is
// written on the disk, and the alerts keep the model.
export const SHOWN_DEVICES_KEY = 'shown_devices'
export const DRIVE_NAME_MAX = 32
export const SYSTEM_MODEL = 'System'

// the system drive keeps its own name: it takes no typed name and no volume label
export const isSystemDrive = drive => drive.role === 'system' || drive.model === SYSTEM_MODEL

// A drive by its model and kernel name: what every list of drives has in common. The id v0.5.348 wrote in the hide list.
export const driveId = drive => `${drive.model || ''}|${drive.name || ''}`

/**
 * The serials that more than one drive of the box answers: a USB bridge often answers the same string on every enclosure of a model.
 * @param {object[]} drives the drives of one list
 * @returns {Set<string>} the shared serials
 */
export function duplicateSerials(drives) {
	const seen = new Set()
	const shared = new Set()
	for (const drive of drives || []) {
		if (!drive?.serial)
			continue
		if (seen.has(drive.serial))
			shared.add(drive.serial)
		seen.add(drive.serial)
	}
	return shared
}

/**
 * What a drive is kept under: its serial when the box gives one, else model|name. Two drives sharing a serial add model and name.
 * @param {object} drive model, name, serial (when the box sends it)
 * @param {Set<string>} shared the serials more than one drive answers (duplicateSerials)
 */
export function driveKey(drive, shared) {
	if (!drive.serial)
		return driveId(drive)
	return shared?.has(drive.serial) ? `${drive.serial}|${driveId(drive)}` : drive.serial
}

/**
 * Every id a drive may be found under, the most specific first: its key, serial|model|name (kept when the drive that shared its serial
 * is gone), the bare serial (not while another drive answers it) and the model|name of the list v0.5.348 wrote.
 * Without `shared` (a view that only has the one drive) the serial may be shared: the specific forms come first.
 */
export function driveIds(drive, shared) {
	const composite = drive.serial ? `${drive.serial}|${driveId(drive)}` : ''
	const bare = drive.serial && !shared?.has(drive.serial) ? drive.serial : ''
	const first = shared ? [driveKey(drive, shared)] : []
	return [...new Set([...first, composite, bare, driveId(drive)].filter(Boolean))]
}

/**
 * The drive's volume label when it is unambiguous: the `label` the box sends (sys_usb), or the only labelled partition (GET /v1/disks).
 * Two labelled partitions say nothing of which one names the drive.
 */
export function volumeLabel(drive) {
	if (typeof drive.label === 'string')
		return drive.label.trim()
	const labels = (drive.children || []).map(child => (child.label || '').trim()).filter(Boolean)
	return labels.length === 1 ? labels[0] : ''
}

/** What names the drive beyond its model: what the account typed, else its volume label; '' when neither. */
export function chosenName(drive, names, shared) {
	if (isSystemDrive(drive))
		return ''
	return driveIds(drive, shared).map(id => names?.[id]).find(Boolean) || volumeLabel(drive)
}

/**
 * A drive in a list where it is formatted or put in an array: the real device stays in view, whatever it is called.
 * `My backup disk (sdb, RTL9210 - 1 TB)` when it has a name, `sdb (RTL9210 - 1 TB)` when it has none.
 * @param {object} drive
 * @param {Record<string, string>} names
 * @param {string} detail what follows the kernel name: the model, the size
 */
export function driveChoice(drive, names, detail) {
	const chosen = chosenName(drive, names)
	return chosen ? `${chosen} (${drive.name}, ${detail})` : `${drive.name} (${detail})`
}

/**
 * The name to show: what the account typed, else the volume label, else the model, else the kernel name.
 * The system drive keeps its own name.
 * @param {object} drive model, name, serial, label or children
 * @param {Record<string, string>} names what the account typed, by driveKey
 * @param {Set<string>} shared the serials more than one drive answers
 */
export function driveLabel(drive, names, shared) {
	return chosenName(drive, names, shared) || drive.model || drive.name || ''
}

/** What an account typed, cut to what is kept. */
export const cleanDriveName = name => String(name ?? '').trim().slice(0, DRIVE_NAME_MAX)

/**
 * The hide list in the keys of today: an id of the old form is rewritten to its drive's key.
 * @param {string[]} hidden the ids stored
 * @param {object[]} drives the drives of the box
 */
export function currentIds(hidden, drives) {
	const shared = duplicateSerials(drives)
	const ids = (hidden || []).map((id) => {
		const drive = drives.find(one => driveIds(one, shared).includes(id))
		return drive ? driveKey(drive, shared) : id
	})
	return [...new Set(ids)]
}

/**
 * The rows left once the hidden drives are out. A drive that reports a fault is shown again, whatever the list says.
 * @param {object[]} rows the drives of one list
 * @param {string[]} hidden the ids the account hides, in either form
 * @param {{ id?: Function, keep?: Function }} how id: the row's id or ids; keep: a row that is never taken out (failing, the system disk)
 * @returns {object[]} the rows to show
 */
export function shownDrives(rows, hidden, { id, keep = row => row.status === 'failed' } = {}) {
	if (!hidden?.length)
		return rows
	const shared = duplicateSerials(rows)
	const idsOf = id || (row => driveIds(row, shared))
	return rows.filter(row => keep(row) || ![].concat(idsOf(row)).some(one => hidden.includes(one)))
}

// counts the writes: an answer of the box asked for before a write is older than it
let writes = 0
// the read of the account's choices that is going on: a write waits for it, or it would put the defaults over what the account kept
let reading = Promise.resolve()
const READ_WAIT_MS = 5000

async function within(promise) {
	let timer
	await Promise.race([promise, new Promise((resolve) => {
		timer = setTimeout(resolve, READ_WAIT_MS)
	})])
	clearTimeout(timer)
}

/**
 * Whether the account's choices were read from the box (waits for a read going on, else tries once more).
 * A window opened, or a write made, before that would start from the defaults.
 */
export async function choicesRead(api, store) {
	await within(reading)
	if (!store.state?.drivesRead)
		await within(loadHiddenDrives(api, store))
	return Boolean(store.state?.drivesRead)
}

// `change` is read once the account's choices are in the store
async function persist(api, store, change) {
	const read = await choicesRead(api, store)
	const { hidden, names } = change()
	writes++
	store.commit('SET_HIDDEN_DRIVES', hidden)
	store.commit('SET_DRIVE_NAMES', names)
	// the box was never read for this account: its stored choices would be replaced by the defaults, so this visit keeps the change
	if (!read)
		return
	// a box that does not take it leaves the choice to this visit
	return api.users.setCustomStorage(SHOWN_DEVICES_KEY, { hidden_drives: hidden, names }).catch(() => {})
}

export function saveHiddenDrives(api, store, ids) {
	return persist(api, store, () => ({ hidden: ids, names: store.state?.driveNames || {} }))
}

/** The hide list and the names, as the layout window sends them. */
export function saveDriveChoices(api, store, { hidden, names }) {
	return persist(api, store, () => ({ hidden: hidden ?? store.state?.hiddenDrives ?? [], names: names ?? store.state?.driveNames ?? {} }))
}

/**
 * Name a drive under `key`; an empty name brings the automatic one back. The other ids it was named under are dropped.
 * @param {string[]} [ids] every id the drive may have been named under
 */
export function saveDriveName(api, store, key, name, ids = [key]) {
	return persist(api, store, () => {
		const names = { ...store.state?.driveNames }
		for (const id of ids)
			delete names[id]
		const clean = cleanDriveName(name)
		if (clean)
			names[key] = clean
		return { hidden: store.state?.hiddenDrives || [], names }
	})
}

export function loadHiddenDrives(api, store) {
	reading = readChoices(api, store)
	return reading
}

async function readChoices(api, store) {
	const before = writes
	try {
		const res = await api.users.getCustomStorage(SHOWN_DEVICES_KEY)
		const ok = res?.data?.success === 200
		const data = ok ? res.data.data : undefined
		// the first read of this account: what was changed meanwhile in this visit joins what the box kept
		const first = ok && !store.state?.drivesRead
		if (ok)
			store.commit('SET_DRIVE_CHOICES_READ', true)
		// v0.5.348 wrote { hidden_drives }; a bare array is read the same way
		const ids = Array.isArray(data) ? data : data?.hidden_drives
		if (writes !== before && !first)
			return
		if (Array.isArray(ids)) {
			const kept = ids.filter(id => typeof id === 'string')
			store.commit('SET_HIDDEN_DRIVES', first ? [...new Set([...kept, ...(store.state?.hiddenDrives || [])])] : kept)
		}
		// another account's names are not this one's: a record without any clears them
		if (ok) {
			const stored = data?.names && typeof data.names === 'object' && !Array.isArray(data.names) ? data.names : {}
			const names = Object.fromEntries(Object.entries(stored).filter(([, name]) => typeof name === 'string' && name).map(([key, name]) => [key, cleanDriveName(name)]))
			store.commit('SET_DRIVE_NAMES', first ? { ...names, ...store.state?.driveNames } : names)
		}
	} catch {
		// nothing hidden stays
	}
}
