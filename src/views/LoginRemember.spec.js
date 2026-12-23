// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '@/plugins/i18n'
import Login from '@/views/Login.vue'
import '@/plugins/vee-validate'

vi.mock('@/assets/lang', () => ({ default: { en_us: {} } }))
const passkeyMock = vi.hoisted(() => ({ passkeyUnavailable: vi.fn(() => null), getPasskey: vi.fn(() => Promise.resolve({ id: 'cred' })), isCancel: vi.fn(() => false), isBrowserError: vi.fn(() => false) }))
vi.mock('@/service/passkey', () => passkeyMock)

const session = {
	token: { access_token: 'a', refresh_token: 'r', expires_at: 1 },
	user: { id: 1, username: 'root', totp_enabled: false },
}
const signedIn = () => Promise.resolve({ data: { success: 200, data: session } })

// The box hears the choice of "keep me signed in" (CasaOS#394), and can make it for every sign-in.
function mountStyled(loginStyle, users = {}, state = {}) {
	const all = {
		login: vi.fn(signedIn),
		verify2FA: vi.fn(signedIn),
		recoveryLogin: vi.fn(signedIn),
		passkeyLoginBegin: vi.fn(() => Promise.resolve({ data: { success: 200, data: { ceremony: 'c1', options: {} } } })),
		passkeyLoginFinish: vi.fn(signedIn),
		...users,
	}
	const $store = { state: { loginStyle, ...state }, commit: vi.fn() }
	const wrapper = mount(Login, { global: { plugins: [Buefy, i18n], mocks: { $api: { users: all }, $router: { push: vi.fn() }, $store, $route: { query: {} } } } })
	return { wrapper, users: all }
}

const box = wrapper => wrapper.find('.keep-signed-in input')
const go = (wrapper, style) => wrapper.find(style === 'beta' ? 'button.login-go' : 'button.is-primary')

async function fill(wrapper, secret = 'secret') {
	const [username, password] = wrapper.findAll('input[type="text"], input[type="password"]')
	await username.setValue('root')
	await password.setValue(secret)
}

describe.each(['beta', 'classic'])('the choice, on the %s page', (style) => {
	beforeEach(() => {
		localStorage.clear()
		sessionStorage.clear()
	})

	it.each([true, false])('goes with a password sign-in (ticked: %s)', async (ticked) => {
		const { wrapper, users } = mountStyled(style)
		await box(wrapper).setValue(ticked)
		await fill(wrapper)
		await go(wrapper, style).trigger('click')
		await flushPromises()
		expect(users.login).toHaveBeenCalledWith('root', 'secret', ticked)
		wrapper.unmount()
	})

	it('goes with the second factor', async () => {
		const login = vi.fn(() => Promise.resolve({ data: { success: 10014, data: { pre_auth_token: 't', expires_at: Date.now() / 1000 + 300 } } }))
		const { wrapper, users } = mountStyled(style, { login })
		await box(wrapper).setValue(false)
		await fill(wrapper)
		await go(wrapper, style).trigger('click')
		await flushPromises()
		await wrapper.find('input[inputmode="numeric"]').setValue('123456')
		await wrapper.find('input[inputmode="numeric"]').trigger('keyup.enter')
		await flushPromises()
		expect(users.verify2FA).toHaveBeenCalledWith({ pre_auth_token: 't', code: '123456', remember: false })
		wrapper.unmount()
	})

	it('goes with a recovery code sign-in', async () => {
		const { wrapper, users } = mountStyled(style)
		await box(wrapper).setValue(false)
		await wrapper.find('a.recovery-toggle').trigger('click')
		await flushPromises()
		const [username, code] = wrapper.findAll('input[type="text"]')
		await username.setValue('root')
		await code.setValue('abcde-fghij')
		await go(wrapper, style).trigger('click')
		await flushPromises()
		expect(users.recoveryLogin).toHaveBeenCalledWith({ username: 'root', recovery_code: 'abcde-fghij', remember: false })
		wrapper.unmount()
	})

	it('goes with a passkey sign-in', async () => {
		const { wrapper, users } = mountStyled(style)
		await box(wrapper).setValue(false)
		await wrapper.find('button.passkey-login').trigger('click')
		await flushPromises()
		expect(users.passkeyLoginFinish).toHaveBeenCalledWith({ ceremony: 'c1', credential: { id: 'cred' }, remember: false })
		wrapper.unmount()
	})

	// what the request said is where the session goes: the box cannot change while the box answers
	it('cannot change while a sign-in is on its way', async () => {
		let answer
		const login = vi.fn(() => new Promise((resolve) => {
			answer = resolve
		}))
		const { wrapper } = mountStyled(style, { login })
		await box(wrapper).setValue(false)
		await fill(wrapper)
		await go(wrapper, style).trigger('click')
		await flushPromises()
		expect(box(wrapper).element.disabled).toBe(true)
		answer({ data: { success: 200, data: session } })
		await flushPromises()
		expect(sessionStorage.getItem('access_token')).toBe('a')
		wrapper.unmount()
	})

	// two sign-ins at once: each one's session goes where its own request said
	it('keeps the choice of each sign-in, even when two overlap', async () => {
		const answers = []
		const login = vi.fn(() => new Promise((resolve, reject) => {
			answers.push({ resolve, reject })
		}))
		const { wrapper } = mountStyled(style, { login })
		await box(wrapper).setValue(false)
		await fill(wrapper)
		const first = wrapper.vm.login()
		const second = wrapper.vm.login()
		answers[0].reject(new Error('502'))
		await first
		await box(wrapper).setValue(true)
		answers[1].resolve({ data: { success: 200, data: session } })
		await second
		await flushPromises()
		expect(login).toHaveBeenNthCalledWith(2, 'root', 'secret', false)
		expect(sessionStorage.getItem('access_token')).toBe('a')
		expect(localStorage.getItem('access_token')).toBe(null)
		wrapper.unmount()
	})

	// the box ends every session with the browser: there is nothing to choose
	it('is not offered when the box ends every session with the browser', async () => {
		const { wrapper, users } = mountStyled(style, {}, { sessionEndsWithBrowser: true })
		expect(wrapper.find('.keep-signed-in').exists()).toBe(false)
		await fill(wrapper)
		await go(wrapper, style).trigger('click')
		await flushPromises()
		expect(users.login).toHaveBeenCalledWith('root', 'secret', false)
		expect(sessionStorage.getItem('access_token')).toBe('a')
		expect(localStorage.getItem('access_token')).toBe(null)
		wrapper.unmount()
	})
})
