// The fleet routes of the core (/v1/fleet), and the relay to one box: the same routes a box's own dashboard
// calls, prefixed by the box. Everything goes through the axios instance with the explicit /v1 path: the
// `api` wrapper would prefix /v1 a second time. A /v1/fleet answer is read as res.data.data; a relayed answer
// is res.data as the box sent it.
import { instance } from '@/service/service.js'

// The routes the box takes minutes over (apt-get update, image checks): five minutes instead of the instance's one.
export const SLOW_MS = 300000

// The official ReCasaOS relay, the default of the relay setting. Provisional: the owner picks the final hostname.
export const OFFICIAL_RELAY = 'https://relay.recasaos.org'

// The routes that wait on the relay (joining its private network, an address there): the core gives them up
// to two minutes, so two and a half here instead of the instance's one.
export const RELAY_MS = 150000

// the routes that talk to Docker on a box (joining, leaving, turning on): the core waits up to 30 s a box
export const SWARM_MS = 90000

const box = id => `/v1/fleet/boxes/${encodeURIComponent(id)}`

export function isSlow(method, path, params) {
	const m = String(method).toLowerCase()
	return (m === 'get' && path === '/v1/sys/packages')
		|| (m === 'post' && path === '/v2/app_management/image-updates')
		|| (m === 'post' && /^\/v2\/app_management\/apps\/[^/]+\/install$/.test(path))
		|| (m === 'get' && path === '/v2/app_management/compose/updates' && String(params?.check) === 'true')
}

