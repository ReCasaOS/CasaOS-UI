// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AccountPanel from '@/components/account/AccountPanel.vue'
import PasskeyPanel from '@/components/account/PasskeyPanel.vue'
import i18n from '@/plugins/i18n'
import { createPasskey, passkeyUnavailable } from '@/service/passkey'

vi.mock('@/assets/lang', async () => ({ default: { en_us: (await import('@/assets/lang/en_US.json')).default } }))
vi.mock('@/service/passkey', () => ({
	passkeyUnavailable: vi.fn(() => null),
	createPasskey: vi.fn(() => Promise.resolve({ id: 'cred' })),
	isCancel: e => e?.name === 'NotAllowedError',
	isBrowserError: e => e?.name === 'PasskeyBrowserError',
}))

const here = window.location.hostname
const mine = { id: 1, name: 'Laptop', rp_id: here, created_at: '2026-12-01T10:00:00Z', last_used_at: null }
const other = { id: 2, name: 'Phone', rp_id: 'box.example.org', created_at: '2026-11-01T10:00:00Z', last_used_at: '2026-12-02T10:00:00Z' }

const reject = (success, message) => () => Promise.reject(Object.assign(new Error(message), { response: { status: 400, data: { success, message } } }))

function mountPanel(users, user = { id: 1 }) {
	return mount(PasskeyPanel, {
		global: {
			plugins: [Buefy, i18n],
			mocks: { $store: { state: { user } }, $api: { users: { passkeys: () => Promise.resolve({ data: { data: [mine, other] } }), ...users } } },
		},
	})
}

async function click(wrapper, label) {
	await wrapper.findAll('button.button').find(b => b.text() === label).trigger('click')
	await flushPromises()
}

