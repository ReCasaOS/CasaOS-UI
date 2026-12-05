// Browser side of a passkey: WebAuthn wants ArrayBuffers, the box speaks base64url.

export function toBase64url(buf) {
	return btoa(String.fromCharCode(...new Uint8Array(buf)))
		.replace(/\+/g, '-')
		.replace(/\//g, '_')
		.replace(/=+$/, '')
}

export function fromBase64url(s) {
	const b64 = s.replace(/-/g, '+').replace(/_/g, '/')
	return Uint8Array.from(atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4)), c => c.charCodeAt(0)).buffer
}

// null when usable, else 'not_https' | 'ip_address' | 'unsupported'
export function passkeyUnavailable(loc = window.location, nav = window.navigator) {
	const host = loc.hostname
	const local = host === 'localhost'
	if (loc.protocol !== 'https:' && !local)
		return 'not_https'
	// WebAuthn refuses an IP address as the relying party id
	if (host.includes(':') || /^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host))
		return 'ip_address'
	if (!nav.credentials || typeof globalThis.PublicKeyCredential === 'undefined')
		return 'unsupported'
	return null
}

const withIds = list => list?.map(c => ({ ...c, id: fromBase64url(c.id) }))

// the answer common to both ceremonies, ready to send
function credentialJSON(cred, fields) {
	return {
		id: cred.id,
		rawId: toBase64url(cred.rawId),
		type: cred.type,
		authenticatorAttachment: cred.authenticatorAttachment,
		clientExtensionResults: cred.getClientExtensionResults?.() ?? {},
		response: Object.fromEntries(
			fields.filter(f => cred.response[f]).map(f => [f, toBase64url(cred.response[f])]),
		),
	}
}

// the person closed the prompt or it timed out: not an error to show
export const isCancel = e => e?.name === 'NotAllowedError' || e?.name === 'AbortError'

// a failure of the browser's prompt that is not a cancel; message keeps the browser's words
export const isBrowserError = e => e?.name === 'PasskeyBrowserError'

// Chrome and Edge refuse WebAuthn on a page with a certificate error (the box's own self-signed
// https) with a NotAllowedError, the name a closed prompt has. One that names the certificate,
// or that comes back sooner than a person could answer a prompt, is the browser refusing:
// it is thrown as a browser error with refused set.
const SOONER_THAN_A_PERSON = 1000

async function ask(call) {
	const started = Date.now()
	try {
		return await call()
	} catch (err) {
		const refused = err?.name === 'NotAllowedError'
			&& (/certificate|tls/i.test(err.message) || Date.now() - started < SOONER_THAN_A_PERSON)
		if (isCancel(err) && !refused)
			throw err
		throw Object.assign(new Error(err?.message, { cause: err }), { name: 'PasskeyBrowserError', refused })
	}
}

export async function createPasskey(options) {
	const publicKey = {
		...options,
		challenge: fromBase64url(options.challenge),
		user: { ...options.user, id: fromBase64url(options.user.id) },
		excludeCredentials: withIds(options.excludeCredentials),
	}
	const cred = await ask(() => navigator.credentials.create({ publicKey }))
	const json = credentialJSON(cred, ['clientDataJSON', 'attestationObject'])
	// how the authenticator is reached (internal, usb, hybrid...): the box keeps them with the passkey
	const transports = cred.response.getTransports?.()
	if (transports)
		json.response.transports = transports
	return json
}

export async function getPasskey(options) {
	const publicKey = {
		...options,
		challenge: fromBase64url(options.challenge),
		allowCredentials: withIds(options.allowCredentials),
	}
	const cred = await ask(() => navigator.credentials.get({ publicKey }))
	return credentialJSON(cred, ['clientDataJSON', 'authenticatorData', 'signature', 'userHandle'])
}
