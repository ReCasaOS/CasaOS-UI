import { instance } from './service.js'

// The global variables (app management, /v2/app_management/global): given to every service of every app, unless the app sets a variable
// of the same name itself. Only the owner gets the values back. A write or a delete brings every running app up again, in the background.
const PREFIX = '/v2/app_management/global'

// What this screen lets someone name a variable: the service itself only refuses '=' and a line break.
export const GLOBAL_NAME = /^[A-Z_]\w*$/i

// [{ key, value }], sorted by name
export async function listGlobals() {
	const rows = (await instance.get(PREFIX)).data.data || []
	return rows.map(({ key, value }) => ({ key, value: value ?? '' })).sort((a, b) => a.key.localeCompare(b.key))
}

export const setGlobal = (key, value) => instance.put(`${PREFIX}/${encodeURIComponent(key)}`, { key, value })

// a variable written by hand in the file may have any name: it can still be deleted
export const deleteGlobal = key => instance.delete(`${PREFIX}/${encodeURIComponent(key)}`)
