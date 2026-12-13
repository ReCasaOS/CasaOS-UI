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
