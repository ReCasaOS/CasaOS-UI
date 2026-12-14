// @vitest-environment happy-dom

import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import i18n from '@/plugins/i18n'
import ContextMenu from './ContextMenu.vue'

vi.mock('@/assets/lang', () => ({ default: { en_us: {} } }))

const rows = [
	{ kind: 'item', label: 'Open', action: 'open' },
	{ kind: 'rule' },
	{ kind: 'head', label: 'Open {app} in', params: { app: 'Jellyfin' } },
	{ kind: 'radio', label: 'A window here', action: 'openIn:window', checked: true },
	{ kind: 'radio', label: 'A new browser tab', action: 'openIn:tab', checked: false },
]
const menu = () => mount(ContextMenu, { props: { rows, x: 10, y: 10 }, attachTo: document.body, global: { plugins: [i18n] } })

describe('a right-click menu', () => {
	it('is a menu of items and checkable rows', () => {
		const wrapper = menu()
		expect(wrapper.find('[role="menu"]').exists()).toBe(true)
		expect(wrapper.findAll('[role="menuitem"]')).toHaveLength(1)
		expect(wrapper.findAll('[role="menuitemradio"]').map(row => row.attributes('aria-checked'))).toEqual(['true', 'false'])
		wrapper.unmount()
	})

	it('closes when the window is resized', () => {
		const wrapper = menu()
		window.dispatchEvent(new Event('resize'))
		expect(wrapper.emitted('close')).toHaveLength(1)
		wrapper.unmount()
	})

	it('measures again when its rows change, so a longer menu stays on the screen', async () => {
		let tall = 100
		const spy = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(() => tall)
		const wrapper = mount(ContextMenu, { props: { rows, x: 10, y: window.innerHeight - 150 }, attachTo: document.body, global: { plugins: [i18n] } })
		expect(wrapper.find('[role="menu"]').element.style.top).toBe(`${window.innerHeight - 150}px`)
		tall = 400
		await wrapper.setProps({ rows: [...rows] })
		await wrapper.vm.$nextTick()
		await wrapper.vm.$nextTick()
		expect(wrapper.find('[role="menu"]').element.style.top).toBe(`${window.innerHeight - 8 - 400}px`)
		wrapper.unmount()
		spy.mockRestore()
	})

	it('picks the row clicked', async () => {
		const wrapper = menu()
		await wrapper.findAll('[role="menuitemradio"]')[1].trigger('click')
		expect(wrapper.emitted('pick')[0]).toEqual(['openIn:tab'])
		wrapper.unmount()
	})

	it('closes on Escape', async () => {
		const wrapper = menu()
		await wrapper.find('[role="menu"]').trigger('keydown', { key: 'Escape' })
		expect(wrapper.emitted('close')).toHaveLength(1)
		wrapper.unmount()
	})

	it('moves the focus down the rows it can pick with the arrow keys', async () => {
		const wrapper = menu()
		const picks = wrapper.findAll('button')
		expect(document.activeElement).toBe(picks[0].element)
		await wrapper.find('[role="menu"]').trigger('keydown', { key: 'ArrowDown' })
		expect(document.activeElement).toBe(picks[1].element)
		wrapper.unmount()
	})
})

describe('a menu\'s ticks and submenus', () => {
	it('ticks a checked row with a check mark, says it is ticked, and marks a row that opens a submenu', () => {
		const wrapper = mount(ContextMenu, { props: { rows: [
			{ kind: 'check', label: 'Auto arrange icons', action: 'view:autoArrange', checked: true },
			{ kind: 'check', label: 'Show desktop icons', action: 'view:icons', checked: false },
			{ kind: 'item', label: 'View', action: 'more:view', sub: true },
		], x: 10, y: 10 }, attachTo: document.body, global: { plugins: [i18n] } })
		const checks = wrapper.findAll('[role="menuitemcheckbox"]')
		expect(checks.map(row => row.attributes('aria-checked'))).toEqual(['true', 'false'])
		expect(checks[0].find('.dk-menu-mark svg').exists()).toBe(true)
		expect(checks[1].find('.dk-menu-mark svg').exists()).toBe(false)
		expect(wrapper.find('.dk-menu-sub').exists()).toBe(true)
		wrapper.unmount()
	})
})
