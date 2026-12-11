// @vitest-environment happy-dom

import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { createI18n } from 'vue-i18n'
import TaskManager from './TaskManager.vue'

vi.mock('@/assets/lang', () => ({ default: { en_us: {} } }))
const list = vi.hoisted(() => vi.fn(async () => ({ items: [] })))
vi.mock('@/service/stats', () => ({ statsApi: { list } }))

const i18n = createI18n({ legacy: true, locale: 'en_us', missingWarn: false, fallbackWarn: false, messages: { en_us: {} } })
const stats = { sample: null, speed: null, disks: [], curves: {}, stale: false }

function manager(props = {}) {
	return mount(TaskManager, {
		props: { stats, catalog: [], usage: { restarting: new Set(), error: {} }, ...props },
		global: { plugins: [i18n], mocks: { $store: { getters: { canReadModule: () => false } } }, stubs: { ProcessesPage: true, PerformancePage: true, DetailsPage: true } },
	})
}

describe('the Task Manager\'s readings', () => {
	it('asks the box only while its window is shown, not while it is minimised', async () => {
		list.mockClear()
		const wrapper = manager({ active: false })
		await flushPromises()
		expect(list).not.toHaveBeenCalled()
		await wrapper.setProps({ active: true })
		await flushPromises()
		expect(list).toHaveBeenCalledWith('app_management')
		wrapper.unmount()
	})

	it('asks for the virtual machines only for an account that may see them', async () => {
		list.mockClear()
		const wrapper = manager()
		await flushPromises()
		expect(list.mock.calls.map(call => call[0])).toEqual(['app_management'])
		wrapper.unmount()
	})
})
