// @vitest-environment happy-dom

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { describe, expect, it, vi } from 'vitest'
import i18n from '@/plugins/i18n'
import { createWindowManager } from '../windows/manager'
import Taskbar from './Taskbar.vue'

vi.mock('@/assets/lang', () => ({ default: { en_us: { 'CPU {cpu}%, RAM {ram}%': 'CPU {cpu}%, RAM {ram}%' } } }))

const jellyfin = { ref: 'jellyfin', title: 'Jellyfin', kind: 'app', icon: '/j.png' }
const frigate = { ref: 'frigate', title: 'Frigate', kind: 'app', icon: '/f.png' }

function bar(extra = {}, attachTo, slots) {
	const wm = createWindowManager({ width: 1440, height: 900 })
	const a = wm.open({ ref: 'jellyfin', title: 'Jellyfin', kind: 'app', url: 'http://x' })
	const b = wm.open({ ref: 'stremio', title: 'Stremio', kind: 'app', url: 'http://y' })
	const wrapper = mount(Taskbar, {
		props: { pinned: [jellyfin, frigate], wm, catalog: { jellyfin, frigate }, startOpen: false, now: new Date(2026, 11, 6, 20, 25), ...extra },
		global: { plugins: [Buefy, i18n] },
		attachTo,
		slots,
	})
	return { wm, a, b, wrapper }
}
const button = (wrapper, label) => wrapper.findAll('button').find(btn => btn.attributes('aria-label') === label)

