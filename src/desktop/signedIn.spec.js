// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import { currentToken, keepUser, signedInAs } from './signedIn'

beforeEach(() => localStorage.clear())

describe('the account this browser is signed in as', () => {
	it('is the stored user, and no one while none is stored', () => {
		expect(signedInAs('anna')).toBe(false)
		localStorage.setItem('user', JSON.stringify({ username: 'anna' }))
		expect(signedInAs('anna')).toBe(true)
		expect(signedInAs('bob')).toBe(false)
		expect(signedInAs('')).toBe(false)
		localStorage.setItem('user', '{')
		expect(signedInAs('anna')).toBe(false)
	})

	it('takes the account a /current answer names, a renamed one included', () => {
		localStorage.setItem('access_token', 't1')
		localStorage.setItem('user', JSON.stringify({ username: 'anna' }))
		const askedWith = currentToken()
		expect(keepUser({ username: 'anna2' }, askedWith)).toBe(true)
		expect(signedInAs('anna2')).toBe(true)
	})

	it('does not bring back an account another tab has signed out of meanwhile', () => {
		localStorage.setItem('access_token', 't1')
		const askedWith = currentToken()
		// another tab signs in as bob before the answer for anna comes
		localStorage.setItem('access_token', 't2')
		localStorage.setItem('user', JSON.stringify({ username: 'bob' }))
		expect(keepUser({ username: 'anna' }, askedWith)).toBe(false)
		expect(signedInAs('bob')).toBe(true)
	})
})
