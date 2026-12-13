// @vitest-environment happy-dom

import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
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

// one Files window at a time, as on the desktop (a second open focuses the first)
enableAutoUnmount(afterEach)

describe('files in a window', () => {
	it('hands a viewer\'s window.onkeyup to the browser, and gives the page its own property back', () => {
		const before = Object.getOwnPropertyDescriptor(window, 'onkeyup')
		const set = vi.fn()
		const native = { configurable: true, enumerable: true, get: () => null, set }
		Object.defineProperty(window, 'onkeyup', native)
		const { wrapper } = body()
		window.onkeyup = () => {}
		expect(set).toHaveBeenLastCalledWith(expect.any(Function))
		wrapper.unmount()
		expect(Object.getOwnPropertyDescriptor(window, 'onkeyup').set).toBe(set)
		if (before)
			Object.defineProperty(window, 'onkeyup', before)
		else
			delete window.onkeyup
	})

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
		// a paste aimed at the page counts as Files' only when the last press was in Files
		document.body.dispatchEvent(new Event('paste', { bubbles: true }))
		expect(pasted).not.toHaveBeenCalled()
		wrapper.element.dispatchEvent(new Event('pointerdown', { bubbles: true }))
		document.body.dispatchEvent(new Event('paste', { bubbles: true }))
		expect(pasted).toHaveBeenCalledTimes(1)
		// a click on the desktop, then Ctrl+V: not into the Files folder left behind
		document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))
		document.body.dispatchEvent(new Event('paste', { bubbles: true }))
		expect(pasted).toHaveBeenCalledTimes(1)
		wrapper.element.dispatchEvent(new Event('pointerdown', { bubbles: true }))
		const outside = document.createElement('input')
		document.body.appendChild(outside)
		outside.dispatchEvent(new Event('paste', { bubbles: true }))
		expect(pasted).toHaveBeenCalledTimes(1)
		outside.remove()
		wrapper.unmount()
		expect(document.onpaste).toBe(null)
	})
})

describe('the image viewer\'s keys in a Files window', () => {
	it('reach it only while Files is in use, as the page\'s paste does', async () => {
		const seen = vi.fn()
		const { wrapper } = body({ active: true })
		window.onkeyup = seen
		// the test browser does not run window.onkeyup itself: the handler the browser would run is called
		const key = () => window.onkeyup?.({ type: 'keyup', key: 'ArrowRight', target: window })
		wrapper.element.dispatchEvent(new Event('pointerdown', { bubbles: true }))
		key()
		expect(seen).toHaveBeenCalledTimes(1)
		await wrapper.setProps({ active: false })
		key()
		expect(seen).toHaveBeenCalledTimes(1)
		wrapper.unmount()
		expect(window.onkeyup ?? null).toBe(null)
	})
})
