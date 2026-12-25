// The services of the cluster (Docker swarm) on the master's Fleet page: what AppManagement's refusals and states
// are said as, how services and their tasks are shown, and the rules of the forms, which AppManagement checks again
// (route/v2/swarm.go, swarm_stack.go). Only the language-file keys are here; nothing does I/O.

// why the services cannot be managed from this box (a 409 or 503's data.reason, before anything else)
export const GATE_REASONS = ['podman', 'no_cluster', 'not_manager', 'docker_missing']

// a refusal's data.reason
export const SERVICE_REASON_WORDS = {
	podman: 'This box runs Podman, which cannot run a Docker cluster',
	no_cluster: 'This box is in no Docker cluster: turn the cluster on first',
	not_manager: 'This box is a worker of the cluster: manage its services from the master',
	docker_missing: 'Docker is missing or does not answer on this box',
	conflict: 'A service of the cluster already has that name',
	changed: 'Someone changed it meanwhile: it was read again, try once more',
	not_replicated: 'Only a replicated service has a number of copies',
	not_a_container: 'This service runs no container, so it cannot be changed here',
	no_previous_spec: 'There is no earlier version to go back to',
}

export const SERVICE_MODE_WORDS = { replicated: 'Replicated', global: 'On every box', job: 'Job' }

// Docker's task states; one not listed is shown as Docker says it
export const TASK_STATE_WORDS = {
	new: 'New',
	pending: 'Pending',
	assigned: 'Assigned',
	accepted: 'Accepted',
	preparing: 'Preparing',
	ready: 'Ready',
	starting: 'Starting',
	running: 'Running',
	complete: 'Complete',
	shutdown: 'Shut down',
	failed: 'Failed',
	rejected: 'Rejected',
	orphaned: 'Orphaned',
}

// Docker's rolling update states
export const UPDATE_STATE_WORDS = {
	updating: 'Updating',
	paused: 'Update paused',
	completed: 'Update done',
	rollback_started: 'Rolling back',
	rollback_paused: 'Roll back paused',
	rollback_completed: 'Rolled back',
}

export const SERVICE_PROBLEM_WORDS = {
	NAME_BAD: 'A service name has letters, digits, "_", "." or "-", starts with a letter or digit, and holds 63 characters at most',
	STACK_NAME_BAD: 'A stack name has lowercase letters, digits, "_" or "-", starts with a letter or digit, and holds 63 characters at most',
	IMAGE_MISSING: 'Enter the image, such as nginx:1.27',
	REPLICAS_BAD: 'Enter a whole number of copies, 0 or more',
	PORT_BAD: 'A port is a number from 1 to 65535',
	PORT_TWICE: 'This port is published twice',
	ENV_KEY_BAD: 'A variable name starts with a letter or "_", then has letters, digits, "_", "." or "-"',
	ENV_TWICE: 'This variable is there twice',
	FILE_MISSING: 'Paste the stack file',
}

export const SERVICE_WORDS = [
	...Object.values(SERVICE_REASON_WORDS),
	...Object.values(SERVICE_MODE_WORDS),
	...Object.values(TASK_STATE_WORDS),
	...Object.values(UPDATE_STATE_WORDS),
	...Object.values(SERVICE_PROBLEM_WORDS),
]

// AppManagement's rules
export const SERVICE_NAME = /^[a-z0-9][\w.-]{0,62}$/i
export const STACK_NAME = /^[a-z0-9][a-z0-9_-]{0,62}$/
export const ENV_KEY = /^[A-Z_][\w.-]*$/i

// The image as the owner wrote it: Docker pins the digest it resolved at the registry (nginx:1.27@sha256:…), which is
// kept out of sight and out of the change form, so that a changed tag is not sent with the old digest. A bare digest stays.
export function imageName(image) {
	const at = String(image ?? '').indexOf('@')
	return at > 0 ? image.slice(0, at) : String(image ?? '')
}

// the reason of a refusal that means "not from this box", or ''
export function gateReason(e) {
	const status = e?.response?.status
	const reason = e?.response?.data?.data?.reason
	return (status === 409 || status === 503) && GATE_REASONS.includes(reason) ? reason : ''
}

// What a refused or failed call says: the reason's sentence, else what the status means, else AppManagement's own
// sentence. `conflict` is any conflict Docker answered; it means "that name is taken" only for a new service.
export function serviceRefusal(e, t, { create = false } = {}) {
	const status = e?.response?.status
	const data = e?.response?.data
	const reason = data?.data?.reason
	if (reason && SERVICE_REASON_WORDS[reason] && (reason !== 'conflict' || create)) {
		return t(SERVICE_REASON_WORDS[reason])
	}
	if (status === 403) {
		return t('Only the owner can do this')
	}
	if (status === 404) {
		return t('It is no longer there: the list is read again')
	}
	if (status === 503) {
		return t(SERVICE_REASON_WORDS.docker_missing)
	}
	if (status === 504 || e?.code === 'ECONNABORTED') {
		return t('No answer in time')
	}
	return (typeof data?.message === 'string' && data.message) || e?.message || t('Failed')
}

