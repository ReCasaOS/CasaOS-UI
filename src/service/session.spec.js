// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import { clearSession, clearTabSession, clearTokens, getAccessToken, getRefreshToken, getUser, sameSession, saveTokens, saveUser, sessionMark, startSession } from '@/service/session'

const token = { access_token: 'a', refresh_token: 'r', expires_at: 1 }
const user = { username: 'root' }

beforeEach(() => {
	localStorage.clear()
	sessionStorage.clear()
})

describe('the sign-in session', () => {
	it('is kept on the device by default', () => {
		startSession(token, user)
		expect(localStorage.getItem('access_token')).toBe('a')
		expect(localStorage.getItem('refresh_token')).toBe('r')
		expect(localStorage.getItem('expires_at')).toBe('1')
		expect(sessionStorage.length).toBe(0)
		expect(getAccessToken()).toBe('a')
		expect(getUser()).toEqual(user)
	})

	it('stays in the tab when it is not kept, and ends the one kept before', () => {
		startSession({ ...token, access_token: 'old' }, { username: 'old' })
		startSession(token, user, false)
		expect(localStorage.length).toBe(0)
		expect(sessionStorage.getItem('access_token')).toBe('a')
		expect(getRefreshToken()).toBe('r')
		expect(getUser()).toEqual(user)
	})

	it('reads the tab first, then the device', () => {
		localStorage.setItem('access_token', 'device')
		expect(getAccessToken()).toBe('device')
		sessionStorage.setItem('access_token', 'tab')
		expect(getAccessToken()).toBe('tab')
	})

	it('writes a refresh and the user where the session is', () => {
		startSession(token, user, false)
		saveTokens({ access_token: 'a2', refresh_token: 'r2', expires_at: 2 })
		saveUser({ username: 'root', totp_enabled: true })
		expect(localStorage.length).toBe(0)
		expect(sessionStorage.getItem('access_token')).toBe('a2')
		expect(JSON.parse(sessionStorage.getItem('user')).totp_enabled).toBe(true)

		sessionStorage.clear()
		startSession(token, user, true)
		saveTokens({ access_token: 'a3', refresh_token: 'r3', expires_at: 3 })
		expect(localStorage.getItem('access_token')).toBe('a3')
		expect(sessionStorage.length).toBe(0)
	})

	it('tells a refresh from a change of session', () => {
		startSession(token, user)
		const from = sessionMark()
		saveTokens({ access_token: 'a2', refresh_token: 'r2', expires_at: 2 })
		expect(sameSession(from)).toBe(true)
		clearSession()
		expect(sameSession(from)).toBe(false)
		const again = sessionMark()
		startSession(token, user)
		expect(sameSession(again)).toBe(false)
	})

	it('moves on when another tab signs out', () => {
		const from = sessionMark()
		window.dispatchEvent(Object.assign(new Event('storage'), { storageArea: localStorage, key: 'refresh_token', newValue: null }))
		expect(sameSession(from)).toBe(false)
	})

	const otherTab = (key, newValue) => window.dispatchEvent(Object.assign(new Event('storage'), { storageArea: localStorage, key, newValue }))

	it('does not move for another tab\'s sign-out when this tab\'s session is its own', () => {
		sessionStorage.setItem('access_token', 'tab')
		const from = sessionMark()
		otherTab('refresh_token', null)
		expect(sameSession(from)).toBe(true)
	})

	it('moves when another tab signs in and overwrites the device\'s tokens, not when it only refreshes them', () => {
		startSession(token, user)
		const from = sessionMark()
		otherTab('refresh_token', 'r-refreshed')
		otherTab('access_token', 'a-refreshed')
		expect(sameSession(from)).toBe(true)
		otherTab('session_gen', 'x1')
		expect(sameSession(from)).toBe(false)
	})

	it('writes a new generation at each sign-in kept on the device, and none for a tab\'s own', () => {
		startSession(token, user)
		const first = localStorage.getItem('session_gen')
		startSession(token, user)
		expect(localStorage.getItem('session_gen')).not.toBe(first)
		localStorage.clear()
		startSession(token, user, false)
		expect(localStorage.getItem('session_gen')).toBeNull()
	})

	it('takes no late answer of a session that has ended', () => {
		startSession(token, user, false)
		clearSession()
		saveTokens({ access_token: 'late', refresh_token: 'late', expires_at: 9 })
		saveUser({ username: 'late' })
		expect(localStorage.length + sessionStorage.length).toBe(0)
	})

	it('clears the tab alone, and leaves the device to the other tabs', () => {
		startSession(token, user, true)
		sessionStorage.setItem('access_token', 'tab')
		clearTabSession()
		expect(sessionStorage.length).toBe(0)
		expect(localStorage.getItem('access_token')).toBe('a')
	})

	it('is cleared from both storages', () => {
		localStorage.setItem('access_token', 'a')
		localStorage.setItem('user', '{}')
		sessionStorage.setItem('access_token', 'b')
		sessionStorage.setItem('refresh_token', 'c')
		sessionStorage.setItem('user', '{}')
		clearTokens()
		expect(getAccessToken()).toBeNull()
		expect(localStorage.getItem('user')).toBe('{}')
		clearSession()
		expect(localStorage.length + sessionStorage.length).toBe(0)
	})

	it('takes an unreadable user for none', () => {
		localStorage.setItem('user', '{nope')
		expect(getUser()).toBeNull()
	})
})
