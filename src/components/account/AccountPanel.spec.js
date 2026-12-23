// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AccountPanel from '@/components/account/AccountPanel.vue'
import { clearSession, saveTokens, sessionMark, startSession } from '@/service/session'

vi.mock('@/assets/lang', () => ({ default: { en_us: {} } }))

// The method on its own: the panel around it (the cropper, the form) has no part in it.
function panel(changePassword) {
	const commits = []
	const ctx = {
		$api: { users: { changePassword } },
		$store: { commit: (name, value) => commits.push([name, value]) },
		goto: vi.fn(),
		oriPassword: 'old one',
		password: 'new one',
		confirmation: 'new one',
		isLoading: false,
		notificationShow: false,
		message: '',
		keepSession: AccountPanel.methods.keepSession,
	}
	return { ctx, commits, save: () => AccountPanel.methods.savePassword.call(ctx) }
}

// A password change ends every session of the account, the one that made it too: the user
// service answers with the tokens that session goes on with.
describe('changing the password', () => {
	beforeEach(() => {
		localStorage.setItem('access_token', 'a1')
		localStorage.setItem('refresh_token', 'r1')
		localStorage.setItem('expires_at', '1')
	})

	it('keeps the tokens the change answers with, where the requests and the message bus read them', async () => {
		const token = { access_token: 'a2', refresh_token: 'r2', expires_at: 2 }
		const { ctx, commits, save } = panel(vi.fn(() => Promise.resolve({ data: { success: 200, data: { token, user: { id: 1 } } } })))

		await save()

		expect(localStorage.getItem('access_token')).toBe('a2')
		expect(localStorage.getItem('refresh_token')).toBe('r2')
		expect(localStorage.getItem('expires_at')).toBe('2')
		expect(commits).toEqual([['SET_ACCESS_TOKEN', 'a2'], ['SET_REFRESH_TOKEN', 'r2']])
		expect(ctx.goto).toHaveBeenCalledWith(1)
		expect(ctx.password).toBe('')
	})

	it('keeps the tokens when the call was refreshed by the interceptor on its way (same session)', async () => {
		const token = { access_token: 'a2', refresh_token: 'r2', expires_at: 2 }
		const change = vi.fn(() => {
			// a 401, a refresh by service.js, the replay: the stored pair moved on, the session did not
			saveTokens({ access_token: 'ar', refresh_token: 'rr', expires_at: 9 })
			return Promise.resolve({ data: { success: 200, data: { token } } })
		})
		const { save } = panel(change)

		await save()

		expect(localStorage.getItem('refresh_token')).toBe('r2')
		expect(localStorage.getItem('access_token')).toBe('a2')
	})

	it('drops the answer when the session it was asked under ended meanwhile, a new sign-in included', async () => {
		const token = { access_token: 'a2', refresh_token: 'r2', expires_at: 2 }
		const change = vi.fn(() => {
			// logout, then another sign-in, while the change is on its way
			clearSession()
			startSession({ access_token: 'b1', refresh_token: 'rb', expires_at: 1 }, { username: 'b' })
			return Promise.resolve({ data: { success: 200, data: { token } } })
		})
		const { commits, save } = panel(change)

		await save()

		expect(localStorage.getItem('refresh_token')).toBe('rb')
		expect(localStorage.getItem('access_token')).toBe('b1')
		expect(commits).toEqual([])
	})

	it('drops the tokens a child panel hands on once this panel is gone', () => {
		const { ctx, commits } = panel(vi.fn())
		ctx.gone = true
		ctx.keepSession({ access_token: 'a2', refresh_token: 'r2', expires_at: 2 })
		expect(localStorage.getItem('refresh_token')).toBe('r1')
		expect(commits).toEqual([])
	})

	it('drops the tokens a child panel hands on when the session was replaced since its request began', () => {
		const { ctx, commits } = panel(vi.fn())
		ctx.keepSession({ access_token: 'a2', refresh_token: 'r2', expires_at: 2 }, sessionMark() - 1)
		expect(localStorage.getItem('refresh_token')).toBe('r1')
		expect(commits).toEqual([])
		ctx.keepSession({ access_token: 'a3', refresh_token: 'r3', expires_at: 3 }, sessionMark())
		expect(localStorage.getItem('refresh_token')).toBe('r3')
	})

	it('leaves the session as it is when an older user service answers with the user alone', async () => {
		const { ctx, commits, save } = panel(vi.fn(() => Promise.resolve({ data: { success: 200, data: { id: 1, username: 'root' } } })))

		await save()

		expect(localStorage.getItem('access_token')).toBe('a1')
		expect(localStorage.getItem('refresh_token')).toBe('r1')
		expect(commits).toEqual([])
		expect(ctx.goto).toHaveBeenCalledWith(1)
	})
})