describe('passkeyPanel', () => {
	beforeEach(() => {
		passkeyUnavailable.mockReturnValue(null)
		createPasskey.mockClear()
	})

	it('lists name, dates and the domain of a passkey made for another domain', async () => {
		const wrapper = mountPanel()
		await flushPromises()
		const rows = wrapper.findAll('.passkey-item')
		expect(rows[0].text()).toContain('Laptop')
		expect(rows[0].text()).toContain('Never used')
		expect(rows[0].text()).not.toContain('Works on')
		expect(rows[1].text()).toContain('Phone')
		expect(rows[1].text()).toContain('Last used')
		expect(rows[1].text()).toContain('Works on box.example.org')
		expect(wrapper.text()).toContain(`A passkey signs in through ${window.location.origin} only.`)
	})

	it('treats no passkeys (null) as an empty list', async () => {
		const wrapper = mountPanel({ passkeys: () => Promise.resolve({ data: { data: null } }) })
		await flushPromises()
		expect(wrapper.findAll('.passkey-item')).toHaveLength(0)
		expect(wrapper.emitted('change')).toEqual([[0]])
	})

	it('asks the password, then registers with the name', async () => {
		const options = { challenge: 'c' }
		const passkeyRegisterBegin = vi.fn(() => Promise.resolve({ data: { data: { ceremony: 'cer', options } } }))
		const passkeyRegisterFinish = vi.fn(() => Promise.resolve({ data: { data: { id: 3, name: 'Key', rp_id: here, created_at: '2026-12-05T10:00:00Z', last_used_at: null } } }))
		const wrapper = mountPanel({ passkeyRegisterBegin, passkeyRegisterFinish })
		await flushPromises()

		await click(wrapper, 'Add a passkey')
		expect(passkeyRegisterBegin).not.toHaveBeenCalled()
		await wrapper.find('input').setValue('secret')
		await click(wrapper, 'Continue')
		expect(passkeyRegisterBegin).toHaveBeenCalledWith({ password: 'secret' })
		expect(createPasskey).toHaveBeenCalledWith(options)

		expect(wrapper.find('input').element.value).toMatch(/^Passkey /)
		await wrapper.find('input').setValue('Key')
		await click(wrapper, 'Save')
		expect(passkeyRegisterFinish).toHaveBeenCalledWith({ ceremony: 'cer', name: 'Key', credential: { id: 'cred' } })
		expect(wrapper.findAll('.passkey-item')).toHaveLength(3)
		expect(wrapper.emitted('change').at(-1)).toEqual([3])
	})

	it('lets go of the name step with Cancel, and a new add starts from the password', async () => {
		const passkeyRegisterBegin = vi.fn(() => Promise.resolve({ data: { data: { ceremony: 'cer', options: {} } } }))
		const passkeyRegisterFinish = vi.fn()
		const wrapper = mountPanel({ passkeyRegisterBegin, passkeyRegisterFinish })
		await flushPromises()
		await click(wrapper, 'Add a passkey')
		await wrapper.find('input').setValue('secret')
		await click(wrapper, 'Continue')
		expect(wrapper.find('input').element.value).toMatch(/^Passkey /)

		await click(wrapper, 'Cancel')
		expect(passkeyRegisterFinish).not.toHaveBeenCalled()
		expect(wrapper.findAll('.passkey-item')).toHaveLength(2)
		await click(wrapper, 'Add a passkey')
		expect(wrapper.find('input').attributes('type')).toBe('password')
		expect(wrapper.find('input').element.value).toBe('')
	})

	it('goes back quietly when the browser prompt is closed', async () => {
		createPasskey.mockRejectedValueOnce(Object.assign(new Error('x'), { name: 'NotAllowedError' }))
		const passkeyRegisterBegin = () => Promise.resolve({ data: { data: { ceremony: 'cer', options: {} } } })
		const wrapper = mountPanel({ passkeyRegisterBegin })
		await flushPromises()
		await click(wrapper, 'Add a passkey')
		await wrapper.find('input').setValue('secret')
		await click(wrapper, 'Continue')
		expect(wrapper.text()).toContain('Add a passkey')
		expect(wrapper.text()).not.toContain('NotAllowedError')
	})

	it('tells a refusal by the browser instead of going back quietly', async () => {
		createPasskey.mockRejectedValueOnce(Object.assign(new Error('WebAuthn is not supported on sites with TLS certificate errors.'), { name: 'PasskeyBrowserError', refused: true }))
		const passkeyRegisterBegin = () => Promise.resolve({ data: { data: { ceremony: 'cer', options: {} } } })
		const wrapper = mountPanel({ passkeyRegisterBegin })
		await flushPromises()
		await click(wrapper, 'Add a passkey')
		await wrapper.find('input').setValue('secret')
		await click(wrapper, 'Continue')
		expect(wrapper.text()).toContain('Add a passkey')
		expect(wrapper.text()).toContain('Your browser refused passkeys on this page. If the address shows a certificate warning')
	})

	// :loading stops clicks only: a second Enter while the first runs must not send again
	it.each([
		['Add a passkey', 'passkeyRegisterBegin'],
		['Delete', 'deletePasskey'],
	])('sends once when Enter is pressed twice (%s)', async (label, call) => {
		const pending = vi.fn(() => new Promise(() => {}))
		const wrapper = mountPanel({ [call]: pending })
		await flushPromises()
		await click(wrapper, label)
		const input = wrapper.find('input')
		await input.setValue('secret')
		await input.trigger('keyup', { key: 'Enter' })
		await input.trigger('keyup', { key: 'Enter' })
		await flushPromises()
		expect(pending).toHaveBeenCalledTimes(1)
	})

	it('shows the server error of a wrong password and stays on the password step', async () => {
		const wrapper = mountPanel({ passkeyRegisterBegin: reject(10003, 'wrong password') })
		await flushPromises()
		await click(wrapper, 'Add a passkey')
		await wrapper.find('input').setValue('nope')
		await click(wrapper, 'Continue')
		expect(wrapper.text()).toContain('wrong password')
		expect(createPasskey).not.toHaveBeenCalled()
	})

	it.each([
		['not_https', 'Passkeys need an https:// address with a domain name. Open ReCasaOS at that address to add one.'],
		['ip_address', 'Passkeys need an https:// address with a domain name. Open ReCasaOS at that address to add one.'],
		['unsupported', 'This browser cannot use passkeys.'],
	])('replaces the add button on a page that cannot use them (%s)', async (reason, text) => {
		passkeyUnavailable.mockReturnValue(reason)
		const wrapper = mountPanel()
		await flushPromises()
		expect(wrapper.text()).toContain(text)
		expect(wrapper.text()).not.toContain('Add a passkey')
		expect(wrapper.text()).not.toContain('signs in through')
	})

	it('renames a passkey', async () => {
		const renamePasskey = vi.fn(() => Promise.resolve({ data: {} }))
		const wrapper = mountPanel({ renamePasskey })
		await flushPromises()
		await click(wrapper, 'Rename')
		await wrapper.find('.passkey-item input').setValue('Desk')
		await click(wrapper, 'Save')
		expect(renamePasskey).toHaveBeenCalledWith(1, { name: 'Desk' })
		expect(wrapper.find('.passkey-item').text()).toContain('Desk')
	})

	it('deletes with the password and hands on the new token pair', async () => {
		const token = { access_token: 'a2', refresh_token: 'r2', expires_at: 2 }
		const deletePasskey = vi.fn(() => Promise.resolve({ data: { data: { token, user: { id: 1 } } } }))
		const wrapper = mountPanel({ deletePasskey })
		await flushPromises()
		await click(wrapper, 'Delete')
		await wrapper.find('input').setValue('secret')
		await wrapper.findAll('button.button').at(-1).trigger('click')
		await flushPromises()
		expect(deletePasskey).toHaveBeenCalledWith(1, { password: 'secret' })
		expect(wrapper.emitted('token')).toEqual([[token, null]])
		expect(wrapper.findAll('.passkey-item')).toHaveLength(1)
		expect(wrapper.emitted('change').at(-1)).toEqual([1])
	})
})

