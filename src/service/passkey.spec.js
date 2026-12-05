// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createPasskey, fromBase64url, getPasskey, isCancel, passkeyUnavailable, toBase64url } from './passkey.js'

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
