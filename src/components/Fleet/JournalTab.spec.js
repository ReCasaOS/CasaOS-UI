// @vitest-environment happy-dom

import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '@/plugins/i18n'
import { fleetApi } from '@/service/fleet'
import FleetPage from './FleetPage.vue'
import JournalTab from './JournalTab.vue'

vi.mock('@/assets/lang', async () => ({ default: { en_us: (await import('@/assets/lang/en_US.json')).default } }))
vi.mock('@/service/fleet', () => ({ fleetApi: { status: vi.fn(), journal: vi.fn(), relay: vi.fn(), backups: vi.fn() } }))

const NOW = new Date()
const ago = min => new Date(NOW.getTime() - min * 60000).toISOString()
const line = (id, min, fields) => ({ id, at: ago(min), ...fields })
const failure = status => Object.assign(new Error(`Request failed with status code ${status}`), { response: { status, data: {} } })

let wrapper
async function mountTab() {
	wrapper = mount(JournalTab, { attachTo: document.body, global: { plugins: [Buefy, i18n] } })
	await flushPromises()
	return wrapper
}
const lines = () => wrapper.findAll('.fleet-journal-line')
const answer = (entries, more = false) => fleetApi.journal.mockResolvedValueOnce({ data: { data: { entries, more } } })

describe('the Journal tab', () => {
	beforeEach(() => {
		document.body.innerHTML = ''
		vi.clearAllMocks()
		fleetApi.status.mockResolvedValue({ data: { data: { role: 'master', master: { boxes: [{ id: 'a', name: 'Home' }, { id: 'b', name: 'Shop' }] } } } })
	})
	afterEach(() => wrapper?.unmount())

	it('lists the lines by day with their sentence, box and time', async () => {
		answer([
			line(3, 1, { kind: 'action', box: 'a', name: 'Home', route: 'POST /v1/sys/update', status: 200 }),
			line(2, 30, { kind: 'box_online', box: 'b', name: 'Shop', since: ago(130) }),
			line(1, 3 * 1440, { kind: 'box_added', box: 'c', name: 'Cabin' }),
		])
		await mountTab()
		expect(fleetApi.journal).toHaveBeenCalledWith({ limit: 50 })
		expect(lines().map(l => l.find('.fleet-journal-text').text().replace(/\s+/g, ' '))).toEqual(['ReCasaOS update started Succeeded', 'Back online after 1 h 40 min', 'Added to the fleet'])
		expect(lines().map(l => l.find('.fleet-journal-box').text())).toEqual(['Home', 'Shop', 'Cabin'])
		const heads = wrapper.findAll('.fleet-group-head h4').map(h => h.text())
		expect(heads[0]).toBe('Today')
		expect(heads.at(-1)).not.toMatch(/Today|Yesterday/)
		expect(lines()[0].find('time').attributes('datetime')).toBe(ago(1))
	})

	it('offers the boxes there are and the ones only the lines still name', async () => {
		answer([line(1, 5, { kind: 'box_removed', box: 'c', name: 'Cabin' })])
		await mountTab()
		expect(wrapper.findAll('.fleet-journal-filter option').map(o => o.text())).toEqual(['All boxes', 'Cabin', 'Home', 'Shop'])
	})

	it('reads one box from the start when the filter changes', async () => {
		answer([line(2, 5, { kind: 'box_added', box: 'a', name: 'Home' }), line(1, 6, { kind: 'box_added', box: 'b', name: 'Shop' })])
		await mountTab()
		answer([line(2, 5, { kind: 'box_added', box: 'a', name: 'Home' })])
		await wrapper.find('.fleet-journal-filter').setValue('a')
		await flushPromises()
		expect(fleetApi.journal).toHaveBeenLastCalledWith({ limit: 50, box: 'a' })
		expect(lines()).toHaveLength(1)
	})

	it('loads more before the oldest line, until there is no more', async () => {
		answer([line(9, 5, { kind: 'box_code', box: 'a', name: 'Home' })], true)
		await mountTab()
		answer([line(4, 50, { kind: 'box_code', box: 'b', name: 'Shop' })], false)
		await wrapper.findAll('button').find(b => b.text() === 'Load more').trigger('click')
		await flushPromises()
		expect(fleetApi.journal).toHaveBeenLastCalledWith({ limit: 50, before: 9 })
		expect(lines()).toHaveLength(2)
		expect(wrapper.findAll('button').some(b => b.text() === 'Load more')).toBe(false)
	})

	it('says when the journal is empty, and when it cannot be read', async () => {
		answer([])
		await mountTab()
		expect(wrapper.find('.fleet-journal-empty').exists()).toBe(true)
		wrapper.unmount()
		fleetApi.journal.mockRejectedValueOnce(failure(409))
		await mountTab()
		expect(wrapper.text()).toContain('The journal could not be read.')
		answer([line(1, 5, { kind: 'master_off' })])
		await wrapper.findAll('button').find(b => b.text() === 'Retry').trigger('click')
		await flushPromises()
		expect(lines()).toHaveLength(1)
	})

	it('is a tab of the Fleet page', async () => {
		fleetApi.relay.mockResolvedValue({ data: { data: {} } })
		answer([line(1, 5, { kind: 'master_on', relay: 'https://r' })])
		wrapper = mount(FleetPage, { attachTo: document.body, global: { plugins: [Buefy, i18n] } })
		await flushPromises()
		await wrapper.findAll('.tabs li a').find(a => a.text().includes('Journal')).trigger('click')
		await flushPromises()
		expect(wrapper.find('.fleet-journal-line').text()).toContain('Master role turned on over https://r')
	})
})
