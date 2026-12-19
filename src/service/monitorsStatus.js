import { reactive } from 'vue'

// The watched addresses, shared by the home card and the link cards. Owner only: the caller checks. `ok` is false until a read
// answered, and after one failed: the list is then empty. The home card's slow refresh is the one that keeps it up to date.
export const monitorsStatus = reactive({ list: [], ok: false })

const EVERY = 60000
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

// At most one read a minute whoever asks; `force` reads now (after a change, or from the home card's own refresh).
export function refresh({ force = false } = {}) {
	if (force ? !fresh : !inFlight && Date.now() - readAt >= EVERY) {
		if (force) {
			fresh = true
			queueMicrotask(() => {
				fresh = false
			})
		}
		readAt = Date.now()
		const mine = ++reads
		inFlight = read(mine).finally(() => {
			if (mine === reads)
				inFlight = null
		})
	}

	return inFlight || Promise.resolve()
}

export function resetMonitorsStatus() {
	readAt = Number.NEGATIVE_INFINITY
	inFlight = null
	fresh = false
	monitorsStatus.list = []
	monitorsStatus.ok = false
}
