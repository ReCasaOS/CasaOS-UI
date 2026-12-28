// The words and rules of the cluster (Docker swarm) on the Fleet page and on a box's own Fleet settings: what the
// core's refusals and states are said as, and the rules of a node's labels, which the core checks again.
// Only the language-file keys are here; nothing does I/O.

// why a box is not in, or cannot join (GET /v1/fleet/swarm boxes[].reason, a 409's data.reason, GET /v1/fleet/member/swarm reason)
export const SWARM_REASON_WORDS = {
	offline: 'The box is offline',
	old_core: 'Update ReCasaOS on it first',
	not_accepted: 'Not accepted on the box yet',
	podman: 'This box runs Podman, which cannot join a Docker cluster',
	docker_missing: 'Docker is not installed on this box',
	other_swarm: 'This box is already in another Docker swarm',
	engine_error: 'Docker does not answer on this box',
	not_a_member: 'This box follows no master',
}

export const SWARM_ROLE_WORDS = { manager: 'Manager', worker: 'Worker' }
// a node's own keys: the bare "Down" and "Ready" are other words in other languages (a download, an app)
export const SWARM_STATE_WORDS = { ready: 'Node ready', down: 'Node down', unknown: 'Node state unknown', disconnected: 'Node disconnected' }
export const SWARM_AVAILABILITY_WORDS = { active: 'Active', pause: 'Paused', drain: 'Draining' }

// what a box's own state in the cluster is said as (GET /v1/fleet/member/swarm state)
// inside "In the cluster as a {role} ({state})", where "node" would be said twice
export const SWARM_MEMBER_STATE_WORDS = { ready: 'Ready', down: 'Unreachable', unknown: 'Unknown', disconnected: 'Disconnected' }

// what is wrong with a label or an address: language keys, returned as they are
export const SWARM_PROBLEM_WORDS = {
	KEY_SHAPE: 'A label name has lowercase letters, digits, "." "_" or "-", starts and ends with a letter or digit, and holds 64 characters at most',
	KEY_RESERVED: 'Names starting with "recasaos." are kept for ReCasaOS',
	KEY_TWICE: 'This label name is there twice',
	VALUE_BAD: 'A label value is 256 printable characters at most',
	TOO_MANY: 'A node has 32 labels at most',
	ADDR_BAD: 'Enter an IPv4 address of this box, such as 192.168.1.10',
}

export const SWARM_WORDS = [
	...Object.values(SWARM_PROBLEM_WORDS),
	...Object.values(SWARM_REASON_WORDS),
	...Object.values(SWARM_ROLE_WORDS),
	...Object.values(SWARM_STATE_WORDS),
	...Object.values(SWARM_MEMBER_STATE_WORDS),
	...Object.values(SWARM_AVAILABILITY_WORDS),
]

// the Docker Engine version under which a node's line asks the owner to update Docker
export const MIN_DOCKER = '29.8.2'

// "29.8.2", "24.0.7+dfsg1", "29.10.0-rc.1" as [major, minor, patch]; null when it does not start with numbers
function versionParts(version) {
	const m = String(version ?? '').trim().match(/^v?(\d+)\.(\d+)(?:\.(\d+))?/)
	return m ? [+m[1], +m[2], +(m[3] ?? 0)] : null
}

// whether a node's Docker is older than MIN_DOCKER, compared number by number; an unknown version is not
export function dockerOld(version, min = MIN_DOCKER) {
	const have = versionParts(version)
	const want = versionParts(min)
	if (!have || !want) {
		return false
	}
	for (let i = 0; i < 3; i++) {
		if (have[i] !== want[i]) {
			return have[i] < want[i]
		}
	}
	return false
}

// the core's rules for a node's free labels (CasaOS pkg/fleet/swarm.go)
export const LABEL_KEY = /^[a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])?$/
export const MAX_LABELS = 32
export const MAX_VALUE = 256
export const RESERVED_PREFIX = 'recasaos.'

// a word for a reason code; a reason of a newer core is shown as the core wrote it, and none as ''
export function reasonText(reason, t) {
	if (!reason) {
		return ''
	}
	return SWARM_REASON_WORDS[reason] ? t(SWARM_REASON_WORDS[reason]) : String(reason)
}

