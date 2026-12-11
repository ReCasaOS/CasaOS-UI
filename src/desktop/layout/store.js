// Loading and saving an account's desktop layout: the box keeps it (the account's `desktop`
// key), the browser keeps a copy only to paint the desktop before the box answers.
import { timesForgotten } from '../forget'
import { emptyLayout, LAYOUT_VERSION, migrateLayout } from './schema'

const STORAGE_KEY = 'desktop'
const SAVE_DELAY = 500
// The count (rev) of the layout the box was last known to keep, per account: null when it kept
// none. Set by a read of the box, moved on by each save. An account never read has no entry, and
// its saves are not checked (createSaver holds every save until the box was read).
const known = new Map()

/**
 * What the box keeps for the account, read for a save or a look: its layout's count and the layout.
 * @param {object} api the dashboard's $api
 * @returns {Promise<{ rev: number|null, layout: object|null }|null>} null when the box did not answer
 */
async function readBox(api) {
	try {
		const res = await api.users.getCustomStorage(STORAGE_KEY)
		if (res?.data?.success !== 200)
			return null
		if (res.data.data === '' || res.data.data == null)
			return { rev: null, layout: null }
		// a newer desktop's layout is not ours to read: its count is unlike any of ours
		if (versionOf(res.data.data) > LAYOUT_VERSION)
			return { rev: -1, layout: null }
		const layout = migrateLayout(res.data.data)
		return { rev: layout.rev, layout }
	} catch {
		return null
	}
}

export const cacheKey = username => `recasaos.desktop.layout.${username}`

function readCache(username) {
	try {
		const cached = localStorage.getItem(cacheKey(username))
		return cached ? migrateLayout(cached) : null
	} catch {
		return null
	}
}

/**
 * @param {{ users: { getCustomStorage: Function } }} api the dashboard's $api
 * @param {string} username the signed-in account
 * @param {{ onCached?: (layout: object) => void }} [options] onCached paints the cached copy first
 * @returns {Promise<{ layout: object, source: 'server'|'server-empty'|'cache'|'empty' }>} the box's
 *   copy ('server'), or the box answered it has none ('server-empty': an empty layout), or the box
 *   could not be read: the cache ('cache') or an empty layout ('empty'). Only after a 'server…'
 *   answer may the layout be saved over the account's (createSaver).
 */
export async function loadLayout(api, username, { onCached } = {}) {
	const cached = readCache(username)
	if (cached && onCached)
		onCached(cached)
	const asked = timesForgotten()
	try {
		const res = await api.users.getCustomStorage(STORAGE_KEY)
		if (res?.data?.success === 200) {
			if (res.data.data === '' || res.data.data == null) {
				known.set(username, null)
				return { layout: emptyLayout(), source: 'server-empty' }
			}
			// a layout saved by a newer desktop is not this one's to read, nor to save over
			if (versionOf(res.data.data) > LAYOUT_VERSION)
				return { layout: emptyLayout(), source: 'newer' }
			const layout = migrateLayout(res.data.data)
			known.set(username, layout.rev)
			// not for an account signed out meanwhile (its copy was forgotten)
			if (asked === timesForgotten())
				writeCache(username, layout)
			return { layout, source: 'server' }
		}
	} catch {
		// offline or signed out: the cache, or an empty desktop, until the next load
	}
	return cached ? { layout: cached, source: 'cache' } : { layout: emptyLayout(), source: 'empty' }
}

function versionOf(raw) {
	try {
		const value = typeof raw === 'string' ? JSON.parse(raw) : raw
		const version = Number(value?.version)
		return Number.isFinite(version) ? version : 0
	} catch {
		return 0
	}
}

function writeCache(username, layout) {
	try {
		localStorage.setItem(cacheKey(username), JSON.stringify(layout))
	} catch {
		// a full or blocked storage only costs the quick first paint
	}
}

const pending = new Map()
// the save on its way to the box, per account: the next one waits for it, so the box never keeps
// an older layout because its answer came last
const sending = new Map()

// One save, sent now. The box is asked first what it keeps: when that is not what this desktop
// last knew (another tab or device saved meanwhile), nothing is sent and the newer layout is
// given to onConflict instead.
async function sendNow(api, username, layout, { onConflict } = {}) {
	const asked = timesForgotten()
	let rev = 1
	if (known.has(username)) {
		const box = await readBox(api)
		if (!box)
			return false
		// a box that keeps nothing (any more) has nothing to save over
		if (box.rev !== null && box.rev !== known.get(username)) {
			known.set(username, box.rev)
			if (box.layout && asked === timesForgotten())
				writeCache(username, box.layout)
			onConflict?.(box.layout)
			return 'conflict'
		}
		rev = (box.rev || 0) + 1
	}
	try {
		const kept = { ...layout, rev }
		const res = await api.users.setCustomStorage(STORAGE_KEY, kept)
		if (res?.data?.success !== 200)
			return false
		if (known.has(username))
			known.set(username, rev)
		if (asked === timesForgotten())
			writeCache(username, kept)
		return true
	} catch {
		// the box refused or is offline: the next change saves again
		return false
	}
}