describe('the taskbar', () => {
	it('shows the pinned apps, then the other open windows', () => {
		const { wrapper } = bar()
		expect(wrapper.findAll('.dk-task').map(btn => btn.attributes('aria-label'))).toEqual(['Jellyfin', 'Frigate', 'Stremio'])
	})

	it('marks the apps that have a window open', () => {
		const { wrapper } = bar()
		expect(wrapper.findAll('.dk-task').map(btn => btn.classes().includes('is-open'))).toEqual([true, false, true])
	})

	it('minimises the focused window, and focuses another', async () => {
		const { wm, a, b, wrapper } = bar()
		await button(wrapper, 'Stremio').trigger('click')
		expect(wm.list.find(w => w.id === b).min).toBe(true)
		await button(wrapper, 'Jellyfin').trigger('click')
		expect(wm.top()).toBe(a)
	})

	it('opens a pinned app that has no window', async () => {
		const { wrapper } = bar()
		await button(wrapper, 'Frigate').trigger('click')
		expect(wrapper.emitted('open')[0][0].ref).toBe('frigate')
	})

	it('opens and closes the Start menu', async () => {
		const { wrapper } = bar()
		await button(wrapper, 'Start').trigger('click')
		expect(wrapper.emitted('toggleStart')).toHaveLength(1)
	})

	it('shows the time as the language writes it, 12 or 24 hours', () => {
		expect(bar({ locale: 'fr' }).wrapper.find('.dk-task-clock').text()).toContain('20:25')
		expect(bar({ locale: 'en-US' }).wrapper.find('.dk-task-clock').text()).toMatch(/08:25\sPM/)
	})
	it('shows CPU and RAM meters that open the System monitor', async () => {
		const stats = { available: true, sample: { cpu: { percent: 14 }, mem: { percent: 45 } } }
		const { wrapper } = bar({ stats })
		const meters = wrapper.find('button.dk-meters')
		expect(meters.attributes('aria-label')).toBe('CPU 14%, RAM 45%')
		expect(wrapper.findAll('.dk-meters .dk-meter-fill').map(m => m.attributes('style'))).toEqual(['width: 14%;', 'width: 45%;'])
		await meters.trigger('click')
		expect(wrapper.emitted('openMonitor')).toHaveLength(1)
	})

	it('has no meters for an account that may not read the box\'s figures', () => {
		expect(bar({ stats: { available: false, sample: null } }).wrapper.find('button.dk-meters').exists()).toBe(false)
	})

	it('shows the box\'s health in the tray', () => {
		const { wrapper } = bar({ health: { level: 'warn', words: 'The box is busy', params: {} } })
		expect(wrapper.find('.dk-tray .dk-health').attributes('title')).toBe('The box is busy')
	})

	it('opens a month calendar from the clock', async () => {
		const { wrapper } = bar()
		await wrapper.find('button.dk-task-clock').trigger('click')
		expect(wrapper.find('.dk-cal').exists()).toBe(true)
	})

	it('names the search button even when its words are hidden on a narrow screen', () => {
		expect(bar().wrapper.find('.dk-search-pill').attributes('aria-label')).toBe('Search')
	})

	it('keeps the tasks in a row of their own that scrolls, apart from Start, the search and the tray', () => {
		const { wrapper } = bar()
		const row = wrapper.find('.dk-tasks')
		expect(row.findAll('.dk-task')).toHaveLength(3)
		expect(row.find('.dk-start-btn, .dk-search-pill, .dk-tray').exists()).toBe(false)
		const source = readFileSync(resolve(__dirname, 'Taskbar.vue'), 'utf8').replace(/\r\n/g, '\n')
		expect(source).toMatch(/\.dk-tasks \{[^}]*min-width: 0;/)
		expect(source).toMatch(/\.dk-tasks\.is-crowded \{[^}]*overflow-x: auto;/)
		// the tray is never run over by the tasks
		expect(source).toMatch(/\.dk-bar-side\.is-end \{[^}]*min-width: max-content;/)
	})

	it('scrolls its tasks only once they no longer fit, so their hover cards are not clipped', async () => {
		const { wrapper } = bar()
		const row = wrapper.find('.dk-tasks')
		expect(row.classes()).not.toContain('is-crowded')
		Object.defineProperty(row.element, 'clientWidth', { configurable: true, value: 300 })
		Object.defineProperty(row.element.lastElementChild, 'offsetLeft', { configurable: true, value: 860 })
		Object.defineProperty(row.element.lastElementChild, 'offsetWidth', { configurable: true, value: 40 })
		window.dispatchEvent(new Event('resize'))
		await wrapper.vm.$nextTick()
		expect(row.classes()).toContain('is-crowded')
	})

	it('labels each button with its window\'s whole title for the hover card', () => {
		const { wrapper } = bar()
		expect(wrapper.findAll('.dk-task').map(btn => btn.attributes('data-label'))).toEqual(['Jellyfin', 'Frigate', 'Stremio'])
	})

	it('greys its meters when the box stops answering', () => {
		const stats = { available: true, stale: true, sample: { cpu: { percent: 14 }, mem: { percent: 45 } } }
		expect(bar({ stats }).wrapper.find('button.dk-meters').classes()).toContain('is-stale')
	})

	it('closes the calendar on Esc and on a click elsewhere', async () => {
		const { wrapper } = bar()
		await wrapper.find('button.dk-task-clock').trigger('click')
		await wrapper.find('.dk-cal').trigger('keydown', { key: 'Escape' })
		expect(wrapper.find('.dk-cal').exists()).toBe(false)
		await wrapper.find('button.dk-task-clock').trigger('click')
		document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
		await wrapper.vm.$nextTick()
		expect(wrapper.find('.dk-cal').exists()).toBe(false)
	})

	it('closes the calendar on Esc from anywhere and when an app\'s page takes the focus', async () => {
		const { wrapper } = bar()
		await wrapper.find('button.dk-task-clock').trigger('click')
		document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
		await wrapper.vm.$nextTick()
		expect(wrapper.find('.dk-cal').exists()).toBe(false)
		await wrapper.find('button.dk-task-clock').trigger('click')
		window.dispatchEvent(new Event('blur'))
		await wrapper.vm.$nextTick()
		expect(wrapper.find('.dk-cal').exists()).toBe(false)
	})

	it('leaves the focus where it is when Esc closes the calendar from elsewhere', async () => {
		const { wrapper } = bar({}, document.body)
		const field = document.createElement('input')
		document.body.appendChild(field)
		await wrapper.find('button.dk-task-clock').trigger('click')
		field.focus()
		field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
		await wrapper.vm.$nextTick()
		expect(wrapper.find('.dk-cal').exists()).toBe(false)
		expect(document.activeElement).toBe(field)
		field.remove()
		wrapper.unmount()
	})

	it('puts what it is given on its free side, before Start (the headlines)', () => {
		const { wrapper } = bar({}, undefined, { lead: '<span class="lead-stub">news</span>' })
		const sides = wrapper.findAll('.dk-taskbar > *')
		expect(sides[0].classes()).toContain('is-lead')
		expect(sides[0].find('.lead-stub').exists()).toBe(true)
		expect(sides[1].find('.dk-start-btn').exists()).toBe(true)
	})

	it('hides the headline, out of reach, when the free side is too narrow to read it', async () => {
		const { wrapper } = bar({}, undefined, { lead: '<a class="lead-stub" href="#">news</a>' })
		const lead = wrapper.find('.is-lead')
		Object.defineProperty(lead.element, 'clientWidth', { configurable: true, value: 60 })
		wrapper.vm.measure()
		await wrapper.vm.$nextTick()
		expect(lead.classes()).toContain('is-squeezed')
		Object.defineProperty(lead.element, 'clientWidth', { configurable: true, value: 400 })
		wrapper.vm.measure()
		await wrapper.vm.$nextTick()
		expect(lead.classes()).not.toContain('is-squeezed')
	})

	it('marks a narrow free side before any headline is there', async () => {
		const { wrapper } = bar()
		const lead = wrapper.find('.is-lead')
		Object.defineProperty(lead.element, 'clientWidth', { configurable: true, value: 60 })
		wrapper.vm.measure()
		await wrapper.vm.$nextTick()
		expect(lead.classes()).toContain('is-squeezed')
	})
})