// the services by stack, stacks by name, then the services of no stack
export function groupServices(services) {
	const stacks = new Map()
	for (const s of services || []) {
		const key = s.stack || ''
		if (!stacks.has(key)) {
			stacks.set(key, [])
		}
		stacks.get(key).push(s)
	}
	const named = [...stacks.keys()].filter(Boolean).sort()
	const groups = named.map(stack => ({ stack, services: stacks.get(stack) }))
	if (stacks.has('')) {
		groups.push({ stack: '', services: stacks.get('') })
	}
	return groups
}

const newest = (a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || ''))

// The tasks to show of a service. Docker keeps old tasks: per slot (per node for a global service, slot 0), the
// current one, and the newest one that failed with an error when it is not the current one (a task that fails is
// shut down and replaced, so its error is on the old task). A slot with no current task shows its error only when
// nothing replaced it. Each line: the task, `current`, `where` (its box, else its node).
export function taskLines(service) {
	const slots = new Map()
	for (const task of service?.tasks || []) {
		const key = task.slot ? `s${task.slot}` : `n${task.node_id}`
		if (!slots.has(key)) {
			slots.set(key, [])
		}
		slots.get(key).push(task)
	}
	const lines = []
	for (const tasks of slots.values()) {
		tasks.sort(newest)
		const current = tasks.filter(t => t.desired_state === 'running' || t.desired_state === 'complete')
		const failed = tasks.find(t => t.error && !current.includes(t))
		const shown = [...current]
		if (failed && (current.length || failed === tasks[0]) && !current.some(t => t.error)) {
			shown.push(failed)
		}
		for (const task of shown) {
			lines.push({ ...task, current: current.includes(task), where: task.box_name || task.node_id || '' })
		}
	}
	return lines.sort((a, b) => (a.slot - b.slot) || a.where.localeCompare(b.where) || (b.current - a.current))
}

export function taskTone(state) {
	if (state === 'running' || state === 'complete') {
		return 'is-success'
	}
	if (state === 'failed' || state === 'rejected' || state === 'orphaned') {
		return 'is-danger'
	}
	if (['new', 'pending', 'assigned', 'accepted', 'preparing', 'ready', 'starting'].includes(state)) {
		return 'is-warning'
	}
	return ''
}

// "8080:80/tcp", with "(host)" for a port published on the box that runs the task only
export function portText(port) {
	const text = `${port.published || '?'}:${port.target}/${port.protocol || 'tcp'}`
	return port.mode === 'host' ? `${text} (host)` : text
}

// The boxes a service can be placed on, from GET /v1/fleet/swarm: the boxes that are nodes (a master that is no
// box of its fleet has no id: its node id stands for it), then the nodes that are no box.
export function boxChoices(swarm) {
	const choices = (swarm?.boxes || []).filter(b => b.node).map(b => ({ value: b.id || b.node.id, name: b.name || b.node.hostname || b.node.id }))
	for (const node of swarm?.others || []) {
		choices.push({ value: node.id, name: node.hostname || node.id })
	}
	return choices
}

// the names of the boxes a service asked for, as the cluster names them now; an id it no longer knows is shown as is
export function boxNames(ids, swarm) {
	const choices = boxChoices(swarm)
	return (ids || []).map(id => choices.find(c => c.value === id)?.name || id)
}

// rows of the port editor, and back: { published: '', target: '', protocol: 'tcp', mode: 'ingress' }
export function portRows(ports) {
	return (ports || []).map(p => ({ published: p.published ? String(p.published) : '', target: String(p.target ?? ''), protocol: p.protocol || 'tcp', mode: p.mode || 'ingress' }))
}

export function envRows(env) {
	return Object.entries(env || {}).map(([key, value]) => ({ key, value }))
}

const PORT_NUMBER = /^\d{1,5}$/

// { ports } or { problem: { index, text } }; a blank row is ignored, an empty published port lets Docker choose one
export function checkPorts(rows) {
	const ports = []
	const seen = new Set()
	let index = -1
	for (const row of rows || []) {
		index++
		const published = String(row.published ?? '').trim()
		const target = String(row.target ?? '').trim()
		if (!published && !target) {
			continue
		}
		if (!PORT_NUMBER.test(target) || +target < 1 || +target > 65535 || (published && (!PORT_NUMBER.test(published) || +published < 1 || +published > 65535))) {
			return { problem: { index, text: SERVICE_PROBLEM_WORDS.PORT_BAD } }
		}
		const protocol = row.protocol || 'tcp'
		// by number: 080 and 80 are one port
		if (published) {
			if (seen.has(`${+published}/${protocol}`)) {
				return { problem: { index, text: SERVICE_PROBLEM_WORDS.PORT_TWICE } }
			}
			seen.add(`${+published}/${protocol}`)
		}
		ports.push({ ...(published ? { published: +published } : {}), target: +target, protocol, mode: row.mode || 'ingress' })
	}
	return { ports }
}

