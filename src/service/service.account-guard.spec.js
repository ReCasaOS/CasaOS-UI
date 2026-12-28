// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'

// A call that left with one account's tokens must not be refreshed and replayed for the
// account that signed in meanwhile: the 401 handler compares the stored session against
// the one the request was sent with (__sentAccessToken/__sentRefreshToken).
const { replace } = vi.hoisted(() => ({ replace: vi.fn() }))
vi.mock('@/router', () => ({ default: { replace } }))
vi.mock('@/store', () => ({ default: { commit() {} } }))

const answer = (config, data) => Promise.resolve({ data, status: 200, statusText: 'OK', headers: {}, config })
const fine = config => answer(config, 'ok')
const refused = config => Promise.reject(Object.assign(new Error('401'), { config, response: { status: 401, data: '{}', config } }))
const newToken = config => answer(config, { success: 200, data: { access_token: 'new', refresh_token: 'r1', expires_at: 1 } })

let instance
let adapter

function outcome(call) {
	return Promise.race([
		call.then(() => 'answered', () => 'failed'),
		new Promise(resolve => setTimeout(resolve, 2000, 'left waiting')),
	])
}

const urls = () => adapter.mock.calls.map(c => c[0].url)

beforeEach(async () => {
	vi.resetModules()
	replace.mockClear()
	localStorage.setItem('access_token', 'a1')
	localStorage.setItem('refresh_token', 'r1')
	instance = (await import('./service.js')).instance
	adapter = vi.fn(fine)
	instance.defaults.adapter = adapter
})

describe('an account change between send and 401', () => {
	it('fails the call instead of refreshing and replaying it for the next account', async () => {
		adapter.mockImplementationOnce((config) => {
			// another tab signs in as a different account while this call is on its way
			localStorage.setItem('access_token', 'a2')
			localStorage.setItem('refresh_token', 'r2')
			return refused(config)
		})

		expect(await outcome(instance.post('/v1/users/current/custom/files_last_directory', '/media/Pool'))).toBe('failed')
		// no refresh for the next account's tokens, and no replay of this call's body
		expect(urls()).toEqual(['/v1/users/current/custom/files_last_directory'])
		expect(replace).not.toHaveBeenCalled()
		expect(localStorage.getItem('access_token')).toBe('a2')
	})

	it('still refreshes and replays while the session is the one that sent the call', async () => {
		adapter.mockImplementationOnce(refused).mockImplementationOnce(newToken).mockImplementationOnce(fine)

		expect(await outcome(instance.get('/v1/sys/hardware'))).toBe('answered')
		expect(urls()).toEqual(['/v1/sys/hardware', '/v1/users/refresh', '/v1/sys/hardware'])
	})
})
