// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ConfirmIdentity from '@/components/account/ConfirmIdentity.vue'
import PasskeyPanel from '@/components/account/PasskeyPanel.vue'
import RecoveryCodesList from '@/components/account/RecoveryCodesList.vue'
import TwoFactorPanel from '@/components/account/TwoFactorPanel.vue'
import i18n from '@/plugins/i18n'

vi.mock('@/assets/lang', async () => ({ default: { en_us: (await import('@/assets/lang/en_US.json')).default } }))
vi.mock('qrcode', () => ({ toDataURL: vi.fn(() => Promise.resolve('data:image/png;base64,QQ==')) }))
vi.mock('@/service/passkey', () => ({ passkeyUnavailable: vi.fn(() => null), getPasskey: vi.fn(), createPasskey: vi.fn(), isCancel: () => false, isBrowserError: () => false }))

// The account window sits in a dropdown that closes on a click reaching `document` from outside it. A control that
// leaves the page on its click is outside by the time the click arrives: it must not reach the document at all.
const reached = vi.fn()
document.addEventListener('click', reached)
afterEach(() => reached.mockClear())

const codes = ['aaaaa-11111', 'bbbbb-22222']
// two passkeys: the only one of an account without a password offers no Delete
const mocks = (user = { id: 1, has_password: true }) => ({ $store: { state: { user } }, $api: { users: { passkeys: () => Promise.resolve({ data: { data: [{ id: 1, name: 'Laptop', rp_id: 'x' }, { id: 2, name: 'Phone', rp_id: 'x' }] } }) } }, $buefy: { toast: { open: vi.fn() } } })
const global = user => ({ plugins: [Buefy, i18n], mocks: mocks(user) })

describe('controls that leave the page on their click do not let it reach the document', () => {
	it('"I have saved these codes" of the recovery codes list', async () => {
		const wrapper = mount(RecoveryCodesList, { props: { codes }, attachTo: document.body, global: global() })
		await wrapper.findAll('button.button').find(b => b.text() === 'I have saved these codes').trigger('click')
		expect(wrapper.emitted('done')).toHaveLength(1)
		expect(reached).not.toHaveBeenCalled()
		wrapper.unmount()
	})

	it('"I have saved these codes" of the two-factor panel', async () => {
		const wrapper = mount(TwoFactorPanel, { attachTo: document.body, global: global() })
		wrapper.vm.step = 'codes'
		wrapper.vm.recoveryCodes = codes
		await flushPromises()
		await wrapper.findAll('button.button').find(b => b.text() === 'I have saved these codes').trigger('click')
		expect(wrapper.emitted('done')).toHaveLength(1)
		expect(reached).not.toHaveBeenCalled()
		wrapper.unmount()
	})

	it('the anchor that Download clicks and removes', async () => {
		URL.createObjectURL = vi.fn(() => 'blob:x')
		URL.revokeObjectURL = vi.fn()
		const anchors = []
		const seen = (e) => {
			if (e.target.tagName === 'A') {
				anchors.push(e.target)
				e.preventDefault()
			}
		}
		document.addEventListener('click', seen, true)
		const wrapper = mount(RecoveryCodesList, { props: { codes }, attachTo: document.body, global: global() })
		await wrapper.findAll('button.button').find(b => b.text() === 'Download').trigger('click')
		document.removeEventListener('click', seen, true)
		expect(anchors).toHaveLength(1)
		expect(reached.mock.calls.map(([e]) => e.target.tagName)).not.toContain('A')
		wrapper.unmount()
	})

	it('"Use a recovery code" of the confirmation', async () => {
		const wrapper = mount(ConfirmIdentity, { props: { modelValue: '' }, attachTo: document.body, global: global({ id: 1, has_password: false }) })
		await wrapper.find('a._use-code').trigger('click')
		expect(wrapper.find('input').attributes('placeholder')).toBe('Recovery code')
		expect(reached).not.toHaveBeenCalled()
		wrapper.unmount()
	})
})

describe('passkeyPanel on an account with no password', () => {
	async function ask(user, button) {
		const wrapper = mount(PasskeyPanel, { global: global(user) })
		await flushPromises()
		await wrapper.findAll('button.button').find(b => b.text() === button).trigger('click')
		return wrapper.text()
	}

	it.each([
		[false, 'Add a passkey', 'Confirm to add a passkey.', 'password'],
		[false, 'Delete', 'Confirm to delete this passkey.', 'password'],
		[true, 'Add a passkey', 'Confirm your password to add a passkey.', 'Confirm to add'],
		[true, 'Delete', 'Confirm your password to delete this passkey.', 'Confirm to delete'],
	])('has_password %s, %s: says "%s"', async (has, button, says, never) => {
		const text = await ask({ id: 1, has_password: has }, button)
		expect(text).toContain(says)
		expect(text).not.toContain(never === 'password' ? 'your password' : never)
	})
})
