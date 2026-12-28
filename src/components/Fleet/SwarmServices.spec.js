// @vitest-environment happy-dom

import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '@/plugins/i18n'
import { fleetApi } from '@/service/fleet'
import SwarmLogsDialog from './SwarmLogsDialog.vue'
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
		swarmServiceLogs: vi.fn(),
		rebalanceSwarmService: vi.fn(),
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
		// past two services a card is one line: the one with a failed task arrives open, in a red frame
		const card = name => wrapper.find(`article[aria-label="${name}"]`)
		expect(card('shop_web').classes()).toContain('is-folded')
		expect(card('shop_db').classes()).not.toContain('is-folded')
		expect(card('shop_db').classes()).toContain('is-alert')
		expect(wrapper.text()).not.toContain('8080:80/tcp')
		await card('shop_web').find('button.fleet-fold').trigger('click')
		expect(card('shop_web').find('[data-tile="ports"]').text()).toContain('8080:80/tcp')
		expect(card('shop_web').find('[data-tile="copies"]').text()).toContain('2/2')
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

	it('opens a folded card on its tasks, and hides them when it folds again', async () => {
		fleetApi.swarmServices.mockResolvedValue(answer({ services: [web, db, whoami] }))
		await mountIt()
		const card = () => wrapper.find('article[aria-label="shop_web"]')
		await button('Tasks', card()).trigger('click')
		expect(card().classes()).not.toContain('is-folded')
		expect(card().find('ul.fleet-service-tasks').exists()).toBe(true)
		expect(button('Tasks', card()).attributes('aria-expanded')).toBe('true')
		await card().find('button.fleet-fold').trigger('click')
		expect(card().classes()).toContain('is-folded')
		expect(card().find('ul.fleet-service-tasks').exists()).toBe(false)
		expect(button('Tasks', card()).attributes('aria-expanded')).toBe('false')
	})

	it('leaves two services open, without a fold', async () => {
		fleetApi.swarmServices.mockResolvedValue(answer({ services: [web, whoami] }))
		await mountIt()
		expect(wrapper.find('button.fleet-fold').exists()).toBe(false)
		expect(wrapper.findAll('[data-tile="copies"]')).toHaveLength(2)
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

	it('writes the CPU limit in the singular or plural of the language, with its decimal sign', async () => {
		const limit = cpu_limit => ({ ...web, memory_limit: 0, cpu_limit })
		const limits = async () => {
			fleetApi.swarmServices.mockResolvedValue(answer({ services: [limit(1), limit(1.5), limit(0.25)].map((s, i) => ({ ...s, id: `x${i}`, name: `svc${i}` })) }))
			await mountIt()
			for (const fold of wrapper.findAll('button.fleet-fold[aria-expanded="false"]')) {
				await fold.trigger('click')
			}
			return ['svc0', 'svc1', 'svc2'].map(name => wrapper.find(`article[aria-label="${name}"]`).text())
		}
		const [one, many, fraction] = await limits()
		expect(one).toContain('1 core')
		expect(one).not.toContain('1 cores')
		expect(many).toContain('1.5 cores')
		expect(fraction).toContain('0.25 cores')

		// French counts 0 to 2 (excluded) in the singular, and writes the comma; the test table is English only
		wrapper.unmount()
		i18n.global.locale = 'fr_fr'
		const [, fr, frFraction] = await limits()
		expect(fr).toContain('1,5 core')
		expect(fr).not.toContain('1,5 cores')
		expect(frFraction).toContain('0,25 core')
		i18n.global.locale = 'en_us'
	})

	it('shows the update order, the limits and the health check when set', async () => {
		const tuned = { ...web, update_order: 'start-first', memory_limit: 512 * 1024 * 1024, cpu_limit: 0.5, health: { test: 'curl -f http://localhost/', interval: 30, timeout: 0, start_period: 0, retries: 3 } }
		const off = { ...db, update_order: 'stop-first', health: { test: 'NONE', interval: 0, timeout: 0, start_period: 0, retries: 0 }, memory_limit: 0, cpu_limit: 0 }
		fleetApi.swarmServices.mockResolvedValue(answer({ services: [tuned, off, whoami] }))
		await mountIt()
		// the one with a failed task is open already
		for (const fold of wrapper.findAll('button.fleet-fold[aria-expanded="false"]')) {
			await fold.trigger('click')
		}
		const [first, second, third] = ['shop_web', 'shop_db', 'whoami'].map(name => wrapper.find(`article[aria-label="${name}"]`).text())
		expect(first).toContain('New task first')
		expect(first).toContain('512 MB · 0.5 cores')
		expect(first).toContain('curl -f http://localhost/')
		expect(second).toContain('Old task stopped first')
		expect(second).toContain('Turned off for this service')
		expect(second).not.toContain('Limits')
		// an older list without these fields shows none of them
		expect(third).not.toContain('Update order')
		expect(third).not.toContain('Health check')
	})

	it('rebalances after saying the tasks restart', async () => {
		fleetApi.swarmServices.mockResolvedValue(answer({ services: [web] }))
		fleetApi.rebalanceSwarmService.mockResolvedValue(answer({ id: 's1', warnings: ['image could not be accessed'] }))
		await mountIt()
		await button('Rebalance').trigger('click')
		expect(document.querySelector('.dialog').textContent).toContain('Its tasks restart, one after another')
		expect(fleetApi.rebalanceSwarmService).not.toHaveBeenCalled()
		dialogButton('Rebalance').click()
		await flushPromises()
		expect(fleetApi.rebalanceSwarmService).toHaveBeenCalledWith('s1')
		expect(wrapper.text()).toContain('image could not be accessed')
	})
})

