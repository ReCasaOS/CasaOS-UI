// The apps found to refuse a frame (a window on the desktop), kept on this device for a month, so
// that their icons can say "opens in a new tab" before the click and the click goes straight to a
// tab. Choosing "in a window" for an app forgets what was found, and the window asks again.
import { reactive } from 'vue'
import { onForget } from '../forget'

const KEY = 'recasaos.desktop.noFrame'
const KEEP = 30 * 86400000

const known = reactive(read())

function read() {
	try {
		const saved = JSON.parse(localStorage.getItem(KEY) || '{}')
		const fresh = {}
		for (const [url, at] of Object.entries(saved && typeof saved === 'object' ? saved : {}).slice(0, 500)) {
			if (typeof at === 'number' && Date.now() - at < KEEP)
				fresh[url] = at
		}
		return fresh
	} catch {
		return {}
	}
}

function write() {
	try {
		localStorage.setItem(KEY, JSON.stringify(known))
	} catch {
		// a private window: remembered until the page reloads
	}
}

// a page left open past a month counts the month too
export function refusesFrame(url) {
	const at = url && known[url]
	return Boolean(at && Date.now() - at < KEEP)
}

export function rememberRefusal(url) {
	known[url] = Date.now()
	write()
}

export function forgetRefusal(url) {
	if (url && known[url]) {
		delete known[url]
		write()
	}
}

// for tests
export function forgetRefusals() {
	for (const url of Object.keys(known))
		delete known[url]
	write()
}

// what was found is the account's: forgotten at sign-out with the rest of the desktop (forget.js)
onForget(forgetRefusals)
