// Loading and saving an account's desktop layout: the box keeps it (the account's `desktop`
// key), the browser keeps a copy only to paint the desktop before the box answers.
import { getAccessToken } from '@/service/session'
import { onForget, timesForgotten } from '../forget'
import { signedInAs } from '../signedIn'
import { emptyLayout, LAYOUT_VERSION, MAX_LAYOUT_CHARS, migrateLayout } from './schema'

const STORAGE_KEY = 'desktop'
const SAVE_DELAY = 500
// What the box was last known to keep, per account: the stamp of its layout (its count and a
// random nonce, "rev:nonce"), null when it kept none, NEWER when it keeps a layout of a newer
// desktop. Set by a read of the box, moved on by each save the box took. An account never read
// has no entry, and its saves are not checked (createSaver holds every save until the box was read).
const known = new Map()
// a layout this desktop cannot read, saved by a newer one: never saved over
const NEWER = 'newer'
const stampOf = layout => (layout ? `${layout.rev}:${layout.nonce || ''}` : null)
const newNonce = () => Math.random().toString(36).slice(2, 12)
// whether two copies are one and the same save of the box
export const sameSave = (a, b) => Boolean(a?.nonce) && stampOf(a) === stampOf(b)
// the looks at the box under way per account: only the one asked last may be kept
const looks = new Map()

/**
 * What the box keeps for the account, read for a save or a look: its layout's stamp and the layout.
 * @param {object} api the dashboard's $api
 * @returns {Promise<{ stamp: string|null, rev: number, layout: object|null }|null>} null when the box
 *   did not answer; stamp null when it keeps nothing, NEWER for a newer desktop's layout
 */
