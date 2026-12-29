// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import AccountPanel from '@/components/account/AccountPanel.vue'
import i18n from '@/plugins/i18n'

vi.mock('@/assets/lang', async () => ({ default: { en_us: (await import('@/assets/lang/en_US.json')).default } }))
vi.mock('vue-advanced-cropper', () => ({ Cropper: { template: '<div/>' }, Preview: { template: '<div/>' } }))

const mounts = { panel: 0 }
const token = { access_token: 'a2', refresh_token: 'r2', expires_at: 2 }
const stub = (name, template, extra = {}) => ({ name, template, ...extra })
// the panel on its own: the pieces it holds are their own specs'
const stubs = {
	VeeForm: stub('VeeForm', '<span><slot :handle-submit="() => {}" /></span>'),
	VeeField: stub('VeeField', '<span><slot :errors="[]" :meta="{}" /></span>', { props: ['modelValue', 'name', 'rules'] }),
	ConfirmIdentity: stub('ConfirmIdentity', '<div class="confirm-identity" />'),
	PasskeyPanel: stub('PasskeyPanel', '<div class="passkey-panel" />'),
	TwoFactorPanel: stub('TwoFactorPanel', '<div class="two-factor-panel" />'),
	RecoveryCodesPanel: stub('RecoveryCodesPanel', `<div class="recovery-codes-panel">
		<button class="codes-on" @click="$emit('codes', true)" />
		<button class="new-pair" @click="$emit('token', tok)" />
		<button class="saved" @click="$emit('done')" />
	</div>`, { data: () => ({ tok: token }) }),
	PasswordlessPanel: stub('PasswordlessPanel', `<div>
		<button class="go" @click="$emit('token', tok); $emit('done')" />
		<button class="only-token" @click="$emit('token', tok)" />
		<button class="late-token" @click="$emit('token', tok, -1)" />
		<button class="codes-on" @click="$emit('codes', true)" />
		<button class="saved" @click="$emit('done')" />
		<button class="busy-on" @click="$emit('busy', true)" />
		<button class="busy-off" @click="$emit('busy', false)" />
	</div>`, { data: () => ({ tok: token }), created() { mounts.panel++ } }),
}

describe('a renamed account', () => {
	it('stays the one this browser is signed in as, so its settings still save', async () => {
		localStorage.setItem('access_token', 't1')
		localStorage.setItem('user', JSON.stringify({ username: 'anna' }))
		const { wrapper } = mountPanel({ username: 'anna', role: 'admin' }, { getUserInfo: () => Promise.resolve({ data: { data: { username: 'anna2', role: 'admin' } } }) })
		await wrapper.vm.refreshUser()
		expect(JSON.parse(localStorage.getItem('user')).username).toBe('anna2')
		localStorage.clear()
	})
})

function mountPanel(user, { getUserInfo = () => Promise.resolve({ data: { data: user } }) } = {}) {
	const state = reactive({ user })
	const commits = []
	function commit(name, value) {
		commits.push(name)
		if (name === 'SET_USER') {
			state.user = value
		}
	}
	const wrapper = mount(AccountPanel, {
		global: {
			plugins: [Buefy, i18n],
			stubs,
			mocks: {
				$store: { state, getters: { canWrite: true }, commit },
				$api: { users: { getUserInfo } },
				$asset: p => p,
				$messageBus: vi.fn(),
			},
		},
	})
	return { wrapper, commits }
}

const noPassword = { id: 1, username: 'ann', role: 'admin', has_password: false, passkey_count: 2, totp_enabled: false, recovery_codes_left: 6 }
const rowOf = (wrapper, hint) => wrapper.findAll('.account-item').find(r => r.find('._hint').text() === hint)
const edit = (wrapper, hint) => rowOf(wrapper, hint).find('button')

