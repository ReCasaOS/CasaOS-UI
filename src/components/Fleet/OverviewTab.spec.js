// @vitest-environment happy-dom

import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '@/plugins/i18n'
import { fleetApi } from '@/service/fleet'
import OverviewTab from './OverviewTab.vue'

vi.mock('@/assets/lang', async () => ({ default: { en_us: (await import('@/assets/lang/en_US.json')).default } }))
vi.mock('@/service/fleet', () => ({ fleetApi: { status: vi.fn(), relay: vi.fn() } }))

const A = { id: 'a', name: 'Home', self: true, online: true }
const B = { id: 'b', name: 'Shop', self: false, online: true }
const C = { id: 'c', name: 'Cabin', self: false, online: false }

let wrapper
async function mountTab() {
	wrapper = mount(OverviewTab, { attachTo: document.body, global: { plugins: [Buefy, i18n] } })
	await flushPromises()
	return wrapper
}
const cardOf = name => wrapper.findAll('article.fleet-card').find(c => c.find('h4').text() === name)
// the menu is appended to the body: its items are found through the card's own dropdown
const items = card => card.findComponent({ name: 'BDropdown' }).findAllComponents({ name: 'BDropdownItem' })
const menuItems = card => items(card).map(i => i.text())
// Statistics, Restart and Shut down are buttons on the card
const button = (card, action) => card.find(`button[data-action="${action}"]`)
const dialogButton = label => [...document.querySelectorAll('.dialog button')].find(b => b.textContent.includes(label))
const powerCalls = () => fleetApi.relay.mock.calls.filter(c => c[2].startsWith('/v1/sys/state/'))

