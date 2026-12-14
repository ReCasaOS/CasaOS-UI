// @vitest-environment happy-dom

import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '@/plugins/i18n'
import { fleetApi } from '@/service/fleet'
import { aSeries, HOST_SERIES } from '../Stats/__fixtures__/contract'
import BoxStatsDialog from './BoxStatsDialog.vue'

vi.mock('@/assets/lang', async () => ({ default: { en_us: (await import('@/assets/lang/en_US.json')).default } }))
vi.mock('@/service/fleet', () => ({ fleetApi: { relay: vi.fn() } }))
// apexcharts cannot draw in happy-dom
vi.mock('vue3-apexcharts', () => ({ __esModule: true, default: { name: 'ApexStub', props: ['options', 'series', 'type', 'height'], render: () => null } }))

const failure = status => Object.assign(new Error(`Request failed with status code ${status}`), { response: { status } })
const answer = body => ({ status: 200, data: { success: 200, message: 'ok', data: body } })

let wrapper
async function mountDialog() {
	wrapper = mount(BoxStatsDialog, { props: { box: { id: 'b', name: 'Shop' } }, attachTo: document.body, global: { plugins: [Buefy, i18n] } })
	await flushPromises()
	return wrapper
}
const titles = () => wrapper.findAll('.stats-chart-title').map(t => t.text())
const rangeButton = label => wrapper.findAll('.box-stats-ranges button').find(b => b.text() === label)

describe('the statistics of a box', () => {
	beforeEach(() => {
		vi.clearAllMocks()
		fleetApi.relay.mockResolvedValue(answer(aSeries({ series: HOST_SERIES })))
	})
	afterEach(() => {
		wrapper?.unmount()
		wrapper = null
	})

	it('reads the box\'s own host history through the relay and draws processor, memory, network and disk', async () => {
		await mountDialog()
		expect(fleetApi.relay).toHaveBeenCalledWith('b', 'get', '/v1/sys/stats/host', { params: { range: 'live' } })
		expect(wrapper.text()).toContain('Statistics of Shop')
		expect(titles()).toEqual(expect.arrayContaining(['Processor', 'Memory', 'Network', 'Disk']))
		expect(titles()).not.toContain('Processes')
	})

	it('asks again for another period', async () => {
		await mountDialog()
		await rangeButton('24 h').trigger('click')
		await flushPromises()
		expect(fleetApi.relay).toHaveBeenLastCalledWith('b', 'get', '/v1/sys/stats/host', { params: { range: '24h' } })
		expect(rangeButton('24 h').attributes('aria-pressed')).toBe('true')
	})

	it('says so when the box is offline, and draws nothing', async () => {
		fleetApi.relay.mockRejectedValue(failure(503))
		await mountDialog()
		expect(wrapper.text()).toContain('The box is not answering the master')
		expect(titles()).toEqual([])
	})

	it('offers a retry when the box fails otherwise', async () => {
		fleetApi.relay.mockRejectedValueOnce(failure(500))
		await mountDialog()
		expect(wrapper.text()).toContain('The measurements could not be read.')
		await wrapper.find('.box-stats-note button').trigger('click')
		await flushPromises()
		expect(titles()).toContain('Processor')
	})

	it('says there is no data for a box that has none yet', async () => {
		fleetApi.relay.mockResolvedValue(answer(aSeries({ series: [] })))
		await mountDialog()
		expect(wrapper.text()).toContain('No data for this period')
	})
})
