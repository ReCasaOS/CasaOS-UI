// The console login of the Terminal: what is typed at the prompt.

export const LOGIN_USER_KEY = 'terminal_user'
export const LOGIN_PORT_KEY = 'terminal_port'
// whether the Terminal opens full screen; this browser's choice
export const FULLSCREEN_KEY = 'terminal_fullscreen'

export function opensFullScreen(storage = globalThis.localStorage) {
	try {
		return storage?.getItem(FULLSCREEN_KEY) === 'true'
	} catch {
		return false
	}
}

export function setOpensFullScreen(on, storage = globalThis.localStorage) {
	try {
		storage?.setItem(FULLSCREEN_KEY, on ? 'true' : 'false')
	} catch {
		// a browser that keeps nothing opens it in the window
	}
}

// "vince", or "vince:2222" for SSH on another port; the port last used
// otherwise, 22 the first time.
export function parseLogin(text, savedPort) {
	const [user, port] = String(text || '').trim().split(':')
	const n = Number.parseInt(port || savedPort || '22', 10)
	return { user: user || '', port: n > 0 && n < 65536 ? n : 22 }
}

// #262: the private key of the last key login, with its passphrase, user and port, kept for
// this dashboard tab only. A module variable: gone when the tab is reloaded or closed, forgotten
// on Logout; never in the store or the browser's storage.
let kept = null
// counts the forgettings: a login answered after one must not keep its key again
let forgotten = 0

export function keptKey() {
	return kept
}

export function keepKey(key) {
	kept = key
}

export function forgetKey() {
	kept = null
	forgotten++
}

export function keyForgettings() {
	return forgotten
}

// the most of a key file the terminal reads: the core's socket takes a 64 KiB login,
// and no private key is that big
export const KEY_FILE_MAX_BYTES = 64 << 10

// a pasted key starts with one of these lines, and ends with the other
export const startsKey = line => line.startsWith('-----BEGIN') || line.startsWith('PuTTY-User-Key-File-')
export const endsKey = line => /^-----END .*-----$/.test(line.trim()) || line.startsWith('Private-MAC: ')
