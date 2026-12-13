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
	it('says a list it could not read, rather than nothing running, and keeps the last one it read', async () => {
		list.mockReset()
		list.mockRejectedValueOnce(new Error('offline'))
		const wrapper = manager()
		await flushPromises()
		expect(wrapper.vm.failed).toBe(true)
		list.mockResolvedValueOnce({ items: [{ id: 'j1', kind: 'app-container', app: 'jellyfin', name: 'jellyfin / app', state: 'running' }] })
		await wrapper.vm.read()
		expect(wrapper.vm.failed).toBe(false)
		expect(wrapper.vm.items).toHaveLength(1)
		// the box fails again: the list stays, said to be old
		list.mockRejectedValueOnce(new Error('offline'))
		await wrapper.vm.read()
		expect(wrapper.vm.items).toHaveLength(1)
		expect(wrapper.vm.failed).toBe(true)
		wrapper.unmount()
		list.mockImplementation(async () => ({ items: [] }))
	})

	it('drops a reading that a later one overtook', async () => {
		list.mockReset()
		list.mockImplementation(async () => ({ items: [] }))
		const wrapper = manager({ active: false })
		await flushPromises()
		let slow
		list.mockImplementationOnce(() => new Promise((resolve) => {
			slow = resolve
		}))
		const first = wrapper.vm.read()
		list.mockResolvedValueOnce({ items: [{ id: 'j1', kind: 'app-container', app: 'jellyfin', name: 'jellyfin / app', state: 'running' }] })
		await wrapper.vm.read()
		slow({ items: [] })
		await first
		expect(wrapper.vm.items).toHaveLength(1)
		wrapper.unmount()
	})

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