describe('confirming with a passkey or a recovery code', () => {
	const confirmWith = async (wrapper, label) => {
		await click(wrapper, label)
		wrapper.findComponent({ name: 'ConfirmIdentity' }).vm.$emit('confirmed', 'tok')
		await flushPromises()
	}

	it('adds a passkey with a confirmation', async () => {
		const passkeyRegisterBegin = vi.fn(() => Promise.resolve({ data: { data: { ceremony: 'cer', options: {} } } }))
		const wrapper = mountPanel({ passkeyRegisterBegin })
		await flushPromises()
		await confirmWith(wrapper, 'Add a passkey')
		expect(passkeyRegisterBegin).toHaveBeenCalledWith({ confirmation: 'tok' })
	})

	it('deletes with a confirmation', async () => {
		const deletePasskey = vi.fn(() => Promise.resolve({ data: { data: {} } }))
		const wrapper = mountPanel({ deletePasskey })
		await flushPromises()
		await confirmWith(wrapper, 'Delete')
		expect(deletePasskey).toHaveBeenCalledWith(1, { confirmation: 'tok' })
		expect(wrapper.findAll('.passkey-item')).toHaveLength(1)
	})

	it('asks no password of an account without one', async () => {
		const wrapper = mountPanel({}, { id: 1, has_password: false })
		await flushPromises()
		await click(wrapper, 'Add a passkey')
		expect(wrapper.find('input').exists()).toBe(false)
		expect(wrapper.text()).not.toContain('Continue')
	})

	it('keeps the last passkey of an account without a password, and says why', async () => {
		const wrapper = mountPanel({ deletePasskey: reject(10024, 'last') }, { id: 1, has_password: false })
		await flushPromises()
		await confirmWith(wrapper, 'Delete')
		expect(wrapper.text()).toContain('Set a password first: this is the last passkey of an account without a password.')
		expect(wrapper.findAll('.passkey-item')).toHaveLength(2)
	})

	// the server would refuse it (10024) after the confirmation is spent: on an IP page, a recovery code
	it('offers no Delete for the only passkey of an account without a password, and says why', async () => {
		const wrapper = mountPanel({ passkeys: () => Promise.resolve({ data: { data: [mine] } }) }, { id: 1, has_password: false })
		await flushPromises()
		const labels = wrapper.findAll('button.button').map(b => b.text())
		expect(labels).not.toContain('Delete')
		expect(labels).toContain('Rename')
		expect(wrapper.text()).toContain('Set a password first: this is the last passkey of an account without a password.')
	})

	it('offers Delete for the only passkey of an account with a password, or of an old saved user', async () => {
		for (const user of [{ id: 1, has_password: true }, { id: 1 }]) {
			const wrapper = mountPanel({ passkeys: () => Promise.resolve({ data: { data: [mine] } }) }, user)
			await flushPromises()
			expect(wrapper.findAll('button.button').map(b => b.text())).toContain('Delete')
			expect(wrapper.text()).not.toContain('Set a password first')
		}
	})
})

