import { describe, expect, it } from 'vitest'
import { handleSwarmServices } from './swarm-services.js'

const on = (extra = {}) => ({ swarm: { on: true }, ...extra })
const ask = (options, method, path, body = null, query = {}) => handleSwarmServices({ method, path: `/v2/app_management/swarm${path}`, query, body }, options)

describe('the stub of the cluster\'s services', () => {
	it('refuses as the gate does, and leaves other routes alone', () => {
		expect(ask({ swarm: { on: false } }, 'GET', '/services').body.data.reason).toBe('no_cluster')
		expect(ask(on({ servicesGate: 'podman' }), 'GET', '/services').body.data.reason).toBe('podman')
		expect(ask(on({ servicesGate: 'docker_missing' }), 'GET', '/services').status).toBe(503)
		expect(ask(on({ servicesGate: 'old' }), 'GET', '/services').status).toBe(400)
		expect(handleSwarmServices({ method: 'GET', path: '/v2/app_management/apps' }, on())).toBeNull()
	})

	it('lists a stack, a failing task and a global service', () => {
		const services = ask(on(), 'GET', '/services').body.data.services
		expect(services.map(s => [s.name, s.stack])).toEqual([['shop_db', 'shop'], ['shop_web', 'shop'], ['whoami', '']])
		expect(services[0].tasks.some(t => t.error && t.desired_state === 'shutdown')).toBe(true)
		expect(services[0]).not.toHaveProperty('previous')
	})

	it('creates, refuses a name twice, scales, rolls back and removes', () => {
		const options = on()
		const { id } = ask(options, 'POST', '/services', { name: 'web', image: 'nginx' }).body.data
		expect(ask(options, 'POST', '/services', { name: 'web', image: 'nginx' }).body.data.reason).toBe('conflict')
		expect(ask(options, 'PUT', `/services/${id}`, { replicas: 3 }).status).toBe(200)
		const scaled = ask(options, 'GET', '/services').body.data.services.find(s => s.id === id)
		expect([scaled.replicas, scaled.running, scaled.tasks.length]).toEqual([3, 0, 3])
		const placed = ask(options, 'POST', '/services', { name: 'one', image: 'x', replicas: 2, boxes: ['a'] }).body.data.id
		expect(ask(options, 'GET', '/services').body.data.services.find(s => s.id === placed).tasks.map(t => t.box_name)).toEqual(['Home', 'Home'])
		expect(ask(options, 'PUT', '/services/whoami', { replicas: 3 }).body.data.reason).toBe('not_replicated')
		expect(ask(options, 'POST', `/services/${id}/rollback`).status).toBe(200)
		expect(ask(options, 'POST', `/services/${id}/rollback`).body.data.reason).toBe('no_previous_spec')
		expect(ask(options, 'DELETE', `/services/${id}`).body.data.left).toEqual([])
		expect(ask(options, 'DELETE', `/services/${id}`).status).toBe(404)
	})

	it('deploys a stack, or lists what it refused', () => {
		const options = on()
		const refused = ask(options, 'POST', '/stacks', { name: 'bad', file: 'services:\n  web:\n    image: x\n    container_name: web\n    volumes:\n      - /DATA:/data\n' })
		expect(refused.status).toBe(400)
		expect(refused.body.data.refused.map(r => r.key)).toEqual(['container_name', 'volumes'])
		// eslint-disable-next-line no-template-curly-in-string
		const done = ask(options, 'POST', '/stacks', { name: 'blog', file: 'services:\n  web:\n    image: wp:${TAG:-6}\n    depends_on:\n      - db\n  db:\n    image: mariadb\n' }).body.data
		expect(done).toMatchObject({ services: ['blog_web', 'blog_db'], variables: ['TAG'] })
		expect(done.ignored[0].key).toBe('depends_on')
		expect(ask(options, 'DELETE', '/stacks/blog').status).toBe(200)
		expect(ask(options, 'DELETE', '/stacks/blog').status).toBe(404)
	})

	it('takes a health check, limits and an update order, and refuses start-first on a port in host mode', () => {
		const options = on()
		const { id } = ask(options, 'POST', '/services', { name: 'api', image: 'x', health: { test: 'true', interval: 10, timeout: 0, start_period: 0, retries: 2 }, memory_limit: 256 << 20, cpu_limit: 1.5 }).body.data
		const made = () => ask(options, 'GET', '/services').body.data.services.find(s => s.id === id)
		expect(made()).toMatchObject({ update_order: 'start-first', health: { test: 'true', interval: 10, retries: 2 }, memory_limit: 256 << 20, cpu_limit: 1.5 })
		expect(ask(options, 'POST', '/services', { name: 'tiny', image: 'x', memory_limit: 1024 }).status).toBe(400)
		expect(ask(options, 'POST', '/services', { name: 'bad', image: 'x', health: { test: '', interval: 5 } }).status).toBe(400)
		expect(ask(options, 'PUT', `/services/${id}`, { health: { test: '', interval: 0, timeout: 0, start_period: 0, retries: 0 }, memory_limit: 0, cpu_limit: 0 }).status).toBe(200)
		expect(made()).toMatchObject({ health: null, memory_limit: 0, cpu_limit: 0 })
		const moved = ask(options, 'PUT', `/services/${id}`, { ports: [{ published: 81, target: 80, protocol: 'tcp', mode: 'host' }] }).body.data
		expect(moved.warnings).toHaveLength(1)
		expect(made().update_order).toBe('stop-first')
		expect(ask(options, 'PUT', `/services/${id}`, { update_order: 'start-first' }).body.data.reason).toBe('host_port')
	})

	it('answers logs, with an engine line or a cut, and rebalances', () => {
		const options = on()
		const db = ask(options, 'GET', '/services/shop_db/logs', null, { tail: '200' }).body.data
		expect(db.complete).toBe(false)
		expect(db.lines[0]).toMatchObject({ stream: 'error', time: '' })
		expect(ask(options, 'GET', '/services/whoami/logs').body.data.truncated).toBe(true)
		expect(ask(options, 'GET', '/services/shop_web/logs', null, { tail: '3' }).body.data.lines).toHaveLength(3)
		expect(ask(options, 'GET', '/services/shop_web/logs', null, { tail: '0' }).status).toBe(400)
		expect(ask(options, 'POST', '/services/shop_web/rebalance').status).toBe(200)
		expect(ask(options, 'GET', '/services').body.data.services.find(s => s.name === 'shop_web').update_state).toBe('updating')
	})
})
