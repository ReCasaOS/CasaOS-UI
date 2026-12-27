// @vitest-environment happy-dom

import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { describe, expect, it, vi } from 'vitest'
import ChecksumModal from '@/components/filebrowser/modals/ChecksumModal.vue'
import i18n from '@/plugins/i18n'

const copy = vi.hoisted(() => vi.fn())
vi.mock('clipboard-copy', () => ({ default: copy }))
vi.mock('@/assets/lang', async () => ({ default: { en_us: (await import('@/assets/lang/en_US.json')).default } }))

const SUM = 'a'.repeat(64)

function modal(checksum) {
	const toast = vi.fn()
	const wrapper = mount(ChecksumModal, {
		props: { item: { name: 'a.iso', path: '/DATA/a.iso' } },
		global: { plugins: [Buefy, i18n], mocks: { $api: { file: { checksum } }, $buefy: { toast: { open: toast } } } },
	})
	return { wrapper, toast }
}

describe('the checksum of a file in Files (CasaOS#325)', () => {
	it('asks the box for the file, shows the value and copies it', async () => {
		const checksum = vi.fn(() => Promise.resolve({ data: { data: { checksum: SUM } } }))
		const { wrapper, toast } = modal(checksum)
		expect(wrapper.text()).toContain('Calculating the checksum…')
		await flushPromises()

		expect(checksum).toHaveBeenCalledWith('/DATA/a.iso', expect.any(AbortSignal))
		expect(wrapper.find('input').element.value).toBe(SUM)
		await wrapper.findAll('button').find(b => b.text() === 'Copy').trigger('click')
		expect(copy).toHaveBeenCalledWith(SUM)
		expect(toast).toHaveBeenCalled()
	})

	it('does not say it copied when the clipboard refuses', async () => {
		copy.mockRejectedValueOnce(new Error('denied'))
		const { wrapper, toast } = modal(() => Promise.resolve({ data: { data: { checksum: SUM } } }))
		await flushPromises()
		await wrapper.findAll('button').find(b => b.text() === 'Copy').trigger('click')
		await flushPromises()
		expect(toast).toHaveBeenCalledWith(expect.objectContaining({ type: 'is-danger' }))
		expect(toast).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'is-success' }))
	})

	it('says so when the box cannot calculate it', async () => {
		const { wrapper } = modal(() => Promise.reject(new Error('refused')))
		await flushPromises()
		expect(wrapper.text()).toContain('The checksum could not be calculated')
	})

	it('cancels the request when the window closes, without an error', async () => {
		let signal
		const { wrapper } = modal((_, s) => new Promise((_resolve, reject) => {
			signal = s
			s.addEventListener('abort', () => reject(new Error('canceled')))
		}))
		wrapper.unmount()
		await flushPromises()
		expect(signal.aborted).toBe(true)
	})
})