describe('the Overview tab power actions', () => {
	beforeEach(() => {
		document.body.innerHTML = ''
		vi.clearAllMocks()
		fleetApi.status.mockResolvedValue({ data: { data: { role: 'master', master: { address: 'https://m', boxes: [A, B, C] } } } })
		fleetApi.relay.mockResolvedValue({ status: 200, data: { success: 200, data: {} } })
	})
	afterEach(() => {
		wrapper?.unmount()
		wrapper = null
	})

	it('offers Restart and Shut down on another box, not on the master\'s own card', async () => {
		await mountTab()
		expect(button(cardOf('Home'), 'stats').exists()).toBe(true)
		expect(button(cardOf('Home'), 'restart').exists()).toBe(false)
		expect(button(cardOf('Home'), 'shutdown').exists()).toBe(false)
		expect(button(cardOf('Shop'), 'restart').attributes('aria-label')).toBe('Restart Shop')
		expect(button(cardOf('Shop'), 'shutdown').attributes('aria-label')).toBe('Shut down Shop')
		expect(button(cardOf('Shop'), 'restart').attributes('disabled')).toBeUndefined()
	})

	it('keeps in the menu what is about the fleet', async () => {
		await mountTab()
		expect(menuItems(cardOf('Home'))).toEqual(['Rename', 'New code', 'Remove'])
		expect(menuItems(cardOf('Shop'))).toEqual(['Rename', 'New code', 'Make it the master Only a fleet over a relay can change master', 'Remove'])
	})

	it('disables them for a box that is offline', async () => {
		await mountTab()
		expect(button(cardOf('Cabin'), 'restart').attributes('disabled')).toBeDefined()
		expect(button(cardOf('Cabin'), 'shutdown').attributes('disabled')).toBeDefined()
	})

	it('opens the box\'s statistics, unless it is offline', async () => {
		await mountTab()
		expect(button(cardOf('Cabin'), 'stats').attributes('disabled')).toBeDefined()
		const open = vi.spyOn(wrapper.vm.$buefy.modal, 'open').mockImplementation(() => {})
		await button(cardOf('Shop'), 'stats').trigger('click')
		expect(open).toHaveBeenCalledWith(expect.objectContaining({ props: { box: { id: 'b', name: 'Shop' } } }))
	})

	it('restarts only after the confirmation', async () => {
		await mountTab()
		await button(cardOf('Shop'), 'restart').trigger('click')
		await flushPromises()
		expect(document.body.textContent).toContain('Restart Shop?')
		expect(powerCalls()).toEqual([])
		dialogButton('Restart').click()
		await flushPromises()
		expect(powerCalls()).toEqual([['b', 'put', '/v1/sys/state/restart']])
	})

	it('says a shut down cannot be undone from the master, and cancels without a call', async () => {
		await mountTab()
		await button(cardOf('Shop'), 'shutdown').trigger('click')
		await flushPromises()
		expect(document.body.textContent).toContain('Shut down Shop?')
		expect(document.body.textContent).toContain('cannot be switched on again from here')
		dialogButton('Cancel').click()
		await flushPromises()
		expect(powerCalls()).toEqual([])
	})

	it('shuts down through the box\'s off route', async () => {
		await mountTab()
		await button(cardOf('Shop'), 'shutdown').trigger('click')
		await flushPromises()
		dialogButton('Shut down').click()
		await flushPromises()
		expect(powerCalls()).toEqual([['b', 'put', '/v1/sys/state/off']])
	})

	// the answers of a box by route; the rest is the empty envelope
	const answers = (routes) => {
		fleetApi.relay.mockImplementation((id, method, path) => Promise.resolve({ status: 200, data: { success: 200, data: routes(id, path) ?? {} } }))
	}
	const util = cpu => ({ cpu: { percent: cpu, num: 4, temperature: 45 }, mem: { usedPercent: 37, used: 3e9, total: 8e9 }, sys_disk: { size: 100, used: 21 } })

	it('draws a box as four tiles, with what stands under each figure', async () => {
		answers((id, path) => (path === '/v1/sys/utilization' ? util(12) : null))
		await mountTab()
		const tile = name => cardOf('Shop').find(`[data-tile="${name}"]`)
		expect(tile('cpu').text()).toContain('12 %')
		expect(tile('cpu').text()).toContain('4 cores · 45°C')
		expect(tile('mem').text()).toContain('37 %')
		expect(tile('disk').text()).toContain('21 %')
		expect(tile('net').exists()).toBe(true)
		expect(cardOf('Cabin').find('[data-tile]').exists()).toBe(false)
	})

	it('asks a box for its last 15 minutes once, and draws them under the processor', async () => {
		const now = Math.floor(Date.now() / 1000)
		const history = { step_seconds: 60, series: [
			{ chart: 'cpu', name: 'total', points: [[now - 120, 80], [now - 60, 120]] },
			{ chart: 'cpu', name: 'vcpus', points: [[now - 120, 4], [now - 60, 4]] },
		] }
		answers((id, path) => (path === '/v1/sys/utilization' ? util(12) : path === '/v1/sys/stats/host' ? history : null))
		await mountTab()
		const asked = () => fleetApi.relay.mock.calls.filter(c => c[2] === '/v1/sys/stats/host')
		expect(asked().map(c => [c[0], c[3]])).toEqual([['a', { params: { range: '15m' } }], ['b', { params: { range: '15m' } }]])
		expect(wrapper.vm.curveOf({ id: 'b' }).map(p => p.v)).toEqual([20, 30, 12])
		expect(cardOf('Shop').find('[data-tile="cpu"] svg.sparkline').exists()).toBe(true)
		await wrapper.vm.load()
		await flushPromises()
		expect(asked()).toHaveLength(2)
		expect(wrapper.vm.curveOf({ id: 'b' }).length).toBeGreaterThanOrEqual(3)
	})

	it('keeps the figure without a curve when the box does not send its history', async () => {
		fleetApi.relay.mockImplementation((id, method, path) => (path === '/v1/sys/stats/host'
			? Promise.reject(new Error('no'))
			: Promise.resolve({ status: 200, data: { success: 200, data: path === '/v1/sys/utilization' ? util(12) : {} } })))
		await mountTab()
		expect(cardOf('Shop').find('[data-tile="cpu"]').text()).toContain('12 %')
		expect(cardOf('Shop').find('svg.sparkline').exists()).toBe(false)
	})

	describe('a long list', () => {
		const many = [A, B, C, ...['d', 'e', 'f', 'g'].map(id => ({ id, name: `Box ${id}`, self: false, online: true }))]
		beforeEach(() => {
			fleetApi.status.mockResolvedValue({ data: { data: { role: 'master', master: { address: 'https://m', boxes: many } } } })
			answers((id, path) => (path === '/v1/sys/utilization' ? util(id === 'e' ? 91 : 12) : null))
		})

		it('folds past six boxes to one line each, with the load on it', async () => {
			await mountTab()
			const shop = cardOf('Shop')
			expect(shop.classes()).toContain('is-folded')
			expect(shop.find('[data-tile]').exists()).toBe(false)
			expect(shop.find('[data-fig="cpu"]').text()).toContain('12 %')
			expect(shop.find('button.fleet-fold').attributes('aria-expanded')).toBe('false')
			expect(button(shop, 'restart').exists()).toBe(true)
		})

		it('leaves open a box that is offline or in alert', async () => {
			await mountTab()
			expect(cardOf('Cabin').classes()).not.toContain('is-folded')
			expect(cardOf('Box e').classes()).not.toContain('is-folded')
			expect(cardOf('Box e').find('[data-tile="cpu"] .fleet-tile-value').classes()).toContain('is-warning')
		})

		it('opens and folds a card from its chevron, and keeps the choice across a read', async () => {
			await mountTab()
			await cardOf('Shop').find('button.fleet-fold').trigger('click')
			expect(cardOf('Shop').find('[data-tile="mem"]').exists()).toBe(true)
			await wrapper.vm.load()
			await flushPromises()
			expect(cardOf('Shop').classes()).not.toContain('is-folded')
			await cardOf('Box e').find('button.fleet-fold').trigger('click')
			expect(cardOf('Box e').classes()).toContain('is-folded')
		})
	})
})
