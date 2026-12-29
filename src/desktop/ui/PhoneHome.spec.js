// @vitest-environment happy-dom

import { mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '@/plugins/i18n'
import { emptyLayout } from '../layout/schema'
import PhoneHome from './PhoneHome.vue'

vi.mock('@/assets/lang', () => ({ default: { en_us: {} } }))

const app = (ref, title) => ({ ref, title, kind: 'app', status: 'running', icon: `/${ref}.png` })
const catalog = Object.fromEntries(['jellyfin', 'frigate', 'stremio', 'ha', 'files'].map(ref => [ref, app(ref, ref.toUpperCase())]))
const layout = {
	...emptyLayout(),
	desktop: { items: [
		{ id: '1', kind: 'folder', ref: 'f1', col: 0, row: 0 },
		{ id: '2', kind: 'app', ref: 'frigate', col: 0, row: 1 },
		{ id: '3', kind: 'app', ref: 'ha', col: 1, row: 0 },
	] },
	folders: { f1: { name: 'Media', items: ['jellyfin', 'stremio'] } },
	taskbar: { pinned: ['files', 'jellyfin', 'frigate', 'stremio', 'ha'] },
}

function phone(extra = {}) {
	return mount(PhoneHome, {
		props: { layout, catalog, stats: { available: false }, now: new Date(2026, 11, 8, 9, 30), running: 5, total: 5, ...extra },
		global: { plugins: [Buefy, i18n] },
	})
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('the phone home screen', () => {
	it('shows the desktop\'s items in the desktop\'s order, column by column', () => {
		expect(phone().findAll('.dk-phone-grid .dk-icon-label').map(l => l.text())).toEqual(['Media', 'FRIGATE', 'HA'])
	})

	it('keeps at most four apps in the dock', () => {
		expect(phone().findAll('.dk-phone-dock button')).toHaveLength(4)
	})

	it('opens an app with a tap', async () => {
		const wrapper = phone()
		const icon = wrapper.findAll('.dk-phone-grid .dk-icon')[1]
		await icon.trigger('pointerdown', { clientX: 10, clientY: 10, pointerId: 1 })
		await icon.trigger('pointerup', { clientX: 10, clientY: 10, pointerId: 1 })
		await icon.trigger('click')
		expect(wrapper.emitted('open')[0][0]).toMatchObject({ ref: 'frigate' })
		expect(wrapper.emitted('menu')).toBeUndefined()
	})

	it('opens an app\'s menu with a long press, and does not open the app', async () => {
		const wrapper = phone()
		const icon = wrapper.findAll('.dk-phone-grid .dk-icon')[1]
		await icon.trigger('pointerdown', { clientX: 10, clientY: 10, pointerId: 1 })
		vi.advanceTimersByTime(520)
		await icon.trigger('pointerup', { clientX: 10, clientY: 10, pointerId: 1 })
		await icon.trigger('click')
		expect(wrapper.emitted('menu')[0][0]).toMatchObject({ ref: 'frigate' })
		expect(wrapper.emitted('open')).toBeUndefined()
	})

	// the click made from that lift would fall on the menu under the finger and close it (CasaOS#420)
	it('takes the lift that ends a long press, and not the one that ends a tap', async () => {
		const wrapper = phone()
		const icon = wrapper.findAll('.dk-phone-grid .dk-icon')[1]
		const press = async (ms) => {
			await icon.trigger('pointerdown', { clientX: 10, clientY: 10, pointerId: 1 })
			vi.advanceTimersByTime(ms)
			await icon.trigger('pointerup', { clientX: 10, clientY: 10, pointerId: 1 })
			const lift = new Event('touchend', { bubbles: true, cancelable: true })
			icon.element.dispatchEvent(lift)
			return lift.defaultPrevented
		}
		expect(await press(100)).toBe(false)
		expect(await press(520)).toBe(true)
	})

	// the click was cancelled, so nothing but the lift itself can end the press; Enter and Space send a click alone
	it.each([['the grid', false], ['a folder sheet', true]])('opens from the keyboard after a long press in %s', async (_, inSheet) => {
		const wrapper = phone()
		if (inSheet)
			await wrapper.findAll('.dk-phone-grid .dk-icon')[0].trigger('click')
		const icon = wrapper.findAll(inSheet ? '.dk-phone-sheet .dk-icon' : '.dk-phone-grid .dk-icon')[inSheet ? 0 : 1]
		await icon.trigger('pointerdown', { clientX: 10, clientY: 10, pointerId: 1 })
		vi.advanceTimersByTime(520)
		await icon.trigger('pointerup', { clientX: 10, clientY: 10, pointerId: 1 })
		icon.element.dispatchEvent(new Event('touchend', { bubbles: true, cancelable: true }))
		await icon.trigger('click')
		expect(wrapper.emitted('open')[0][0]).toMatchObject({ ref: inSheet ? 'jellyfin' : 'frigate' })
	})

	it('opens a folder as a sheet with its apps', async () => {
		const wrapper = phone()
		await wrapper.findAll('.dk-phone-grid .dk-icon')[0].trigger('click')
		expect(wrapper.findAll('.dk-phone-sheet .dk-icon-label').map(l => l.text())).toEqual(['JELLYFIN', 'STREMIO'])
	})

	it('opens the menu of an app inside a folder sheet with a long press, and does not open the app', async () => {
		const wrapper = phone()
		await wrapper.findAll('.dk-phone-grid .dk-icon')[0].trigger('click')
		const icon = wrapper.findAll('.dk-phone-sheet .dk-icon')[0]
		await icon.trigger('pointerdown', { clientX: 10, clientY: 10, pointerId: 1 })
		vi.advanceTimersByTime(520)
		await icon.trigger('pointerup', { clientX: 10, clientY: 10, pointerId: 1 })
		await icon.trigger('click')
		expect(wrapper.emitted('menu')[0][0]).toMatchObject({ ref: 'jellyfin' })
		expect(wrapper.emitted('open')).toBeUndefined()
	})

	it('moves the focus into a folder sheet, closes it with Escape, keeps Tab inside, and gives the focus back', async () => {
		const wrapper = mount(PhoneHome, {
			attachTo: document.body,
			props: { layout, catalog, stats: { available: false }, now: new Date(2026, 11, 8, 9, 30) },
			global: { plugins: [Buefy, i18n] },
		})
		const folder = wrapper.findAll('.dk-phone-grid .dk-icon')[0].element
		folder.focus()
		folder.click()
		await wrapper.vm.$nextTick()
		await wrapper.vm.$nextTick()
		const sheet = wrapper.find('.dk-phone-sheet').element
		expect(document.activeElement).toBe(sheet)
		const buttons = [...sheet.querySelectorAll('button')]
		buttons.at(-1).focus()
		await wrapper.find('.dk-phone-scrim').trigger('keydown', { key: 'Tab' })
		expect(document.activeElement).toBe(buttons[0])
		await wrapper.find('.dk-phone-scrim').trigger('keydown', { key: 'Escape' })
		expect(wrapper.find('.dk-phone-sheet').exists()).toBe(false)
		expect(document.activeElement).toBe(folder)
		wrapper.unmount()
	})

	it('keeps an open folder sheet in step with the catalogue, and opens the current app', async () => {
		const wrapper = phone()
		await wrapper.findAll('.dk-phone-grid .dk-icon')[0].trigger('click')
		const fresh = { ...catalog, jellyfin: { ...catalog.jellyfin, title: 'JELLYFIN 2' } }
		await wrapper.setProps({ catalog: fresh })
		expect(wrapper.findAll('.dk-phone-sheet .dk-icon-label').map(l => l.text())).toEqual(['JELLYFIN 2', 'STREMIO'])
		await wrapper.findAll('.dk-phone-sheet .dk-icon')[0].trigger('click')
		expect(wrapper.emitted('open')[0][0]).toMatchObject({ ref: 'jellyfin', title: 'JELLYFIN 2' })
	})

	it('closes the folder sheet on request, as Done does, and gives the focus back', async () => {
		const wrapper = mount(PhoneHome, {
			attachTo: document.body,
			props: { layout, catalog, stats: { available: false }, now: new Date(2026, 11, 8, 9, 30) },
			global: { plugins: [Buefy, i18n] },
		})
		const folder = wrapper.findAll('.dk-phone-grid .dk-icon')[0].element
		folder.focus()
		folder.click()
		await wrapper.vm.$nextTick()
		await wrapper.vm.$nextTick()
		expect(wrapper.find('.dk-phone-sheet').exists()).toBe(true)
		wrapper.vm.closeSheet()
		await wrapper.vm.$nextTick()
		expect(wrapper.find('.dk-phone-sheet').exists()).toBe(false)
		expect(document.activeElement).toBe(folder)
		wrapper.unmount()
	})

	it('shows the box\'s figures only to an account that may read them', () => {
		expect(phone().find('.dk-phone-stats').exists()).toBe(false)
		const stats = { available: true, sample: { cpu: { percent: 14 }, mem: { percent: 45 }, disk: { used: 1, size: 4 }, gpus: [] } }
		expect(phone({ stats }).findAll('.dk-phone-stat')).toHaveLength(3)
	})
})

vi.mock('@/components/moduleCards/ModuleCard.vue', () => ({ default: { template: '<slot :card="null" />' } }))

it('keeps opening readings separate from launching, dragging or holding an app', async () => {
	const readings = new Map([['frigate', { view: 'detail', widgets: [{ name: 'custom:aaaaaaaa' }] }]])
	const wrapper = phone({ readings })
	const button = wrapper.get('.pill')
	await button.trigger('pointerdown')
	vi.advanceTimersByTime(900)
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
