import { reactive } from 'vue'

// The watched addresses, shared by the home card and the link cards. Owner only: the caller checks. `ok` is false until a read
// answered, and after one failed: the list is then empty. While something follows it, it is read once a minute.
export const monitorsStatus = reactive({ list: [], ok: false })

const EVERY = 60000
// two one-minute timers (the home card's and the one below) drift: a read this young is this minute's
const YOUNG = EVERY - 5000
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
	if (force ? !fresh : !inFlight && Date.now() - readAt >= YOUNG) {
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
	timer ??= setInterval(() => document.hidden || refresh(), EVERY)
	return () => {
		if (--followers === 0) {
			clearInterval(timer)
			timer = null
		}
	}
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
