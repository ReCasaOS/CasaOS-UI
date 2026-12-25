import { describe, expect, it } from 'vitest'
import { handleSwarmServices } from './swarm-services.js'

const on = (extra = {}) => ({ swarm: { on: true }, ...extra })
const ask = (options, method, path, body = null) => handleSwarmServices({ method, path: `/v2/app_management/swarm${path}`, body }, options)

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
})