async function readBox(api) {
	try {
		const res = await api.users.getCustomStorage(STORAGE_KEY)
		if (res?.data?.success !== 200)
			return null
		if (res.data.data === '' || res.data.data == null)
			return { stamp: null, rev: 0, layout: null }
		// a newer desktop's layout is not ours to read, nor to save over
		if (versionOf(res.data.data) > LAYOUT_VERSION)
			return { stamp: NEWER, rev: 0, layout: null }
		const layout = migrateLayout(res.data.data)
		return { stamp: stampOf(layout), rev: layout.rev, layout }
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
		if (res?.data?.success === 200 && signedInAs(username)) {
			if (res.data.data === '' || res.data.data == null) {
				known.set(username, null)
				return { layout: emptyLayout(), source: 'server-empty' }
			}
			// a layout saved by a newer desktop is not this one's to read, nor to save over
			if (versionOf(res.data.data) > LAYOUT_VERSION) {
				known.set(username, NEWER)
				return { layout: emptyLayout(), source: 'newer' }
			}
			const layout = migrateLayout(res.data.data)
			known.set(username, stampOf(layout))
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
	// not parsed at all when too long to be read: not ours to read, nor to save over
	if (typeof raw === 'string' && raw.length > MAX_LAYOUT_CHARS)
		return Number.POSITIVE_INFINITY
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
// counted up by each flushLayout: a save already on its way, but not yet written, stands down
// rather than write an older layout over the one the flush sent
const flushes = new Map()
// what the last flush sent and what was known before it: a save answered after it that carries the
// same stamp is the same write, and the box keeps it, unless something newer was learnt meanwhile
const flushedStamps = new Map()
// the save on its way to the box, per account: the next one waits for it, so the box never keeps
// an older layout because its answer came last
const sending = new Map()
// and what it carries, until the box answered: a page left meanwhile sends it again
const unanswered = new Map()
// counted up by each conflict: a save that left its half second before it was made on the layout
// the box no longer keeps, and stands down
const conflicts = new Map()

// A sign-out forgets what is known of the box and every save still waiting: none of them may
// reach the box under the next account's token.
onForget(() => {
	for (const entry of pending.values()) {
		clearTimeout(entry.timer)
		entry.resolve(false)
	}
	pending.clear()
	unanswered.clear()
	known.clear()
	flushes.clear()
	flushedStamps.clear()
	conflicts.clear()
})

function dropPending(username, result) {
	const entry = pending.get(username)
	if (!entry)
		return
	clearTimeout(entry.timer)
	pending.delete(username)
	entry.resolve(result)
}

function tellConflict(onConflict, layout) {
	try {
		onConflict?.(layout)
	} catch {
		// the desktop's own trouble: the saves after this one go on
	}
}

// the answer to a save the last flush sent again: still ours to keep when the account is still
// signed in and nothing newer was learnt of the box since
function replayed(username, kept) {
	const sent = flushedStamps.get(username)
	return sent?.stamp === stampOf(kept) && signedInAs(username)
		&& [sent.before, sent.stamp].includes(known.get(username))
}

// One save, sent now. The box is asked first what it keeps: when that is not what this desktop
// last knew (another tab or device saved meanwhile, or a newer desktop), nothing is sent and the
// newer layout is given to onConflict instead (null when it is not ours to read).
// The check is a read then a write, from the browser: two devices that read the same layout in
// the same instant can both write. The nonce in each save lets the next read tell them apart.
async function sendNow(api, username, layout, { onConflict, onWrite } = {}) {
	const asked = timesForgotten()
	const flushed = flushes.get(username)
	if (known.get(username) === NEWER) {
		tellConflict(onConflict, null)
		return 'conflict'
	}
	let rev = 1
	if (known.has(username)) {
		const box = await readBox(api)
		if (!box || asked !== timesForgotten() || !signedInAs(username))
			return false
		// the page was left while the box was asked: a newer change went out with it
		if (flushed !== flushes.get(username))
			return 'superseded'
		// a box that keeps nothing (any more) has nothing to save over
		if (box.stamp !== null && box.stamp !== known.get(username)) {
			known.set(username, box.stamp)
			conflicts.set(username, (conflicts.get(username) || 0) + 1)
			// a change still waiting was made on the layout the box no longer keeps: it goes with this one
			dropPending(username, 'conflict')
			if (box.layout)
				writeCache(username, box.layout)
			tellConflict(onConflict, box.layout)
			return 'conflict'
		}
		rev = box.rev + 1
	}
	try {
		const kept = { ...layout, rev, nonce: newNonce() }
		// signed out while the box was asked: the token is the next account's now
		if (asked !== timesForgotten())
			return false
		// the page was left meanwhile and a newer change went out with it
		if (flushed !== flushes.get(username))
			return 'superseded'
		if (!signedInAs(username))
			return false
		onWrite?.(kept)
		const res = await api.users.setCustomStorage(STORAGE_KEY, kept)
		if (res?.data?.success !== 200)
			return false
		// the page was left meanwhile with something newer: its own answer says what the box keeps
		if (asked !== timesForgotten() || (flushed !== flushes.get(username) && !replayed(username, kept)))
			return true
		if (known.has(username))
			known.set(username, stampOf(kept))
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
 * @returns {Promise<boolean|'conflict'|'superseded'>} settles when that save (or the one that replaced it) is
 *   done; 'superseded' when the page was left meanwhile and flushLayout sent a newer change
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
	// only tidyings the desktop made itself (an app gone or come) while this one waited: a conflict
	// is then no change of the person's lost, and leaving the page need not send it
	entry.auto = Boolean(options.auto) && (previous ? previous.auto : true)
	entry.run = async () => {
		clearTimeout(entry.timer)
		pending.delete(username)
		const before = sending.get(username)
		const asked = timesForgotten()
		const conflicted = conflicts.get(username)
		const carried = { layout, auto: entry.auto }
		const flushed = flushes.get(username)
		const mine = (async () => {
			await before
			// the page was left while this one waited its turn: it went out with it
			if (flushed !== flushes.get(username))
				return 'superseded'
			// signed out while the save before this one was on its way: this one is dropped too
			if (asked !== timesForgotten())
				return false
			// the save before this one found the box changed: this change was made on the old layout
			if (conflicted !== conflicts.get(username))
				return 'conflict'
			const quiet = entry.auto
			return sendNow(api, username, layout, { onConflict: newer => options.onConflict?.(newer, { quiet }), onWrite: (kept) => {
				carried.kept = kept
			} })
		})()
		sending.set(username, mine)
		unanswered.set(username, carried)
		let saved = false
		try {
			saved = await mine
		} finally {
			if (sending.get(username) === mine) {
				sending.delete(username)
				unanswered.delete(username)
			}
			entry.resolve(saved)
		}
	}
	entry.timer = setTimeout(entry.run, SAVE_DELAY)
	pending.set(username, entry)
	return entry.done
}

/**
 * The page is being left (closed, reloaded, sent to the background): a change still waiting its
 * half second, or whose save the box has not answered, is sent at once, in a request the browser finishes after the page is gone. There is
 * no time to ask the box first, so what is known of it does not move: the next read of the box,
 * here or on another device, sees a stamp it does not know and shows that layout rather than
 * saving over it. A box known to keep a newer desktop's layout is not written at all.
 * @param {string} username the signed-in account
 * @param {(url: string, init: object) => Promise<unknown>} [send] the browser's fetch (tests)
 * @returns {boolean} whether something was sent
 */
export function flushLayout(username, send = globalThis.fetch?.bind(globalThis)) {
	const entry = pending.get(username)
	const carried = entry ? null : unanswered.get(username)
	const layout = entry?.layout ?? carried?.layout
	// a tidying the desktop made itself is made again at the next opening: sent unchecked, it could
	// cover a desktop saved on another device meanwhile
	if (!layout || !send || known.get(username) === NEWER || (entry ?? carried).auto)
		return false
	let token = ''
	try {
		token = getAccessToken() || ''
	} catch {}
	const rev = Number.parseInt(known.get(username), 10) + 1 || 1
	// a write already asked for goes again as it was: the box keeps one stamp, whichever lands last
	const kept = carried?.kept ?? { ...layout, rev, nonce: newNonce() }
	const body = JSON.stringify(kept)
	const asked = timesForgotten()
	const before = known.get(username)
	if (!token || !signedInAs(username))
		return false
	// a request kept alive past the page carries 64 KB at most, counted in bytes: a larger desktop is
	// sent without that promise, which a browser still finishes more often than not
	const keepalive = new Blob([body]).size <= 60000
	clearTimeout(entry?.timer)
	pending.delete(username)
	unanswered.delete(username)
	flushes.set(username, (flushes.get(username) || 0) + 1)
	flushedStamps.set(username, { stamp: stampOf(kept), before })
	// fetch settles on any answer: only a 2xx is a save
	Promise.resolve(send(`/v1/users/current/custom/${STORAGE_KEY}`, { method: 'POST', keepalive, headers: { 'Authorization': token, 'Content-Type': 'application/json' }, body }))
		.then((res) => {
			// kept: a page the browser restores knows this save as its own, not another device's.
			// Only a 2xx counts, and only if nothing else was learnt of the box meanwhile
			// nor for an account another tab has signed out meanwhile
			if (res?.ok && asked === timesForgotten() && signedInAs(username) && known.has(username) && known.get(username) === before) {
				known.set(username, stampOf(kept))
				writeCache(username, kept)
			}
			entry?.resolve(Boolean(res?.ok))
		}, () => entry?.resolve(false))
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
	const look = (looks.get(username) || 0) + 1
	looks.set(username, look)
	// a save this page finished meanwhile moves what it knows: this look may predate it
	const before = known.get(username)
	const box = await readBox(api)
	// a later look answered first: this older answer is not kept
	if (look !== looks.get(username) || known.get(username) !== before)
		return null
	if (!box || !box.layout || box.stamp === known.get(username) || pending.has(username) || sending.has(username) || asked !== timesForgotten() || !signedInAs(username))
		return null
	known.set(username, box.stamp)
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
	let heldAuto = true
	let told = false
	// a save the box refuses is told once, until one goes through again
	const send = (layout, auto) => {
		const asked = timesForgotten()
		return saveLayout(api, username, layout, { onConflict, auto }).then((saved) => {
			// a conflict is told by onConflict, in its own words; a save dropped at sign-out was not
			// refused, and there is nobody left to tell
			if (saved === 'conflict' || saved === 'superseded' || asked !== timesForgotten())
				return
			if (saved) {
				told = false
			} else if (!told) {
				told = true
				onRefused?.()
			}
		})
	}
	return {
		// auto: a tidying the desktop made itself (an app gone, one come)
		save(layout, { auto = false } = {}) {
			if (read) {
				send(layout, auto)
			} else {
				heldAuto = (held === null || heldAuto) && auto
				held = layout
			}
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
				send(held, heldAuto)
				held = null
			}
		},
	}
}
