// The box answers for the account the browser is signed in as now: a sign-in as someone else in
// another tab changes it under this page. Nothing is read into, nor written from, another account.
// No stored user (a sign-in stores its token before its user) matches no one.
export function signedInAs(username) {
	try {
		const user = JSON.parse(localStorage.getItem('user') || 'null')
		return Boolean(username) && user?.username === username
	} catch {
		return false
	}
}

// The token the next request will carry (for keepUser).
export function currentToken() {
	try {
		return localStorage.getItem('access_token') || ''
	} catch {
		return ''
	}
}

// Stores the account a /current answer named, as the one this browser is signed in as: only if the
// token it was asked with is still the browser's. A late answer for the account another tab has
// since left does not bring it back over the new sign-in.
export function keepUser(user, askedWith) {
	if (!user?.username || currentToken() !== askedWith)
		return false
	try {
		localStorage.setItem('user', JSON.stringify(user))
		return true
	} catch {
		return false
	}
}