describe('inside the dropdown of the account panel', () => {
	it('never lets a click out of its buttons, or the dropdown takes it for an outside click', async () => {
		const outside = vi.fn()
		const wrapper = mount({ components: { PasskeyPanel }, template: '<div @click="outside"><PasskeyPanel /></div>', methods: { outside } }, {
			global: { plugins: [Buefy, i18n], mocks: { $store: { state: { user: { id: 1 } } }, $api: { users: { passkeys: () => Promise.resolve({ data: { data: [mine] } }), renamePasskey: () => Promise.resolve({ data: {} }) } } } },
		})
		await flushPromises()
		for (const label of ['Rename', 'Cancel', 'Delete', 'Cancel', 'Add a passkey', 'Cancel'])
			await click(wrapper, label)
		expect(outside).not.toHaveBeenCalled()
	})
})

describe('the passkeys line of the account panel', () => {
	it('shows the count, or None, and opens the screen 7', () => {
		const src = readFileSync('src/components/account/AccountPanel.vue', 'utf8')
		expect(src).toMatch(/passkey_count \|\| \$t\('No passkeys'\)/)
		expect(src).toMatch(/goto\(7\)/)
		expect(AccountPanel.components.PasskeyPanel).toBeDefined()
		const title = AccountPanel.computed.title.call({ state: 7, $t: s => s })
		expect(title).toBe('Passkeys')
	})
})

describe('the strings', () => {
	it.each(['en_US', 'fr_FR', 'pt_BR'])('exist in %s', (lang) => {
		const json = JSON.parse(readFileSync(`src/assets/lang/${lang}.json`, 'utf8'))
		for (const key of ['Passkeys', 'Add a passkey', 'Passkey', 'A passkey signs in through {origin} only.', 'Passkeys need an https:// address with a domain name. Open ReCasaOS at that address to add one.', 'This browser cannot use passkeys. Open ReCasaOS in a recent browser to add one.', 'Created {date}', 'Works on {domain}', 'Passkey last used {date}', 'Passkey never used', 'No passkeys', 'Confirm your password to delete this passkey. This signs out your other sessions. One already open keeps working for up to 3 hours.', 'Your browser refused passkeys on this page. If the address shows a certificate warning, open ReCasaOS at an address with a trusted certificate.', 'Your browser could not use a passkey. Try again, or sign in with your password.', 'Set a password first: this is the last passkey of an account without a password.'])
			expect(json[key], key).toBeTruthy()
	})
})

// A passkey is feminine in French and Portuguese; the shared None, Last used and Never used are not.
describe('the passkey wording', () => {
	it.each([
		['fr_FR', 'Une passkey ne sert à se connecter que par {origin}.', 'Utilisée le {date}', 'Jamais utilisée', 'Aucune'],
		['pt_BR', 'Uma passkey só serve para entrar por {origin}.', 'Usada pela última vez em {date}', 'Nunca usada', 'Nenhuma'],
	])('agrees with a passkey in %s', (lang, scope, used, never, none) => {
		const json = JSON.parse(readFileSync(`src/assets/lang/${lang}.json`, 'utf8'))
		expect(json['A passkey signs in through {origin} only.']).toBe(scope)
		expect(json['Passkey last used {date}']).toBe(used)
		expect(json['Passkey never used']).toBe(never)
		expect(json['No passkeys']).toBe(none)
	})
})
