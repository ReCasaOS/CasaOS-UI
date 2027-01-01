// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import MetricCards from './MetricCards.vue'

const answer = { data: { data: [{ title: 'Immich', icon: 'i.png', data: { cpu_stats: {}, memory_stats: { usage: 2048, stats: {} } }, previous: null }] } }

function cards(getHardwareUsage) {
	const wrapper = mount(MetricCards, {
		props: { cpu: { percent: 5 }, mem: { total: 4096, used: 2048, usedPercent: 50 }, disk: { size: 10, used: 1 }, canWrite: true, only: ['cpu', 'mem'] },
		global: {
			mocks: { $t: key => key, $asset: path => path, $api: { container: { getHardwareUsage } } },
			stubs: ['b-icon', 'b-dropdown', 'b-dropdown-item'],
		},
	})
	const button = key => wrapper.find(`[data-key="${key}"] .apps-toggle`)
	return { wrapper, button }
}

describe('the apps under the CPU and Memory cards', () => {
	beforeEach(() => vi.useFakeTimers())
	afterEach(() => vi.useRealTimers())

	it('reads nothing until a list is opened, then lists the apps without opening the card', async () => {
		const get = vi.fn(() => Promise.resolve(answer))
		const { wrapper, button } = cards(get)
		expect(get).not.toHaveBeenCalled()

		await button('mem').trigger('click')
		await flushPromises()

		expect(button('mem').attributes('aria-expanded')).toBe('true')
		expect(wrapper.find('[data-key="mem"] .app-list').text()).toContain('Immich')
		expect(wrapper.find('[data-key="cpu"] .app-list').exists()).toBe(false)
		expect(wrapper.emitted('open')).toBeUndefined()
	})

	it('stops reading when the layout takes the open card away', async () => {
		const get = vi.fn(() => Promise.resolve(answer))
		const { wrapper, button } = cards(get)

		await button('cpu').trigger('click')
		await wrapper.setProps({ only: ['mem'] })
		vi.advanceTimersByTime(10000)

		expect(get).toHaveBeenCalledTimes(1)
	})

	it('says a read that failed, and leaves out of the memory an app with no figure', async () => {
		const failed = cards(() => Promise.reject(new Error('down')))
		await failed.button('mem').trigger('click')
		await flushPromises()
		expect(failed.wrapper.find('[data-key="mem"] .app-list').text()).toBe('No measure available')

		const empty = { data: { data: [{ ...answer.data.data[0], data: { cpu_stats: {}, memory_stats: {} } }] } }
		const { wrapper, button } = cards(() => Promise.resolve(empty))
		await button('mem').trigger('click')
		await flushPromises()
		expect(wrapper.find('[data-key="mem"] .app-list').text()).toBe('No app')
	})

	it('reads again while open, and stops once folded or gone', async () => {
		const get = vi.fn(() => Promise.resolve(answer))
		const { wrapper, button } = cards(get)

		await button('cpu').trigger('click')
		vi.advanceTimersByTime(4000)
		expect(get).toHaveBeenCalledTimes(3)

		await button('cpu').trigger('click')
		vi.advanceTimersByTime(4000)
		expect(get).toHaveBeenCalledTimes(3)

		await button('cpu').trigger('click')
		wrapper.unmount()
		vi.advanceTimersByTime(4000)
		expect(get).toHaveBeenCalledTimes(4)
	})
})
