// A master with three boxes, for the Fleet page: `GET /__stub/fleet?on=1` turns it on (`on=0` off), and
// `GET /__stub/fleet` lists the power calls it took. A box answers the relayed routes the stub knows for this
// one; the Statistics history is the stub's own host series. Cabin is offline.
import { handleSwarmServices } from './swarm-services.js'
import { handleSwarm } from './swarm.js'

const core = data => ({ status: 200, body: { success: 200, message: 'ok', data } })

const BOXES = [
	{ id: 'a', name: 'Home', self: true, online: true, url: 'http://home.local' },
	{ id: 'b', name: 'Shop', self: false, online: true, url: 'http://shop.local' },
	{ id: 'c', name: 'Cabin', self: false, online: false, url: '' },
]
const RELAY = /^\/v1\/fleet\/boxes\/([^/]+)\/relay(\/.*)$/

export function handleFleet({ method = 'GET', path = '', query = {}, body = null }, options, { stats, grid }) {
	if (options.fleetMember && path === '/v1/fleet') {
		return core({ role: 'member', default_relay: 'https://relay.recasaos.org', member: { master_url: 'https://m', connected: true, since: '2026-12-20T10:00:00Z' } })
	}
	const swarm = handleSwarm({ method, path, query, body }, options) || handleSwarmServices({ method, path, query, body }, options)
	if (swarm) {
		return swarm
	}
	if (path === '/v1/fleet') {
		return core({ role: 'master', relay: 'https://relay.recasaos.org', default_relay: 'https://relay.recasaos.org', master: { address: 'https://m', boxes: BOXES } })
	}
	const relay = path.match(RELAY)
	if (!relay) {
		return null
	}
	const [, id, inner] = relay
	if (id === 'c') {
		return { status: 503, body: { message: 'the box is offline' } }
	}
	const verb = method.toUpperCase()
	const power = inner.match(/^\/v1\/sys\/state\/(off|restart)$/)
	if (verb === 'PUT' && power) {
		options.fleetCalls.push(`${id} ${power[1]}`)
		return core('The operation will be completed shortly.')
	}
	if (verb === 'GET' && inner === '/v1/sys/stats/host') {
		return stats({ method, path: inner, query, body })
	}
	return grid({ method, path: inner, query, body })
}
