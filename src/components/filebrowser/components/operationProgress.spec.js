// @vitest-environment happy-dom

import { mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextRate, remainingSeconds, shortDuration } from './operationProgress'
import OperationStatusItem from './OperationStatusItem.vue'

const t = (key, params) => (params ? key.replace(/\{(\w+)\}/g, (_, k) => params[k]) : key)

describe('the remaining time of a file task (CasaOS#335)', () => {
	it('is unknown until two samples moved forward', () => {
		expect(nextRate(null, null, { processed: 0, at: 0 })).toBeNull()
		expect(nextRate(null, { processed: 10, at: 0 }, { processed: 10, at: 3000 })).toBeNull()
		expect(remainingSeconds(null, 10, 100)).toBeNull()
	})

	it('follows the speed between two events, smoothed', () => {
		const rate = nextRate(null, { processed: 0, at: 0 }, { processed: 300, at: 3000 })
		expect(rate).toBe(100)
		expect(remainingSeconds(rate, 300, 1300)).toBe(10)
		expect(nextRate(rate, { processed: 300, at: 3000 }, { processed: 1200, at: 6000 })).toBeCloseTo(160)
	})

	it('is not shown without a total, or once all is done', () => {
		expect(remainingSeconds(100, 0, 0)).toBeNull()
		expect(remainingSeconds(100, 100, 100)).toBeNull()
	})

	it('reads in its largest unit', () => {
		expect(shortDuration(0.2, t)).toBe('~1 s')
		expect(shortDuration(45, t)).toBe('~45 s')
		expect(shortDuration(250, t)).toBe('~4 min')
		expect(shortDuration(7300, t)).toBe('~2 h')
	})
})

describe('a file task in the list (CasaOS#335)', () => {
	afterEach(() => vi.useRealTimers())

	const item = data => mount(OperationStatusItem, {
		props: { data: { finished: false, processing_path: '/DATA/a', type: 'copy', ...data } },
		global: { plugins: [Buefy], mocks: { $t: t } },
	})

	it('says the bytes, the items and the time left', async () => {
		vi.useFakeTimers()
		vi.setSystemTime(0)
		const wrapper = item({ processed_size: 0, total_size: 10 * 1024 ** 3, items_done: 0, items_total: 12 })
		vi.setSystemTime(3000)
		await wrapper.setProps({ data: { ...wrapper.props('data'), processed_size: 1024 ** 3, items_done: 3 } })
		const details = wrapper.find('[data-progress-details]').text()
		expect(details).toBe('1 GB of 10 GB · 3 of 12 items · ~27 s left')
		expect(wrapper.find('.progress').attributes('value')).toBe('10')
	})

	it('moves without a percent when the total is not known, and leaves out a count an old core does not send', () => {
		const wrapper = item({ processed_size: 0, total_size: 0 })
		expect(wrapper.find('.progress').attributes('value')).toBeUndefined()
		expect(wrapper.find('[data-progress-details]').text()).toBe('')
	})

	it('says a link that points to nothing was left out, and the operation failed for an unknown code', () => {
		expect(item({ status: 'FAILED', finished: true, error: 'broken_link' }).text()).toContain('A link that points to nothing was left out: the rest was copied.')
		expect(item({ status: 'FAILED', finished: true, error: 'link_in_path' }).text()).toContain('This path goes through a link that Files does not follow. Open the real folder instead.')
		expect(item({ status: 'FAILED', finished: true, error: 'io_error' }).text()).toContain('The disk answered a read or write error: check it for errors.')
		expect(item({ status: 'FAILED', finished: true, error: 'nope' }).text()).toContain('The operation failed.')
	})
})
