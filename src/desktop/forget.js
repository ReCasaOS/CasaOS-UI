import { setDesk } from '@/mixins/app/themePreference'

// What the desktop keeps in the browser for an account (its layout, its app list, its notices) is
// forgotten when it signs out: the next person on this browser does not find it. The device's look
// (bigger text, contrast, light mode) is the device's, and stays.
const SCENE = 'recasaos.desktop.scene.'
export const desktopSceneKey = username => `${SCENE}${username}`
const PER_ACCOUNT = [SCENE, 'recasaos.desktop.layout.', 'recasaos.desktop.apps.', 'recasaos.desktop.notices.', 'recasaos.desktop.noFrame']
// what else forgets with it (the layout's saves waiting to be sent): registered by those modules
const listeners = new Set()

/**
 * @param {() => void} fn called at each sign-out, before anything else is forgotten
 */
export function onForget(fn) {
	listeners.add(fn)
}

let forgotten = 0

/**
 * @returns {number} how often the desktop was forgotten: a request that began before a sign-out
 *   compares it when answered, and writes nothing back for the account that left
 */
export function timesForgotten() {
	return forgotten
}

export function forgetDesktop() {
	forgotten += 1
	// the sign-in page is nobody's desktop
	setDesk(null)
	for (const fn of listeners) {
		try {
			fn()
		} catch {
			// one module's trouble does not stop the rest being forgotten
		}
	}
	try {
		const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i))
		for (const key of keys) {
			if (key && PER_ACCOUNT.some(prefix => key.startsWith(prefix)))
				localStorage.removeItem(key)
		}
		// the start app opens again at the next sign-in in this tab
		const started = Array.from({ length: sessionStorage.length }, (_, i) => sessionStorage.key(i))
		for (const key of started) {
			if (key?.startsWith('recasaos.desktop.started.'))
				sessionStorage.removeItem(key)
		}
	} catch {
		// a blocked storage kept nothing
	}
}