// { env } or { problem: { index, text } }; a blank row is ignored
export function checkEnv(rows) {
	// no prototype: a variable named __proto__ is kept as one
	const env = Object.create(null)
	let index = -1
	for (const row of rows || []) {
		index++
		const key = row.key.trim()
		if (!key && !row.value) {
			continue
		}
		if (!ENV_KEY.test(key)) {
			return { problem: { index, text: SERVICE_PROBLEM_WORDS.ENV_KEY_BAD } }
		}
		if (Object.hasOwn(env, key)) {
			return { problem: { index, text: SERVICE_PROBLEM_WORDS.ENV_TWICE } }
		}
		env[key] = row.value
	}
	return { env }
}

function checkReplicas(value) {
	const text = String(value ?? '').trim()
	return /^\d{1,6}$/.test(text) ? +text : null
}

// The create form as the body of POST /swarm/services, or the first problem: { body } or
// { problem: { field: 'name' | 'image' | 'replicas' | 'ports' | 'env', index?, text } }.
// form = { name, image, mode, replicas, boxes: [ids], ports: [rows], env: [rows] }
export function checkServiceForm(form) {
	const name = form.name.trim()
	if (!SERVICE_NAME.test(name)) {
		return { problem: { field: 'name', text: SERVICE_PROBLEM_WORDS.NAME_BAD } }
	}
	const image = form.image.trim()
	if (!image) {
		return { problem: { field: 'image', text: SERVICE_PROBLEM_WORDS.IMAGE_MISSING } }
	}
	const body = { name, image, mode: form.mode === 'global' ? 'global' : 'replicated' }
	if (body.mode === 'replicated') {
		const replicas = checkReplicas(form.replicas)
		if (replicas === null) {
			return { problem: { field: 'replicas', text: SERVICE_PROBLEM_WORDS.REPLICAS_BAD } }
		}
		body.replicas = replicas
	}
	const ports = checkPorts(form.ports)
	if (ports.problem) {
		return { problem: { field: 'ports', ...ports.problem } }
	}
	const env = checkEnv(form.env)
	if (env.problem) {
		return { problem: { field: 'env', ...env.problem } }
	}
	if (ports.ports.length) {
		body.ports = ports.ports
	}
	if (form.boxes?.length) {
		body.boxes = [...form.boxes]
	}
	if (Object.keys(env.env).length) {
		body.env = env.env
	}
	return { body }
}

const sameEnv = (a, b) => Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([k, v]) => Object.hasOwn(b, k) && b[k] === v)
const portKey = ports => ports.map(p => `${p.published || 0}:${p.target}/${p.protocol || 'tcp'}/${p.mode || 'ingress'}`).sort().join(',')

// The change form as the body of PUT /swarm/services/{id}: only what differs from the service, since env and ports
// replace the whole list and sending the ports back would pin those Docker chose. { body } ({} = nothing changed)
// or { problem }. form = { image, replicas, ports: [rows], env: [rows] }
export function serviceChanges(service, form) {
	const body = {}
	const image = form.image.trim()
	if (!image) {
		return { problem: { field: 'image', text: SERVICE_PROBLEM_WORDS.IMAGE_MISSING } }
	}
	if (image !== imageName(service.image)) {
		body.image = image
	}
	if (service.mode === 'replicated') {
		const replicas = checkReplicas(form.replicas)
		if (replicas === null) {
			return { problem: { field: 'replicas', text: SERVICE_PROBLEM_WORDS.REPLICAS_BAD } }
		}
		if (replicas !== service.replicas) {
			body.replicas = replicas
		}
	}
	const ports = checkPorts(form.ports)
	if (ports.problem) {
		return { problem: { field: 'ports', ...ports.problem } }
	}
	if (portKey(ports.ports) !== portKey(service.ports || [])) {
		body.ports = ports.ports
	}
	const env = checkEnv(form.env)
	if (env.problem) {
		return { problem: { field: 'env', ...env.problem } }
	}
	if (!sameEnv(env.env, service.env || {})) {
		body.env = env.env
	}
	return { body }
}

// the first problem of a stack form ({ field, text }), or null
export function stackProblem(name, file) {
	if (!STACK_NAME.test(name.trim())) {
		return { field: 'name', text: SERVICE_PROBLEM_WORDS.STACK_NAME_BAD }
	}
	if (!file.trim()) {
		return { field: 'file', text: SERVICE_PROBLEM_WORDS.FILE_MISSING }
	}
	return null
}
