// @vitest-environment happy-dom

import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '@/plugins/i18n'
import { fleetApi } from '@/service/fleet'
import SwarmServiceDialog from './SwarmServiceDialog.vue'
import SwarmServices from './SwarmServices.vue'
import SwarmStackDialog from './SwarmStackDialog.vue'

vi.mock('@/assets/lang', async () => ({ default: { en_us: (await import('@/assets/lang/en_US.json')).default } }))
vi.mock('@/service/fleet', () => ({
	fleetApi: {
		swarmServices: vi.fn(),
		removeSwarmService: vi.fn(),
		removeSwarmStack: vi.fn(),
		rollbackSwarmService: vi.fn(),
		createSwarmService: vi.fn(),
		updateSwarmService: vi.fn(),
		deploySwarmStack: vi.fn(),
	},
}))

const failure = (status, data) => Object.assign(new Error(String(status)), { response: { status, data } })
const answer = data => ({ data: { data } })
const cluster = { on: true, boxes: [{ id: 'a', name: 'Home', self: true, node: { id: 'n-a' } }, { id: 'b', name: 'Shop', node: { id: 'n-b' } }, { id: 'c', name: 'Cabin', node: null }], others: [] }
const web = { id: 's1', name: 'shop_web', stack: 'shop', image: 'nginx:1.27', mode: 'replicated', replicas: 2, running: 2, ports: [{ published: 8080, target: 80, protocol: 'tcp', mode: 'ingress' }], boxes: [], constraints: [], env: {}, can_rollback: false, tasks: [] }
const db = {
	...web,
	id: 's2',
	name: 'shop_db',
	running: 0,
	replicas: 1,
	ports: [],
	boxes: ['a'],
	tasks: [
		{ id: 't1', slot: 1, node_id: 'n-a', box_name: 'Home', state: 'failed', desired_state: 'shutdown', error: 'task: non-zero exit (1)', updated_at: '1' },
		{ id: 't2', slot: 1, node_id: 'n-a', box_name: 'Home', state: 'starting', desired_state: 'running', error: '', message: 'starting', updated_at: '2' },
	],
}
const whoami = { ...web, id: 's3', name: 'whoami', stack: '', mode: 'global', can_rollback: true }

let wrapper
async function mountIt() {
	wrapper = mount(SwarmServices, { props: { cluster }, attachTo: document.body, global: { plugins: [Buefy, i18n] } })
	await flushPromises()
}
const button = (label, root = wrapper) => root.findAll('button').find(b => b.text() === label || b.text().startsWith(`${label} (`))
const dialogButton = label => [...document.querySelectorAll('.dialog button')].find(b => b.textContent.includes(label))
const mountDialog = (component, props) => mount(component, { props, global: { plugins: [Buefy, i18n] } })

describe('the services of the cluster', () => {
	beforeEach(() => {
		document.body.innerHTML = ''
		vi.clearAllMocks()
	})
	afterEach(() => {
		wrapper?.unmount()
	})

	it('says why on a box that cannot manage them, and offers nothing', async () => {
		fleetApi.swarmServices.mockRejectedValue(failure(409, { message: 'worker', data: { reason: 'not_manager' } }))
		await mountIt()
		expect(wrapper.text()).toContain('This box is a worker of the cluster: manage its services from the master')
		expect(button('Create a service')).toBeUndefined()
	})

	it('asks for an update on an AppManagement without the routes', async () => {
		fleetApi.swarmServices.mockRejectedValue(failure(400, { message: 'no matching operation was found' }))
		await mountIt()
		expect(wrapper.text()).toContain('Update ReCasaOS on this box to manage the services of the cluster')
	})

	it('lists the services by stack, with their tasks and the error of a failed one', async () => {
		fleetApi.swarmServices.mockResolvedValue(answer({ services: [web, db, whoami] }))
		await mountIt()
		const heads = wrapper.findAll('.fleet-group-head h5').map(h => h.text())
		expect(heads).toEqual(['Stack shop', 'Services of no stack'])
		expect(wrapper.text()).toContain('8080:80/tcp')
		expect(wrapper.text()).toContain('2 of 2 running')
		const article = wrapper.findAll('article').find(a => a.attributes('aria-label') === 'shop_db')
		expect(article.text()).toContain('A task failed')
		expect(article.text()).toContain('Home')
		await button('Tasks', article).trigger('click')
		expect(article.text()).toContain('task: non-zero exit (1)')
		expect(article.text()).toContain('Starting')
		expect(article.text()).toContain('Earlier task')
		// roll back only where an earlier version exists
		expect(button('Roll back', article)).toBeUndefined()
		expect(button('Roll back', wrapper.findAll('article').find(a => a.attributes('aria-label') === 'whoami'))).toBeDefined()
	})

	it('removes a service after asking, and shows what was left', async () => {
		fleetApi.swarmServices.mockResolvedValue(answer({ services: [web] }))
		await mountIt()
		await button('Remove').trigger('click')
		expect(fleetApi.removeSwarmService).not.toHaveBeenCalled()
		fleetApi.removeSwarmService.mockResolvedValueOnce(answer({ id: 's1', left: ['node n-c: node is down'] }))
		dialogButton('Remove').click()
		await flushPromises()
		expect(fleetApi.removeSwarmService).toHaveBeenCalledWith('s1')
		expect(wrapper.text()).toContain('node n-c: node is down')
	})

	it('removes a stack after asking, and says a refusal in words', async () => {
		fleetApi.swarmServices.mockResolvedValue(answer({ services: [web] }))
		await mountIt()
		await button('Remove the stack').trigger('click')
		fleetApi.removeSwarmStack.mockRejectedValueOnce(failure(404, { message: 'no stack has that name' }))
		dialogButton('Remove').click()
		await flushPromises()
		expect(fleetApi.removeSwarmStack).toHaveBeenCalledWith('shop')
		expect(wrapper.text()).toContain('It is no longer there: the list is read again')
	})

	it('rolls back after asking', async () => {
		fleetApi.swarmServices.mockResolvedValue(answer({ services: [whoami] }))
		await mountIt()
		await button('Roll back').trigger('click')
		fleetApi.rollbackSwarmService.mockRejectedValueOnce(failure(409, { message: 'x', data: { reason: 'no_previous_spec' } }))
		dialogButton('Roll back').click()
		await flushPromises()
		expect(fleetApi.rollbackSwarmService).toHaveBeenCalledWith('s3')
		expect(wrapper.text()).toContain('There is no earlier version to go back to')
	})
})

