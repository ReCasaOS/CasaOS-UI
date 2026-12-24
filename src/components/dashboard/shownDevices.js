// The drives an account hides from the dashboard and the desktop (CasaOS#354): one list for every screen, kept in the account's
// custom storage. Only what is shown changes: a hidden drive still counts in the totals, the health dot, the bell and the alerts,
// and the Storage manager lists everything.
export const SHOWN_DEVICES_KEY = 'shown_devices'

// A drive by its model and kernel name: what every list of drives has in common.
// shortcut: no serial (a list such as sys_usb does not carry it), a drive that gets another kernel name shows again.
export const driveId = drive => `${drive.model || ''}|${drive.name || ''}`

/**
 * The rows left once the hidden drives are out. A drive that reports a fault is shown again, whatever the list says.
 * @param {object[]} rows the drives of one list
 * @param {string[]} hidden the ids the account hides
 * @param {{ id?: Function, keep?: Function }} how id: the row's id; keep: a row that is never taken out (failing, the system disk)
 * @returns {object[]} the rows to show
 */
export function shownDrives(rows, hidden, { id = driveId, keep = row => row.status === 'failed' } = {}) {
	return hidden?.length ? rows.filter(row => keep(row) || !hidden.includes(id(row))) : rows
}

// counts the writes: an answer of the box asked for before a write is older than it
let writes = 0

export function saveHiddenDrives(api, store, ids) {
	writes++
	store.commit('SET_HIDDEN_DRIVES', ids)
	// a box that does not take it leaves the choice to this visit
	return api.users.setCustomStorage(SHOWN_DEVICES_KEY, { hidden_drives: ids }).catch(() => {})
}

export async function loadHiddenDrives(api, store) {
	const before = writes
	try {
		const res = await api.users.getCustomStorage(SHOWN_DEVICES_KEY)
		const ids = res?.data?.success === 200 ? res.data.data?.hidden_drives : undefined
		if (Array.isArray(ids) && writes === before)
			store.commit('SET_HIDDEN_DRIVES', ids.filter(id => typeof id === 'string'))
	} catch {
		// nothing hidden stays
	}
}
