// @vitest-environment happy-dom

import { readFileSync } from 'node:fs'
import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { describe, expect, it, vi } from 'vitest'
import { createRouter, createWebHashHistory } from 'vue-router'
import i18n from '@/plugins/i18n'
import DesktopWindow from './DesktopWindow.vue'
import { createWindowManager } from './manager'

vi.mock('@/assets/lang', () => ({ default: { en_us: {} } }))

function setup(kind = 'app', { check } = {}) {
	const wm = createWindowManager({ width: 1440, height: 900 })
	const id = wm.open(kind === 'app'
		? { ref: 'jellyfin', title: 'Jellyfin', kind: 'app', url: 'http://box:8096/' }
		: { ref: 'f1', title: 'Media', kind: 'folder' })
	const openTab = vi.fn()
	const wrapper = mount(DesktopWindow, {
		props: { win: wm.list[0], wm, focused: true, openTab },
		slots: { default: '<p class="folder-body">apps</p>' },
		global: { plugins: [Buefy, i18n], mocks: { $api: { webFrame: { check: check || vi.fn(async () => ({ data: { data: { embeddable: true } } })) } }, $store: { getters: { canWrite: true } } } },
	})
	return { wm, id, openTab, wrapper }
}

describe('a window on the desktop', () => {
	it('shows an app in a frame titled with the app\'s name', () => {
		const { wrapper } = setup()
		const frame = wrapper.find('iframe')
		expect(frame.attributes('src')).toBe('http://box:8096/')
		expect(frame.attributes('title')).toBe('Jellyfin')
	})

	it('closes', async () => {
		const { wm, wrapper } = setup()
		await wrapper.find('button[aria-label="Close"]').trigger('click')
		expect(wm.list).toHaveLength(0)
	})

	it('maximises on a double-click on its title bar', async () => {
		const { wm, wrapper } = setup()
		await wrapper.find('.dk-win-bar').trigger('dblclick')
		expect(wm.list[0].max).toBe(true)
	})

	it('moves the app to a new tab and closes itself', async () => {
		const { wm, openTab, wrapper } = setup()
		await wrapper.find('button[aria-label="Open in a new tab"]').trigger('click')
		expect(openTab).toHaveBeenCalledWith('http://box:8096/')
		expect(wm.list).toHaveLength(0)
	})

	it('shows a folder\'s content instead of a frame', () => {
		const { wrapper } = setup('folder')
		expect(wrapper.find('iframe').exists()).toBe(false)
		expect(wrapper.find('.folder-body').exists()).toBe(true)
		expect(wrapper.find('button[aria-label="Open in a new tab"]').exists()).toBe(false)
	})

	it('minimises', async () => {
		const { wm, wrapper } = setup()
		await wrapper.find('button[aria-label="Minimise"]').trigger('click')
		expect(wm.list[0].min).toBe(true)
	})

	it('sends no Referer to the app, as the dashboard\'s own frame does', () => {
		expect(setup().wrapper.find('iframe').attributes('referrerpolicy')).toBe('no-referrer')
	})

	it('offers a new tab in place of a frame the app refuses', async () => {
		const check = vi.fn(async () => ({ data: { data: { embeddable: false, reason: 'x-frame-options' } } }))
		const { wrapper, openTab } = setup('app', { check })
		await flushPromises()
		expect(wrapper.find('iframe').exists()).toBe(false)
		await wrapper.find('.dk-win-refused button').trigger('click')
		expect(openTab).toHaveBeenCalledWith('http://box:8096/')
	})

	it('keeps the pointer while its title bar is dragged, even over another app\'s page', async () => {
		const { wrapper } = setup()
		const bar = wrapper.find('.dk-win-bar')
		bar.element.setPointerCapture = vi.fn()
		await bar.trigger('pointerdown', { button: 0, pointerId: 7 })
		expect(bar.element.setPointerCapture).toHaveBeenCalledWith(7)
	})

	it('starts no second drag, and leaves no listener behind, when another finger lands on the bar', async () => {
		const { wm, wrapper } = setup()
		const bar = wrapper.find('.dk-win-bar')
		bar.element.setPointerCapture = vi.fn()
		await bar.trigger('pointerdown', { button: 0, pointerId: 1, clientX: 300, clientY: 100 })
		await bar.trigger('pointerdown', { button: 0, pointerId: 2, clientX: 320, clientY: 100 })
		// the second finger lifting does not end the first one's drag
		window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 2 }))
		expect(wm.dragging).toBe(true)
		window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1 }))
		expect(wm.dragging).toBe(false)
		const { x, y } = wm.list[0]
		window.dispatchEvent(new PointerEvent('pointermove', { clientX: 900, clientY: 500 }))
		expect([wm.list[0].x, wm.list[0].y]).toEqual([x, y])
	})

	it('names its size button Restore while snapped', async () => {
		const { wm, id, wrapper } = setup()
		wm.snap(id, 'left')
		await flushPromises()
		expect(wrapper.find('button[aria-label="Restore"]').exists()).toBe(true)
	})

	it('moves only with the finger that started the drag', async () => {
		const { wm, wrapper } = setup()
		const bar = wrapper.find('.dk-win-bar')
		bar.element.setPointerCapture = vi.fn()
		await bar.trigger('pointerdown', { button: 0, pointerId: 1, clientX: 300, clientY: 100 })
		const { x, y } = wm.list[0]
		window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 2, clientX: 600, clientY: 300 }))
		expect([wm.list[0].x, wm.list[0].y]).toEqual([x, y])
		window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 350, clientY: 150 }))
		expect([wm.list[0].x, wm.list[0].y]).toEqual([x + 50, y + 50])
		window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1 }))
	})

	it('keeps nothing of an answer that comes after the account signed out', async () => {
		const { forgetDesktop } = await import('../forget')
		const { refusesFrame } = await import('../apps/refusals')
		let answer
		const check = vi.fn(() => new Promise((resolve) => {
			answer = resolve
		}))
		setup('app', { check })
		forgetDesktop()
		answer({ data: { data: { embeddable: false, reason: 'x-frame-options' } } })
		await flushPromises()
		expect(refusesFrame('http://box:8096/')).toBe(false)
	})

	it('lets a click in the page of a window behind raise it', () => {
		const style = readFileSync('src/desktop/windows/DesktopWindow.vue', 'utf8').replace(/\r\n/g, '\n')
		expect(style).toMatch(/\.dk-win:not\(\.is-focused\) \.dk-win-body iframe \{\n\tpointer-events: none;/)
	})

	it('a right-click on the bar starts nothing: a later resize does not snap', async () => {
		const { wrapper } = setup()
		await wrapper.find('.dk-win-bar').trigger('pointerdown', { button: 2, pointerId: 1 })
		expect(wrapper.vm.moving).toBeFalsy()
	})

	it('shows where it will snap after the pointer rests at an edge, and snaps there on release', async () => {
		vi.useFakeTimers()
		const { wm, wrapper } = setup()
		const bar = wrapper.find('.dk-win-bar')
		bar.element.setPointerCapture = vi.fn()
		await bar.trigger('pointerdown', { button: 0, pointerId: 1, clientX: 500, clientY: 100 })
		window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 2, clientY: 400 }))
		await flushPromises()
		expect(wrapper.find('.dk-snap-preview').exists()).toBe(false)
		vi.advanceTimersByTime(450)
		await flushPromises()
		expect(wrapper.find('.dk-snap-preview').exists()).toBe(true)
		window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1 }))
		await flushPromises()
		expect(wm.list[0].snap).toBe('left')
		vi.useRealTimers()
	})

	it('gives an app\'s page no clipboard, as the Classic dashboard\'s frame does', () => {
		expect(setup().wrapper.find('iframe').attributes('allow')).toBe('autoplay; fullscreen')
	})

	it('says why an app is not shown in a frame, and remembers only the app\'s own refusal', async () => {
		localStorage.clear()
		const { forgetRefusals, refusesFrame } = await import('../apps/refusals')
		forgetRefusals()
		const mixed = vi.fn(async () => ({ data: { data: { embeddable: false, reason: 'mixed-content' } } }))
		const first = setup('app', { check: mixed }).wrapper
		await flushPromises()
		expect(first.find('.dk-win-refused').text()).toContain('plain HTTP')
		expect(refusesFrame('http://box:8096/')).toBe(false)
		const own = vi.fn(async () => ({ data: { data: { embeddable: false, reason: 'frame-ancestors' } } }))
		const second = setup('app', { check: own }).wrapper
		await flushPromises()
		expect(second.find('.dk-win-refused').text()).toContain('does not allow being shown inside another page')
		expect(refusesFrame('http://box:8096/')).toBe(true)
		forgetRefusals()
	})
})