// what a refused or failed call says: the reason of a 409, else the status, else the core's own sentence
export function refusalText(e, t, { message = false } = {}) {
	const status = e?.response?.status
	const data = e?.response?.data
	// Forget answers 409 (Docker answers) and 504 (Docker is slow) with the sentence that says what to do
	if (message && (status === 409 || status === 504) && typeof data?.message === 'string' && data.message) {
		return data.message
	}
	if (status === 409 && data?.data?.reason) {
		return reasonText(data.data.reason, t)
	}
	if (status === 404) {
		return t('This box is not in the fleet')
	}
	if (status === 503) {
		return t('Docker is missing or does not answer on this box')
	}
	if (status === 504) {
		return t('No answer in time')
	}
	return (typeof data?.message === 'string' && data.message) || e?.message || t('Failed')
}

// the tone of a node's tag: green when it takes work, amber when it is held back, red when it is lost
export function nodeTone(node) {
	if (node.state === 'down' || node.state === 'disconnected') {
		return 'is-danger'
	}
	if (node.state === 'ready') {
		return node.availability === 'active' ? 'is-success' : 'is-warning'
	}
	return ''
}

// '' when the key is fine, else the language key of what is wrong with it
export function keyProblem(key) {
	if (!LABEL_KEY.test(key)) {
		return SWARM_PROBLEM_WORDS.KEY_SHAPE
	}
	if (key.startsWith(RESERVED_PREFIX)) {
		return SWARM_PROBLEM_WORDS.KEY_RESERVED
	}
	return ''
}

// the problem with a value; the core takes printable characters only
export function valueProblem(value) {
	// eslint-disable-next-line no-control-regex
	if ([...value].length > MAX_VALUE || /[\u0000-\u001F\u007F]/.test(value)) {
		return SWARM_PROBLEM_WORDS.VALUE_BAD
	}
	return ''
}

// The rows of the editor ([{ key, value }]) as the labels to send, or the first problem found: { labels } or
// { problem: { index, field: 'key' | 'value' | 'count', text } }. A blank row is ignored; a key twice is a problem.
export function checkLabels(rows) {
	const labels = {}
	let index = -1
	for (const row of rows) {
		index++
		const key = row.key.trim()
		if (!key && !row.value) {
			continue
		}
		const bad = keyProblem(key)
		if (bad) {
			return { problem: { index, field: 'key', text: bad } }
		}
		if (Object.hasOwn(labels, key)) {
			return { problem: { index, field: 'key', text: SWARM_PROBLEM_WORDS.KEY_TWICE } }
		}
		const worse = valueProblem(row.value)
		if (worse) {
			return { problem: { index, field: 'value', text: worse } }
		}
		labels[key] = row.value
	}
	if (Object.keys(labels).length > MAX_LABELS) {
		return { problem: { index: -1, field: 'count', text: SWARM_PROBLEM_WORDS.TOO_MANY } }
	}
	return { labels }
}

// the boxes the owner may choose as managers (beside the master): ready nodes that are not the master's own, and the managers now
export function managerCandidates(boxes) {
	// a manager that is not ready stays in the list, so that it can be taken off; only a ready node can become one
	return (boxes || []).filter(b => !b.self && (b.node?.state === 'ready' || b.node?.role === 'manager'))
}

// the boxes that are managers now, beside the master
export function currentManagers(boxes) {
	return (boxes || []).filter(b => !b.self && b.node?.role === 'manager').map(b => b.id)
}

// none or exactly two: a third manager would be an even count
export function managersValid(ids) {
	return ids.length === 0 || ids.length === 2
}

// an address typed for a cluster on a local network: the core takes an IP of this box and checks it is one
export function addressProblem(addr) {
	const v4 = /^(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3}$/
	return v4.test(addr.trim()) ? '' : SWARM_PROBLEM_WORDS.ADDR_BAD
}

// the footprint a cluster leaves on the box's fleet controls: while it is on, the box answers 409 to these
export function clusterOn(swarm) {
	return swarm?.on === true
}