describe('accountPanel rows of an account with no password', () => {
	it('says there is no password, that two-factor is not needed, and lists the recovery codes left', () => {
		const { wrapper } = mountPanel(noPassword)
		expect(rowOf(wrapper, 'Password').text()).toContain('None · signs in with a passkey')
		expect(rowOf(wrapper, 'Password').text()).not.toContain('••••••')
		expect(rowOf(wrapper, 'Two-factor authentication').text()).toContain('Not needed without a password')
		expect(rowOf(wrapper, 'Two-factor authentication').find('button').exists()).toBe(false)
		const codes = rowOf(wrapper, 'Recovery codes')
		expect(codes.text()).toContain('6 left')
		expect(codes.find('._chip').classes()).not.toContain('is-bad')
		expect(codes.find('button').text()).toBe('Regenerate')
	})

	it('turns the count into an alert at 2 or less', () => {
		const { wrapper } = mountPanel({ ...noPassword, recovery_codes_left: 2 })
		expect(rowOf(wrapper, 'Recovery codes').find('._chip').classes()).toContain('is-bad')
	})

	it('opens the recovery codes screen from Regenerate', async () => {
		const { wrapper } = mountPanel(noPassword)
		await edit(wrapper, 'Recovery codes').trigger('click')
		expect(wrapper.find('.recovery-codes-panel').exists()).toBe(true)
		expect(wrapper.find('.title').text()).toBe('Recovery codes')
	})

	it('opens the password screen from the password row, on the set-a-password side', async () => {
		const { wrapper } = mountPanel(noPassword)
		await edit(wrapper, 'Password').trigger('click')
		expect(wrapper.findComponent({ name: 'PasswordlessPanel' }).exists()).toBe(true)
		expect(wrapper.find('input[type=password]').exists()).toBe(false)
	})
})

describe('accountPanel rows of an account with a password', () => {
	it('shows the recovery codes row after the Passkeys row', () => {
		const { wrapper } = mountPanel(noPassword)
		const hints = wrapper.findAll('.account-item ._hint').map(h => h.text())
		expect(hints.indexOf('Recovery codes')).toBe(hints.indexOf('Passkeys') + 1)
	})

	it('shows no recovery codes row without two-factor', () => {
		const { wrapper } = mountPanel({ ...noPassword, has_password: true })
		expect(rowOf(wrapper, 'Recovery codes')).toBeUndefined()
		expect(rowOf(wrapper, 'Password').text()).toContain('••••••')
	})

	it('shows the row with two-factor on', () => {
		const { wrapper } = mountPanel({ ...noPassword, has_password: true, totp_enabled: true, recovery_codes_left: 3 })
		expect(rowOf(wrapper, 'Recovery codes').text()).toContain('3 left')
	})

	it('treats a saved user with no has_password as one with a password: today\'s panel', async () => {
		const { has_password: _, recovery_codes_left: __, ...old } = noPassword
		const { wrapper } = mountPanel({ ...old, totp_enabled: true })
		expect(rowOf(wrapper, 'Recovery codes')).toBeUndefined()
		expect(rowOf(wrapper, 'Password').text()).toContain('••••••')
		expect(edit(wrapper, 'Two-factor authentication').exists()).toBe(true)
		await edit(wrapper, 'Password').trigger('click')
		expect(wrapper.findAll('input[type=password]')).toHaveLength(3)
		expect(wrapper.findComponent({ name: 'PasswordlessPanel' }).exists()).toBe(true)
	})

	it('puts the passwordless section under the password form', async () => {
		const { wrapper } = mountPanel({ ...noPassword, has_password: true })
		await edit(wrapper, 'Password').trigger('click')
		expect(wrapper.findAll('input[type=password]')).toHaveLength(3)
		expect(wrapper.findComponent({ name: 'PasswordlessPanel' }).exists()).toBe(true)
		expect(wrapper.findAll('footer button').map(b => b.text())).toContain('Submit')
	})
})

describe('accountPanel keeps the new pair before it reads the account again', () => {
	beforeEach(() => {
		localStorage.setItem('access_token', 'a1')
		localStorage.setItem('refresh_token', 'r1')
	})

	it.each([['Password', { ...noPassword, has_password: true }], ['Password', noPassword]])('on the %s screen of %j', async (hint, user) => {
		const seen = []
		function getUserInfo() {
			seen.push(localStorage.getItem('access_token'))
			return Promise.resolve({ data: { data: { ...user, has_password: !user.has_password } } })
		}
		const { wrapper } = mountPanel(user, { getUserInfo })
		await edit(wrapper, hint).trigger('click')
		await wrapper.find('.go').trigger('click')
		await flushPromises()
		expect(seen).toEqual(['a2'])
		expect(localStorage.getItem('refresh_token')).toBe('r2')
		expect(wrapper.find('.title').text()).toBe('Account')
	})
})