describe('a tool\'s own page in a window', () => {
	it('shows the page in a frame and closes when the page leaves its address', async () => {
		const wm = createWindowManager({ width: 1440, height: 900 })
		wm.open({ ref: 'tool:terminal', title: 'Terminal', kind: 'page', url: '/#/terminal' })
		const wrapper = mount(DesktopWindow, {
			props: { win: wm.list[0], wm, focused: true, openTab: vi.fn() },
			global: { plugins: [Buefy, i18n], mocks: { $store: { getters: { canWrite: true } } } },
		})
		const frame = wrapper.find('iframe')
		expect(frame.attributes('src')).toBe('/#/terminal')
		const listeners = {}
		const view = {
			history: { pushState() {}, replaceState() {} },
			location: { hash: '#/terminal' },
			addEventListener: (name, fn) => {
				listeners[name] = fn
			},
		}
		wrapper.vm.watchPage({ target: { contentWindow: view } })
		expect(wm.list).toHaveLength(1)
		view.location.hash = '#/'
		listeners.hashchange()
		expect(wm.list).toHaveLength(0)
	})

	// The X of a built-in page is a router.push('/'), which goes through history.pushState: that
	// fires no hashchange, so this drives a real router rather than the listener by hand
	it('closes when the page\'s own close button sends its router home', async () => {
		window.location.hash = '#/stats'
		const page = { render: () => null }
		const router = createRouter({ history: createWebHashHistory(), routes: [{ path: '/', component: page }, { path: '/stats', component: page }] })
		await router.push('/stats')
		const wm = createWindowManager({ width: 1440, height: 900 })
		wm.open({ ref: 'tool:stats', title: 'Statistics', kind: 'page', url: '/#/stats' })
		const wrapper = mount(DesktopWindow, {
			props: { win: wm.list[0], wm, focused: true, openTab: vi.fn() },
			global: { plugins: [Buefy, i18n], mocks: { $store: { getters: { canWrite: true } } } },
		})
		wrapper.vm.watchPage({ target: { contentWindow: window } })
		expect(wm.list).toHaveLength(1)
		await router.push('/')
		expect(wm.list).toHaveLength(0)
		delete window.history.pushState
		delete window.history.replaceState
	})
})

