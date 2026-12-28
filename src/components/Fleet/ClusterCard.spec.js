// @vitest-environment happy-dom

import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '@/plugins/i18n'
import { fleetApi } from '@/service/fleet'
import ClusterCard from './ClusterCard.vue'

vi.mock('@/assets/lang', async () => ({ default: { en_us: (await import('@/assets/lang/en_US.json')).default } }))
vi.mock('@/service/fleet', () => ({ fleetApi: { swarm: vi.fn(), setSwarm: vi.fn() } }))

const state = fields => ({ data: { data: { on: true, mode: 'fleet', addr: '100.64.0.1', default_addr: '100.64.0.1', boxes: [], others: [], ...fields } } })
const failure = (status, message) => Object.assign(new Error(String(status)), { response: { status, data: { message } } })

let wrapper
async function mountCard() {
	wrapper = mount(ClusterCard, { attachTo: document.body, global: { plugins: [Buefy, i18n] } })
	await flushPromises()
}
const button = label => wrapper.findAll('button').find(b => b.text() === label)
const dialogButton = label => [...document.querySelectorAll('.dialog button')].find(b => b.textContent.includes(label))

describe('the cluster card', () => {
	beforeEach(() => {
		document.body.innerHTML = ''
		vi.clearAllMocks()
	})
	afterEach(() => {
		wrapper?.unmount()
	})

	it('shows the Docker of each node, and asks for an update of an old one only', async () => {
		const node = (id, engine, state = 'ready') => ({ id, role: 'worker', state, availability: 'active', labels: {}, ...(engine === undefined ? {} : { engine }) })
		fleetApi.swarm.mockResolvedValue(state({
			boxes: [
				{ id: 'a', name: 'Home', self: true, online: true, node: node('n-a', '29.10.0') },
				{ id: 'b', name: 'Shop', online: true, node: node('n-b', '28.5.1', 'down') },
				{ id: 'c', name: 'Lab', online: true, node: node('n-c', '') },
				{ id: 'd', name: 'Barn', online: true, node: node('n-d') },
			],
			others: [{ ...node('n-x', '29.8.1'), hostname: 'old-server' }],
		}))
		await mountCard()
		const rows = wrapper.findAll('.fleet-row')
		const old = 'Docker is older than 29.8.2 on this box: update Docker on it'
		expect(rows[0].text()).toContain('Docker 29.10.0')
		expect(rows[0].text()).not.toContain(old)
		expect(rows[1].text()).toContain('Docker 28.5.1')
		expect(rows[1].text()).toContain(old)
		expect(rows[1].text()).toContain('Node down')
		expect(rows[2].text()).not.toContain('Docker')
		expect(rows[3].text()).not.toContain('Docker')
		expect(rows[4].text()).toContain(old)
	})

	it('shows nothing on a core before clusters', async () => {
		fleetApi.swarm.mockRejectedValue(failure(404, 'not found'))
		await mountCard()
		expect(wrapper.find('.fleet-cluster').exists()).toBe(false)
	})

	it('offers Forget only after a turn-off that Docker\'s absence refused, and asks first', async () => {
		fleetApi.swarm.mockResolvedValue(state())
		await mountCard()
		expect(button('Forget the cluster')).toBeUndefined()
		fleetApi.setSwarm.mockRejectedValueOnce(failure(503, 'docker missing'))
		await button('Turn off').trigger('click')
		dialogButton('Turn off').click()
		await flushPromises()
		expect(wrapper.text()).toContain('Docker is missing or does not answer on this box')
		await button('Forget the cluster').trigger('click')
		expect(document.querySelector('.dialog').textContent).toContain('drops the record')
		expect(fleetApi.setSwarm).toHaveBeenCalledTimes(1)
		fleetApi.setSwarm.mockResolvedValueOnce(state({ on: false }))
		dialogButton('Forget').click()
		await flushPromises()
		expect(fleetApi.setSwarm).toHaveBeenLastCalledWith({ enabled: false, forget: true })
		expect(wrapper.text()).toContain('Turn on the cluster')
		expect(button('Forget the cluster')).toBeUndefined()
	})

	it('says the core\'s own words when Forget is refused because Docker answers', async () => {
		fleetApi.swarm.mockResolvedValue(state())
		await mountCard()
		fleetApi.setSwarm.mockRejectedValueOnce(failure(503, 'docker missing'))
		await button('Turn off').trigger('click')
		dialogButton('Turn off').click()
		await flushPromises()
		fleetApi.setSwarm.mockRejectedValueOnce(failure(409, 'Docker answers: turn the cluster off instead'))
		await button('Forget the cluster').trigger('click')
		dialogButton('Forget').click()
		await flushPromises()
		expect(wrapper.text()).toContain('Docker answers: turn the cluster off instead')
	})

	it('drops a read that started before a write answered', async () => {
		let late
		fleetApi.swarm.mockResolvedValueOnce(state({ on: false }))
		await mountCard()
		fleetApi.swarm.mockReturnValueOnce(new Promise((resolve) => {
			late = resolve
		}))
		const read = wrapper.vm.load()
		fleetApi.setSwarm.mockResolvedValueOnce(state())
		await wrapper.vm.turnOn()
		late(state({ on: false }))
		await read
		await flushPromises()
		expect(wrapper.text()).toContain('Turn off')
	})

	it('clears a read error with the next read that works', async () => {
		fleetApi.swarm.mockResolvedValueOnce(state())
		await mountCard()
		fleetApi.swarm.mockRejectedValueOnce(failure(503, 'x'))
		await wrapper.vm.load()
		expect(wrapper.text()).toContain('Docker is missing')
		fleetApi.swarm.mockResolvedValueOnce(state())
		await wrapper.vm.load()
		expect(wrapper.text()).not.toContain('Docker is missing')
	})
})
