// @vitest-environment happy-dom

import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import ListViewMixin from './ListViewMixin'

vi.mock('hitbox-js', () => ({ default: class { onCollisionStart() {} onCollisionEnd() {} } }))

describe('grid columns', () => {
	afterEach(() => vi.unstubAllGlobals())

	it('follow the view when it is resized and the page is not (a desktop window)', async () => {
		let resized
		let watched
		let disconnected = false
		vi.stubGlobal('ResizeObserver', class {
			constructor(fn) { resized = fn }
			observe(el) { watched = el }
			disconnect() { disconnected = true }
		})
		const Grid = {
			mixins: [ListViewMixin],
			data: () => ({ isGird: true, cols: 1, colStyle: { width: '' } }),
			created() {
				Object.assign(this, { SELECT_BOX: 'sel', PARENT_BOX: 'box', CARD_CONTAINER: 'cards', SELECT_ITEM: '.i', CARD_WIDTH: 144 })
			},
			template: '<div id="box"><div id="cards" /><div id="sel" /></div>',
		}
		const wrapper = mount(Grid, { attachTo: document.body, global: { mocks: { $EventBus: { $on() {} } } } })
		await nextTick() // the mixin's own first measure
		const cards = document.getElementById('cards')
		let width = 1198
		Object.defineProperty(cards, 'clientWidth', { get: () => width })
		resized()
		expect(wrapper.vm.colStyle.width).toBe('12.5%')
		width = 658
		resized()
		expect(wrapper.vm.colStyle.width).toBe('25%')
		width = 118 // the smallest window: narrower than one card, still one column
		resized()
		expect(wrapper.vm.colStyle.width).toBe('100%')
		expect(watched).toBe(wrapper.element)
		wrapper.unmount()
		expect(disconnected).toBe(true)
	})
})
