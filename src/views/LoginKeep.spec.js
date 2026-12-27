// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '@/plugins/i18n'
import Login from '@/views/Login.vue'
import '@/plugins/vee-validate'

vi.mock('@/assets/lang', () => ({ default: { en_us: {} } }))

const session = {
	token: { access_token: 'a', refresh_token: 'r', expires_at: 1 },
	user: { id: 1, username: 'root', totp_enabled: false },
}

function mountStyled(loginStyle, api = {}) {
	const $router = { push: vi.fn() }
	const $store = { state: { loginStyle }, commit: vi.fn() }
	const $api = { users: { login: () => Promise.resolve({ data: { success: 200, data: session } }), ...api } }
	const wrapper = mount(Login, { global: { plugins: [Buefy, i18n], mocks: { $api, $router, $store, $route: { query: {} } } } })
	return wrapper
}

const box = wrapper => wrapper.find('.keep-signed-in input')

async function signIn(wrapper, style) {
	const [username, password] = wrapper.findAll('input[type="text"], input[type="password"]')
	await username.setValue('root')
	await password.setValue('secret')
	await wrapper.find(style === 'beta' ? 'button.login-go' : 'button.is-primary').trigger('click')
	await flushPromises()
}

describe.each(['beta', 'classic'])('"keep me signed in" on the %s page', (style) => {
	beforeEach(() => {
		localStorage.clear()
		sessionStorage.clear()
	})

	it('is there, in words, and ticked', () => {
		const wrapper = mountStyled(style)
		expect(wrapper.find('.keep-signed-in').text()).toBe('Keep me signed in on this device')
		expect(box(wrapper).element.checked).toBe(true)
		wrapper.unmount()
	})

	it('ticked: the session goes to the device', async () => {
		const wrapper = mountStyled(style)
		await signIn(wrapper, style)
		expect(localStorage.getItem('access_token')).toBe('a')
		expect(sessionStorage.length).toBe(0)
		wrapper.unmount()
	})

	it('not ticked: the session goes to the tab only', async () => {
		const wrapper = mountStyled(style)
		await box(wrapper).setValue(false)
		await signIn(wrapper, style)
		expect(sessionStorage.getItem('access_token')).toBe('a')
		expect(sessionStorage.getItem('refresh_token')).toBe('r')
		expect(JSON.parse(sessionStorage.getItem('user')).username).toBe('root')
		expect(localStorage.length).toBe(0)
		wrapper.unmount()
	})

	it('not ticked: the second factor ends there too', async () => {
		const preAuth = () => Promise.resolve({ data: { success: 10014, data: { pre_auth_token: 't', expires_at: Date.now() / 1000 + 300 } } })
		const verify2FA = vi.fn(() => Promise.resolve({ data: { success: 200, data: session } }))
		const wrapper = mountStyled(style, { login: preAuth, verify2FA })
		await box(wrapper).setValue(false)
		await signIn(wrapper, style)
		await wrapper.find('input[inputmode="numeric"]').setValue('123456')
		await wrapper.find('input[inputmode="numeric"]').trigger('keyup.enter')
		await flushPromises()
		expect(verify2FA).toHaveBeenCalled()
		expect(sessionStorage.getItem('access_token')).toBe('a')
		expect(localStorage.length).toBe(0)
		wrapper.unmount()
	})
})