describe('signing out everywhere else', () => {
	it('sends the password and keeps the tokens of the answer', async () => {
		const token = { access_token: 'a3', refresh_token: 'r3', expires_at: 3 }
		const endSessions = vi.fn(() => Promise.resolve({ data: { success: 200, data: { token } } }))
		const toast = vi.fn()
		const { ctx, commits } = panel()
		Object.assign(ctx, { $api: { users: { endSessions } }, $t: key => key, $buefy: { toast: { open: toast } }, keepSession: AccountPanel.methods.keepSession })

		await AccountPanel.methods.signOutElsewhere.call(ctx)

		expect(endSessions).toHaveBeenCalledWith({ password: 'old one' })
		expect(localStorage.getItem('refresh_token')).toBe('r3')
		expect(commits).toEqual([['SET_ACCESS_TOKEN', 'a3'], ['SET_REFRESH_TOKEN', 'r3']])
		expect(toast).toHaveBeenCalled()
		expect(ctx.goto).toHaveBeenCalledWith(1)
	})

	it('drops the answer of a call made before a sign-out and a new sign-in, and keeps one the interceptor refreshed', async () => {
		const token = { access_token: 'a3', refresh_token: 'r3', expires_at: 3 }
		const { ctx, commits } = panel()
		const run = (during) => {
			const endSessions = vi.fn(() => {
				during()
				return Promise.resolve({ data: { success: 200, data: { token } } })
			})
			Object.assign(ctx, { $api: { users: { endSessions } }, $t: key => key, $buefy: { toast: { open: vi.fn() } }, keepSession: AccountPanel.methods.keepSession })
			return AccountPanel.methods.signOutElsewhere.call(ctx)
		}

		await run(() => {
			clearSession()
			startSession({ access_token: 'b1', refresh_token: 'rb', expires_at: 1 }, { username: 'b' })
		})
		expect(localStorage.getItem('refresh_token')).toBe('rb')
		expect(commits).toEqual([])

		ctx.oriPassword = 'old one'
		await run(() => saveTokens({ access_token: 'ar', refresh_token: 'rr', expires_at: 9 }))
		expect(localStorage.getItem('refresh_token')).toBe('r3')
		expect(commits).toEqual([['SET_ACCESS_TOKEN', 'a3'], ['SET_REFRESH_TOKEN', 'r3']])
	})

	it('sends a confirmation in place of the password', async () => {
		const endSessions = vi.fn(() => Promise.resolve({ data: { success: 200 } }))
		const { ctx } = panel()
		Object.assign(ctx, { $api: { users: { endSessions } }, $t: key => key, $buefy: { toast: { open: vi.fn() } }, oriPassword: '' })

		await AccountPanel.methods.signOutElsewhere.call(ctx, { confirmation: 'tok' })

		expect(endSessions).toHaveBeenCalledWith({ confirmation: 'tok' })
		expect(ctx.goto).toHaveBeenCalledWith(1)
	})

	it('says why when the password is refused, and stays', async () => {
		const endSessions = vi.fn(() => Promise.reject(Object.assign(new Error('x'), { response: { data: { message: 'Invalid old password' } } })))
		const { ctx } = panel()
		ctx.$api = { users: { endSessions } }

		await AccountPanel.methods.signOutElsewhere.call(ctx)

		expect(ctx.message).toBe('Invalid old password')
		expect(ctx.notificationShow).toBe(true)
		expect(ctx.goto).not.toHaveBeenCalled()
	})
})

// The rename answers the bare row: has_password, passkey_count and recovery_codes_left come with /current only.
describe('renaming the account', () => {
	it('reads the account again instead of keeping the answer of the rename', async () => {
		const full = { id: 1, username: 'bob', has_password: false, passkey_count: 2, recovery_codes_left: 6 }
		const setUserInfo = vi.fn(() => Promise.resolve({ data: { success: 200, data: { id: 1, username: 'bob' } } }))
		const getUserInfo = vi.fn(() => Promise.resolve({ data: { success: 200, data: full } }))
		const commits = []
		const ctx = {
			$api: { users: { setUserInfo, getUserInfo } },
			$store: { state: { user: { id: 1, username: 'bob' } }, commit(name, value) {
				commits.push([name, value])
				if (name === 'SET_USER')
					ctx.$store.state.user = value
			} },
			user: { id: 1, username: 'bob' },
			goto: vi.fn(),
			isLoading: false,
			refreshUser: AccountPanel.methods.refreshUser,
		}

		await AccountPanel.methods.saveUser.call(ctx)

		expect(setUserInfo).toHaveBeenCalledWith({ id: 1, username: 'bob' })
		expect(commits).toEqual([['SET_USER', full]])
		expect(ctx.user).toBe(full) // the field edits the account as read
		expect(ctx.goto).toHaveBeenCalledWith(1)
		expect(ctx.isLoading).toBe(false)
	})
})

// The login name of an account is the owner's to choose: the server refuses a user's change of it.
describe('the login name', () => {
	it.each([['admin', true], ['user', false]])('is editable by the %s: %s', async (role, editable) => {
		const { shallowMount } = await import('@vue/test-utils')
		const user = { id: 2, username: 'ann', role }
		const wrapper = shallowMount(AccountPanel, {
			global: {
				stubs: { VeeForm: { template: '<span><slot :handle-submit="() => {}" /></span>' } },
				mocks: { $t: key => key, $store: { state: { user }, getters: { canWrite: role === 'admin' } } },
			},
		})

		expect(wrapper.text()).toContain('ann')
		expect(wrapper.findAll('.edit-button').length).toBe(editable ? 4 : 3)
		wrapper.unmount()
	})
})