describe('the service dialog', () => {
	it('creates a service on the boxes chosen, and says a refusal', async () => {
		const save = vi.fn().mockRejectedValueOnce(failure(409, { message: 'x', data: { reason: 'conflict' } }))
		const dialog = mountDialog(SwarmServiceDialog, { boxes: [{ value: 'a', name: 'Home' }, { value: 'b', name: 'Shop' }], save })
		const inputs = dialog.findAll('input')
		await inputs[0].setValue('web')
		await inputs[1].setValue('nginx:1.27')
		await dialog.findAll('input[type="checkbox"]')[1].setValue(true)
		await button('Add a port', dialog).trigger('click')
		const port = dialog.findAll('input[inputmode="numeric"]')
		await port[port.length - 1].setValue('80')
		await button('Create', dialog).trigger('click')
		await flushPromises()
		expect(save).toHaveBeenCalledWith({ name: 'web', image: 'nginx:1.27', mode: 'replicated', replicas: 1, boxes: ['b'], ports: [{ target: 80, protocol: 'tcp', mode: 'ingress' }] })
		expect(dialog.text()).toContain('A service of the cluster already has that name')
	})

	it('sends only the change, and nothing when nothing changed', async () => {
		const save = vi.fn().mockResolvedValue()
		const dialog = mountDialog(SwarmServiceDialog, { service: web, save })
		await button('Save', dialog).trigger('click')
		expect(save).not.toHaveBeenCalled()
		expect(dialog.text()).toContain('Nothing was changed')
		await dialog.find('input[aria-label="Number of copies"]').setValue('4')
		await button('Save', dialog).trigger('click')
		await flushPromises()
		expect(save).toHaveBeenCalledWith({ replicas: 4 })
		expect(dialog.emitted('close')).toBeTruthy()
	})
})

describe('the stack dialog', () => {
	it('lists the refused keys of a 400', async () => {
		const deploy = vi.fn().mockRejectedValueOnce(failure(400, { message: 'refused', data: { reason: 'refused_keys', refused: [{ key: 'container_name', service: 'web', why: 'Swarm names the containers of a service itself' }, { key: 'secrets.k.file', why: 'it would read a file of this box' }] } }))
		const dialog = mountDialog(SwarmStackDialog, { deploy })
		await dialog.find('input').setValue('shop')
		await dialog.find('textarea').setValue('services:\n  web:\n    container_name: x\n')
		await button('Deploy', dialog).trigger('click')
		await flushPromises()
		const rows = dialog.findAll('tbody tr').map(r => r.text())
		expect(rows[0]).toContain('container_name')
		expect(rows[0]).toContain('web')
		expect(rows[1]).toContain('secrets.k.file')
		expect(rows[1]).toContain('—')
	})

	it('shows what was left out and the empty variables after a deploy', async () => {
		const deploy = vi.fn().mockResolvedValueOnce({ name: 'shop', services: ['shop_web'], ignored: [{ key: 'depends_on', service: 'web', why: 'Swarm starts every service at once' }], variables: ['DB_PASSWORD'] })
		const dialog = mountDialog(SwarmStackDialog, { deploy })
		await button('Deploy', dialog).trigger('click')
		expect(deploy).not.toHaveBeenCalled()
		await dialog.find('input').setValue('shop')
		await dialog.find('textarea').setValue('services:\n  web:\n    image: nginx\n')
		await button('Deploy', dialog).trigger('click')
		await flushPromises()
		expect(deploy).toHaveBeenCalledWith('shop', 'services:\n  web:\n    image: nginx\n')
		expect(dialog.text()).toContain('The stack shop is deployed: shop_web')
		expect(dialog.text()).toContain('depends_on')
		expect(dialog.text()).toContain('DB_PASSWORD')
	})
})
