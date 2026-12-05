// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPasskey, fromBase64url, getPasskey, isBrowserError, isCancel, passkeyUnavailable, toBase64url } from './passkey.js'

const nav = { credentials: {} }
const loc = href => new URL(href)

afterEach(() => vi.unstubAllGlobals())

describe('passkeyUnavailable', () => {
	it('accepts a named https host and localhost', () => {
		vi.stubGlobal('PublicKeyCredential', () => {})
		expect(passkeyUnavailable(loc('https://nas.exemple.fr'), nav)).toBeNull()
		expect(passkeyUnavailable(loc('http://localhost:8080'), nav)).toBeNull()
	})

	it('names the reason otherwise', () => {
		vi.stubGlobal('PublicKeyCredential', () => {})
		expect(passkeyUnavailable(loc('http://192.168.1.10'), nav)).toBe('not_https')
		expect(passkeyUnavailable(loc('https://192.168.1.10'), nav)).toBe('ip_address')
		expect(passkeyUnavailable(loc('https://[::1]'), nav)).toBe('ip_address')
		expect(passkeyUnavailable(loc('http://x.localhost'), nav)).toBe('not_https')
		expect(passkeyUnavailable(loc('https://x.localhost'), nav)).toBeNull()
	})

	it('reports a browser without WebAuthn', () => {
		vi.stubGlobal('PublicKeyCredential', undefined)
		expect(passkeyUnavailable(loc('https://nas.exemple.fr'), nav)).toBe('unsupported')
	})
})

describe('base64url', () => {
	it('round-trips bytes', () => {
		const bytes = new Uint8Array([251, 255, 0, 1, 62, 63])
		expect(toBase64url(bytes)).toBe('-_8AAT4_')
		expect([...new Uint8Array(fromBase64url('-_8AAT4_'))]).toEqual([...bytes])
	})
})

describe('createPasskey', () => {
	it('hands the browser ArrayBuffers and answers in base64url', async () => {
		const create = vi.fn().mockResolvedValue({
			id: 'abc',
			rawId: new Uint8Array([1, 2]).buffer,
			type: 'public-key',
			response: { clientDataJSON: new Uint8Array([3]).buffer, attestationObject: new Uint8Array([4]).buffer },
			getClientExtensionResults: () => ({}),
		})
		vi.stubGlobal('navigator', { credentials: { create } })
		const out = await createPasskey({
			challenge: 'AQID',
			user: { id: 'BAUG', name: 'a' },
			excludeCredentials: [{ id: 'Bw', type: 'public-key' }],
		})
		const arg = create.mock.calls[0][0].publicKey
		expect(arg.challenge).toBeInstanceOf(ArrayBuffer)
		expect(arg.user.id).toBeInstanceOf(ArrayBuffer)
		expect(arg.excludeCredentials[0].id).toBeInstanceOf(ArrayBuffer)
		expect(out.rawId).toBe('AQI')
		expect(out.response.attestationObject).toBe('BA')
		expect(out.response).not.toHaveProperty('transports')
	})

	it('sends the transports the browser reports, which go with the passkey', async () => {
		const create = vi.fn().mockResolvedValue({
			id: 'abc',
			rawId: new Uint8Array([1]).buffer,
			type: 'public-key',
			response: { clientDataJSON: new Uint8Array([3]).buffer, attestationObject: new Uint8Array([4]).buffer, getTransports: () => ['internal', 'hybrid'] },
			getClientExtensionResults: () => ({ credProps: { rk: true } }),
		})
		vi.stubGlobal('navigator', { credentials: { create } })
		const out = await createPasskey({ challenge: 'AQID', user: { id: 'BAUG', name: 'a' } })
		expect(out.response.transports).toEqual(['internal', 'hybrid'])
		expect(out.clientExtensionResults).toEqual({ credProps: { rk: true } })
	})
})

describe('getPasskey', () => {
	it('answers with the signature and user handle in base64url', async () => {
		const get = vi.fn().mockResolvedValue({
			id: 'abc',
			rawId: new Uint8Array([1]).buffer,
			type: 'public-key',
			response: {
				clientDataJSON: new Uint8Array([2]).buffer,
				authenticatorData: new Uint8Array([3]).buffer,
				signature: new Uint8Array([4]).buffer,
				userHandle: null,
			},
			getClientExtensionResults: () => ({}),
		})
		vi.stubGlobal('navigator', { credentials: { get } })
		const out = await getPasskey({ challenge: 'AQID', allowCredentials: [] })
		expect(get.mock.calls[0][0].publicKey.challenge).toBeInstanceOf(ArrayBuffer)
		expect(out.response.signature).toBe('BA')
		expect(out.response.userHandle).toBeUndefined()
	})
})

describe('isCancel', () => {
	it('is true for a refusal or an abort only', () => {
		expect(isCancel({ name: 'NotAllowedError' })).toBe(true)
		expect(isCancel({ name: 'AbortError' })).toBe(true)
		expect(isCancel({ name: 'InvalidStateError' })).toBe(false)
		expect(isCancel(null)).toBe(false)
	})
})

// Chrome and Edge refuse WebAuthn on a page with a certificate error with a NotAllowedError, the
// name a closed prompt has. The clock is moved by the stubbed browser call: no real waiting.
describe('what the browser prompt ended in', () => {
	beforeEach(() => vi.useFakeTimers({ toFake: ['Date'] }))
	afterEach(() => vi.useRealTimers())

	// a browser call that fails with name and message after ms
	const after = (ms, name, message) => vi.fn(async () => {
		vi.setSystemTime(Date.now() + ms)
		throw new DOMException(message, name)
	})
	const signIn = async (get) => {
		vi.stubGlobal('navigator', { credentials: { get } })
		return getPasskey({ challenge: 'AQID' }).catch(e => e)
	}

	it('is a refusal when the browser names the certificate, however long it took', async () => {
		const err = await signIn(after(30000, 'NotAllowedError', 'WebAuthn is not supported on sites with TLS certificate errors.'))
		expect(isBrowserError(err)).toBe(true)
		expect(err.refused).toBe(true)
		expect(isCancel(err)).toBe(false)
	})

	it('is a refusal when it comes back sooner than anyone could answer', async () => {
		const err = await signIn(after(50, 'NotAllowedError', 'The operation either timed out or was not allowed.'))
		expect(err.refused).toBe(true)
		expect(isCancel(err)).toBe(false)
	})

	it('is a cancel, said nothing of, when it comes later', async () => {
		const err = await signIn(after(4000, 'NotAllowedError', 'The operation either timed out or was not allowed.'))
		expect(isCancel(err)).toBe(true)
		expect(isBrowserError(err)).toBe(false)
	})

	it('is a browser error that is no refusal otherwise, keeping the words of the browser', async () => {
		const err = await signIn(after(50, 'InvalidStateError', 'raw browser words'))
		expect(isBrowserError(err)).toBe(true)
		expect(err.refused).toBe(false)
		expect(err.message).toBe('raw browser words')
	})

	it('classifies the registration prompt the same way', async () => {
		vi.stubGlobal('navigator', { credentials: { create: after(50, 'NotAllowedError', 'x') } })
		const err = await createPasskey({ challenge: 'AQID', user: { id: 'BAUG', name: 'a' } }).catch(e => e)
		expect(err.refused).toBe(true)
	})
})
