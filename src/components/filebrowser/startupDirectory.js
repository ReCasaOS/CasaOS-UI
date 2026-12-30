import { signedInAs } from '@/desktop/signedIn'

export const FILES_CONFIG = 'files_config'
export const LAST_DIRECTORY = 'files_last_directory'
export const DEFAULT_STARTUP = { mode: 'default', directory: '' }

export function validDirectory(path) {
	return typeof path === 'string' && path.startsWith('/') && !path.includes('\0') && !path.includes('//') && !path.split('/').some(part => part === '.' || part === '..')
}

export function startupChoice(data) {
	if (data?.mode === 'last')
		return { ...DEFAULT_STARTUP, mode: 'last' }
	if (data?.mode === 'custom' && validDirectory(data.directory))
		return { mode: 'custom', directory: data.directory }
	return { ...DEFAULT_STARTUP }
}

export function sameAccount(store, username) {
	return Boolean(username && store.state.user?.username === username && signedInAs(username))
}

export async function readSetting(users, key) {
	const res = await users.getCustomStorage(key)
	if (res?.data?.success !== 200)
		throw new Error('Account settings unavailable')
	return res.data.data
}

export async function writeSetting(users, key, value) {
	const res = await users.setCustomStorage(key, value)
	if (res?.data?.success !== 200)
		throw new Error('Account settings unavailable')
}

// A write that outlives its panel: a window closed mid-write leaves the promise here, and a
// fresh panel for the same account waits for it before reading, so it sees the committed value
// instead of the one from before the write. Keyed by account: nobody waits across accounts.
const lastDirectoryWrites = new Map()

export function registerLastDirectoryWrite(username, write) {
	if (username)
		lastDirectoryWrites.set(username, write)
	return write
}

export function releaseLastDirectoryWrite(username, write) {
	if (username && lastDirectoryWrites.get(username) === write)
		lastDirectoryWrites.delete(username)
}

export function pendingLastDirectoryWrite(username) {
	const write = username ? lastDirectoryWrites.get(username) : null
	return write ? write.catch(() => {}) : Promise.resolve()
}

// A fresh read preserves fields added by future versions. A failed or malformed read must not be overwritten.
export async function saveStartup(users, choice, stillSignedIn) {
	const stored = await readSetting(users, FILES_CONFIG)
	if (!stillSignedIn())
		throw new Error('Account changed')
	if (stored !== '' && (!stored || typeof stored !== 'object' || Array.isArray(stored)))
		throw new Error('Invalid Files configuration')
	await writeSetting(users, FILES_CONFIG, { ...stored, ...choice })
}
