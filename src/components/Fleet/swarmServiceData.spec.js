import { describe, expect, it } from 'vitest'
import { boxChoices, boxNames, checkCpu, checkHealth, checkMemory, checkPorts, checkServiceForm, cpuForm, gateReason, GB, groupServices, healthForm, imageName, MB, memoryForm, memoryText, portText, serviceChanges, serviceRefusal, stackProblem, taskLines, taskTone } from './swarmServiceData'

const t = key => `«${key}»`
const failure = (status, data) => Object.assign(new Error(String(status)), { response: { status, data } })
const form = fields => ({ name: 'web', image: 'nginx', mode: 'replicated', replicas: '2', boxes: [], ports: [], env: [], ...fields })

describe('the data of the cluster\'s services', () => {
	it('tells a gate refusal from any other', () => {
		expect(gateReason(failure(409, { data: { reason: 'not_manager' } }))).toBe('not_manager')
		expect(gateReason(failure(503, { data: { reason: 'docker_missing' } }))).toBe('docker_missing')
		expect(gateReason(failure(409, { data: { reason: 'conflict' } }))).toBe('')
		expect(gateReason(new Error('network'))).toBe('')
	})

	it('words a refusal by its reason, then its status, then AppManagement\'s own sentence', () => {
		expect(serviceRefusal(failure(409, { data: { reason: 'no_previous_spec' } }), t)).toBe('«There is no earlier version to go back to»')
		expect(serviceRefusal(failure(403, { message: 'only the owner can do this' }), t)).toBe('«Only the owner can do this»')
		expect(serviceRefusal(failure(404, { message: 'service x not found' }), t)).toBe('«It is no longer there: the list is read again»')
		expect(serviceRefusal(failure(400, { message: 'image is required' }), t)).toBe('image is required')
		expect(serviceRefusal(failure(409, { message: 'newer', data: { reason: 'brand_new' } }), t)).toBe('newer')
		// conflict means a taken name only when creating; elsewhere Docker's own words
		const conflict = failure(409, { message: 'rpc error: update out of sequence', data: { reason: 'conflict' } })
		expect(serviceRefusal(conflict, t, { create: true })).toBe('«A service of the cluster already has that name»')
		expect(serviceRefusal(conflict, t)).toBe('rpc error: update out of sequence')
		expect(serviceRefusal(failure(409, { message: 'x', data: { reason: 'host_port' } }), t)).toContain('stop first')
	})

	it('groups by stack, stacks by name, the services of no stack last', () => {
		const groups = groupServices([{ name: 'a', stack: '' }, { name: 'z_web', stack: 'z' }, { name: 'b_db', stack: 'b' }])
		expect(groups.map(g => [g.stack, g.services.map(s => s.name)])).toEqual([['b', ['b_db']], ['z', ['z_web']], ['', ['a']]])
		expect(groupServices(null)).toEqual([])
	})

	it('shows the current task of each slot and the error of the one it replaced', () => {
		const lines = taskLines({
			tasks: [
				{ id: 'old', slot: 1, node_id: 'n1', box_name: 'Home', state: 'failed', desired_state: 'shutdown', error: 'exit 1', updated_at: '2026-12-25T09:01:00Z' },
				{ id: 'older', slot: 1, node_id: 'n1', box_name: 'Home', state: 'failed', desired_state: 'shutdown', error: 'exit 1', updated_at: '2026-12-25T09:00:00Z' },
				{ id: 'now', slot: 1, node_id: 'n1', box_name: 'Home', state: 'starting', desired_state: 'running', error: '', updated_at: '2026-12-25T09:02:00Z' },
				{ id: 'two', slot: 2, node_id: 'n2', box_name: '', state: 'running', desired_state: 'running', error: '', updated_at: '2026-12-25T09:00:00Z' },
				// a slot scaled away: nothing to show
				{ id: 'gone', slot: 3, node_id: 'n2', box_name: 'Shop', state: 'shutdown', desired_state: 'shutdown', error: '', updated_at: '2026-12-25T09:00:00Z' },
			],
		})
		expect(lines.map(l => [l.id, l.current, l.where])).toEqual([['now', true, 'Home'], ['old', false, 'Home'], ['two', true, 'n2']])
	})

	it('keeps a failure that nothing replaced, and a global service\'s tasks per node', () => {
		expect(taskLines({ tasks: [{ id: 'x', slot: 1, node_id: 'n1', state: 'rejected', desired_state: 'shutdown', error: 'no such image', updated_at: 'b' }] }).map(l => l.id)).toEqual(['x'])
		const global = taskLines({ tasks: [{ id: 'a', slot: 0, node_id: 'n1', box_name: 'Home', state: 'running', desired_state: 'running' }, { id: 'b', slot: 0, node_id: 'n2', box_name: 'Shop', state: 'pending', desired_state: 'running' }] })
		expect(global.map(l => l.id)).toEqual(['a', 'b'])
	})

	it('words ports and tones', () => {
		expect(portText({ published: 8080, target: 80, protocol: 'tcp', mode: 'ingress' })).toBe('8080:80/tcp')
		expect(portText({ published: 53, target: 53, protocol: 'udp', mode: 'host' })).toBe('53:53/udp (host)')
		expect([taskTone('running'), taskTone('failed'), taskTone('pending'), taskTone('shutdown')]).toEqual(['is-success', 'is-danger', 'is-warning', ''])
	})

	it('offers the nodes of the cluster as boxes, a master that is no box by its node id', () => {
		const swarm = { boxes: [{ id: '', name: 'Master', node: { id: 'n0' } }, { id: 'b', name: 'Shop', node: { id: 'n1' } }, { id: 'c', name: 'Cabin', node: null }], others: [{ id: 'n9', hostname: 'old' }] }
		expect(boxChoices(swarm)).toEqual([{ value: 'n0', name: 'Master' }, { value: 'b', name: 'Shop' }, { value: 'n9', name: 'old' }])
		expect(boxNames(['b', 'zz'], swarm)).toEqual(['Shop', 'zz'])
	})

	it('checks the ports: blank rows ignored, an empty published port left to Docker, twice refused', () => {
		expect(checkPorts([{ published: '', target: '80', protocol: 'tcp' }, { published: '', target: '' }])).toEqual({ ports: [{ target: 80, protocol: 'tcp', mode: 'ingress' }] })
		expect(checkPorts([{ published: '8080', target: '70000' }]).problem.index).toBe(0)
		expect(checkPorts([{ published: '80', target: '80', protocol: 'tcp' }, { published: '80', target: '81', protocol: 'tcp' }]).problem).toEqual({ index: 1, text: expect.stringContaining('twice') })
		expect(checkPorts([{ published: '80', target: '80', protocol: 'tcp' }, { published: '80', target: '80', protocol: 'udp' }]).ports).toHaveLength(2)
		expect(checkPorts([{ published: '80', target: '80', protocol: 'tcp' }, { published: '080', target: '81', protocol: 'tcp' }]).problem.index).toBe(1)
	})

	it('builds the create body: no replicas for a global service, nothing empty sent', () => {
		expect(checkServiceForm(form())).toEqual({ body: { name: 'web', image: 'nginx', mode: 'replicated', replicas: 2 } })
		expect(checkServiceForm(form({ mode: 'global', boxes: ['a', 'b'], env: [{ key: 'TZ', value: 'UTC' }] }))).toEqual({ body: { name: 'web', image: 'nginx', mode: 'global', boxes: ['a', 'b'], env: { TZ: 'UTC' } } })
		expect(checkServiceForm(form({ name: '-x' })).problem.field).toBe('name')
		expect(checkServiceForm(form({ image: ' ' })).problem.field).toBe('image')
		expect(checkServiceForm(form({ replicas: '1.5' })).problem.field).toBe('replicas')
		expect(checkServiceForm(form({ env: [{ key: '1A', value: '' }] })).problem).toMatchObject({ field: 'env', index: 0 })
		expect(Object.keys(checkServiceForm(form({ env: [{ key: '__proto__', value: 'x' }] })).body.env)).toEqual(['__proto__'])
	})

	it('sends only what changed, so that the ports Docker chose are not pinned', () => {
		const service = { image: 'nginx:1', mode: 'replicated', replicas: 2, ports: [{ published: 30000, target: 80, protocol: 'tcp', mode: 'ingress' }], env: { A: '1' } }
		const same = { image: 'nginx:1', replicas: '2', ports: [{ published: '30000', target: '80', protocol: 'tcp', mode: 'ingress' }], env: [{ key: 'A', value: '1' }] }
		expect(serviceChanges(service, same)).toEqual({ body: {} })
		expect(serviceChanges(service, { ...same, replicas: '3' })).toEqual({ body: { replicas: 3 } })
		expect(serviceChanges(service, { ...same, image: 'nginx:2', env: [] })).toEqual({ body: { image: 'nginx:2', env: {} } })
		expect(serviceChanges({ ...service, mode: 'global' }, { ...same, replicas: '9' })).toEqual({ body: {} })
		// the digest Docker pinned is no change, and a new tag goes without it
		const pinned = { ...service, image: 'nginx:1@sha256:abc' }
		expect(serviceChanges(pinned, same)).toEqual({ body: {} })
		expect(serviceChanges(pinned, { ...same, image: 'nginx:2' })).toEqual({ body: { image: 'nginx:2' } })
		expect([imageName('nginx:1@sha256:abc'), imageName('sha256:abc'), imageName('')]).toEqual(['nginx:1', 'sha256:abc', ''])
	})

	it('reads a health check both ways: the image\'s own, a command, or none at all', () => {
		expect(healthForm(null).kind).toBe('image')
		expect(healthForm({ test: 'NONE', interval: 0, timeout: 0, start_period: 0, retries: 0 }).kind).toBe('none')
		const command = healthForm({ test: 'curl -f http://x/', interval: 30, timeout: 0, start_period: 5, retries: 3 })
		expect(command).toEqual({ kind: 'command', test: 'curl -f http://x/', interval: '30', timeout: '', start_period: '5', retries: '3' })
		expect(checkHealth(command)).toEqual({ health: { test: 'curl -f http://x/', interval: 30, timeout: 0, start_period: 5, retries: 3 } })
		// the image's own is an empty test with every number at 0, which AppManagement takes; none is NONE
		expect(checkHealth({ ...command, kind: 'image' })).toEqual({ health: { test: '', interval: 0, timeout: 0, start_period: 0, retries: 0 } })
		expect(checkHealth({ ...command, kind: 'none' }).health.test).toBe('NONE')
		expect(checkHealth({ ...command, test: ' ' }).problem).toContain('command')
		expect(checkHealth({ ...command, test: 'NONE' }).problem).toContain('command')
		for (const bad of [{ interval: '1.5' }, { timeout: '-1' }, { start_period: '86401' }, { retries: '101' }]) {
			expect(checkHealth({ ...command, ...bad }).problem).toContain('whole')
		}
		expect(checkHealth({ ...command, interval: '86400', retries: '100' }).health).toMatchObject({ interval: 86400, retries: 100 })
	})

	it('reads limits as a person types them: MB and GB counted by 1024, a point or a comma', () => {
		expect(checkMemory('', 'MB')).toEqual({ bytes: 0 })
		expect(checkMemory('512', 'MB')).toEqual({ bytes: 512 * MB })
		expect(checkMemory('1,5', 'GB')).toEqual({ bytes: 1.5 * GB })
		expect(checkMemory('6', 'MB')).toEqual({ bytes: 6 * MB })
		for (const bad of ['5', '0', 'a lot', '-1', '1.2345']) {
			expect(checkMemory(bad, 'MB').problem).toContain('6 MB')
		}
		expect(checkCpu('')).toEqual({ cores: 0 })
		expect(checkCpu('0,5')).toEqual({ cores: 0.5 })
		expect(checkCpu('1024')).toEqual({ cores: 1024 })
		for (const bad of ['0', '0.001', '1025', 'x']) {
			expect(checkCpu(bad).problem).toContain('cores')
		}
		expect([memoryForm(0), memoryForm(512 * MB), memoryForm(2 * GB), memoryForm(1536 * MB)]).toEqual([
			{ memory: '', memory_unit: 'MB' },
			{ memory: '512', memory_unit: 'MB' },
			{ memory: '2', memory_unit: 'GB' },
			{ memory: '1536', memory_unit: 'MB' },
		])
		expect([cpuForm(0), cpuForm(0.5), cpuForm(1 / 3)]).toEqual(['', '0.5', '0.333'])
		const t = (key, values) => key.replace('{n}', values.n)
		expect([memoryText(512 * MB, t), memoryText(2 * GB, t)]).toEqual(['512 MB', '2 GB'])
	})

	it('sends a health check, a limit or the order only when it changed, and can take each off', () => {
		const service = { image: 'x', mode: 'replicated', replicas: 1, ports: [], env: {}, update_order: 'start-first', health: { test: 'true', interval: 10, timeout: 0, start_period: 0, retries: 0 }, memory_limit: 512 * MB, cpu_limit: 0.5 }
		const same = { image: 'x', replicas: '1', ports: [], env: [], health: healthForm(service.health), ...memoryForm(service.memory_limit), cpu: cpuForm(service.cpu_limit), order: 'start-first' }
		expect(serviceChanges(service, same)).toEqual({ body: {} })
		expect(serviceChanges(service, { ...same, memory: '', cpu: '', health: { ...same.health, kind: 'image' } })).toEqual({ body: { memory_limit: 0, cpu_limit: 0, health: { test: '', interval: 0, timeout: 0, start_period: 0, retries: 0 } } })
		expect(serviceChanges(service, { ...same, health: { ...same.health, retries: '3' } }).body.health).toEqual({ test: 'true', interval: 10, timeout: 0, start_period: 0, retries: 3 })
		expect(serviceChanges(service, { ...same, order: 'stop-first' })).toEqual({ body: { update_order: 'stop-first' } })
		expect(serviceChanges(service, { ...same, memory: '0.5', memory_unit: 'GB' })).toEqual({ body: {} })
		expect(serviceChanges(service, { ...same, cpu: '0' }).problem.field).toBe('cpu')
		// an odd byte count a stack wrote is shown rounded, and the rounded text is no change
		const odd = { ...service, memory_limit: 500000000 }
		expect(serviceChanges(odd, { ...same, ...memoryForm(odd.memory_limit) })).toEqual({ body: {} })
		// a value stored past the form's rules, left as it is, does not block another change
		const stored = { ...service, cpu_limit: 0.005, health: { test: 'true', interval: 100000, timeout: 0, start_period: 0, retries: 0 } }
		const kept = { ...same, health: healthForm(stored.health), cpu: cpuForm(stored.cpu_limit), image: 'y' }
		expect(serviceChanges(stored, kept)).toEqual({ body: { image: 'y' } })
		expect(serviceChanges(stored, { ...kept, cpu: '0.001' }).problem.field).toBe('cpu')
		// none of its own (null) is the image's: nothing to send
		expect(serviceChanges({ ...service, health: null }, { ...same, health: healthForm(null) }).body).not.toHaveProperty('health')
	})

	it('creates with a health check and limits, and sends none of them when left as they are', () => {
		const base = { name: 'web', image: 'nginx', mode: 'replicated', replicas: '1', boxes: [], ports: [], env: [], health: healthForm(null), ...memoryForm(0), cpu: '' }
		expect(checkServiceForm(base).body).toEqual({ name: 'web', image: 'nginx', mode: 'replicated', replicas: 1 })
		expect(checkServiceForm({ ...base, health: { ...healthForm(null), kind: 'none' }, memory: '256', cpu: '2' }).body).toMatchObject({ health: { test: 'NONE' }, memory_limit: 256 * MB, cpu_limit: 2 })
		expect(checkServiceForm({ ...base, health: { ...healthForm(null), kind: 'command' } }).problem.field).toBe('health')
		expect(checkServiceForm({ ...base, memory: '1' }).problem.field).toBe('memory')
	})

	it('checks a stack\'s name (lowercase only) and file', () => {
		expect(stackProblem('Shop', 'services:').field).toBe('name')
		expect(stackProblem('shop', ' ').field).toBe('file')
		expect(stackProblem('shop', 'services:')).toBeNull()
	})
})
