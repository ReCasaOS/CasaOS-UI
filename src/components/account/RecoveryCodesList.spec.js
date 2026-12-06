// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { afterEach, describe, expect, it, vi } from 'vitest'
import RecoveryCodesList from '@/components/account/RecoveryCodesList.vue'
import i18n from '@/plugins/i18n'

vi.mock('@/assets/lang', async () => ({ default: { en_us: (await import('@/assets/lang/en_US.json')).default } }))

const codes = Array.from({ length: 8 }, (_, i) => `abcd${i}-efgh${i}`)
const mountIt = () => mount(RecoveryCodesList, { props: { codes }, global: { plugins: [Buefy, i18n] } })
const button = (wrapper, label) => wrapper.findAll('button.button').find(b => b.text() === label)

describe('recoveryCodesList', () => {
	afterEach(() => {
		vi.useRealTimers()
		vi.restoreAllMocks()
	})

	it('shows the eight codes', () => {
		const text = mountIt().find('pre').text()
		for (const c of codes) {
			expect(text).toContain(c)
		}
	})

	// as FileSaver.js does: Safari and some Firefox drop a download whose anchor is not in the page, or whose file goes at once
	it('downloads recovery-codes.txt with one code per line, from an anchor in the page, and lets the file go a moment later', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout'] })
		let blob
		URL.createObjectURL = vi.fn((b) => {
			blob = b
			return 'blob:x'
		})
		URL.revokeObjectURL = vi.fn()
		let inPage
		const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () {
			inPage = this.isConnected
		})
		await button(mountIt(), 'Download').trigger('click')
		expect(click).toHaveBeenCalledTimes(1)
		expect(click.mock.contexts[0].download).toBe('recovery-codes.txt')
		expect(inPage).toBe(true)
		expect(click.mock.contexts[0].isConnected).toBe(false)
		expect(URL.revokeObjectURL).not.toHaveBeenCalled()
		vi.advanceTimersByTime(1000)
		expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:x')
		vi.useRealTimers()
		expect((await blob.text()).trim().split('\n')).toEqual(codes)
	})

	it('emits done', async () => {
		const wrapper = mountIt()
		await button(wrapper, 'I have saved these codes').trigger('click')
		expect(wrapper.emitted('done')).toHaveLength(1)
	})
})
