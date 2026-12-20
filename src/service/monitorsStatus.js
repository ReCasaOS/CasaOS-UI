import { reactive } from 'vue'

// The watched addresses, shared by the home card and the link cards. Owner only: the caller checks. `ok` is false until a read
// answered, and after one failed: the list is then empty. While something follows it, it is read once a minute, every ten
// seconds while an address waits for its first read (CasaOS#320: the dots stayed grey long after the box had read them).
export const monitorsStatus = reactive({ list: [], ok: false })

const EVERY = 60000
// two one-minute timers (the home card's and the one below) drift: a read this young is this minute's
const YOUNG = EVERY - 5000
const SOON = 10000
const waiting = () => monitorsStatus.list.some(monitor => !monitor?.checked)
let followers = 0
let timer = null
let readAt = Number.NEGATIVE_INFINITY
let inFlight = null
// the latest read wins: one that started before a change must not overwrite it
let reads = 0
// forced calls of the same tick (every listener of one event) share one read
let fresh = false

async function read(mine) {
	let list = []
	let ok = false
	try {
		// loaded when the read runs: the service client brings the router and the store with it
		const { listMonitors } = await import('./monitors.js')
		list = await listMonitors()
		ok = true
	} catch {
		// an older core, or no answer
	}
	if (mine === reads) {
		monitorsStatus.list = list
		monitorsStatus.ok = ok
	}
}

// At most one read a minute whoever asks; `force` reads now (after a change).
export function refresh({ force = false } = {}) {
	if (force ? !fresh : !inFlight && Date.now() - readAt >= (waiting() ? SOON - 1000 : YOUNG)) {
		if (force) {
			fresh = true
			queueMicrotask(() => {
				fresh = false
			})
		}
		// a forced read does not count: the next tick would be skipped, two minutes apart
		if (!force)
			readAt = Date.now()
		const mine = ++reads
		inFlight = read(mine).finally(() => {
			if (mine === reads)
				inFlight = null
		})
	}

	return inFlight || Promise.resolve()
}

// One timer for all the link cards, while the page is seen: the classic dashboard has no home card to read for them.
export function follow() {
	followers++
	refresh()
	timer ??= setInterval(() => document.hidden || refresh(), SOON)
	return () => {
		if (--followers === 0) {
			clearInterval(timer)
			timer = null
		}
	}
}

// where the reads are: taken before a read made elsewhere, given back to share()
export const readMark = () => reads

// A list read elsewhere (the Settings window reads its own every ten seconds) is the one the dots show at once, unless a
// read started since its own did: that one knows of a change made meanwhile.
export function share(list, mark) {
	if (mark !== reads)
		return
	reads++
	inFlight = null
	readAt = Date.now()
	monitorsStatus.list = list
	monitorsStatus.ok = true
}

export function resetMonitorsStatus() {
	clearInterval(timer)
	timer = null
	followers = 0
	readAt = Number.NEGATIVE_INFINITY
	inFlight = null
	fresh = false
	monitorsStatus.list = []
	monitorsStatus.ok = false
}
