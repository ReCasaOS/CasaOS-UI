// The sign-in session (access_token, refresh_token, expires_at, user): the one place that reads,
// writes and clears it. A kept session lives in localStorage (it outlives the browser); one the
// person chose not to keep lives in sessionStorage (closing the tab or window ends it, a reload
// does not). The session is wherever the tokens are: sessionStorage first, then localStorage.
// Nothing else of this app goes through here (language, wallpaper... stay in localStorage).

const TOKENS = ['access_token', 'refresh_token', 'expires_at']
// session_gen: written at each sign-in kept on the device, so another tab can tell a sign-in from a refresh
const KEYS = [...TOKENS, 'user', 'session_gen']

function has(storage) {
	try {
		return Boolean(storage.getItem('access_token') || storage.getItem('refresh_token'))
	} catch {
		return false
	}
}

// where the session is now: the tab's own when it holds one, else the device's
function home() {
	return has(globalThis.sessionStorage) ? globalThis.sessionStorage : globalThis.localStorage
}

function forget(storage, keys) {
	try {
		keys.forEach(key => storage.removeItem(key))
	} catch {}
}

// Which session this page is in: it moves on at a sign-in and at a sign-out (here, or in another tab
// of the device), never at a refresh. A request keeps the mark it began under, and its answer is the
// session's only if the mark is still the same (a refresh in between moves the tokens, not the session).
let mark = 0
export const sessionMark = () => mark
export const sameSession = from => from === mark
try {
	globalThis.addEventListener?.('storage', (event) => {
		// A tab with a session of its own is not concerned by the device's. For the device's: another tab
		// signed out (its tokens went) or signed in (a new generation; a refresh rewrites the tokens only).
		if (event.storageArea !== globalThis.localStorage || has(globalThis.sessionStorage))
			return
		if (event.key === 'session_gen' || (['access_token', 'refresh_token'].includes(event.key) && event.newValue === null))
			mark++
	})
} catch {}

export const getAccessToken = () => home().getItem('access_token')
export const getRefreshToken = () => home().getItem('refresh_token')

// the account stored at sign-in; null when there is none or it is unreadable
export function getUser() {
	try {
		return JSON.parse(home().getItem('user'))
	} catch {
		return null
	}
}

// A new sign-in. `keep` false puts it in this tab only, and a session kept before on this device is
// ended, so the one that is read is the one just made.
export function startSession(token, user, keep = true) {
	mark++
	const [to, other] = keep ? [globalThis.localStorage, globalThis.sessionStorage] : [globalThis.sessionStorage, globalThis.localStorage]
	forget(other, KEYS)
	if (keep)
		to.setItem('session_gen', `${Date.now()}-${Math.random()}`)
	TOKENS.forEach(key => to.setItem(key, token[key]))
	to.setItem('user', JSON.stringify(user))
}

// A late answer of a session that has ended (a logout in between) writes nothing: it would bring
// back, on the device, a session the person chose not to keep.
const signedIn = () => Boolean(getAccessToken() || getRefreshToken())

// A refresh: the new tokens go where the session already is.
export function saveTokens(token) {
	if (!signedIn())
		return
	const storage = home()
	TOKENS.forEach(key => storage.setItem(key, token[key]))
}

export function saveUser(user) {
	if (!signedIn())
		return
	home().setItem('user', JSON.stringify(user))
}

// the tokens only: the account stays, the login page offers its name again
export function clearTokens() {
	mark++
	forget(globalThis.sessionStorage, TOKENS)
	forget(globalThis.localStorage, TOKENS)
}

// the tab's own session only: the device's belongs to the other tabs too
export function clearTabSession() {
	mark++
	forget(globalThis.sessionStorage, KEYS)
}

export function clearSession() {
	mark++
	forget(globalThis.sessionStorage, KEYS)
	forget(globalThis.localStorage, KEYS)
}
