// @vitest-environment happy-dom

import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import events from '@/events/events'
import FilesWindowBody from './FilesWindowBody.vue'

const inits = vi.hoisted(() => [])

// the dashboard's file browser draws on a canvas at import: a stand-in here, the wrapper is what is tested
vi.mock('@/components/filebrowser/FilePanel.vue', () => ({
	default: { name: 'FilePanel', emits: ['close'], methods: { init() { inits.push('init') } }, template: '<div class="file-panel-stub"><button class="close" @click="$emit(\'close\')" /></div>' },
}))

function body(props = {}) {
	const $emit = vi.fn()
	const wrapper = mount(FilesWindowBody, { props, attachTo: document.body, global: { mocks: { $EventBus: { $emit } } } })
	return { wrapper, $emit }
}

describe('files in a window', () => {
	it('holds the dashboard\'s file browser and tells it it is shown', async () => {
		const { wrapper, $emit } = body()
		await flushPromises()
		expect(wrapper.find('.file-panel-stub').exists()).toBe(true)
		expect($emit).toHaveBeenCalledWith(events.AFTER_FILES_ENTER)
	})

	it('asks the file browser for its first folder, as the Classic dashboard\'s opener does', async () => {
		inits.length = 0
		body()
		await flushPromises()
		expect(inits).toEqual(['init'])
	})

	it('closes when the file browser closes', async () => {
		const { wrapper } = body()
		await wrapper.find('button.close').trigger('click')
		expect(wrapper.emitted('close')).toHaveLength(1)
	})

	it('lets the file browser take a paste only when its window is the one in use', async () => {
		const pasted = vi.fn()
		const { wrapper } = body({ active: false })
		document.onpaste = pasted
		document.body.dispatchEvent(new Event('paste', { bubbles: true }))
		expect(pasted).not.toHaveBeenCalled()
		await wrapper.setProps({ active: true })
		document.body.dispatchEvent(new Event('paste', { bubbles: true }))
		expect(pasted).toHaveBeenCalledTimes(1)
		const outside = document.createElement('input')
		document.body.appendChild(outside)
		outside.dispatchEvent(new Event('paste', { bubbles: true }))
		expect(pasted).toHaveBeenCalledTimes(1)
		outside.remove()
		wrapper.unmount()
		expect(document.onpaste).toBe(null)
	})
})
