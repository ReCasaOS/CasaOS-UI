// @vitest-environment happy-dom

import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import i18n from '@/plugins/i18n'
import DesktopGrid, { dropTarget } from './DesktopGrid.vue'

vi.mock('@/assets/lang', () => ({ default: { en_us: {} } }))

const items = [
	{ id: '1', kind: 'app', ref: 'jellyfin', col: 0, row: 0 },
	{ id: '2', kind: 'folder', ref: 'f1', col: 0, row: 1 },
	{ id: '3', kind: 'app', ref: 'frigate', col: 1, row: 0 },
]
const catalog = {
	jellyfin: { ref: 'jellyfin', title: 'Jellyfin', kind: 'app', status: 'running', icon: '/j.png' },
	frigate: { ref: 'frigate', title: 'Frigate', kind: 'app', status: 'stopped', icon: '/f.png' },
}
const folders = { f1: { name: 'Media', items: ['jellyfin'] } }
const grid = props => mount(DesktopGrid, { props: { items, catalog, folders, rows: 6, selected: null, ...props }, global: { plugins: [i18n] } })

describe('dropping an icon', () => {
	it('puts an app into the folder it is dropped on', () => {
		expect(dropTarget(items, items[0], { col: 0, row: 1 })).toEqual({ type: 'into', folderRef: 'f1' })
	})

	it('moves anything else to the cell it is dropped on', () => {
		expect(dropTarget(items, items[1], { col: 1, row: 0 })).toEqual({ type: 'move', cell: { col: 1, row: 0 } })
		expect(dropTarget(items, items[0], { col: 4, row: 2 })).toEqual({ type: 'move', cell: { col: 4, row: 2 } })
	})

	it('leaves an icon dropped back where it was', () => {
		expect(dropTarget(items, items[0], { col: 0, row: 0 })).toEqual({ type: 'none' })
	})
})

describe('the icons on the desktop', () => {
	it('shows each app and folder by its name', () => {
		expect(grid().findAll('.dk-icon-label').map(label => label.text())).toEqual(['Jellyfin', 'Media', 'Frigate'])
	})

	it('selects on a click and opens on a double-click', async () => {
		const wrapper = grid()
		const icon = wrapper.findAll('.dk-icon')[0]
		await icon.trigger('click')
		expect(wrapper.emitted('select')[0]).toEqual(['1'])
		await icon.trigger('dblclick')
		expect(wrapper.emitted('open')[0][0]).toMatchObject({ id: '1' })
	})

	it('opens the selected icon with Enter', async () => {
		const wrapper = grid({ selected: '3' })
		await wrapper.find('.dk-grid').trigger('keydown', { key: 'Enter' })
		expect(wrapper.emitted('open')[0][0]).toMatchObject({ id: '3' })
	})

	it('moves the selection with the arrow keys', async () => {
		const wrapper = grid({ selected: '1' })
		await wrapper.find('.dk-grid').trigger('keydown', { key: 'ArrowDown' })
		expect(wrapper.emitted('select')[0]).toEqual(['2'])
		await wrapper.find('.dk-grid').trigger('keydown', { key: 'ArrowRight' })
		expect(wrapper.emitted('select')[1]).toEqual(['3'])
	})

	it('shows a stopped app dimmed', () => {
		expect(grid().findAll('.dk-icon')[2].classes()).toContain('is-stopped')
	})

	it('lets go of an icon that vanished while it was dragged', () => {
		const wrapper = grid()
		wrapper.vm.drag = { id: 'gone', x: 0, y: 0, dx: 200, dy: 0, moved: true }
		expect(() => wrapper.vm.endDrag()).not.toThrow()
		expect(wrapper.emitted('move')).toBeUndefined()
	})

	// captured from the press, Chrome sends click and double-click to the cell, not the icon
	it('captures the pointer only once the icon is dragged, so a click still reaches it', () => {
		const wrapper = grid()
		const cell = wrapper.find('.dk-cell').element
		cell.setPointerCapture = vi.fn()
		wrapper.vm.down({ button: 0, clientX: 10, clientY: 10, pointerId: 7, currentTarget: cell }, items[0])
		expect(cell.setPointerCapture).not.toHaveBeenCalled()
		wrapper.vm.moveDrag({ clientX: 12, clientY: 11 })
		expect(cell.setPointerCapture).not.toHaveBeenCalled()
		wrapper.vm.moveDrag({ clientX: 60, clientY: 10 })
		expect(cell.setPointerCapture).toHaveBeenCalledWith(7)
		wrapper.vm.endDrag()
	})

	it('says a stopped app in words, its grey tile needing no mark, and marks an update with an arrow', () => {
		const wrapper = grid({ badges: { frigate: { kind: 'stopped', words: '{app} is stopped' }, jellyfin: { kind: 'update', words: 'An update is ready for {app}' } } })
		const icon = wrapper.findAll('.dk-icon')[2]
		expect(icon.find('.dk-badge').exists()).toBe(false)
		expect(icon.attributes('title')).toContain('{app} is stopped')
		const updated = wrapper.findAll('.dk-icon').find(i => i.attributes('title').includes('An update'))
		expect(updated.find('.dk-badge.is-update svg').exists()).toBe(true)
	})

	it('says an icon\'s badge in its accessible name', () => {
		const wrapper = grid({ badges: { frigate: { kind: 'stopped', words: '{app} is stopped' } } })
		expect(wrapper.findAll('.dk-icon')[2].find('.dk-icon-badge-words').text()).toContain('is stopped')
	})

	it('opens the icon that has the focus with Enter', async () => {
		const wrapper = grid({ selected: '1' })
		await wrapper.findAll('.dk-icon')[2].trigger('keydown', { key: 'Enter' })
		expect(wrapper.emitted('open')[0][0]).toMatchObject({ id: '3' })
	})
})

