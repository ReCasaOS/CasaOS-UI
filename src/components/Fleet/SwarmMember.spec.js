// @vitest-environment happy-dom

import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '@/plugins/i18n'
import { fleetApi } from '@/service/fleet'
import SwarmMember from './SwarmMember.vue'

vi.mock('@/assets/lang', async () => ({ default: { en_us: (await import('@/assets/lang/en_US.json')).default } }))
vi.mock('@/service/fleet', () => ({ fleetApi: { memberSwarm: vi.fn(), acceptSwarm: vi.fn(), leaveSwarm: vi.fn() } }))

const view = fields => ({ data: { data: { accepted: false, accepted_at: '', joined: false, manager: false, state: '', reason: '', ...fields } } })
const failure = (status, message) => Object.assign(new Error(String(status)), { response: { status, data: { message } } })

let wrapper
async function mountIt() {
	wrapper = mount(SwarmMember, { attachTo: document.body, global: { plugins: [Buefy, i18n] } })
	await flushPromises()
}
const button = label => wrapper.findAll('button').find(b => b.text() === label)
const dialogButton = label => [...document.querySelectorAll('.dialog button')].find(b => b.textContent.includes(label))
async function confirm(open, label) {
	await button(open).trigger('click')
	dialogButton(label).click()
	await flushPromises()
}

describe('the member side of the cluster', () => {
	beforeEach(() => {
		document.body.innerHTML = ''
		vi.clearAllMocks()
	})
	afterEach(() => {
		wrapper?.unmount()
	})

	it('offers Forget after a leave that Docker\'s absence refused', async () => {
		fleetApi.memberSwarm.mockResolvedValue(view({ accepted: true }))
		await mountIt()
		fleetApi.leaveSwarm.mockRejectedValueOnce(failure(503, 'docker missing'))
		await confirm('Leave the cluster', 'Leave')
		expect(button('Forget the cluster')).toBeDefined()
		fleetApi.leaveSwarm.mockResolvedValueOnce(view())
		await confirm('Forget the cluster', 'Forget')
		expect(fleetApi.leaveSwarm).toHaveBeenLastCalledWith(true)
		expect(button('Forget the cluster')).toBeUndefined()
	})

	it('offers nothing after an Accept that failed with 503', async () => {
		fleetApi.memberSwarm.mockResolvedValue(view())
		await mountIt()
		fleetApi.acceptSwarm.mockRejectedValueOnce(failure(503, 'docker missing'))
		await confirm('Accept the cluster…', 'Accept')
		expect(wrapper.text()).toContain('Docker is missing or does not answer on this box')
		expect(button('Forget the cluster')).toBeUndefined()
	})

	it('offers nothing for a leave on a box that has not accepted', async () => {
		fleetApi.memberSwarm.mockResolvedValue(view({ accepted: true }))
		await mountIt()
		// the withdrawal went through meanwhile: the read after the failure says the box is not accepted
		fleetApi.leaveSwarm.mockRejectedValueOnce(failure(503, 'docker missing'))
		fleetApi.memberSwarm.mockResolvedValue(view())
		await confirm('Leave the cluster', 'Leave')
		expect(button('Forget the cluster')).toBeUndefined()
	})

	it('clears a read error with the next read that works, apart from an action\'s error', async () => {
		fleetApi.memberSwarm.mockResolvedValueOnce(view({ accepted: true }))
		await mountIt()
		fleetApi.memberSwarm.mockRejectedValueOnce(failure(500, 'boom'))
		await wrapper.vm.load()
		expect(wrapper.text()).toContain('boom')
		fleetApi.memberSwarm.mockResolvedValueOnce(view({ accepted: true }))
		await wrapper.vm.load()
		expect(wrapper.text()).not.toContain('boom')
	})
})
