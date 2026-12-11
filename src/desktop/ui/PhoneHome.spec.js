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

	it('opens a folder as a sheet with its apps', async () => {
		const wrapper = phone()
		await wrapper.findAll('.dk-phone-grid .dk-icon')[0].trigger('click')
		expect(wrapper.findAll('.dk-phone-sheet .dk-icon-label').map(l => l.text())).toEqual(['JELLYFIN', 'STREMIO'])
	})

	it('shows the box\'s figures only to an account that may read them', () => {
		expect(phone().find('.dk-phone-stats').exists()).toBe(false)
		const stats = { available: true, sample: { cpu: { percent: 14 }, mem: { percent: 45 }, disk: { used: 1, size: 4 }, gpus: [] } }
		expect(phone({ stats }).findAll('.dk-phone-stat')).toHaveLength(3)
	})
})
