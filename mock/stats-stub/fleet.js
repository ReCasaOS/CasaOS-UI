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

// The backups of the three boxes as the master last read them: Shop has a failed backup, Home is fine, Cabin
// was read fifteen hours ago.
function backups(now) {
	const at = hours => new Date(now - hours * 3600000).toISOString()
	const couple = (app, destination, over = {}) => ({ app, destination, state: 'ok', running: false, last_run_at: at(9), last_ok_at: at(9), last_ok_stamp: 's', last_error: '', next_slot: at(-15), restic: false, restic_check: null, verify: { state: 'passed', at: at(48), error: '' }, ...over })
	const box = ({ id, name, online }, over) => ({ box_id: id, name, online, polled_at: at(0.03), stale: false, error: '', state: 'ok', green: true, problems: 0, ...over })
	return { notify: false, interval_seconds: 300, boxes: [
		box(BOXES[0], { couples: [couple('jellyfin', 'nas'), couple('immich', 'nas', { restic: true, restic_check: { ok: true, at: at(30), error: '' } })] }),
		box(BOXES[1], { state: 'failed', green: false, problems: 1, couples: [
			couple('nextcloud', 'gdrive', { state: 'failed', last_ok_at: at(33), last_error: 'rclone: quota exceeded', verify: { state: 'failed', at: at(140), error: 'bad checksum' } }),
			couple('plex', 'nas', { verify: { state: 'none', error: '' } }),
		] }),
		box(BOXES[2], { polled_at: at(15), stale: true, couples: [couple('jellyfin', 'nas')] }),
	] }
}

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
	if (path === '/v1/fleet/backups') {
		return core(backups(Date.now()))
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
	// as the core's table: the history of a container is not a route a master may relay
	if (/^\/v2\/(?:app|virt)_management\/stats(?:\/|$)/.test(inner)) {
		return { status: 403, body: { message: 'this route is not relayed' } }
	}
	return grid({ method, path: inner, query, body })
}