describe('one click or two', () => {
	it('opens a folder at one click, as on a phone, and only selects an app', async () => {
		const wrapper = grid()
		const icons = wrapper.findAll('.dk-icon')
		await icons[1].trigger('click')
		expect(wrapper.emitted('open')).toEqual([[items[1]]])
		await icons[0].trigger('click')
		expect(wrapper.emitted('open')).toHaveLength(1)
		expect(wrapper.emitted('select').map(call => call[0])).toEqual(['2', '1'])
	})
})

describe('what the review of part 3 found in a drag', () => {
	const press = (wrapper, item) => {
		const cell = wrapper.find('.dk-cell').element
		cell.setPointerCapture = vi.fn()
		wrapper.vm.down({ button: 0, clientX: 10, clientY: 10, pointerId: 1, currentTarget: cell }, item)
	}

	it('drops an icon dragged past the right edge in the last column on screen', () => {
		const wrapper = grid({ cols: 3 })
		press(wrapper, items[0])
		wrapper.vm.moveDrag({ clientX: 10 + 106 * 9, clientY: 10 })
		wrapper.vm.endDrag()
		expect(wrapper.emitted('move')[0][1]).toEqual({ col: 2, row: 0 })
	})

	it('moves nothing when the browser cancels the pointer', () => {
		const wrapper = grid()
		press(wrapper, items[0])
		wrapper.vm.moveDrag({ clientX: 300, clientY: 10 })
		wrapper.vm.cancelDrag()
		expect(wrapper.emitted('move')).toBeUndefined()
		expect(wrapper.emitted('dragging').at(-1)).toEqual([false])
	})

	it('keeps a drag to the finger that started it when a second one touches', () => {
		const wrapper = grid()
		press(wrapper, items[0])
		wrapper.vm.moveDrag({ clientX: 300, clientY: 10, pointerId: 1 })
		// a second finger: no new drag, and its moves and lifts are not this drag's
		wrapper.vm.down({ button: 0, clientX: 50, clientY: 50, pointerId: 2, currentTarget: wrapper.find('.dk-cell').element }, items[1])
		wrapper.vm.moveDrag({ clientX: 500, clientY: 500, pointerId: 2 })
		wrapper.vm.endDrag({ pointerId: 2 })
		expect(wrapper.vm.drag).toMatchObject({ id: items[0].id, dx: 290, pointerId: 1 })
		expect(wrapper.emitted('dragging')).toEqual([[true]])
		// the first finger lifts: the drag ends, and says so
		wrapper.vm.endDrag({ pointerId: 1 })
		expect(wrapper.vm.drag).toBe(null)
		expect(wrapper.emitted('dragging').at(-1)).toEqual([false])
	})

	it('says the drag is over when the grid goes in the middle of one', () => {
		const wrapper = grid()
		press(wrapper, items[0])
		wrapper.vm.moveDrag({ clientX: 300, clientY: 10 })
		wrapper.unmount()
		expect(wrapper.emitted('dragging').at(-1)).toEqual([false])
	})

	it('sends back an icon dropped on a cell under a block', async () => {
		const wrapper = grid({ blocked: new Set(['2:0']) })
		await wrapper.find('.dk-cell').trigger('pointerdown', { button: 0, clientX: 10, clientY: 10 })
		window.dispatchEvent(new MouseEvent('pointermove', { clientX: 10 + 2 * 106, clientY: 10 }))
		window.dispatchEvent(new MouseEvent('pointerup', { clientX: 10 + 2 * 106, clientY: 10 }))
		expect(wrapper.emitted('move')).toBeUndefined()
		await wrapper.find('.dk-cell').trigger('pointerdown', { button: 0, clientX: 10, clientY: 10 })
		window.dispatchEvent(new MouseEvent('pointermove', { clientX: 10 + 3 * 106, clientY: 10 }))
		window.dispatchEvent(new MouseEvent('pointerup', { clientX: 10 + 3 * 106, clientY: 10 }))
		expect(wrapper.emitted('move')).toEqual([['1', { col: 3, row: 0 }]])
	})
})

vi.mock('@/components/moduleCards/ModuleCard.vue', () => ({ default: { template: '<slot :card="null" />' } }))

it('keeps opening readings separate from launching, dragging or holding an app', async () => {
	const readings = new Map([['frigate', { view: 'detail', widgets: [{ name: 'custom:aaaaaaaa' }] }]])
	const wrapper = grid({ readings })
	const button = wrapper.get('.pill')
	await button.trigger('pointerdown')
	await button.trigger('keydown', { key: 'Enter' })
	await button.trigger('click')
	expect(wrapper.findAll('.pill')).toHaveLength(1)
	expect(wrapper.get('dialog').element.open).toBe(true)
	expect(wrapper.emitted('open')).toBeUndefined()
	expect(wrapper.emitted('menu')).toBeUndefined()
	expect(wrapper.emitted('dragging')).toBeUndefined()
	await wrapper.setProps({ readings: new Map() })
	expect(wrapper.find('dialog').exists()).toBe(false)
	wrapper.unmount()
})
