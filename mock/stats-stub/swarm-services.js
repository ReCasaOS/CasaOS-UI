// The services of the cluster, as AppManagement route/v2/swarm.go and swarm_stack.go answer them (its envelope:
// `{ data }`, a refusal `{ message, data: { reason } }`), state in memory. Seeded when the cluster is turned on: the
// stack "shop" (web: two copies running; db: a task that keeps failing) and "whoami" on every box, which can be rolled
// back. `GET /__stub/fleet?gate=podman|not_manager|docker_missing|old` makes every route refuse (old: an AppManagement
// without them, 400 as our Go services answer an unknown route); `gate=` alone lifts it.
// A pasted stack file is read crudely: `container_name:` or a folder mount (`- /x:/y`, `- ./x:/y`) is refused,
// `depends_on:` is ignored, every `${VAR}` is listed, and a service is a two-space key under `services:`.
const ok = data => ({ status: 200, body: { data } })
const refuse = (status, message, data) => ({ status, body: { message, ...(data ? { data } : {}) } })
const at = minutes => new Date(Date.UTC(2026, 11, 25, 9, 0) + minutes * 60000).toISOString().replace(/\.\d+Z$/, 'Z')

let counter = 0
const id = prefix => `${prefix}${++counter}`

function task(slot, box, state, desired, extra = {}) {
	return { id: id('t'), slot, node_id: box ? `n-${box.id}` : '', box_id: box?.id || '', box_name: box?.name || '', state, desired_state: desired, message: state, error: '', image: '', updated_at: at(counter), ...extra }
}

const HOME = { id: 'a', name: 'Home' }
const SHOP = { id: 'b', name: 'Shop' }

// a service of the form updates start-first; one with a port in host mode stop-first, as AppManagement makes them
function service(fields) {
	const order = (fields.ports || []).some(p => p.mode === 'host') ? 'stop-first' : 'start-first'
	return { id: id('s'), stack: '', mode: 'replicated', replicas: 1, running: 0, ports: [], boxes: [], constraints: [], env: {}, update_state: '', update_message: '', can_rollback: false, updated_at: at(0), update_order: order, health: null, memory_limit: 0, cpu_limit: 0, tasks: [], ...fields }
}

// The logs of a service: shop_db answers an engine line (a task it could not read) and is not complete, whoami
// is cut by the size; the others answer their lines.
function logsOf(s, tail) {
	const lines = []
	const tasks = s.tasks.filter(t => t.box_id)
	for (let i = 0; i < Math.min(tail, 12); i++) {
		const t = tasks[i % tasks.length] || { node_id: '', box_id: '', box_name: '', id: '' }
		const stderr = i % 5 === 4
		lines.push({ time: at(i), node_id: t.node_id, box_id: t.box_id, box_name: t.box_name, task_id: t.id, stream: stderr ? 'stderr' : 'stdout', text: stderr ? `warning: slow answer from upstream (${i * 120} ms)` : `GET /index.html 200 ${512 + i} "Mozilla/5.0 (X11; Linux x86_64) a long line that the dialog has to wrap on a phone"` })
	}
	if (s.name === 'shop_db') {
		lines.unshift({ time: '', node_id: '', box_id: '', box_name: '', task_id: '', stream: 'error', text: 'warning: incomplete log stream. some logs could not be retrieved for the following reasons: node n-c is not available' })
	}
	return { lines, complete: s.name !== 'shop_db', truncated: s.name === 'whoami' }
}

const HEALTH_MAX = { interval: 86400, timeout: 86400, start_period: 86400, retries: 100 }

// AppManagement's checks of a form's health check and limits: an error sentence, or ''
function runProblem(body) {
	const h = body.health
	if (h) {
		if (!String(h.test || '').trim() && Object.keys(HEALTH_MAX).some(k => h[k])) {
			return 'a health check needs its test'
		}
		if (Object.entries(HEALTH_MAX).some(([k, max]) => h[k] > max)) {
			return 'health: up to 86400 seconds and 100 retries'
		}
	}
	if (body.memory_limit !== undefined && (body.memory_limit < 0 || (body.memory_limit && body.memory_limit < 6 << 20))) {
		return 'memory_limit: 0 (none) or at least 6 MiB'
	}
	if (body.cpu_limit !== undefined && (body.cpu_limit < 0 || (body.cpu_limit && body.cpu_limit < 0.01) || body.cpu_limit > 1024)) {
		return 'cpu_limit: 0 (none) or 0.01 to 1024 cores'
	}
	return ''
}

