// @vitest-environment happy-dom

import { describe, expect, it, vi } from 'vitest'
import events from '@/events/events'
import FilePanel from './FilePanel.vue'

vi.mock('clipboard-copy', () => ({ default: vi.fn() }))
// FilePanel brings the dashboard's animations along; only its methods and hooks are read here
vi.mock('lottie-web-vue', () => ({ default: { name: 'lottie-animation', template: '<div/>' } }))
vi.mock('lottie-web', () => ({ default: {} }))

describe('files mounted more than once (a window in Desktop mode)', () => {
	it('takes off every bus listener it put on when it goes', () => {
		const $off = vi.fn()
		const vm = { ...FilePanel.methods, $EventBus: { $off }, destroyedAction: vi.fn() }
		FilePanel.unmounted.call(vm)
		const off = $off.mock.calls.map(call => call[0])
		for (const name of [events.GOTO, events.SELECT_SHARE, events.UN_SHARE, events.SHOW_FILES_SIDEBAR, events.HIDE_FILES_SIDEBAR])
			expect(off).toContain(name)
	})

	it('leaves Ctrl+K to the window in use while its own is behind another', () => {
		const focus = vi.fn()
		const event = { ctrlKey: true, key: 'k', preventDefault: vi.fn() }
		const vm = { pageType: 'file', $refs: { searchInput: { focus } }, active: false }
		FilePanel.methods.onSearchKey.call(vm, event)
		expect(focus).not.toHaveBeenCalled()
		FilePanel.methods.onSearchKey.call({ ...vm, active: true }, event)
		expect(focus).toHaveBeenCalledTimes(1)
	})
})

describe('uploads', () => {
	it('names every upload apart, even two of one file', async () => {
		const vm = { ...FilePanel.methods, token: 't', $protocol: 'http:', $baseURL: 'box', $store: { getters: { canWrite: false } } }
		await FilePanel.created.call(vm)
		const file = { size: 6, name: 'a.txt', relativePath: 'a.txt' }
		const first = vm.options.generateUniqueIdentifier(file)
		const second = vm.options.generateUniqueIdentifier(file)
		expect(first).toBeTruthy()
		expect(first).not.toBe(second)
	})
})
