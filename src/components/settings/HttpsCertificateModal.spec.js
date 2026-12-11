// @vitest-environment happy-dom

import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { describe, expect, it, vi } from 'vitest'
import HttpsCertificateModal from './HttpsCertificateModal.vue'

const answer = data => vi.fn(() => Promise.resolve({ data: { success: 200, data } }))
// a call that got no answer at all: no response, as axios rejects on a network error or a timeout
const lost = () => vi.fn(() => Promise.reject(new Error('Network Error')))
const refuse = message => vi.fn(() => Promise.reject(Object.assign(new Error('400'), { response: { data: { message } } })))

const imported = { names: ['nas.example.com', '192.168.1.10'], issuer: 'Home CA', not_after: '2027-03-01T00:00:00Z', expired: false }

async function open(sys = {}, protocol = 'https:') {
	const wrapper = mount(HttpsCertificateModal, {
		global: {
			plugins: [Buefy],
			mocks: {
				$t: (key, params) => (params ? key.replace(/\{(\w+)\}/g, (_, k) => params[k]) : key),
				$protocol: protocol,
				$baseIp: 'box.lan',
				$buefy: { dialog: { confirm: opts => opts.onConfirm() } },
				$api: {
					sys: {
						getCertificate: answer(null),
						getHttpsRedirect: answer(false),
						getHttpsPort: answer('443'),
						importCertificate: answer(imported),
						removeCertificate: answer(null),
						setHttpsRedirect: answer(null),
						...sys,
					},
				},
			},
		},
	})
	await flushPromises()
	return wrapper
}