// the health check as GET answers it after a write: none sent or an empty test is null (the image's own)
const healthOf = h => (h && String(h.test || '').trim() ? { test: h.test.trim(), interval: h.interval || 0, timeout: h.timeout || 0, start_period: h.start_period || 0, retries: h.retries || 0 } : null)

export function newServices() {
	return [
		service({ name: 'shop_web', stack: 'shop', image: 'nginx:1.27@sha256:4a5c4ab1b33c8e3c25e1d6e1b5bf8a21dd5d2b9e7b3f8c7d0e1a2b3c4d5e6f70', replicas: 2, running: 2, ports: [{ published: 8080, target: 80, protocol: 'tcp', mode: 'ingress' }], env: { TZ: 'Europe/Paris' }, update_order: 'stop-first', health: { test: 'curl -fs http://localhost/ || exit 1', interval: 30, timeout: 5, start_period: 0, retries: 3 }, memory_limit: 512 * 1024 * 1024, cpu_limit: 0.5, tasks: [task(1, HOME, 'running', 'running'), task(2, SHOP, 'running', 'running')] }),
		service({
			name: 'shop_db',
			stack: 'shop',
			image: 'postgres:17',
			boxes: ['a'],
			constraints: ['node.labels.recasaos.box.id==a'],
			env: { POSTGRES_PASSWORD: '' },
			update_order: 'stop-first',
			health: { test: 'NONE', interval: 0, timeout: 0, start_period: 0, retries: 0 },
			tasks: [
				task(1, HOME, 'failed', 'shutdown', { message: 'started', error: 'task: non-zero exit (1)' }),
				task(1, HOME, 'starting', 'running', { message: 'starting' }),
			],
		}),
		service({ name: 'whoami', image: 'traefik/whoami:v1.11', mode: 'global', replicas: 2, running: 1, ports: [{ published: 30000, target: 80, protocol: 'tcp', mode: 'ingress' }], can_rollback: true, memory_limit: 64 * 1024 * 1024, update_state: 'completed', update_message: 'update completed', tasks: [task(0, HOME, 'running', 'running'), task(0, SHOP, 'pending', 'running', { message: 'pending', node_id: 'n-b' })] }),
	]
}

// one pending task per copy (per box for a global service), on the boxes it was given, else Home and Shop in turn
function tasksFor(s) {
	const where = s.boxes?.length ? s.boxes.map(id => [HOME, SHOP].find(b => b.id === id) || { id, name: '' }) : [HOME, SHOP]
	return Array.from({ length: s.replicas }, (_, i) => task(s.mode === 'global' ? 0 : i + 1, where[i % where.length], 'pending', 'running'))
}

// as GET answers it: the copy kept for a roll back stays in the stub
function view(s) {
	const out = { ...s, tasks: s.tasks.map(t => ({ ...t, image: t.image || s.image })) }
	delete out.previous
	return out
}