// CasaOS#342: a page's window shows its own background and a spinner, never the frame's blank page
describe('a tool\'s page while it loads', () => {
	function pageWindow() {
		const wm = createWindowManager({ width: 1440, height: 900 })
		wm.open({ ref: 'tool:appstore', title: 'App Store', kind: 'page', url: '/#/appstore' })
		return mount(DesktopWindow, {
			props: { win: wm.list[0], wm, focused: true, openTab: vi.fn() },
			global: { plugins: [Buefy, i18n], mocks: { $store: { getters: { canWrite: true } } } },
		})
	}

	it('keeps the frame hidden until the page\'s first screen is resolved and painted', async () => {
		const wrapper = pageWindow()
		expect(wrapper.find('iframe').classes()).toContain('is-waiting')
		expect(wrapper.find('.dk-win-body').classes()).toContain('is-loading')
		let ready
		const isReady = vi.fn(() => new Promise((resolve) => {
			ready = resolve
		}))
		// the page's shown text, as the window reads it (innerText)
		const body = { innerText: '' }
		const frame = {
			contentDocument: { body, querySelector: () => ({ __vue_app__: { config: { globalProperties: { $router: { isReady } } } } }) },
			contentWindow: { requestAnimationFrame: fn => fn() },
		}
		const shown = wrapper.vm.showPageWhenReady(frame)
		await flushPromises()
		expect(wrapper.vm.pageShown).toBe(false)
		ready()
		// the router is ready, the page still blank (the App Store fetching its list): still hidden
		await new Promise(resolve => setTimeout(resolve, 250))
		expect(wrapper.vm.pageShown).toBe(false)
		// eslint-disable-next-line unicorn/prefer-dom-node-text-content
		body.innerText = 'App Store'
		await shown
		await flushPromises()
		expect(wrapper.find('iframe').classes()).not.toContain('is-waiting')
		expect(wrapper.find('.dk-win-body').classes()).not.toContain('is-loading')
	})

	it('shows a frame it cannot look into at once', async () => {
		const wrapper = pageWindow()
		await wrapper.vm.showPageWhenReady({ get contentDocument() {
			throw new Error('cross-origin')
		} })
		await flushPromises()
		expect(wrapper.vm.pageShown).toBe(true)
	})

	it('shows a page that never loads once 8 s are over, without waiting for its load', async () => {
		vi.useFakeTimers()
		const wrapper = pageWindow()
		await vi.advanceTimersByTimeAsync(7900)
		expect(wrapper.vm.pageShown).toBe(false)
		await vi.advanceTimersByTimeAsync(200)
		expect(wrapper.vm.pageShown).toBe(true)
		vi.useRealTimers()
	})

	it('stops the fallback when the window closes', () => {
		vi.useFakeTimers()
		const wrapper = pageWindow()
		const { vm } = wrapper
		wrapper.unmount()
		vi.advanceTimersByTime(9000)
		expect(vm.pageShown).toBe(false)
		vi.useRealTimers()
	})
})