describe('accountPanel keeps the pair that new recovery codes give', () => {
	beforeEach(() => {
		localStorage.setItem('access_token', 'a1')
		localStorage.setItem('refresh_token', 'r1')
	})

	it('keeps it, reads the account with it, and stays over the codes', async () => {
		const seen = []
		const getUserInfo = () => {
			seen.push(localStorage.getItem('access_token'))
			return Promise.resolve({ data: { data: { ...noPassword, recovery_codes_left: 8 } } })
		}
		const { wrapper } = mountPanel(noPassword, { getUserInfo })
		await edit(wrapper, 'Recovery codes').trigger('click')
		await wrapper.find('.codes-on').trigger('click')
		await wrapper.find('.new-pair').trigger('click')
		await flushPromises()
		expect(seen).toEqual(['a2'])
		expect(localStorage.getItem('refresh_token')).toBe('r2')
		expect(wrapper.find('.recovery-codes-panel').exists()).toBe(true)
		expect(wrapper.find('.title').text()).toBe('Recovery codes')
	})
})

describe('accountPanel while the passwordless panel works', () => {
	beforeEach(() => {
		localStorage.setItem('access_token', 'a1')
		mounts.panel = 0
	})

	it('reads the account again on token, keeps the one panel (the codes stay), and drops the old form', async () => {
		const seen = []
		const getUserInfo = () => {
			seen.push(localStorage.getItem('access_token'))
			return Promise.resolve({ data: { data: { ...noPassword, has_password: false } } })
		}
		const { wrapper } = mountPanel({ ...noPassword, has_password: true }, { getUserInfo })
		await edit(wrapper, 'Password').trigger('click')
		expect(wrapper.find('.title').text()).toBe('Change password')
		await wrapper.find('.only-token').trigger('click')
		await flushPromises()
		expect(seen).toEqual(['a2'])
		expect(mounts.panel).toBe(1)
		expect(wrapper.find('.only-token').exists()).toBe(true)
		expect(wrapper.find('input[type=password]').exists()).toBe(false)
		expect(wrapper.findAll('footer button').map(b => b.text())).not.toContain('Submit')
		expect(wrapper.find('.title').text()).toBe('Set a password')
	})

	it('keeps no pair a child panel hands on after the session it asked under has ended', async () => {
		localStorage.setItem('access_token', 'b1')
		localStorage.setItem('refresh_token', 'rb')
		const seen = []
		const getUserInfo = () => {
			seen.push(1)
			return Promise.resolve({ data: { data: noPassword } })
		}
		const { wrapper } = mountPanel({ ...noPassword, has_password: true }, { getUserInfo })
		await edit(wrapper, 'Password').trigger('click')
		await wrapper.find('.late-token').trigger('click')
		await flushPromises()
		expect(localStorage.getItem('access_token')).toBe('b1')
		expect(localStorage.getItem('refresh_token')).toBe('rb')
	})

	it('titles the screen "Recovery codes" while the new codes are shown, even once the account has no password', async () => {
		const { wrapper } = mountPanel({ ...noPassword, has_password: true }, { getUserInfo: () => Promise.resolve({ data: { data: noPassword } }) })
		await edit(wrapper, 'Password').trigger('click')
		await wrapper.find('.codes-on').trigger('click')
		await wrapper.find('.only-token').trigger('click')
		await flushPromises()
		expect(wrapper.find('.title').text()).toBe('Recovery codes')
		await wrapper.find('.saved').trigger('click')
		await edit(wrapper, 'Password').trigger('click')
		expect(wrapper.find('.title').text()).toBe('Set a password')
	})

	// the codes are shown once: Back would lose them without "I have saved these codes"
	it('cannot be left by Back while the new codes are shown', async () => {
		const { wrapper } = mountPanel({ ...noPassword, has_password: true })
		await edit(wrapper, 'Password').trigger('click')
		const back = () => wrapper.findAll('footer button').find(b => b.text() === 'Back')
		await wrapper.find('.codes-on').trigger('click')
		expect(back().attributes('disabled')).toBeDefined()
		await wrapper.find('.saved').trigger('click')
		expect(wrapper.find('.title').text()).toBe('Account')
	})

	it('cannot be left by Back while the regenerated codes are shown, and frees it on done even if the re-read fails', async () => {
		const { wrapper } = mountPanel(noPassword, { getUserInfo: () => Promise.reject(new Error('offline')) })
		await edit(wrapper, 'Recovery codes').trigger('click')
		const back = () => wrapper.findAll('footer button').find(b => b.text() === 'Back')
		expect(back().attributes('disabled')).toBeUndefined()
		await wrapper.find('.codes-on').trigger('click')
		expect(back().attributes('disabled')).toBeDefined()
		const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
		await wrapper.find('.saved').trigger('click')
		await flushPromises()
		quiet.mockRestore()
		expect(back().attributes('disabled')).toBeUndefined()
	})

	it('cannot be left by Back while a request runs', async () => {
		const { wrapper } = mountPanel({ ...noPassword, has_password: true })
		await edit(wrapper, 'Password').trigger('click')
		const back = () => wrapper.findAll('footer button').find(b => b.text() === 'Back')
		expect(back().attributes('disabled')).toBeUndefined()
		await wrapper.find('.busy-on').trigger('click')
		expect(back().attributes('disabled')).toBeDefined()
		await wrapper.find('.busy-off').trigger('click')
		expect(back().attributes('disabled')).toBeUndefined()
	})

	it('titles the screen of an account with no password "Set a password"', async () => {
		const { wrapper } = mountPanel(noPassword)
		await edit(wrapper, 'Password').trigger('click')
		expect(wrapper.find('.title').text()).toBe('Set a password')
	})
})

