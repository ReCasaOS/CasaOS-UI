// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { describe, expect, it, vi } from 'vitest'
import AppStoreSourceManagement from './AppStoreSourceManagement.vue'

const STORES = [
	{ id: 1, url: 'https://github.com/ReCasaOS/_appstore/archive/main.zip' },
	{ id: 2, url: 'https://example.com/linuxserver.zip' },
]

async function open() {
	const wrapper = mount(AppStoreSourceManagement, {
		props: { totalApps: 6 },
		global: {
			plugins: [Buefy],
			// not `mocks`: the component reads these in setup(), before mocks are applied
			config: {
				globalProperties: {
					$t: key => key,
					$socket: { $subscribe: vi.fn(), $unsubscribe: vi.fn() },
					$openAPI: { appManagement: { appStore: { appStoreList: () => Promise.resolve({ status: 200, data: { data: STORES.map(store => ({ ...store })) } }) } } },
				},
			},
		},
	})
	await flushPromises()
	return wrapper
}

describe('the installed stores', () => {
	// CasaOS#304: cut on the left on an iPhone; a fixed menu inside the store's scrolling body is the likely cause
	it('lists them in a menu under the button, not in a window fixed to the screen', async () => {
		const wrapper = await open()
		await wrapper.find('.source-dropdown .dropdown-trigger').trigger('click')

		// Buefy opens it from a timer
		await vi.waitFor(() => expect(wrapper.find('.source-dropdown').classes()).toContain('is-active'))
		expect(wrapper.find('.source-dropdown').classes()).toContain('is-bottom-left')
		expect(wrapper.find('.source-dropdown').classes()).not.toContain('is-mobile-modal')
		expect(wrapper.find('.source-dropdown .background').exists()).toBe(false)
		expect(wrapper.find('.source-dropdown').text()).toContain('linuxserver.zip')
	})
})