describe('the HTTPS certificate settings', () => {
	it('imports the pasted chain and key, then shows its names and end date, and forgets the key', async () => {
		const importCertificate = answer(imported)
		const wrapper = await open({ importCertificate })
		expect(wrapper.find('[data-cert-current]').exists()).toBe(false)
		expect(wrapper.find('[data-cert-redirect] input').element.disabled).toBe(true)

		await wrapper.find('textarea[data-cert-chain]').setValue('-----BEGIN CERTIFICATE-----\nA\n-----END CERTIFICATE-----\n')
		await wrapper.find('textarea[data-cert-key]').setValue('-----BEGIN PRIVATE KEY-----\nB\n-----END PRIVATE KEY-----\n')
		await wrapper.find('[data-cert-import]').trigger('click')
		await flushPromises()

		expect(importCertificate).toHaveBeenCalledWith({
			certificate: '-----BEGIN CERTIFICATE-----\nA\n-----END CERTIFICATE-----\n',
			key: '-----BEGIN PRIVATE KEY-----\nB\n-----END PRIVATE KEY-----\n',
		})
		expect(wrapper.find('[data-cert-names]').text()).toBe('nas.example.com, 192.168.1.10')
		expect(wrapper.find('[data-cert-end]').text()).toContain('Valid until')
		expect(wrapper.find('textarea[data-cert-key]').element.value).toBe('')
		expect(wrapper.find('textarea[data-cert-key]').attributes('spellcheck')).toBe('false')
		expect(wrapper.find('[data-cert-redirect] input').element.disabled).toBe(false)
	})

	it('says why the gateway refused the pair, and keeps what was pasted', async () => {
		const wrapper = await open({ importCertificate: refuse('the private key does not belong to the first certificate') })
		await wrapper.find('textarea[data-cert-chain]').setValue('chain')
		await wrapper.find('textarea[data-cert-key]').setValue('key')
		await wrapper.find('[data-cert-import]').trigger('click')
		await flushPromises()

		expect(wrapper.find('[data-cert-error]').text()).toBe('The certificate was not imported: the private key does not belong to the first certificate')
		expect(wrapper.find('textarea[data-cert-key]').element.value).toBe('key')
	})

	it('reads a chosen file into its field', async () => {
		const wrapper = await open()
		const input = wrapper.find('[data-cert-chain-file]')
		Object.defineProperty(input.element, 'files', { value: [new File(['-----BEGIN CERTIFICATE-----'], 'fullchain.pem')] })
		await input.trigger('change')
		await flushPromises()

		expect(wrapper.find('textarea[data-cert-chain]').element.value).toBe('-----BEGIN CERTIFICATE-----')

		const key = wrapper.find('[data-cert-key-file]')
		Object.defineProperty(key.element, 'files', { value: [{ size: 10, text: () => Promise.reject(new Error('gone')) }] })
		await key.trigger('change')
		await flushPromises()
		expect(wrapper.find('[data-cert-error]').text()).toBe('This file could not be read.')
	})

	it('shows an expired certificate as expired, and does not offer to turn the redirect on for it', async () => {
		const wrapper = await open({ getCertificate: answer({ ...imported, expired: true }) })

		expect(wrapper.find('[data-cert-end]').classes()).toContain('has-text-danger')
		expect(wrapper.find('[data-cert-end]').text()).toContain('Expired on')
		expect(wrapper.find('[data-cert-redirect] input').element.disabled).toBe(true)

		// a redirect left on can still be turned off
		const left = await open({ getCertificate: answer({ ...imported, expired: true }), getHttpsRedirect: answer(true) })
		expect(left.find('[data-cert-redirect] input').element.disabled).toBe(false)
	})

	it('turns the redirect on, and back off when the gateway refuses', async () => {
		const setHttpsRedirect = answer(null)
		const wrapper = await open({ getCertificate: answer(imported), setHttpsRedirect })
		await wrapper.find('[data-cert-redirect] input').setValue(true)
		await flushPromises()
		expect(setHttpsRedirect).toHaveBeenCalledWith(true)
		expect(wrapper.vm.redirect).toBe(true)

		const refused = await open({ getCertificate: answer(imported), setHttpsRedirect: refuse('HTTPS is not served on a port of its own: turn the HTTPS port on first') })
		await refused.find('[data-cert-redirect] input').setValue(true)
		await flushPromises()
		expect(refused.vm.redirect).toBe(false)
		expect(refused.find('[data-cert-error]').text()).toContain('turn the HTTPS port on first')
	})

	it('removes the certificate after a confirmation, and the redirect goes with it', async () => {
		const removeCertificate = answer(null)
		const wrapper = await open({ getCertificate: answer(imported), getHttpsRedirect: answer(true), removeCertificate })
		await wrapper.find('[data-cert-remove]').trigger('click')
		await flushPromises()

		expect(removeCertificate).toHaveBeenCalled()
		expect(wrapper.find('[data-cert-current]').exists()).toBe(false)
		expect(wrapper.vm.redirect).toBe(false)
	})

	it('takes no key over plain HTTP, and links to the HTTPS port instead', async () => {
		const plain = await open({ getHttpsPort: answer('8443') }, 'http:')
		expect(plain.find('[data-cert-https]').attributes('href')).toBe('https://box.lan:8443')
		expect(plain.find('textarea[data-cert-key]').element.disabled).toBe(true)
		expect(plain.find('[data-cert-import]').element.disabled).toBe(true)

		expect((await open({}, 'http:')).find('[data-cert-https]').attributes('href')).toBe('https://box.lan')
		const off = await open({ getHttpsPort: answer('0') }, 'http:')
		expect(off.find('[data-cert-https]').exists()).toBe(false)
		expect(off.find('[data-cert-plain]').text()).toContain('Turn the HTTPS port on')

		const secure = await open({}, 'https:')
		expect(secure.find('[data-cert-plain]').exists()).toBe(false)
		expect(secure.find('textarea[data-cert-key]').element.disabled).toBe(false)
	})

	it('says when the gateway cannot be asked, and offers no form', async () => {
		const wrapper = await open({ getCertificate: refuse('not found'), getHttpsRedirect: refuse('not found') })
		expect(wrapper.find('[data-cert-error]').text()).toBe('The certificate could not be loaded: not found')
		expect(wrapper.find('[data-cert-chain]').exists()).toBe(false)
	})

	it('still lets a redirect that is on be turned off when the certificate does not read', async () => {
		const wrapper = await open({ getCertificate: refuse('the imported certificate does not read'), getHttpsRedirect: answer(true) })
		expect(wrapper.find('[data-cert-error]').text()).toContain('does not read')
		expect(wrapper.find('[data-cert-redirect] input').element.disabled).toBe(false)
		expect(wrapper.find('textarea[data-cert-chain]').exists()).toBe(true)
	})

	it('shows what the gateway holds after a call whose answer was lost', async () => {
		const getHttpsRedirect = vi.fn()
			.mockResolvedValueOnce({ data: { success: 200, data: false } })
			.mockResolvedValue({ data: { success: 200, data: true } })
		// the certificate no longer reads afterwards: the redirect read stands on its own
		const getCertificate = vi.fn()
			.mockResolvedValueOnce({ data: { success: 200, data: imported } })
			.mockRejectedValue(new Error('Network Error'))
		const wrapper = await open({ getCertificate, getHttpsRedirect, setHttpsRedirect: lost() })
		await wrapper.find('[data-cert-redirect] input').setValue(true)
		await flushPromises()

		expect(wrapper.find('[data-cert-error]').text()).toContain('did not answer')
		expect(wrapper.vm.redirect).toBe(true)
	})

	it('takes the key off the page when an import gets no answer, and keeps it after a refusal', async () => {
		const importCertificate = vi.fn()
			.mockRejectedValueOnce(Object.assign(new Error('400'), { response: { data: { message: 'the key does not match the certificate' } } }))
			.mockRejectedValue(new Error('Network Error'))
		const wrapper = await open({ importCertificate })
		await wrapper.find('textarea[data-cert-chain]').setValue('chain')
		await wrapper.find('textarea[data-cert-key]').setValue('key')
		await wrapper.find('[data-cert-import]').trigger('click')
		await flushPromises()
		expect(wrapper.find('textarea[data-cert-key]').element.value).toBe('key')

		await wrapper.find('[data-cert-import]').trigger('click')
		await flushPromises()
		expect(wrapper.find('[data-cert-error]').text()).toContain('did not answer')
		expect(wrapper.find('textarea[data-cert-key]').element.value).toBe('')
		expect(wrapper.find('textarea[data-cert-chain]').element.value).toBe('chain')
	})

	it('fills a field from the last file chosen, even when an earlier one reads slower', async () => {
		let finishFirst
		const wrapper = await open()
		const input = wrapper.find('[data-cert-chain-file]')
		const choose = (file) => {
			Object.defineProperty(input.element, 'files', { value: [file], configurable: true })
			return input.trigger('change')
		}
		await choose({ size: 10, text: () => new Promise((resolve) => {
			finishFirst = resolve
		}) })
		await choose({ size: 10, text: () => Promise.resolve('second') })
		await flushPromises()
		finishFirst('first')
		await flushPromises()

		expect(wrapper.find('textarea[data-cert-chain]').element.value).toBe('second')
	})

	it('drops a key file still being read when the import starts', async () => {
		let finish
		const wrapper = await open()
		const input = wrapper.find('[data-cert-key-file]')
		Object.defineProperty(input.element, 'files', { value: [{ size: 10, text: () => new Promise((resolve) => {
			finish = resolve
		}) }] })
		await input.trigger('change')
		await wrapper.find('textarea[data-cert-chain]').setValue('chain')
		await wrapper.find('textarea[data-cert-key]').setValue('key')
		await wrapper.find('[data-cert-import]').trigger('click')
		await flushPromises()
		finish('-----BEGIN PRIVATE KEY-----')
		await flushPromises()

		expect(wrapper.find('textarea[data-cert-key]').element.value).toBe('')
	})
})