function readStack(name, file) {
	const refused = []
	const ignored = []
	const services = []
	let current = ''
	let inServices = false
	for (const line of file.split(/\r?\n/)) {
		if (/^services:\s*$/.test(line)) {
			inServices = true
			continue
		}
		if (/^\S/.test(line)) {
			inServices = false
		}
		const key = inServices && line.match(/^ {2}([a-z0-9][\w.-]*):\s*$/i)
		if (key) {
			current = key[1]
			services.push(current)
		}
		if (/^\s+container_name:/.test(line)) {
			refused.push({ key: 'container_name', service: current, why: 'Swarm names the containers of a service itself' })
		}
		const bind = line.match(/^\s+- (\.?\/[^:]*):/)
		if (bind) {
			refused.push({ key: 'volumes', service: current, why: `${bind[1]}: a folder of a box; use a named volume` })
		}
		if (/^\s+depends_on:/.test(line)) {
			ignored.push({ key: 'depends_on', service: current, why: 'Swarm starts every service at once and restarts the ones that fail' })
		}
	}
	const variables = [...new Set([...file.matchAll(/\$\{(\w+)/g)].map(m => m[1]))].sort()
	return { refused, ignored, variables, services: services.map(s => `${name}_${s}`) }
}

export function handleSwarmServices({ method = 'GET', path = '', query = {}, body = null }, options) {
	const m = path.match(/^\/v2\/app_management\/swarm\/(services|stacks)(?:\/([^/]+))?(\/rollback|\/logs|\/rebalance)?$/)
	if (!m) {
		return null
	}
	const gate = options.servicesGate || ''
	if (gate === 'old') {
		return refuse(400, 'no matching operation was found')
	}
	if (gate === 'docker_missing') {
		return refuse(503, 'Docker does not answer on this box', { reason: gate })
	}
	if (gate) {
		return refuse(409, gate === 'podman' ? 'Podman cannot run a Swarm cluster' : 'this box is a worker of the cluster: manage its services from the master', { reason: gate })
	}
	if (!options.swarm?.on) {
		return refuse(409, 'this box is in no Swarm cluster', { reason: 'no_cluster' })
	}
	const list = options.services ??= newServices()
	const [, kind, rawKey, action] = m
	const key = rawKey && decodeURIComponent(rawKey)
	const verb = method.toUpperCase()

	if (kind === 'services' && !key && verb === 'GET') {
		return ok({ services: [...list].sort((a, b) => a.name.localeCompare(b.name)).map(view) })
	}
	if (kind === 'services' && !key && verb === 'POST') {
		if (!/^[a-z0-9][\w.-]{0,62}$/i.test(body?.name || '')) {
			return refuse(400, 'name: letters, digits, \'_\', \'.\', \'-\', up to 63, starting with a letter or digit')
		}
		if (!body.image) {
			return refuse(400, 'image is required')
		}
		if (runProblem(body)) {
			return refuse(400, runProblem(body))
		}
		if (list.some(s => s.name === body.name)) {
			return refuse(409, 'a service of the cluster has that name', { reason: 'conflict' })
		}
		const global = body.mode === 'global'
		const replicas = global ? 2 : (body.replicas ?? 1)
		const ports = (body.ports || []).map((p, i) => ({ published: p.published || 30001 + i, target: p.target, protocol: p.protocol || 'tcp', mode: p.mode || 'ingress' }))
		const made = service({ name: body.name, image: body.image, mode: global ? 'global' : 'replicated', replicas, running: 0, ports, boxes: body.boxes || [], env: body.env || {}, health: healthOf(body.health), memory_limit: body.memory_limit || 0, cpu_limit: body.cpu_limit || 0 })
		made.tasks = tasksFor(made)
		list.push(made)
		// a tag Docker could not resolve at the registry, as moby words it
		const warnings = body.image.endsWith(':latest') ? [`image ${body.image} could not be accessed on a registry to record its digest. Each node will access ${body.image} independently, possibly leading to different nodes running different versions of the image.`] : []
		return ok({ id: made.id, warnings })
	}
	if (kind === 'services' && key) {
		const s = list.find(x => x.id === key || x.name === key)
		if (!s) {
			return refuse(404, `service ${key} not found`)
		}
		if (action === '/logs' && verb === 'GET') {
			const tail = query.tail === undefined ? 200 : Number(query.tail)
			if (!Number.isInteger(tail) || tail < 1 || tail > 1000) {
				return refuse(400, 'tail is 1 to 1000')
			}
			return ok(logsOf(s, tail))
		}
		if (action === '/rebalance' && verb === 'POST') {
			s.running = 0
			s.tasks = tasksFor(s)
			s.update_state = 'updating'
			s.update_message = 'update in progress'
			return ok({ id: s.id, warnings: [] })
		}
		if (action === '/rollback' && verb === 'POST') {
			if (!s.can_rollback) {
				return refuse(409, 'this service has no earlier spec to go back to', { reason: 'no_previous_spec' })
			}
			// the seeded whoami has no previous spec kept here: going back changes only its state
			const replicas = s.replicas
			Object.assign(s, s.previous || {}, { previous: null, can_rollback: false, update_state: 'rollback_completed' })
			if (s.replicas !== replicas) {
				s.running = 0
				s.tasks = tasksFor(s)
			}
			return ok({ id: s.id, warnings: [] })
		}
		if (verb === 'PUT') {
			if (!body || !Object.keys(body).length) {
				return refuse(400, 'nothing to change: image, env, ports, replicas, update_order, health, memory_limit or cpu_limit')
			}
			if (runProblem(body)) {
				return refuse(400, runProblem(body))
			}
			const host = (body.ports || s.ports).some(p => p.mode === 'host')
			if (body.update_order === 'start-first' && host) {
				return refuse(409, 'a port in host mode cannot be held by two tasks of one box: this service updates stop-first', { reason: 'host_port' })
			}
			if (body.replicas !== undefined && s.mode !== 'replicated') {
				return refuse(409, 'only a replicated service is scaled', { reason: 'not_replicated' })
			}
			s.previous = { image: s.image, env: s.env, ports: s.ports, replicas: s.replicas, health: s.health, memory_limit: s.memory_limit, cpu_limit: s.cpu_limit, update_order: s.update_order }
			if (body.image) {
				s.image = body.image
				s.update_state = 'updating'
			}
			s.env = body.env ?? s.env
			s.ports = body.ports ? body.ports.map((p, i) => ({ published: p.published || 30101 + i, target: p.target, protocol: p.protocol || 'tcp', mode: p.mode || 'ingress' })) : s.ports
			if (body.replicas !== undefined && body.replicas !== s.replicas) {
				s.replicas = body.replicas
				s.running = 0
				s.tasks = tasksFor(s)
			}
			if (body.health) {
				s.health = healthOf(body.health)
			}
			if (body.memory_limit !== undefined) {
				s.memory_limit = body.memory_limit
			}
			if (body.cpu_limit !== undefined) {
				s.cpu_limit = body.cpu_limit
			}
			const warnings = []
			if (body.update_order) {
				s.update_order = body.update_order
			} else if (body.ports && host && s.update_order === 'start-first') {
				s.update_order = 'stop-first'
				warnings.push('a port is in host mode: the service now updates and rolls back stop-first')
			}
			s.can_rollback = true
			return ok({ id: s.id, warnings })
		}
		if (verb === 'DELETE') {
			list.splice(list.indexOf(s), 1)
			return ok({ id: s.id, left: s.boxes.length > 1 ? ['node n-c: node is down'] : [] })
		}
	}
	if (kind === 'stacks' && !key && verb === 'POST') {
		if (!/^[a-z0-9][a-z0-9_-]{0,62}$/.test(body?.name || '')) {
			return refuse(400, 'name: lowercase letters, digits, \'_\', \'-\', up to 63, starting with a letter or digit')
		}
		const read = readStack(body.name, body.file || '')
		if (!read.services.length) {
			return refuse(400, 'services must be a mapping')
		}
		if (read.refused.length) {
			return refuse(400, 'the stack file asks for what a cluster service cannot do here', { reason: 'refused_keys', refused: read.refused })
		}
		for (const name of read.services) {
			if (!list.some(s => s.name === name)) {
				list.push(service({ name, stack: body.name, image: 'from-the-file:1', tasks: [task(1, HOME, 'pending', 'running')] }))
			}
		}
		return ok({ name: body.name, services: read.services, ignored: read.ignored, variables: read.variables })
	}
	if (kind === 'stacks' && key && verb === 'DELETE') {
		const mine = list.filter(s => s.stack === key)
		if (!mine.length) {
			return refuse(404, 'no stack has that name')
		}
		options.services = list.filter(s => s.stack !== key)
		return ok({ name: key, left: key === 'shop' ? ['network shop_default: network is in use by task t9'] : [] })
	}
	return refuse(405, 'method not allowed')
}
