import { describe, expect, it } from 'vitest'
import { addressProblem, checkLabels, clusterOn, currentManagers, dockerOld, keyProblem, managerCandidates, managersValid, MIN_DOCKER, nodeTone, reasonText, refusalText, SWARM_REASON_WORDS, SWARM_STATE_WORDS } from './swarmData'

const t = (key, params) => (params ? `${key}|${JSON.stringify(params)}` : key)
const rows = (...pairs) => pairs.map(([key, value = '']) => ({ key, value }))

describe('the reasons of a cluster', () => {
	it('says every reason the core gives, and a newer one as it came', () => {
		for (const reason of ['offline', 'old_core', 'not_accepted', 'podman', 'docker_missing', 'other_swarm', 'engine_error', 'not_a_member']) {
			expect(reasonText(reason, t)).toBe(SWARM_REASON_WORDS[reason])
		}
		expect(reasonText('brand_new', t)).toBe('brand_new')
		expect(reasonText('', t)).toBe('')
	})

	it('reads a refusal by its reason, then by its status', () => {
		const err = (status, data) => ({ response: { status, data } })
		expect(refusalText(err(409, { message: 'x', data: { reason: 'podman' } }), t)).toBe(SWARM_REASON_WORDS.podman)
		expect(refusalText(err(404, {}), t)).toBe('This box is not in the fleet')
		expect(refusalText(err(503, {}), t)).toBe('Docker is missing or does not answer on this box')
		expect(refusalText(err(504, {}), t)).toBe('No answer in time')
		expect(refusalText(err(409, { message: 'the cluster is on' }), t)).toBe('the cluster is on')
		// Forget: the core's own sentence for the 409 and the 504
		expect(refusalText(err(409, { message: 'Docker answers: turn the cluster off' }), t, { message: true })).toBe('Docker answers: turn the cluster off')
		expect(refusalText(err(504, { message: 'Docker is slow, ask again' }), t, { message: true })).toBe('Docker is slow, ask again')
		expect(refusalText(err(503, { message: 'no docker' }), t, { message: true })).toBe('Docker is missing or does not answer on this box')
		expect(refusalText({ message: 'Network Error' }, t)).toBe('Network Error')
	})
})

describe('the state of a node', () => {
	it('is green when it takes work, amber when held back, red when lost', () => {
		expect(nodeTone({ state: 'ready', availability: 'active' })).toBe('is-success')
		expect(nodeTone({ state: 'ready', availability: 'drain' })).toBe('is-warning')
		expect(nodeTone({ state: 'ready', availability: 'pause' })).toBe('is-warning')
		expect(nodeTone({ state: 'down', availability: 'active' })).toBe('is-danger')
		expect(nodeTone({ state: 'disconnected', availability: 'active' })).toBe('is-danger')
		expect(nodeTone({ state: 'unknown', availability: 'active' })).toBe('')
	})

	it('knows when the cluster is on', () => {
		expect(clusterOn({ on: true })).toBe(true)
		expect(clusterOn({ on: false })).toBe(false)
		expect(clusterOn(null)).toBe(false)
	})
})

describe('the Docker of a node', () => {
	it('is old under the line, compared number by number', () => {
		expect(MIN_DOCKER).toBe('29.8.2')
		expect(['29.8.1', '28.5.1', '29.7.9', '9.99.99', '24.0.7+dfsg1', 'v29.8.1'].map(v => dockerOld(v))).toEqual([true, true, true, true, true, true])
		expect(['29.8.2', '29.10.0', '29.8.10', '30.0', '29.8.2+dfsg1', '29.9.0-rc.1'].map(v => dockerOld(v))).toEqual([false, false, false, false, false, false])
	})

	it('is not old when its version is unknown', () => {
		expect(['', undefined, null, 'dev', 'master-dockerproject'].map(v => dockerOld(v))).toEqual([false, false, false, false, false])
	})

	it('has its own state words, apart from a download\'s or an app\'s', () => {
		expect(SWARM_STATE_WORDS).toEqual({ ready: 'Node ready', down: 'Node down', unknown: 'Node state unknown', disconnected: 'Node disconnected' })
	})
})