describe('accountPanel signing out elsewhere with no password', () => {
	it('has no Submit and no password sentence; the confirmation stays', async () => {
		const { wrapper } = mountPanel(noPassword)
		wrapper.vm.goto(6)
		await wrapper.vm.$nextTick()
		expect(wrapper.text()).not.toContain('Enter your password')
		expect(wrapper.findAll('footer button').map(b => b.text())).not.toContain('Submit')
		expect(wrapper.find('.confirm-identity').exists()).toBe(true)
	})

	it('keeps both for an account with a password', async () => {
		const { wrapper } = mountPanel({ ...noPassword, has_password: true })
		wrapper.vm.goto(6)
		await wrapper.vm.$nextTick()
		expect(wrapper.text()).toContain('Enter your password')
		expect(wrapper.findAll('footer button').map(b => b.text())).toContain('Submit')
	})
})

describe('texts of the passwordless screens', () => {
	const keys = [
		'None · signs in with a passkey',
		'Not needed without a password',
		'{n} left',
		'Regenerate',
		'Recovery codes',
		'Sign in without a password',
		'Your password is erased and two-factor authentication is turned off. From an IP address such as http://192.168.x.x, passkeys cannot work and only a recovery code signs this account in.',
		'Through remote access, the box opens by an IP address: only a recovery code signs this account in there. If you use it often, keep your password.',
		'Your passkeys work at:',
		'Keep at least two passkeys, on two devices.',
		'Go passwordless',
		'Add a passkey for this address first.',
		'Set a password',
		'Continue',
		'8 new recovery codes replace the old ones, which stop working.',
	]

	it('name the recovery codes the same in French everywhere', async () => {
		expect((await import('@/assets/lang/fr_FR.json')).default['Recovery codes']).toBe('Codes de récupération')
	})

	it.each(['en_US', 'fr_FR', 'pt_BR'])('are all in %s', async (lang) => {
		const texts = (await import(`@/assets/lang/${lang}.json`)).default
		expect(keys.filter(k => !(k in texts))).toEqual([])
	})
})

describe('closing the panel on a phone (CasaOS#420)', () => {
	it('has a close button the keyboard reaches, with its name', async () => {
		const { wrapper } = mountPanel({ username: 'anna' })
		const close = wrapper.find('button.close-button')
		expect(close.attributes('aria-label')).toBe('Close')
		await close.trigger('click')
		expect(wrapper.emitted('close')).toHaveLength(1)
	})
})
