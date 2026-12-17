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
const itemOf = (card, label) => items(card).find(i => i.text() === label)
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
		expect(menuItems(cardOf('Home'))).toEqual(['Statistics', 'Rename', 'New code', 'Remove'])
		expect(menuItems(cardOf('Shop'))).toEqual(['Statistics', 'Restart', 'Shut down', 'Rename', 'New code', 'Make it the master Only a fleet over a relay can change master', 'Remove'])
		expect(itemOf(cardOf('Shop'), 'Restart').classes()).not.toContain('is-disabled')
	})

	it('disables them for a box that is offline', async () => {
		await mountTab()
		expect(itemOf(cardOf('Cabin'), 'Restart').classes()).toContain('is-disabled')
		expect(itemOf(cardOf('Cabin'), 'Shut down').classes()).toContain('is-disabled')
	})

	it('opens the box\'s statistics, unless it is offline', async () => {
		await mountTab()
		expect(itemOf(cardOf('Cabin'), 'Statistics').classes()).toContain('is-disabled')
		const open = vi.spyOn(wrapper.vm.$buefy.modal, 'open').mockImplementation(() => {})
		await itemOf(cardOf('Shop'), 'Statistics').trigger('click')
		expect(open).toHaveBeenCalledWith(expect.objectContaining({ props: { box: { id: 'b', name: 'Shop' } } }))
	})

	it('restarts only after the confirmation', async () => {
		await mountTab()
		await itemOf(cardOf('Shop'), 'Restart').trigger('click')
		await flushPromises()
		expect(document.body.textContent).toContain('Restart Shop?')
		expect(powerCalls()).toEqual([])
		dialogButton('Restart').click()
		await flushPromises()
		expect(powerCalls()).toEqual([['b', 'put', '/v1/sys/state/restart']])
	})

	it('says a shut down cannot be undone from the master, and cancels without a call', async () => {
		await mountTab()
		await itemOf(cardOf('Shop'), 'Shut down').trigger('click')
		await flushPromises()
		expect(document.body.textContent).toContain('Shut down Shop?')
		expect(document.body.textContent).toContain('cannot be switched on again from here')
		dialogButton('Cancel').click()
		await flushPromises()
		expect(powerCalls()).toEqual([])
	})

	it('shuts down through the box\'s off route', async () => {
		await mountTab()
		await itemOf(cardOf('Shop'), 'Shut down').trigger('click')
		await flushPromises()
		dialogButton('Shut down').click()
		await flushPromises()
		expect(powerCalls()).toEqual([['b', 'put', '/v1/sys/state/off']])
	})
})
