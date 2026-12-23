// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import PasswordlessPanel from '@/components/account/PasswordlessPanel.vue'
import i18n from '@/plugins/i18n'
import { passkeyUnavailable } from '@/service/passkey'

vi.mock('@/assets/lang', async () => ({ default: { en_us: (await import('@/assets/lang/en_US.json')).default } }))
vi.mock('@/service/passkey', () => ({ passkeyUnavailable: vi.fn(() => null) }))

const here = window.location.hostname
const mine = { id: 1, name: 'Laptop', rp_id: here }
const other = { id: 2, name: 'Phone', rp_id: 'box.example.org' }
const twin = { id: 3, name: 'Tablet', rp_id: 'box.example.org' }
const token = { access_token: 'a2', refresh_token: 'r2', expires_at: 2 }
const codes = Array.from({ length: 8 }, (_, i) => `abcd${i}-efgh${i}`)

// the confirmation itself is ConfirmIdentity's own business (its spec): here it is one button
const ConfirmIdentity = { props: { modelValue: String, passkeyOnly: Boolean }, emits: ['confirmed'], template: `<button class="stub-confirm" :data-only="String(passkeyOnly)" @click="$emit('confirmed', 'tok')">confirm</button>` }

// the rules are registered by the app, not here: the panel's own gate is its `valid`
const VeeField = { props: ['modelValue', 'name', 'rules'], template: '<span><slot :errors="[]" :meta="{}" /></span>' }

function mountPanel(users = {}, user = { id: 1, has_password: true }, list = [mine, other, twin]) {
	return mount(PasswordlessPanel, {
		global: {
			plugins: [Buefy, i18n],
			stubs: { ConfirmIdentity, VeeField },
			mocks: { $store: { state: { user } }, $api: { users: { passkeys: () => Promise.resolve({ data: { data: list } }), ...users } } },
		},
	})
}

const button = (wrapper, label) => wrapper.findAll('button.button').find(b => b.text() === label)

describe('passwordlessPanel, an account with a password', () => {
	beforeEach(() => passkeyUnavailable.mockReturnValue(null))

	it('says what changes, the remote access catch, and the domains the passkeys work at, once each', async () => {
		const wrapper = mountPanel()
		await flushPromises()
		const text = wrapper.text()
		expect(text).toContain('Sign in without a password')
		expect(text).toContain('Your password is erased and two-factor authentication is turned off.')
		expect(text).toContain('Through remote access, the box opens by an IP address: only a recovery code signs this account in there. If you use it often, keep your password.')
		expect(text).toContain('Your passkeys work at:')
		expect(text).toContain('Keep at least two passkeys, on two devices.')
		expect(wrapper.findAll('li').map(li => li.text())).toEqual([here, 'box.example.org'])
		expect(button(wrapper, 'Go passwordless')).toBeTruthy()
	})

	it('puts the reason in place of the button when passkeys cannot work at this address', async () => {
		passkeyUnavailable.mockReturnValue('ip_address')
		const wrapper = mountPanel()
		await flushPromises()
		expect(button(wrapper, 'Go passwordless')).toBeUndefined()
		expect(wrapper.text()).toContain('Passkeys need an https:// address with a domain name.')
	})

	it('puts "add a passkey for this address first" in place of the button when no passkey is for the page', async () => {
		const wrapper = mountPanel({}, { id: 1, has_password: true }, [other])
		await flushPromises()
		expect(button(wrapper, 'Go passwordless')).toBeUndefined()
		expect(wrapper.text()).toContain('Add a passkey for this address first.')
	})

	it('confirms by a passkey alone, goes passwordless, hands the new pair up, then shows the 8 codes once', async () => {
		const goPasswordless = vi.fn(() => Promise.resolve({ data: { data: { recovery_codes: codes, token } } }))
		const wrapper = mountPanel({ goPasswordless })
		await flushPromises()
		await button(wrapper, 'Go passwordless').trigger('click')
		expect(wrapper.find('.stub-confirm').attributes('data-only')).toBe('true')
		await wrapper.find('.stub-confirm').trigger('click')
		await flushPromises()
		expect(goPasswordless).toHaveBeenCalledWith({ confirmation: 'tok' })
		expect(wrapper.emitted('busy')).toEqual([[true], [false]])
		expect(wrapper.emitted('codes')).toEqual([[true]])
		expect(wrapper.emitted('token')).toEqual([[token, null]])
		expect(wrapper.emitted('done')).toBeUndefined()
		expect(wrapper.find('pre').text()).toBe(codes.join('\n'))
		await button(wrapper, 'I have saved these codes').trigger('click')
		expect(wrapper.emitted('done')).toHaveLength(1)
	})

	it('says why when the server refuses, and stays', async () => {
		const goPasswordless = vi.fn(() => Promise.reject(Object.assign(new Error('x'), { response: { data: { success: 10023, message: 'The confirmation has expired' } } })))
		const wrapper = mountPanel({ goPasswordless })
		await flushPromises()
		await button(wrapper, 'Go passwordless').trigger('click')
		await wrapper.find('.stub-confirm').trigger('click')
		await flushPromises()
		expect(wrapper.text()).toContain('The confirmation has expired')
		expect(wrapper.emitted('token')).toBeUndefined()
	})
})

describe('passwordlessPanel, an account with no password', () => {
	const user = { id: 1, has_password: false }

	async function fill(wrapper, a, b) {
		const [first, second] = wrapper.findAll('input')
		await first.setValue(a)
		await second.setValue(b)
	}

	it('asks the confirmation only once the new password is valid, then sets it with the confirmation', async () => {
		const changePassword = vi.fn(() => Promise.resolve({ data: { data: { token } } }))
		const wrapper = mountPanel({ changePassword }, user)
		await flushPromises()
		expect(wrapper.text()).toContain('Set a password')
		expect(wrapper.find('.stub-confirm').exists()).toBe(false)
		await fill(wrapper, 'abc', 'abc')
		expect(wrapper.find('.stub-confirm').exists()).toBe(false)
		await fill(wrapper, 'secret1', 'secret2')
		expect(wrapper.find('.stub-confirm').exists()).toBe(false)
		await fill(wrapper, 'secret1', 'secret1')
		expect(wrapper.find('.stub-confirm').attributes('data-only')).toBe('false')
		await wrapper.find('.stub-confirm').trigger('click')
		await flushPromises()
		expect(changePassword).toHaveBeenCalledWith({ confirmation: 'tok', password: 'secret1' })
		expect(wrapper.emitted('token')).toEqual([[token, null]])
		expect(wrapper.emitted('done')).toHaveLength(1)
	})
})