describe('the logs dialog', () => {
	beforeEach(() => {
		vi.clearAllMocks()
	})

	const line = (fields = {}) => ({ time: '2026-12-25T09:00:00Z', node_id: 'n-a', box_id: 'a', box_name: 'Home', task_id: 't1', stream: 'stdout', text: 'ready', ...fields })

	it('shows each line with its box, and stderr and Docker\'s own lines apart', async () => {
		fleetApi.swarmServiceLogs.mockResolvedValue(answer({ lines: [line({ stream: 'error', time: '', box_name: '', node_id: '', text: 'node n-c is not available' }), line(), line({ stream: 'stderr', box_name: '', node_id: 'n-b0123456789abcdef', text: 'oops' })], complete: false, truncated: false }))
		const dialog = mountDialog(SwarmLogsDialog, { service: web })
		await flushPromises()
		expect(fleetApi.swarmServiceLogs).toHaveBeenCalledWith('s1', 200)
		const items = dialog.findAll('.swarm-logs li')
		expect(items.map(i => i.classes().find(c => c.startsWith('is-')))).toEqual(['is-error', 'is-stdout', 'is-stderr'])
		expect(items[0].text()).toContain('Docker')
		expect(items[1].text()).toContain('Home')
		expect(items[1].find('time').attributes('datetime')).toBe('2026-12-25T09:00:00Z')
		expect(items[2].text()).toContain('n-b012345678')
		expect(items[2].text()).toContain('stderr')
		expect(dialog.text()).toContain('Not every box answered in time')
		expect(dialog.text()).not.toContain('too big')
	})

	it('reads again with the count chosen and on Refresh, and keeps only the last answer', async () => {
		let release
		fleetApi.swarmServiceLogs.mockResolvedValueOnce(answer({ lines: [], complete: true, truncated: true }))
		const dialog = mountDialog(SwarmLogsDialog, { service: web })
		await flushPromises()
		expect(dialog.text()).toContain('No line yet')
		expect(dialog.text()).toContain('too big to read whole')
		fleetApi.swarmServiceLogs.mockReturnValueOnce(new Promise((resolve) => {
			release = resolve
		}))
		fleetApi.swarmServiceLogs.mockResolvedValueOnce(answer({ lines: [line({ text: 'newest' })], complete: true, truncated: false }))
		await dialog.find('select').setValue('1000')
		await button('Refresh', dialog).trigger('click')
		await flushPromises()
		release(answer({ lines: [line({ text: 'stale' })], complete: true, truncated: false }))
		await flushPromises()
		expect(fleetApi.swarmServiceLogs.mock.calls.map(c => c[1])).toEqual([200, 1000, 1000])
		expect(dialog.text()).toContain('newest')
		expect(dialog.text()).not.toContain('stale')
	})

	it('says a refusal in words', async () => {
		fleetApi.swarmServiceLogs.mockRejectedValue(failure(504, { message: 'the cluster did not answer in time', data: { reason: 'timeout' } }))
		const dialog = mountDialog(SwarmLogsDialog, { service: web })
		await flushPromises()
		expect(dialog.text()).toContain('No answer in time')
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

	it('offers no update order for a job, and sends none', async () => {
		const save = vi.fn().mockResolvedValue()
		const dialog = mountDialog(SwarmServiceDialog, { service: { ...web, mode: 'job', update_order: 'stop-first' }, save })
		expect(dialog.text()).not.toContain('Update order')
		await dialog.find('input[aria-label="CPU limit in cores"]').setValue('1')
		await button('Save', dialog).trigger('click')
		await flushPromises()
		expect(save).toHaveBeenCalledWith({ cpu_limit: 1 })
	})

	it('creates with a health check and limits typed in MB and cores', async () => {
		const save = vi.fn().mockResolvedValue()
		const dialog = mountDialog(SwarmServiceDialog, { boxes: [], save })
		const inputs = dialog.findAll('input')
		await inputs[0].setValue('web')
		await inputs[1].setValue('nginx:1.27')
		expect(dialog.text()).not.toContain('Update order')
		await dialog.find('input[type="radio"][value="command"]').setValue(true)
		await dialog.find('input[aria-label="Command of the health check"]').setValue('wget -q --spider http://localhost/')
		await dialog.find('input[placeholder="3"]').setValue('2')
		await dialog.find('input[aria-label="Memory limit"]').setValue('256')
		await dialog.find('input[aria-label="CPU limit in cores"]').setValue('0,5')
		await button('Create', dialog).trigger('click')
		await flushPromises()
		expect(save).toHaveBeenCalledWith({ name: 'web', image: 'nginx:1.27', mode: 'replicated', replicas: 1, health: { test: 'wget -q --spider http://localhost/', interval: 0, timeout: 0, start_period: 0, retries: 2 }, memory_limit: 256 * 1024 * 1024, cpu_limit: 0.5 })
	})

	it('takes a health check and a limit off, and changes the order, with the word on start-first', async () => {
		const save = vi.fn().mockRejectedValueOnce(failure(409, { message: 'x', data: { reason: 'host_port' } })).mockResolvedValue()
		const service = { ...web, update_order: 'stop-first', health: { test: 'true', interval: 0, timeout: 0, start_period: 0, retries: 0 }, memory_limit: 1024 * 1024 * 1024, cpu_limit: 0 }
		const dialog = mountDialog(SwarmServiceDialog, { service, save })
		expect(dialog.find('input[aria-label="Memory limit"]').element.value).toBe('1')
		expect(dialog.text()).toContain('Without a health check, a new task counts as ready as soon as it has started')
		await dialog.find('input[type="radio"][value="image"]').setValue(true)
		await dialog.find('input[aria-label="Memory limit"]').setValue('')
		await dialog.find('input[type="radio"][value="start-first"]').setValue(true)
		await button('Save', dialog).trigger('click')
		await flushPromises()
		expect(save).toHaveBeenCalledWith({ health: { test: '', interval: 0, timeout: 0, start_period: 0, retries: 0 }, memory_limit: 0, update_order: 'start-first' })
		expect(dialog.text()).toContain('the old task has to stop first')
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