describe('the labels of a node', () => {
	it('takes the keys the core takes', () => {
		for (const key of ['a', 'zone', 'rack-1', 'disk.ssd', 'a_b', '0', 'a'.repeat(64)]) {
			expect(keyProblem(key), key).toBe('')
		}
		for (const key of ['', 'Zone', '-a', 'a-', '.a', 'a b', 'é', 'a'.repeat(65), 'a/b']) {
			expect(keyProblem(key), key).not.toBe('')
		}
	})

	it('keeps the recasaos. names for ReCasaOS', () => {
		expect(keyProblem('recasaos.box.id')).toContain('recasaos.')
		expect(keyProblem('recasaos')).toBe('')
		expect(keyProblem('my.recasaos.x')).toBe('')
	})

	it('sends the filled rows as the labels, and skips the blank ones', () => {
		expect(checkLabels(rows(['zone', 'cellar'], ['', ''], ['ssd'])).labels).toEqual({ zone: 'cellar', ssd: '' })
		expect(checkLabels([]).labels).toEqual({})
	})

	it('says which row is wrong, and in which field', () => {
		expect(checkLabels(rows(['ok', '1'], ['Bad', ''])).problem).toMatchObject({ index: 1, field: 'key' })
		expect(checkLabels(rows(['', 'a value without a name'])).problem).toMatchObject({ index: 0, field: 'key' })
		expect(checkLabels(rows(['a', '1'], ['a', '2'])).problem).toMatchObject({ index: 1, field: 'key' })
		expect(checkLabels(rows(['a', 'x'.repeat(257)])).problem).toMatchObject({ index: 0, field: 'value' })
		expect(checkLabels(rows(['a', 'x'.repeat(256)])).labels).toEqual({ a: 'x'.repeat(256) })
		expect(checkLabels(rows(['a', 'tab\there'])).problem).toMatchObject({ field: 'value' })
	})

	it('takes a name that Object has too', () => {
		expect(checkLabels(rows(['constructor', 'x'])).labels).toEqual({ constructor: 'x' })
		expect(checkLabels(rows(['constructor'], ['constructor'])).problem).toMatchObject({ index: 1 })
	})

	it('allows 32 labels, not 33', () => {
		const many = n => Array.from({ length: n }, (_, i) => [`k${i}`, 'v'])
		expect(Object.keys(checkLabels(rows(...many(32))).labels)).toHaveLength(32)
		expect(checkLabels(rows(...many(33))).problem).toMatchObject({ field: 'count' })
	})
})

describe('the managers', () => {
	const boxes = [
		{ id: '', self: true, node: { role: 'manager', state: 'ready' } },
		{ id: 'b', node: { role: 'manager', state: 'ready' } },
		{ id: 'c', node: { role: 'worker', state: 'ready' } },
		{ id: 'd', node: { role: 'worker', state: 'down' } },
		{ id: 'e', node: null },
	]

	it('offers the ready nodes that are not the master, and the managers even when lost', () => {
		expect(managerCandidates(boxes).map(b => b.id)).toEqual(['b', 'c'])
		expect(managerCandidates([...boxes, { id: 'x', node: { role: 'manager', state: 'down' } }]).map(b => b.id)).toEqual(['b', 'c', 'x'])
		expect(currentManagers(boxes)).toEqual(['b'])
	})

	it('wants none or exactly two', () => {
		expect(managersValid([])).toBe(true)
		expect(managersValid(['a'])).toBe(false)
		expect(managersValid(['a', 'b'])).toBe(true)
		expect(managersValid(['a', 'b', 'c'])).toBe(false)
	})
})

describe('the address of a local cluster', () => {
	it('is an IPv4 address', () => {
		expect(addressProblem('192.168.1.10')).toBe('')
		expect(addressProblem(' 10.0.0.1 ')).toBe('')
		for (const bad of ['', 'host', '256.1.1.1', '1.2.3', '1.2.3.4.5']) {
			expect(addressProblem(bad), bad).not.toBe('')
		}
	})
})
