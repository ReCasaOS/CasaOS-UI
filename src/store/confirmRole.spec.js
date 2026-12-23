// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { confirmRole } from '@/store/confirmRole'

beforeEach(() => {
	localStorage.clear()
	sessionStorage.clear()
	localStorage.setItem('refresh_token', 'r1')
	localStorage.setItem('access_token', 'a1')
})

describe('confirming the role', () => {
	it('stores the account the box answers with', async () => {
		const store = { commit: vi.fn() }
		await confirmRole({ users: { getUserInfo: () => Promise.resolve({ data: { data: { username: 'root' } } }) } }, store)
		expect(store.commit).toHaveBeenCalledWith('SET_USER', { username: 'root' })
		expect(JSON.parse(localStorage.getItem('user')).username).toBe('root')
	})

	it('drops the answer of a session replaced meanwhile', async () => {
		const store = { commit: vi.fn() }
		const getUserInfo = () => {
			localStorage.setItem('refresh_token', 'r2')
			return Promise.resolve({ data: { data: { username: 'old' } } })
		}
		await confirmRole({ users: { getUserInfo } }, store)
		expect(store.commit).not.toHaveBeenCalled()
		expect(localStorage.getItem('user')).toBeNull()
	})
})