export const fleetApi = {
	status: () => instance.get('/v1/fleet'),
	// the master's own app store, to pick an app the boxes then install from theirs: { list: { id: { title } } }
	storeApps: () => instance.get('/v2/app_management/apps'),
	// every box's backups as the master last read them: { notify, interval_seconds, boxes } (409: not a master)
	backups: () => instance.get('/v1/fleet/backups'),
	// the master's journal, newest first: { entries, more } (409: not a master); params { before, limit, box }
	journal: params => instance.get('/v1/fleet/journal', { params }),
	// the actions that wait for an offline box: { waiting: [{ id, box, method, path, created, expires }] } (409: not a master)
	waiting: () => instance.get('/v1/fleet/queue'),
	// only an update may wait, and only for a box that is offline (409 when it is online)
	wait: (id, method, path) => instance.post(`${box(id)}/queue`, { method, path }),
	cancelWaiting: id => instance.delete(`/v1/fleet/queue/${encodeURIComponent(id)}`),
	// { enabled, relay } or { enabled, address } (advanced mode, no relay); { enabled } alone takes the official relay
	setMaster: fields => instance.put('/v1/fleet/master', fields, { timeout: RELAY_MS }),
	// another relay, or the same one again when it lost the fleet: every box then needs a new code
	setRelay: relay => instance.put('/v1/fleet/relay', { relay }, { timeout: RELAY_MS }),
	addBox: fields => instance.post('/v1/fleet/boxes', fields),
	renameBox: (id, fields) => instance.patch(box(id), fields),
	removeBox: id => instance.delete(box(id)),
	rotateCode: id => instance.post(`${box(id)}/code`),
	// the master role moves to the box: answers once the relay listed this box, the change goes on in the background (master.handover)
	handover: id => instance.post(`${box(id)}/handover`, null, { timeout: RELAY_MS }),
	// the owner's way back from a change of master whose new master is gone: the secret is renewed at the relay
	// first; a relay that cannot renew it answers 409 { data: { needs: 'without_renewal' } }, asked again with it
	cancelHandover: withoutRenewal => instance.post('/v1/fleet/handover/cancel', withoutRenewal ? { without_renewal: true } : null, { timeout: RELAY_MS }),
	// the remote access: the box's own remote settings, and the devices allowed to reach it
	setRemote: fields => instance.put('/v1/fleet/remote', fields, { timeout: RELAY_MS }),
	remote: () => instance.get('/v1/fleet/remote', { timeout: RELAY_MS }),
	addDevice: () => instance.post('/v1/fleet/remote/devices'),
	removeDevice: id => instance.delete(`/v1/fleet/remote/devices/${encodeURIComponent(id)}`),
	// leaveRemote: also leave the remote access when the box joins a fleet
	join: (code, { leaveRemote = false } = {}) => instance.put('/v1/fleet/member', leaveRemote ? { code, leave_remote: true } : { code }, { timeout: RELAY_MS }),
	leave: () => instance.delete('/v1/fleet/member'),
	// the cluster (Docker swarm), on the master: every write answers the state read below. 404: a core without clusters.
	swarm: () => instance.get('/v1/fleet/swarm'),
	setSwarm: fields => instance.put('/v1/fleet/swarm', fields, { timeout: SWARM_MS }),
	joinSwarm: id => instance.post(`/v1/fleet/swarm/nodes/${encodeURIComponent(id)}`, null, { timeout: SWARM_MS }),
	removeSwarmNode: id => instance.delete(`/v1/fleet/swarm/nodes/${encodeURIComponent(id)}`, { timeout: SWARM_MS }),
	setSwarmLabels: (id, labels) => instance.put(`/v1/fleet/swarm/nodes/${encodeURIComponent(id)}/labels`, { labels }),
	setSwarmManagers: boxes => instance.put('/v1/fleet/swarm/managers', { boxes }, { timeout: SWARM_MS }),
	// the services of the cluster, on the master's own AppManagement (owner only; 409/503 + data.reason when this box manages no cluster)
	swarmServices: () => instance.get('/v2/app_management/swarm/services'),
	createSwarmService: form => instance.post('/v2/app_management/swarm/services', form, { timeout: SWARM_MS }),
	// only the fields given change; env and ports replace the whole list
	updateSwarmService: (id, fields) => instance.put(`/v2/app_management/swarm/services/${encodeURIComponent(id)}`, fields, { timeout: SWARM_MS }),
	rollbackSwarmService: id => instance.post(`/v2/app_management/swarm/services/${encodeURIComponent(id)}/rollback`, null, { timeout: SWARM_MS }),
	removeSwarmService: id => instance.delete(`/v2/app_management/swarm/services/${encodeURIComponent(id)}`, { timeout: SWARM_MS }),
	// the last lines of every task of a service (tail 1 to 1000): AppManagement waits up to 10 s for the nodes
	swarmServiceLogs: (id, tail) => instance.get(`/v2/app_management/swarm/services/${encodeURIComponent(id)}/logs`, { params: { tail }, timeout: SWARM_MS }),
	// the tasks restart, one at a time, and are placed again on the boxes there are now
	rebalanceSwarmService: id => instance.post(`/v2/app_management/swarm/services/${encodeURIComponent(id)}/rebalance`, null, { timeout: SWARM_MS }),
	deploySwarmStack: (name, file) => instance.post('/v2/app_management/swarm/stacks', { name, file }, { timeout: SWARM_MS }),
	removeSwarmStack: name => instance.delete(`/v2/app_management/swarm/stacks/${encodeURIComponent(name)}`, { timeout: SWARM_MS }),
	// on a member itself: its acceptance of the cluster
	memberSwarm: () => instance.get('/v1/fleet/member/swarm'),
	acceptSwarm: () => instance.put('/v1/fleet/member/swarm', { accept: true }, { timeout: SWARM_MS }),
	// forget: Docker is gone for good, so the record is dropped without leaving (the core answers 409 while Docker answers)
	leaveSwarm: (forget = false) => instance.delete('/v1/fleet/member/swarm', { params: forget ? { forget: true } : undefined, timeout: SWARM_MS }),
	relay: (boxId, method, path, { params, data, timeout } = {}) => instance.request({
		method,
		url: `${box(boxId)}/relay${path}`,
		params,
		data,
		timeout: timeout ?? (isSlow(method, path, params) ? SLOW_MS : undefined),
	}),
}
