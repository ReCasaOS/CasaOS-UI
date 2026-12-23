// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { describe, expect, it, vi } from 'vitest'
import RecoveryCodesPanel from '@/components/account/RecoveryCodesPanel.vue'
import i18n from '@/plugins/i18n'
import { clearSession, sameSession, saveTokens, startSession } from '@/service/session'

vi.mock('@/assets/lang', async () => ({ default: { en_us: (await import('@/assets/lang/en_US.json')).default } }))

const codes = Array.from({ length: 8 }, (_, i) => `abcd${i}-efgh${i}`)
const ConfirmIdentity = { props: ['modelValue'], emits: ['confirmed', 'update:modelValue', 'submit'], template: '<div><input class="pw" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)"><button class="stub-confirm" @click="$emit(\'confirmed\', \'tok\')">confirm</button></div>' }

function mountPanel(newRecoveryCodes, hasPassword = false) {
	return mount(RecoveryCodesPanel, {
		global: {
			plugins: [Buefy, i18n],
			stubs: { ConfirmIdentity },
			mocks: { $store: { state: { user: { id: 1, has_password: hasPassword } } }, $api: { users: { newRecoveryCodes } } },
		},
	})
}

describe('recoveryCodesPanel', () => {
	it('says first that new codes replace the old ones', () => {
		expect(mountPanel(vi.fn()).text()).toContain('8 new recovery codes replace the old ones, which stop working.')
	})

	it('says the other sessions end only where the codes stand for the password', () => {
		expect(mountPanel(vi.fn()).text()).toContain('This signs out your other sessions.')
		expect(mountPanel(vi.fn(), true).text()).not.toContain('This signs out your other sessions.')
	})

	it('hands up the pair this session goes on with, when the box gives one', async () => {
		const token = { access_token: 'a2', refresh_token: 'r2', expires_at: 2 }
		const newRecoveryCodes = vi.fn(() => Promise.resolve({ data: { data: { recovery_codes: codes, token } } }))
		const wrapper = mountPanel(newRecoveryCodes)
		await wrapper.find('.stub-confirm').trigger('click')
		await flushPromises()
		expect(wrapper.emitted('token')).toEqual([[token, 0]])
		expect(wrapper.find('pre').text()).toBe(codes.join('\n'))
	})

	// the answer is told with the session mark its request began under: the account panel keeps the pair only if the mark is still the page's
	it('marks the pair with the session the request began under', async () => {
		const token = { access_token: 'a2', refresh_token: 'r2', expires_at: 2 }
		const run = async (during) => {
			const wrapper = mountPanel(vi.fn(() => {
				during()
				return Promise.resolve({ data: { data: { recovery_codes: codes, token } } })
			}))
			await wrapper.find('.stub-confirm').trigger('click')
			await flushPromises()
			return wrapper.emitted('token').at(-1)[1]
		}
		const refreshed = await run(() => saveTokens({ access_token: 'ar', refresh_token: 'rr', expires_at: 9 }))
		expect(sameSession(refreshed)).toBe(true)
		const replaced = await run(() => {
			clearSession()
			startSession({ access_token: 'b1', refresh_token: 'rb', expires_at: 1 }, { username: 'b' })
		})
		expect(sameSession(replaced)).toBe(false)
	})

	it('confirms, then shows the new codes once', async () => {
		const newRecoveryCodes = vi.fn(() => Promise.resolve({ data: { data: { recovery_codes: codes } } }))
		const wrapper = mountPanel(newRecoveryCodes)
		await wrapper.find('.stub-confirm').trigger('click')
		await flushPromises()
		expect(newRecoveryCodes).toHaveBeenCalledWith({ confirmation: 'tok' })
		expect(wrapper.emitted('busy')).toEqual([[true], [false]])
		expect(wrapper.emitted('codes')).toEqual([[true]])
		expect(wrapper.emitted('token')).toBeUndefined()
		expect(wrapper.find('pre').text()).toBe(codes.join('\n'))
		expect(wrapper.text()).not.toContain('replace the old ones')
		await wrapper.findAll('button.button').find(b => b.text() === 'I have saved these codes').trigger('click')
		expect(wrapper.emitted('done')).toHaveLength(1)
	})

	it('takes the typed password too', async () => {
		const newRecoveryCodes = vi.fn(() => Promise.resolve({ data: { data: { recovery_codes: codes } } }))
		const wrapper = mountPanel(newRecoveryCodes, true)
		await wrapper.find('.pw').setValue('secret1')
		await wrapper.findAll('button.button').find(b => b.text() === 'Continue').trigger('click')
		await flushPromises()
		expect(newRecoveryCodes).toHaveBeenCalledWith({ password: 'secret1' })
		expect(wrapper.find('pre').exists()).toBe(true)
	})

	it('says why when it is refused, and shows no codes', async () => {
		const newRecoveryCodes = vi.fn(() => Promise.reject(Object.assign(new Error('x'), { response: { data: { message: 'Invalid password' } } })))
		const wrapper = mountPanel(newRecoveryCodes)
		await wrapper.find('.stub-confirm').trigger('click')
		await flushPromises()
		expect(wrapper.text()).toContain('Invalid password')
		expect(wrapper.find('pre').exists()).toBe(false)
	})
})
