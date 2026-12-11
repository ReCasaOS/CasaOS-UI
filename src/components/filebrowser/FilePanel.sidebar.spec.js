// @vitest-environment happy-dom

import { mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { afterEach, describe, expect, it, vi } from 'vitest'
import FilePanel from './FilePanel.vue'

vi.mock('clipboard-copy', () => ({ default: vi.fn() }))
// FilePanel brings the dashboard's animations along; only its options are read here
vi.mock('lottie-web-vue', () => ({ default: { name: 'lottie-animation', template: '<div/>' } }))
vi.mock('lottie-web', () => ({ default: {} }))

afterEach(() => {
	document.body.innerHTML = ''
})

// CasaOS#268: in the Files window on a phone the hamburger opened a drawer nobody saw
describe('the Files drawer on a phone (CasaOS#268)', () => {
	const position = isMobile => FilePanel.computed.sideBarPosition.call({ isMobile })

	it('is absolute on a phone and static on a wider screen, never fixed', () => {
		expect(position(true)).toBe('absolute')
		expect(position(false)).toBe('static')
	})

	// a fixed b-sidebar is moved to <body>, under the Files window (z-index 39 against 40)
	it('stays inside the Files window with the position it is given', () => {
		const panel = document.createElement('div')
		panel.className = 'modal-card'
		document.body.appendChild(panel)
		const wrapper = mount({ template: `<b-sidebar :model-value="true" overlay position="${position(true)}" fullheight>menu</b-sidebar>` }, { global: { plugins: [Buefy] }, attachTo: panel })

		expect(panel.querySelector('.b-sidebar .sidebar-content')).not.toBeNull()
		expect(document.body.querySelector(':scope > .b-sidebar')).toBeNull()
		wrapper.unmount()
	})

	it('closes on a tap on the dimmed screen around it, not on a tap inside', () => {
		const vm = { isSideBarOpen: true }
		const tap = className => FilePanel.methods.closeOnOverlay.call(vm, { target: Object.assign(document.createElement('div'), { className }) })

		tap('nav-bar')
		expect(vm.isSideBarOpen).toBe(true)
		tap('sidebar-background')
		expect(vm.isSideBarOpen).toBe(false)
	})

	it('closes on Escape on a phone, and leaves the wide sidebar alone', () => {
		const phone = { isMobile: true, isSideBarOpen: true }
		FilePanel.methods.onSearchKey.call(phone, { key: 'Escape' })
		expect(phone.isSideBarOpen).toBe(false)

		const wide = { isMobile: false, isSideBarOpen: true }
		FilePanel.methods.onSearchKey.call(wide, { key: 'Escape' })
		expect(wide.isSideBarOpen).toBe(true)
	})
})
