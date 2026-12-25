// The cluster (Docker swarm) routes of a master and of a member, state in memory, shaped as CasaOS
// route/v1/fleet_swarm.go answers them. Boxes: Home (the master, in), Shop (accepted, can join), Cabin (offline),
// Garage (not accepted), Pi (Podman), NAS (old core), Lab (a node that went down), and a node that is no box.
// `GET /__stub/fleet?on=1&old=1` makes the routes answer 404 (a core before clusters); `member=1` makes this box a member.
const ok = data => ({ status: 200, body: { success: 200, message: 'ok', data } })
const refuse = (status, message, reason) => ({ status, body: { success: status, message, ...(reason ? { data: { reason } } : {}) } })

// each node's Docker Engine: Home past the line (29.10.0 is newer than 29.8.2 by numbers, older by text), Shop
// below it, Lab with a distribution suffix, and the node that is no box unknown
const ENGINES = { 'Home': '29.10.0', 'Shop': '28.5.1', 'Lab': '29.8.2+dfsg1', 'old-server': '' }

function node(id, hostname, role, extra = {}) {
	return {
		id,
		hostname,
		role,
		availability: 'active',
		state: 'ready',
		addr: `100.64.0.${id.length + 1}:2377`,
		arch: 'amd64',
		leader: false,
		reachability: '',
		engine: ENGINES[hostname] ?? '29.8.2',
		labels: {},
		system_labels: { 'recasaos.box.id': id, 'recasaos.box.name': hostname, 'recasaos.arch': 'amd64' },
		...extra,
	}
}

export function newSwarmState() {
	return {
		on: false,
		mode: 'fleet',
		addr: '',
		boxes: [
			{ id: 'a', name: 'Home', self: true, online: true, accepted: true, reason: '', node: null },
			{ id: 'b', name: 'Shop', self: false, online: true, accepted: true, reason: '', node: null },
			{ id: 'c', name: 'Cabin', self: false, online: false, accepted: false, reason: 'offline', node: null },
			{ id: 'd', name: 'Garage', self: false, online: true, accepted: false, reason: 'not_accepted', node: null },
			{ id: 'e', name: 'Pi', self: false, online: true, accepted: true, reason: 'podman', node: null },
			{ id: 'f', name: 'NAS', self: false, online: true, accepted: false, reason: 'old_core', node: null },
			{ id: 'g', name: 'Lab', self: false, online: true, accepted: true, reason: '', node: null },
		],
		others: [],
		member: { accepted: false, accepted_at: '', joined: false, manager: false, state: '', reason: '' },
	}
}

// the state as GET /v1/fleet/swarm says it
function view(s) {
	return {
		on: s.on,
		...(s.on ? { mode: s.mode, addr: s.addr } : { reason: s.reason ?? '' }),
		default_addr: '100.64.0.1',
		boxes: s.boxes.map(b => ({ ...b, node: b.node || undefined })),
		others: s.on ? s.others : [],
	}
}

export function handleSwarm({ method = 'GET', path = '', query = {}, body = null }, options) {
	if (!/^\/v1\/fleet\/(?:member\/)?swarm(?:\/|$)/.test(path)) {
		return null
	}
	if (options.swarmOld) {
		return refuse(404, 'not found')
	}
	const s = options.swarm ??= newSwarmState()
	const verb = method.toUpperCase()
	// `docker=down` (nothing answers on the socket) or `docker=slow`, set from /__stub/fleet: what a turn-off, a leave and Forget say then
	const docker = options.swarmDocker || 'up'
	const forget = body?.forget === true || query.forget === 'true'
	if (forget && docker === 'slow') {
		return refuse(504, 'Docker is slow to answer: ask again')
	}
	if (forget && docker === 'up' && (verb === 'DELETE' || body?.enabled === false)) {
		return refuse(409, 'Docker answers on this box: turn the cluster off instead')
	}
	if (docker === 'down' && !forget && (verb === 'DELETE' || (verb === 'PUT' && body?.enabled === false))) {
		return refuse(503, 'Docker is missing or stopped')
	}
	if (path === '/v1/fleet/member/swarm') {
		if (verb === 'PUT') {
			s.member = { accepted: true, accepted_at: new Date().toISOString(), joined: false, manager: false, state: '', reason: '' }
		} else if (verb === 'DELETE') {
			s.member = { accepted: false, accepted_at: '', joined: false, manager: false, state: '', reason: '' }
		}
		return ok(s.member)
	}
	if (path === '/v1/fleet/swarm' && verb === 'GET') {
		return ok(view(s))
	}
	if (path === '/v1/fleet/swarm' && verb === 'PUT') {
		if (body?.enabled) {
			if (body.addr && !/^\d+\.\d+\.\d+\.\d+$/.test(body.addr)) {
				return refuse(400, 'addr is not an address of this box')
			}
			s.on = true
			s.mode = body.addr ? 'local' : 'fleet'
			s.addr = body.addr || '100.64.0.1'
			const home = s.boxes.find(b => b.self)
			home.node = node('n-home', 'Home', 'manager', { leader: true, reachability: 'reachable', labels: { zone: 'cellar' } })
			s.others = [node('n-x', 'old-server', 'worker', { state: 'down' })]
			s.others[0].system_labels = {}
		} else {
			s.on = false
			for (const b of s.boxes) {
				b.node = null
			}
			s.others = []
		}
		return ok(view(s))
	}
	if (!s.on) {
		return refuse(409, 'the cluster is off')
	}
	const one = path.match(/^\/v1\/fleet\/swarm\/nodes\/([^/]+)(\/labels)?$/)
	if (one) {
		const id = decodeURIComponent(one[1])
		const box = s.boxes.find(b => b.id === id)
		if (one[2] && verb === 'PUT') {
			const target = box?.node
			if (!target) {
				return refuse(404, 'no such box')
			}
			target.labels = body?.labels ?? {}
		} else if (verb === 'POST') {
			if (!box) {
				return refuse(404, 'no such box')
			}
			if (box.reason) {
				return refuse(409, `cannot join: ${box.reason}`, box.reason)
			}
			box.node = node(`n-${id}`, box.name, 'worker')
		} else if (verb === 'DELETE') {
			if (box) {
				box.node = null
			} else {
				s.others = s.others.filter(n => n.id !== id)
			}
		}
		return ok(view(s))
	}
	if (path === '/v1/fleet/swarm/managers' && verb === 'PUT') {
		const ids = body?.boxes ?? []
		if (ids.length !== 0 && ids.length !== 2) {
			return refuse(400, 'none or two boxes')
		}
		for (const b of s.boxes.filter(b => b.node && !b.self)) {
			b.node.role = ids.includes(b.id) ? 'manager' : 'worker'
			b.node.reachability = ids.includes(b.id) ? 'reachable' : ''
		}
		return ok(view(s))
	}
	return refuse(404, 'not found')
}
