// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ConfirmIdentity from '@/components/account/ConfirmIdentity.vue'
import i18n from '@/plugins/i18n'
import { getPasskey, passkeyUnavailable } from '@/service/passkey'

vi.mock('@/assets/lang', async () => ({ default: { en_us: (await import('@/assets/lang/en_US.json')).default } }))
vi.mock('@/service/passkey', () => ({
	passkeyUnavailable: vi.fn(() => null),
	getPasskey: vi.fn(() => Promise.resolve({ id: 'cred' })),
	isCancel: e => e?.name === 'NotAllowedError',
}))

const here = window.location.hostname
const reject = (success, message) => () => Promise.reject(Object.assign(new Error(message), { response: { status: 400, data: { success, message } } }))

function mountIt(user, users = {}, props = {}) {
	const api = {
		passkeys: vi.fn(() => Promise.resolve({ data: { data: [{ id: 1, rp_id: here }, { id: 2, rp_id: 'box.example.org' }] } })),
		confirmPasskeyBegin: vi.fn(() => Promise.resolve({ data: { data: { ceremony: 'cer', options: { challenge: 'x' } } } })),
		confirmPasskeyFinish: vi.fn(() => Promise.resolve({ data: { data: { confirmation: 'tok' } } })),
		confirmRecoveryCode: vi.fn(() => Promise.resolve({ data: { data: { confirmation: 'rtok' } } })),
		...users,
	}
	const wrapper = mount(ConfirmIdentity, {
		props: { modelValue: '', ...props },
		global: { plugins: [Buefy, i18n], mocks: { $store: { state: { user } }, $api: { users: api } } },
	})
	return { wrapper, api }
}

const buttonByText = (wrapper, label) => wrapper.findAll('button.button').find(b => b.text() === label)

describe('confirmIdentity', () => {
	beforeEach(() => {
		passkeyUnavailable.mockReturnValue(null)
		getPasskey.mockClear()
	})

	it('asks for the password of an account that has one, with no recovery code link', async () => {
		const { wrapper } = mountIt({ has_password: true, passkey_count: 0 })
		await flushPromises()
		expect(wrapper.find('input[type=password]').exists()).toBe(true)
		expect(wrapper.text()).not.toContain('Use a recovery code')
	})

	it('treats a saved user without has_password as having a password', async () => {
		const { wrapper } = mountIt({ passkey_count: 0 })
		await flushPromises()
		expect(wrapper.find('input[type=password]').exists()).toBe(true)
		expect(wrapper.text()).not.toContain('Use a recovery code')
	})

	it('shows no field and a recovery code link for an account without a password', async () => {
		const { wrapper } = mountIt({ has_password: false, passkey_count: 0 })
		await flushPromises()
		expect(wrapper.find('input').exists()).toBe(false)
		expect(wrapper.text()).toContain('Use a recovery code')
		// reachable by keyboard: an anchor needs an href to be focusable
		expect(wrapper.find('a').attributes('href')).toBe('#')
	})

	it('passes the typed password up and submits on Enter', async () => {
		const { wrapper } = mountIt({ has_password: true })
		const input = wrapper.find('input[type=password]')
		await input.setValue('secret')
		expect(wrapper.emitted('update:modelValue')[0]).toEqual(['secret'])
		await input.trigger('keyup.enter')
		expect(wrapper.emitted('submit')).toHaveLength(1)
	})

	it('hides the passkey button when passkeys are unavailable', async () => {
		passkeyUnavailable.mockReturnValue('ip_address')
		const { wrapper } = mountIt({ has_password: true, passkey_count: 2 })
		await flushPromises()
		expect(buttonByText(wrapper, 'Confirm with a passkey')).toBeUndefined()
	})

	it('hides the passkey button when no passkey was made for this page', async () => {
		const { wrapper } = mountIt({ has_password: true, passkey_count: 1 }, { passkeys: () => Promise.resolve({ data: { data: [{ id: 2, rp_id: 'box.example.org' }] } }) })
		await flushPromises()
		expect(buttonByText(wrapper, 'Confirm with a passkey')).toBeUndefined()
	})

	it('does not read the passkeys of an account that has none', async () => {
		const { wrapper, api } = mountIt({ has_password: true, passkey_count: 0 })
		await flushPromises()
		expect(api.passkeys).not.toHaveBeenCalled()
		expect(buttonByText(wrapper, 'Confirm with a passkey')).toBeUndefined()
	})

	it('chains begin, the browser prompt and finish, then emits the token', async () => {
		const { wrapper, api } = mountIt({ has_password: true, passkey_count: 2 })
		await flushPromises()
		await buttonByText(wrapper, 'Confirm with a passkey').trigger('click')
		await flushPromises()
		expect(api.confirmPasskeyBegin).toHaveBeenCalled()
		expect(getPasskey).toHaveBeenCalledWith({ challenge: 'x' })
		expect(api.confirmPasskeyFinish).toHaveBeenCalledWith({ ceremony: 'cer', credential: { id: 'cred' } })
		expect(wrapper.emitted('confirmed')).toEqual([['tok']])
	})

	it('says nothing and emits nothing when the person closes the prompt', async () => {
		getPasskey.mockRejectedValueOnce(Object.assign(new Error('closed'), { name: 'NotAllowedError' }))
		const { wrapper } = mountIt({ has_password: true, passkey_count: 2 })
		await flushPromises()
		await buttonByText(wrapper, 'Confirm with a passkey').trigger('click')
		await flushPromises()
		expect(wrapper.emitted('confirmed')).toBeUndefined()
		expect(wrapper.find('.has-text-danger').exists()).toBe(false)
		expect(wrapper.text()).not.toContain('closed')
	})

	it('confirms with a recovery code', async () => {
		const { wrapper, api } = mountIt({ has_password: false })
		await wrapper.find('a').trigger('click')
		expect(wrapper.text()).toContain('The code is used up once confirmed.')
		await wrapper.find('input').setValue('abcde-fghij')
		await buttonByText(wrapper, 'Confirm').trigger('click')
		await flushPromises()
		expect(api.confirmRecoveryCode).toHaveBeenCalledWith({ recovery_code: 'abcde-fghij' })
		expect(wrapper.emitted('confirmed')).toEqual([['rtok']])
	})

	it('shows the message of a wrong code (10015)', async () => {
		const { wrapper } = mountIt({ has_password: false }, { confirmRecoveryCode: reject(10015, 'This code is not valid for this account.') })
		await wrapper.find('a').trigger('click')
		await wrapper.find('input').setValue('nope')
		await buttonByText(wrapper, 'Confirm').trigger('click')
		await flushPromises()
		expect(wrapper.text()).toContain('This code is not valid for this account.')
		expect(wrapper.emitted('confirmed')).toBeUndefined()
	})

	it('with passkeyOnly shows neither the field nor the code link, only the passkey button', async () => {
		const { wrapper } = mountIt({ has_password: false, passkey_count: 1 }, {}, { passkeyOnly: true })
		await flushPromises()
		expect(wrapper.find('input').exists()).toBe(false)
		expect(wrapper.text()).not.toContain('Use a recovery code')
		expect(buttonByText(wrapper, 'Confirm with a passkey')).toBeDefined()
	})

	it('with passkeyOnly hides the password field of an account that has a password', async () => {
		const { wrapper } = mountIt({ has_password: true, passkey_count: 1 }, {}, { passkeyOnly: true })
		await flushPromises()
		expect(wrapper.find('input').exists()).toBe(false)
	})
})