/**
 * Saves half a second after the last change, so a drag saves once. A reply other than success
 * 200 counts as not saved: the cache keeps the last layout the box took.
 * @param {{ users: { setCustomStorage: Function } }} api the dashboard's $api
 * @param {string} username the signed-in account
 * @param {object} layout the layout to keep
 * @param {{ onConflict?: (layout: object|null) => void }} [options] onConflict: the box keeps a
 *   layout saved elsewhere meanwhile (given; null when it is not ours to read): nothing was sent
 * @returns {Promise<boolean|'conflict'>} settles when that save (or the one that replaced it) is done
 */
export function saveLayout(api, username, layout, options = {}) {
	const previous = pending.get(username)
	if (previous)
		clearTimeout(previous.timer)
	const entry = previous ?? {}
	if (!previous) {
		entry.done = new Promise((resolve) => {
			entry.resolve = resolve
		})
	}
	entry.layout = layout
	entry.run = async () => {
		clearTimeout(entry.timer)
		pending.delete(username)
		const before = sending.get(username)
		const mine = (async () => {
			await before
			return sendNow(api, username, layout, options)
		})()
		sending.set(username, mine)
		const saved = await mine
		if (sending.get(username) === mine)
			sending.delete(username)
		entry.resolve(saved)
	}
	entry.timer = setTimeout(entry.run, SAVE_DELAY)
	pending.set(username, entry)
	return entry.done
}

/**
 * The page is being left (closed, reloaded, sent to the background): a change still waiting its
 * half second is sent at once, in a request the browser finishes after the page is gone.
 * @param {string} username the signed-in account
 * @param {(url: string, init: object) => Promise<unknown>} [send] the browser's fetch (tests)
 * @returns {boolean} whether something was sent
 */
export function flushLayout(username, send = globalThis.fetch?.bind(globalThis)) {
	const entry = pending.get(username)
	if (!entry || !send)
		return false
	let token = ''
	try {
		token = localStorage.getItem('access_token') || ''
	} catch {}
	const rev = (known.get(username) || 0) + 1
	const body = JSON.stringify({ ...entry.layout, rev })
	if (!token)
		return false
	// a request kept alive past the page carries 64 KB at most: a larger desktop is sent without
	// that promise, which a browser still finishes more often than not
	const keepalive = body.length <= 60000
	clearTimeout(entry.timer)
	pending.delete(username)
	if (known.has(username))
		known.set(username, rev)
	Promise.resolve(send(`/v1/users/current/custom/${STORAGE_KEY}`, { method: 'POST', keepalive, headers: { 'Authorization': token, 'Content-Type': 'application/json' }, body }))
		.then(() => entry.resolve(true), () => entry.resolve(false))
	return true
}

/**
 * A look at the box while nothing is being saved: the layout it keeps when that is not the one
 * this desktop last knew (saved from another tab or device), else null.
 * @param {object} api the dashboard's $api
 * @param {string} username the signed-in account
 * @returns {Promise<object|null>} the newer layout to show, or null
 */
export async function newerLayout(api, username) {
	if (!known.has(username) || pending.has(username) || sending.has(username))
		return null
	const asked = timesForgotten()
	const box = await readBox(api)
	if (!box || !box.layout || box.rev === known.get(username) || pending.has(username) || sending.has(username) || asked !== timesForgotten())
		return null
	known.set(username, box.rev)
	writeCache(username, box.layout)
	return box.layout
}

// for the tests: what is known of each account's box is forgotten
export function forgetKnown() {
	known.clear()
}

/**
 * Saves that wait until the account's layout has been read from the box: a desktop drawn from
 * the cache or from nothing, after a failed read, must not replace the account's real layout.
 * @param {object} api the dashboard's $api
 * @param {string} username the signed-in account
 * @returns {{ save: Function, discardHeld: Function, markRead: Function }} save: keep this layout
 *   (held until markRead); discardHeld: forget what is held; markRead: the box has been read, send what is held
 */
export function createSaver(api, username, { onRefused, onConflict } = {}) {
	let read = false
	let held = null
	let told = false
	// a save the box refuses is told once, until one goes through again
	const send = layout => saveLayout(api, username, layout, { onConflict }).then((saved) => {
		// a conflict is told by onConflict, in its own words
		if (saved === 'conflict')
			return
		if (saved) {
			told = false
		} else if (!told) {
			told = true
			onRefused?.()
		}
	})
	return {
		save(layout) {
			if (read)
				send(layout)
			else
				held = layout
		},
		// the box answered with the account's layout: what was held was made from the cache
		discardHeld() {
			const had = held !== null
			held = null
			return had
		},
		markRead() {
			read = true
			if (held) {
				send(held)
				held = null
			}
		},
	}
}
