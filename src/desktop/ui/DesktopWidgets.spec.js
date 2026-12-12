// @vitest-environment happy-dom

import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import i18n from '@/plugins/i18n'
import DesktopWidgets from './DesktopWidgets.vue'

vi.mock('@/assets/lang', () => ({ default: { en_us: {} } }))
vi.mock('@/service/apiWidgets', () => ({
	listWidgets: vi.fn(async () => ({ widgets: [{ id: 'abcd1234', recipe: { name: 'Now playing' } }] })),
	widgetCard: vi.fn(async () => ({ title: 'Now playing', rows: [] })),
}))
vi.mock('@/components/moduleCards/ModuleCard.vue', () => ({ default: { name: 'ModuleCard', props: ['module', 'source'], template: '<div class="card-stub">{{ module.title }}</div>' } }))

const { listWidgets } = await import('@/service/apiWidgets')

function widgets(isAdmin) {
	return mount(DesktopWidgets, {
		global: { plugins: [i18n], mocks: { $store: { getters: { isAdmin }, state: { roleConfirmed: true } }, $EventBus: { $on: vi.fn(), $off: vi.fn() } } },
	})
}

describe('the API widgets on the desktop', () => {
	it('shows an owner\'s widgets as cards', async () => {
		const wrapper = widgets(true)
		await flushPromises()
		expect(wrapper.findAll('.card-stub').length).toBeGreaterThan(0)
	})

	it('shows nothing and asks nothing for another account', async () => {
		listWidgets.mockClear()
		const wrapper = widgets(false)
		await flushPromises()
		expect(wrapper.find('.card-stub').exists()).toBe(false)
		expect(listWidgets).not.toHaveBeenCalled()
	})
})
