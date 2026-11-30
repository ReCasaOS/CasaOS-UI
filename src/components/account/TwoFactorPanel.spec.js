// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import Buefy from 'buefy'
import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import i18n from '@/plugins/i18n'
import TwoFactorPanel from '@/components/account/TwoFactorPanel.vue'

vi.mock('@/assets/lang', () => ({ default: { en_us: {} } }))
vi.mock('qrcode', () => ({ toDataURL: vi.fn(() => Promise.resolve('data:image/png;base64,QQ==')) }))

const codes = ['aaaaa-11111', 'bbbbb-22222', 'ccccc-33333', 'ddddd-44444', 'eeeee-55555', 'fffff-66666', 'ggggg-77777', 'hhhhh-88888']

const reject = (success, message) => () => Promise.reject(Object.assign(new Error(message), { response: { status: 400, data: { success, message } } }))

function mountPanel(totpEnabled, users, attachTo) {
	return mount(TwoFactorPanel, {
		attachTo,
		global: {
			plugins: [Buefy, i18n],
			mocks: {
				$api: { users },
				$store: { state: { user: { id: 1, username: 'root', totp_enabled: totpEnabled } } },
				$buefy: { toast: { open: vi.fn() } },
			},
		},
	})
}

async function fill(wrapper, value) {
	await wrapper.find('input').setValue(value)
	await wrapper.findAll('button.button').at(-1).trigger('click')
	await flushPromises()
}

describe('twoFactorPanel', () => {
	it('walks from the password to the QR code to the recovery codes', async () => {
		const setup2FA = vi.fn(() => Promise.resolve({ data: { success: 200, data: { secret: 'ABC', otpauth_url: 'otpauth://totp/CasaOS:root?secret=ABC' } } }))
		const enable2FA = vi.fn(() => Promise.resolve({ data: { success: 200, data: { recovery_codes: codes } } }))
		const wrapper = mountPanel(false, { setup2FA, enable2FA })

		await fill(wrapper, 'secret')
		expect(setup2FA).toHaveBeenCalledWith({ password: 'secret' })
		expect(wrapper.find('img').attributes('src')).toMatch(/^data:image\/png/)
		expect(wrapper.find('pre').text()).toBe('ABC')

		await fill(wrapper, '123456')
		expect(enable2FA).toHaveBeenCalledWith({ code: '123456' })
		expect(wrapper.emitted('change')).toEqual([[true]])
		const shown = wrapper.find('pre').text()
		codes.forEach(code => expect(shown).toContain(code))
		wrapper.unmount()
	})

	it('renders the QR square, at its natural size, with a full quiet zone', async () => {
		const { toDataURL } = await import('qrcode')
		const setup2FA = () => Promise.resolve({ data: { success: 200, data: { secret: 'ABC', otpauth_url: 'otpauth://totp/CasaOS:root?secret=ABC' } } })
		const wrapper = mountPanel(false, { setup2FA })
		await fill(wrapper, 'secret')

		// margin 4 is the quiet zone the QR spec asks for; toDataURL still paints
		// it opaque white, so the code survives the dark panel behind it.
		expect(toDataURL).toHaveBeenCalledWith('otpauth://totp/CasaOS:root?secret=ABC', { margin: 4, width: 192 })

		// happy-dom does no layout and never compiles the scoped SCSS, so it cannot
		// show the 192x28 band Bulma's `.navbar-item img { max-height: 1.75rem }`
		// produced. What it can hold is the hooks the fix needs: the .qr class the
		// override targets, and the square size attributes it lets through.
		const img = wrapper.find('img')
		expect(img.classes()).toContain('qr')
		// The class alone proves nothing: the rule behind it is the whole fix.
		// Bulma caps a .navbar-item image at 1.75rem and the panel is rendered in
		// the top bar's dropdown, so without max-height: none the QR comes back as
		// a 192x28 band. happy-dom applies no stylesheet, so the rule is read as text
		// (from the project root: import.meta.url is not a file URL under happy-dom).
		const style = readFileSync('src/components/account/TwoFactorPanel.vue', 'utf8')
		expect(style).toMatch(/\.qr\s*\{[^}]*max-height:\s*none/)
		expect(img.attributes('width')).toBe('192')
		expect(img.attributes('height')).toBe('192')
		wrapper.unmount()
	})

	it('keeps the QR code on screen when the code is wrong', async () => {
		const setup2FA = () => Promise.resolve({ data: { success: 200, data: { secret: 'ABC', otpauth_url: 'otpauth://x' } } })
		const wrapper = mountPanel(false, { setup2FA, enable2FA: reject(10015, 'wrong code') })
		await fill(wrapper, 'secret')
		await fill(wrapper, '000000')
		expect(wrapper.find('img').exists()).toBe(true)
		expect(wrapper.text()).toContain('wrong code')
		expect(wrapper.emitted('change')).toBeUndefined()
		wrapper.unmount()
	})

	it('sends only the active factor when disabling, and focuses the field it swaps in', async () => {
		const disable2FA = vi.fn(() => Promise.resolve({ data: { success: 200 } }))
		const wrapper = mountPanel(true, { disable2FA }, document.body)
		await wrapper.find('input').setValue('secret')
		await wrapper.find('a').trigger('click')
		await flushPromises()
		expect(document.activeElement).toBe(wrapper.find('input').element)
		await wrapper.findAll('button.button').at(-1).trigger('click')
		await flushPromises()
		expect(disable2FA).not.toHaveBeenCalled()
		await fill(wrapper, '123456')
		expect(disable2FA).toHaveBeenCalledWith({ code: '123456' })
		wrapper.unmount()
	})

	it('hands on the tokens the change answers with, the other sessions having ended', async () => {
		const token = { access_token: 'a4', refresh_token: 'r4', expires_at: 4 }
		const disable2FA = () => Promise.resolve({ data: { success: 200, data: { token } } })
		const off = mountPanel(true, { disable2FA })
		await fill(off, 'secret')
		expect(off.emitted('token')).toEqual([[token]])
		off.unmount()

		const setup2FA = () => Promise.resolve({ data: { success: 200, data: { secret: 'ABC', otpauth_url: 'otpauth://x' } } })
		const enable2FA = () => Promise.resolve({ data: { success: 200, data: { recovery_codes: codes, token } } })
		const on = mountPanel(false, { setup2FA, enable2FA })
		await fill(on, 'secret')
		await fill(on, '123456')
		expect(on.emitted('token')).toEqual([[token]])
		on.unmount()
	})

	it('disables with the password', async () => {
		const disable2FA = vi.fn(() => Promise.resolve({ data: { success: 200 } }))
		const wrapper = mountPanel(true, { disable2FA })
		await fill(wrapper, 'secret')
		expect(disable2FA).toHaveBeenCalledWith({ password: 'secret' })
		expect(wrapper.emitted('change')).toEqual([[false]])
		expect(wrapper.emitted('done')).toHaveLength(1)
		wrapper.unmount()
	})
})
