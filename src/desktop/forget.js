// What the desktop keeps in the browser for an account (its layout, its app list, its notices) is
// forgotten when it signs out: the next person on this browser does not find it. The device's look
// (bigger text, contrast, light mode) is the device's, and stays.
const PER_ACCOUNT = ['recasaos.desktop.layout.', 'recasaos.desktop.apps.', 'recasaos.desktop.notices.']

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
