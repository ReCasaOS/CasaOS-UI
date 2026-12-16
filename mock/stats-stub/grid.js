// What the dashboard asks of a box to draw its home page without one: the
// virtual machine module (in the shapes of CasaOS-VirtManagement's codegen
// HostOK, VMListOK and VMOK), the app grid (WebAppGridItem) and the few core
// calls the shell reads without a guard. A pure `handleGrid(request, state)`:
//
// request: { method, path, query, body }  ->  { status, body }, or null when the path is not one of these
// state:   newGridState()                   what was put in custom storage, and the images uploaded
//
// PUT /v2/virt_management/images/upload?name=<file>[&sha256=<hex>] takes the raw file as a Buffer. A file named
// after an error code (exists.iso, busy.iso, too_large.iso, ...) answers that code, so every refusal can be tried.
// An empty body answers 411 length_required once the name is good, as the module does to the dashboard's probe, and
// oldmodule.iso answers as a module older than the upload: 400 "no matching operation was found".
import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'
import { imageKind } from '../../src/components/VirtualMachines/vms.js'
import { journalPage } from './journal.js'
import { handleSync, newSyncState } from './sync.js'
import { handleWidgets, newWidgets } from './widgets.js'

const GIB = 1073741824
const ISO_FOLDER = '/DATA/VM/iso'
const UPLOAD_CODES = { bad_name: 400, bad_sha256: 400, incomplete: 400, too_long: 400, stalled: 408, exists: 409, length_required: 411, too_large: 413, checksum_mismatch: 422, bad_image: 422, busy: 503, insufficient_storage: 507 }
const QCOW2_MAGIC = Buffer.from([0x51, 0x46, 0x49, 0xFB])
const ISO_MAGIC = Buffer.from('CD001')

const HOST = {
	libvirt: 'available',
	libvirt_version: '9.0.0',
	kvm: true,
	uefi: true,
	cpus: 8,
	memory_mib: 16384,
	network: 'casaos',
	network_gateway: '10.8.0.1',
	network_subnet: '10.8.0.0/24',
	bridges: [],
	links: ['eth0'],
	storage_path: '/DATA/VM',
	storage_free_bytes: 500 * GIB,
}

function aVm({ id, name, title, state, os, ip }) {
	return {
		id,
		name,
		title,
		state,
		os,
		managed: true,
		console: true,
		vcpus: 2,
		memory_mib: 2048,
		firmware: 'uefi',
		pending_restart: false,
		network: { mode: 'casaos', name: 'casaos', casaos: true, fixed: true, ip, mac: '52:54:00:12:34:56' },
		disks: [{ target: 'vda', path: `/DATA/VM/${name}.qcow2`, managed: true, boot: true, capacity_bytes: 32 * GIB, allocation_bytes: 4 * GIB }],
		snapshots: [],
		ports: [],
		usb: [],
		cdrom: '',
	}
}

const VMS = [
	aVm({ id: '11111111-aaaa-4aaa-8aaa-111111111111', name: '1a2b3c4d', title: 'Debian', state: 'running', os: 'debian', ip: '10.8.0.10' }),
	aVm({ id: '22222222-bbbb-4bbb-8bbb-222222222222', name: '5e6f7a8b', title: 'Windows 11', state: 'shut-off', os: 'windows', ip: '10.8.0.11' }),
	aVm({ id: '33333333-cccc-4ccc-8ccc-333333333333', name: '9c0d1e2f', title: '<img src=x onerror=1>', state: 'paused', os: '', ip: '10.8.0.12' }),
]

function anApp(name, title, port, image) {
	return {
		name,
		title: { en_us: title },
		icon: '',
		status: 'running',
		app_type: 'v2app',
		author_type: 'by_casaos',
		compose_project: name,
		store_app_id: name,
		scheme: 'http',
		hostname: '',
		port,
		index: '/',
		image,
		is_uncontrolled: false,
		update_available: false,
	}
}

const APPS = [
	// an update is offered, and the scan module found critical vulnerabilities it fixes
	{ ...anApp('jellyfin', 'Jellyfin', '8096', 'linuxserver/jellyfin:latest'), update_available: true, version: '10.9.11-ls240', release_notes: 'https://github.com/linuxserver/docker-jellyfin/releases' },
	// a health check that has not passed yet, and one that fails: what the card says of each
	{ ...anApp('nextcloud', 'Nextcloud', '10081', 'nextcloud:latest'), health: 'starting' },
	{ ...anApp('immich', 'Immich', '2283', 'ghcr.io/immich-app/immich-server:release'), health: 'unhealthy' },
	// pinned to a version, and the registry holds newer ones
	{ ...anApp('plex', 'Plex', '32400', 'plexinc/pms-docker:1.40.2'), newer_tags: [{ service: 'plex', image: 'plexinc/pms-docker:1.40.2', current: '1.40.2', patch: '1.40.5', minor: '1.41.3' }], version: '1.40.2' },
	anApp('myspeed', 'MySpeed', '5216', 'germannewsmaker/myspeed:latest'),
]

// The scan module (ReCasaOS-VulnScan): one app with something to do, one with high
// vulnerabilities only, one clean, and one whose image holds Java libraries.
const aFinding = (id, severity, pkg, installed, fixed) => ({ id, package: pkg, installed, fixed, severity, title: `${pkg}: a flaw`, url: `https://avd.aquasec.com/nvd/${id.toLowerCase()}` })
const VULN_DETAIL = {
	jellyfin: [{ image_id: 'sha256:5d1c179d8ecf6119caf9b8e0d0a385e45a113ba3c868fd92a2360eb0313f83b4', os_only: false, skipped: '', scanned_at: '2026-11-24T05:30:12Z', findings: [
		aFinding('CVE-2026-44172', 'CRITICAL', 'libssl3', '3.0.15-1', '3.0.17-1'),
		aFinding('CVE-2026-49261', 'CRITICAL', 'zlib1g', '1:1.2.13', '1:1.2.13.dfsg-1+deb12u2'),
		aFinding('CVE-2026-31337', 'HIGH', 'libcurl4', '7.88.1-10', '7.88.1-10+deb12u9'),
	] }],
	immich: [{ image_id: 'sha256:a8d02e726bfa4140b4b321efb992086aae098819e8ee5793f5ee462b2f75d447', os_only: true, skipped: '', scanned_at: '2026-11-24T05:31:40Z', findings: [
		aFinding('CVE-2026-20001', 'HIGH', 'libxml2', '2.9.14', '2.9.14+dfsg-1.3~deb12u3'),
	] }],
	nextcloud: [{ image_id: 'sha256:6bee76be921b372f8b452c11321831372a65cab168b57773ee60ca70dc0f3b0e', os_only: false, skipped: '', scanned_at: '2026-11-24T05:32:02Z', findings: [] }],
	plex: [{ image_id: 'sha256:feb2ab7bd8d0e94446e73eab735cf0cecd00d0319fe2f0e70fdbe321869112f2', os_only: false, skipped: 'not enough room', findings: [] }],
}
const VULN_APPS = Object.entries(VULN_DETAIL).map(([app, images]) => {
	const findings = images.flatMap(image => image.findings)
	const critical = findings.filter(f => f.severity === 'CRITICAL').length
	return { app, loose: false, critical, high: findings.length - critical, actionable: critical > 0 && app === 'jellyfin', os_only: images.some(i => i.os_only), skipped: images.find(i => i.skipped)?.skipped || '', scanned_at: images[0].scanned_at }
})
const VULN_STATUS = { running: false, last_run: '2026-11-24T05:32:05Z', last_error: '', db_updated_at: '2026-11-23T19:02:50Z' }
const ONE_VULN_APP = /^\/v2\/vuln_scan\/apps\/([^/]+)$/

const UTILIZATION = {
	cpu: { percent: 12, num: 4, temperature: 45, model: 'stub', power: { timestamp: '0', value: '0' } },
	mem: { total: 8 * GIB, available: 5 * GIB, used: 3 * GIB, free: 5 * GIB, usedPercent: 37 },
	sys_disk: { avail: 200 * GIB, health: true, size: 256 * GIB, used: 56 * GIB },
	sys_usb: [],
	net: [{ name: 'eth0', bytesSent: 0, bytesRecv: 0, packetsSent: 0, packetsRecv: 0, time: 0 }],
}

// the core's envelope
const core = data => ({ status: 200, body: { success: 200, message: 'ok', data } })
const GLOBALS = '/v2/app_management/global'
const MONITORS = '/v1/sys/monitors'
const REGISTRIES = '/v2/app_management/registries'

// disks as LocalStorage lists them: the system one, one under /mnt, one under /media, one outside the share roots
const DISKS = [['System', 'sda1', '/'], ['RAID', 'md0', '/mnt/raid'], ['USB', 'sdb1', '/media/Backup'], ['Vault', 'sdc1', '/home/vault']]
	.map(([disk_name, name, mount_point]) => ({ disk_name, path: `/dev/${name}`, size: 500 * GIB, children: [{ label: mount_point === '/' ? 'System' : mount_point.split('/').pop(), path: `/dev/${name}`, mount_point, size: `${500 * GIB}`, avail: `${400 * GIB}`, used: `${(name === 'sdc1' ? 75 : 95) * GIB}`, type: 'ext4' }] }))

const CORE_GETS = {
	// the accounts window: the owner and one account, with its share account
	'/v1/users': () => core([{ id: 1, username: 'casaos', role: 'admin' }, { id: 2, username: 'anna', role: 'user', rights: [], folders: [] }]),
	'/v1/storage': () => core(DISKS),
	'/v1/samba/users': () => core(['anna']),
	'/v1/samba/shares': () => core([]),
	'/v1/users/status': () => core({ initialized: true, key: '' }),
	'/v1/users/current': () => core({ id: 1, username: 'casaos', nickname: 'casaos', role: 'admin', avatar: '', description: '' }),
	'/v1/sys/version': () => core({ current_version: '0.4.15', need_update: false, version: { version: '0.4.15', change_log: '' } }),
	'/v1/sys/hardware': () => core({ drive_model: 'stub', arch: 'amd64' }),
	'/v1/sys/utilization': () => core(UTILIZATION),
	'/v1/sys/telemetry': () => core({ enabled: false }),
	'/v1/gateway/port': () => core('80'),
	'/v1/gateway/httpsport': () => core('443'),
	'/v1/usb/usb-auto-mount': () => core('False'),
	// a box alone with remote access on, which the public sharing goes through
	'/v1/fleet': () => core({ role: 'none', default_relay: 'https://relay.recasaos.org', remote: { relay: 'https://relay.recasaos.org', addr: '100.64.0.1', connected: true, error: '', alone: true } }),
	'/v1/fleet/remote': () => core({ devices: [], boxes: [] }),
}

const CUSTOM = /^\/v1\/users\/current\/custom\/([^/]+)$/
const ONE_VM = /^\/v2\/virt_management\/vms\/([^/]+)$/

// `demo`: a box already sharing jellyfin and nextcloud (the dev server's); the specs start from a box that shares nothing
// The MCP module (ReCasaOS-MCP): two tokens, one of them never used. It answers plain JSON, not
// the core's envelope. Create a token named `stuck` to try a revocation that cannot be saved;
// 20 tokens (create 18) show the limit; revoke both to see the empty list.
const MCP_MAX_TOKENS = 20
const MCP_ZERO_TIME = '0001-01-01T00:00:00Z'
const MCP_TOKEN = /^\/v2\/mcp\/tokens\/([^/]+)$/

function newMcp() {
	return {
		serial: 0,
		tokens: [
			{ id: 'a1b2c3d4', name: 'Laptop', account: 1, level: 'read', created: '2026-11-24T10:00:00Z', last_used: MCP_ZERO_TIME },
			{ id: 'e5f6a7b8', name: 'Phone', account: 1, level: 'full', created: '2026-11-20T08:00:00Z', last_used: '2026-11-23T09:30:00Z' },
		],
	}
}

function mcp(verb, path, body, state) {
	const mine = state.mcp
	if (verb === 'GET' && path === '/v2/mcp/status') {
		return { status: 200, body: { version: '0.1.0', endpoint: '/v2/mcp/server', lan_url: 'http://192.168.1.20/v2/mcp/server', actions: { read: 58, secret: 22, change: 61, danger: 29 }, unclassified: 0, tokens: mine.tokens.length } }
	}
	if (path === '/v2/mcp/tokens' && verb === 'GET') {
		return { status: 200, body: mine.tokens }
	}
	if (path === '/v2/mcp/tokens' && verb === 'POST') {
		const name = typeof body?.name === 'string' ? body.name : ''
		const level = body?.level ?? 'read'
		if (!name.trim() || [...name].length > 60 || !['read', 'full'].includes(level)) {
			return { status: 400, body: { message: 'the name must have 1 to 60 printable characters and the level be read or full' } }
		}
		if (mine.tokens.length >= MCP_MAX_TOKENS) {
			return { status: 409, body: { message: 'there are already 20 tokens: revoke one first' } }
		}
		const token = { id: `t${String(++mine.serial).padStart(7, '0')}`, name, account: 1, level, created: new Date().toISOString(), last_used: MCP_ZERO_TIME }
		mine.tokens.push(token)
		return { status: 201, body: { token: `rcm_${'x'.repeat(43)}`, ...token } }
	}
	const one = path.match(MCP_TOKEN)
	if (one && verb === 'DELETE') {
		const token = mine.tokens.find(t => t.id === decodeURIComponent(one[1]))
		if (!token) {
			return { status: 404, body: { message: 'no token of that id' } }
		}
		if (token.name === 'stuck') {
			return { status: 500, body: { message: 'the revocation could not be saved: the token still works' } }
		}
		mine.tokens = mine.tokens.filter(t => t !== token)
		return { status: 204, body: null }
	}
	return null
}

// What each module of the stub says of its card (the description, version 1). bad-card is hostile on purpose: an action leaves the module's route,
// so the whole card is refused and the home says "unavailable"; tv-remote answers 401, so its card is not shown at all. router-admin is only a
// link: a tile in the app grid, and no widget nor panel.
function moduleCard(route) {
	if (route === 'wake_on_lan') {
		return {
			schema: 1,
			title: 'Wake-on-LAN',
			icon: 'network-outline',
			status: { level: 'ok', text: '3 machines' },
			rows: [
				{ label: 'NAS', value: 'asleep', level: 'warning', action: { label: 'Wake', method: 'POST', path: '/wake', body: { mac: 'aa:bb:cc:00:00:01' } } },
				{ label: 'Desktop', value: 'awake', level: 'ok' },
				{ label: 'Media PC', value: 'asleep', level: 'warning', action: { label: 'Wake', method: 'POST', path: '/wake', body: { mac: 'aa:bb:cc:00:00:03' } } },
			],
			actions: [{ label: 'Wake all', method: 'POST', path: '/wake-all' }],
			link: { label: 'Open', path: '/ui' },
			refresh: 30,
		}
	}
	if (route === 'photo_sync') {
		return {
			schema: 1,
			title: 'Photo sync',
			icon: 'cloud-outline',
			status: { level: 'warning', text: 'Late' },
			rows: [{ label: 'Last sync', value: '3 days ago', level: 'warning' }, { label: 'Phones', value: '4' }],
			actions: [{ label: 'Sync now', method: 'POST', path: '/sync-now', confirm: 'Copy the photos of the phones now? It can take a while.' }],
			refresh: 60,
		}
	}
	if (route === 'router_admin') {
		return { schema: 1, title: 'Router', icon: 'internet-outline', link: { label: 'Open', path: '/' } }
	}
	if (route === 'bad_card') {
		return { schema: 1, title: 'Bad card', actions: [{ label: 'Go', method: 'POST', path: '//evil.example/x' }] }
	}
	return { message: 'unauthorized' }
}

export function newGridState(demo = false) {
	return {
		custom: new Map(),
		images: [{ path: `${ISO_FOLDER}/alpine-virt-3.20.iso`, name: 'alpine-virt-3.20.iso', kind: 'iso', size_bytes: 64 * 1048576 }],
		share: demo ? { name: 'mybox', apps: new Set(['jellyfin', 'nextcloud']) } : { name: '', apps: new Set() },
		guard: demoGuard(),
		sync: newSyncState(),
		cleanup: newCleanup(),
		mcp: newMcp(),
		widgets: newWidgets(),
		// the state each app was put in by a start, stop or restart (CasaOS#327)
		status: new Map(),
	}
}

// PUT /v2/app_management/compose/{id}/status: the app takes its new state at once; immich refuses, so a group's
// action can be seen failing for one app and going on for the others
const COMPOSE_STATUS = /^\/v2\/app_management\/compose\/([^/]+)\/status$/
function setStatus(state, name, action) {
	if (!APPS.some(app => app.name === name)) {
		return { status: 404, body: { message: `compose app \`${name}\` not found` } }
	}
	if (!['start', 'stop', 'restart'].includes(action)) {
		return { status: 400, body: { message: 'invalid compose app status' } }
	}
	if (name === 'immich') {
		return { status: 500, body: { message: 'stub: immich refuses to change its state' } }
	}
	state.status.set(name, action === 'start' ? 'running' : 'exited')
	if (action === 'restart') {
		// down for a moment, as a real restart, so the dashboard can see it go and come back
		setTimeout(() => state.status.set(name, 'running'), 3000).unref?.()
	}
	return { status: 200, body: { message: 'compose app status is being changed asynchronously' } }
}

// /v1/share as the core answers it, on a box whose relay supports sharing: the tunnel is up once an app is shared
const SHARE_DOMAIN = 'box.recasaos.org'
const SHARE_APP = /^\/v1\/share\/apps\/([^/]+)$/

function shareStatus({ name, apps }) {
	const host = name ? `${name}.${SHARE_DOMAIN}` : ''
	return core({
		supported: true,
		reason: '',
		name,
		host,
		domain: SHARE_DOMAIN,
		tos_url: 'https://letsencrypt.org/repository/',
		apps: APPS.map(app => ({
			name: app.name,
			label: app.name,
			shared: apps.has(app.name),
			url: apps.has(app.name) ? `https://${app.name}.${host}` : '',
			port: app.port,
			scheme: app.scheme,
			error: '',
		})),
		cert: apps.size ? { not_after: new Date(Date.now() + 89 * 86400000).toISOString(), pending: false, error: '' } : { not_after: null, pending: false, error: '' },
		tunnel: { connected: apps.size > 0, error: '' },
	})
}

const shareRefused = message => ({ status: 400, body: { success: 400, message } })

// /v1/share/guard with the contract's example data: protection on, one box policy, jellyfin behind a code with its own
// settings, nextcloud open, one person, one wave. The state lives in memory; `apps` follows what is shared.
const ago = minutes => new Date(Date.now() - minutes * 60000).toISOString()

function demoGuard() {
	return {
		protection: true,
		reset: false,
		box: {
			waf: 'block',
			rules_off: [],
			allow: [],
			block: [],
			countries: { mode: 'none', list: [] },
			rate_per_min: 600,
			ban: { waf_hits: 10, waf_window_s: 600, scan_404: 100, scan_window_s: 60, rate_strikes: 3, rate_window_s: 600, code_fails: 5, code_window_s: 600 },
		},
		access: {
			jellyfin: { access: 'code', override: { waf: 'observe', rules_off: [942100], allow: [], block: [], countries: null, rate_per_min: null, ban: null } },
			nextcloud: { access: 'open', override: null },
		},
		people: [{ id: 'p_7f3a', name: 'Maman', apps: ['jellyfin'], created_at: '2026-11-12T10:00:00Z', last_used_at: ago(10) }],
		geo: { country: true, asn: true, updated_at: '2026-11-01T03:00:00Z', error: '' },
		waves: [{ app: 'jellyfin', bans: 23 }],
		events: [
			{ time: ago(1), ip: '203.0.113.9', key: '203.0.113.9', country: 'FR', asn: 3215, as_org: 'Orange', app: 'jellyfin', path: '/x', reason: 'waf', rule: 942100, detail: 'SQL Injection Attack Detected via libinjection', action: 'blocked', count: 1 },
			{ time: ago(3), ip: '198.51.100.7', key: '198.51.100.7', country: 'US', asn: 0, as_org: '', app: 'jellyfin', path: '/wp-login.php', reason: 'scan', action: 'banned', count: 1 },
			{ time: ago(5), ip: '192.0.2.44', key: '192.0.2.44', country: 'RU', asn: 0, as_org: '', app: 'nextcloud', path: '/', reason: 'country', action: 'blocked', count: 1 },
		],
		bans: [
			{ key: '198.51.100.7', ip: '198.51.100.7', country: 'US', asn: 0, as_org: '', app: 'jellyfin', reason: 'scan', since: ago(3), until: ago(-57), strikes: 1 },
			{ key: '2001:db8:1:2::/64', ip: '2001:db8:1:2::1', country: 'DE', asn: 0, as_org: '', app: 'jellyfin', reason: 'waf', since: ago(8), until: ago(-52), strikes: 2 },
		],
		relay: { supported: true, filter: true, share_bans: false, share_bans_at: null, community_size: 1234, contributed_month: 0 },
		counter: 0,
	}
}

// what the app's own settings change: waf, countries, rate and ban replace the box's value, the lists add to it
function effective(box, override) {
	const own = override || {}
	const out = { ...box }
	for (const field of ['waf', 'countries', 'rate_per_min', 'ban']) {
		out[field] = own[field] ?? box[field]
	}
	for (const field of ['rules_off', 'allow', 'block']) {
		out[field] = [...box[field], ...(own[field] || [])]
	}
	return out
}

function guardView({ guard, share }) {
	const apps = {}
	for (const name of share.apps) {
		const { access, override } = guard.access[name] || { access: 'code', override: null }
		apps[name] = { access, override, effective: effective(guard.box, override) }
	}
	return {
		supported: true,
		reason: '',
		reset: guard.reset,
		protection: guard.protection,
		box: guard.box,
		apps,
		people: guard.people.map(person => ({ ...person, apps: person.apps.filter(app => share.apps.has(app)) })),
		geo: guard.geo,
		waves: guard.waves,
		relay: guard.relay,
	}
}

const CODE = 'ABCD-EFGH-JKMN'
const GUARD_PATH = /^\/v1\/share\/guard(?:\/(protection|box|apps|people|events|bans|relay|relay-refusals)(?:\/([^/]+))?(?:\/(code))?)?$/

function guardRoute(verb, path, query, body, state) {
	const match = path.match(GUARD_PATH)
	if (!match) {
		return null
	}
	const [, part, id, code] = match
	const { guard, share } = state
	const view = () => core(guardView(state))
	if (!part) {
		return verb === 'GET' ? view() : null
	}
	// any write is a real change: the protection that was reset is not any more
	if (verb !== 'GET') {
		guard.reset = false
	}
	if (part === 'protection' && verb === 'PUT') {
		guard.protection = !!body?.on
		return view()
	}
	if (part === 'box' && verb === 'PUT') {
		guard.box = body
		return view()
	}
	if (part === 'apps' && id && verb === 'PUT') {
		const name = decodeURIComponent(id)
		if (!share.apps.has(name)) {
			return shareRefused('not_shared')
		}
		guard.access[name] = { access: body?.access, override: body?.override ?? null }
		return view()
	}
	if (part === 'people' && !id && verb === 'POST') {
		const bad = (body?.apps || []).find(app => !share.apps.has(app))
		if (!body?.name || body.name.length > 40) {
			return shareRefused('bad_name')
		}
		if (bad) {
			return shareRefused(`unknown_app:${bad}`)
		}
		const person = { id: `p_${(++guard.counter).toString(16).padStart(4, '0')}`, name: body.name, apps: body.apps || [], created_at: new Date().toISOString() }
		guard.people.push(person)
		return core({ person, code: CODE })
	}
	const person = id ? guard.people.find(p => p.id === decodeURIComponent(id)) : null
	if (part === 'people' && id && !person) {
		return shareRefused('not_found')
	}
	if (part === 'people' && id && !code && verb === 'PUT') {
		Object.assign(person, { name: body?.name || person.name, apps: body?.apps || person.apps })
		return core(person)
	}
	if (part === 'people' && code && verb === 'POST') {
		return core({ code: CODE })
	}
	if (part === 'people' && id && !code && verb === 'DELETE') {
		guard.people = guard.people.filter(p => p !== person)
		return { status: 204, body: null }
	}
	if (part === 'events' && verb === 'GET') {
		const rows = guard.events.filter(e => (!query.app || e.app === query.app) && (!query.reason || e.reason === query.reason))
		return core(rows.slice(0, Number(query.limit) || 200))
	}
	if (part === 'relay' && verb === 'PUT') {
		const { filter, share_bans: shareBans, consent } = body || {}
		if (filter === undefined && shareBans === undefined) {
			return shareRefused('bad_request')
		}
		if (shareBans === true && consent !== true) {
			return shareRefused('consent_required')
		}
		const relay = guard.relay
		if (filter !== undefined) {
			relay.filter = !!filter
		}
		if (shareBans !== undefined && !!shareBans !== relay.share_bans) {
			relay.share_bans = !!shareBans
			relay.share_bans_at = shareBans ? new Date().toISOString() : null
			relay.contributed_month = shareBans ? 3 : 0
		}
		return view()
	}
	if (part === 'relay-refusals' && verb === 'GET') {
		const hour = hours => ago(hours * 60)
		return core([
			{ hour: hour(1), key: '198.51.100.20/32', reason: 'external', source: 'FireHOL level 1', count: 12 },
			{ hour: hour(3), key: '203.0.113.50/32', reason: 'community', source: 'address', count: 3 },
			{ hour: hour(6), key: '2001:db8:5::/64', reason: 'manual', source: 'country', count: 1 },
			{ hour: hour(20), key: '192.0.2.9/32', reason: 'cap', source: 'ip-box', count: 40 },
		])
	}
	if (part === 'bans' && !id && verb === 'GET') {
		return core(guard.bans)
	}
	if (part === 'bans' && id && verb === 'DELETE') {
		guard.bans = guard.bans.filter(b => b.key !== decodeURIComponent(id))
		return { status: 204, body: null }
	}
	return null
}

function share(verb, path, query, body, state) {
	if (path.startsWith('/v1/share/guard')) {
		return guardRoute(verb, path, query, body, state)
	}
	const box = state.share
	if (path === '/v1/share') {
		return verb === 'GET' ? shareStatus(box) : null
	}
	if (path === '/v1/share/name' && verb === 'PUT') {
		if (box.name) {
			return shareRefused('this box already has a public name')
		}
		if (!body?.accept_tos) {
			return shareRefused('the terms of service of Let\'s Encrypt must be accepted')
		}
		if (!/^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$/.test(body?.name || '')) {
			return shareRefused('a box name is 3 to 32 lowercase letters, digits or dashes, with no dash at either end')
		}
		box.name = body.name
		return shareStatus(box)
	}
	if (path === '/v1/share/apps' && verb === 'DELETE') {
		box.apps.clear()
		return shareStatus(box)
	}
	const one = path.match(SHARE_APP)
	if (one && (verb === 'PUT' || verb === 'DELETE')) {
		const name = decodeURIComponent(one[1])
		if (verb === 'PUT') {
			if (!box.name) {
				return shareRefused('choose the box\'s public name first')
			}
			box.apps.add(name)
		} else {
			box.apps.delete(name)
		}
		return shareStatus(box)
	}
	return null
}

const uploadFails = code => ({ status: UPLOAD_CODES[code], body: { message: code } })

function upload({ name = '', sha256 }, body, state) {
	const bytes = Buffer.isBuffer(body) ? body : Buffer.alloc(0)
	const stem = name.replace(/\.[^.]*$/, '')
	// a module older than the upload: its request validator knows no such route
	if (stem === 'oldmodule') {
		return { status: 400, body: { message: 'no matching operation was found' } }
	}
	if (Object.hasOwn(UPLOAD_CODES, stem)) {
		return uploadFails(stem)
	}
	const kind = imageKind(name)
	if (!kind || name.includes('/') || name.startsWith('.')) {
		return uploadFails('bad_name')
	}
	if (sha256 !== undefined && !/^[0-9a-f]{64}$/i.test(sha256)) {
		return uploadFails('bad_sha256')
	}
	// the dashboard's probe, an empty body, gets what the module answers it
	if (bytes.length === 0) {
		return uploadFails('length_required')
	}
	if (state.images.some(image => image.name.toLowerCase() === name.toLowerCase())) {
		return uploadFails('exists')
	}
	if (name.toLowerCase().endsWith('.qcow2') && !bytes.subarray(0, 4).equals(QCOW2_MAGIC)) {
		return uploadFails('bad_image')
	}
	const sum = createHash('sha256').update(bytes).digest('hex')
	if (sha256 && sha256.toLowerCase() !== sum) {
		return uploadFails('checksum_mismatch')
	}
	const image = { path: `${ISO_FOLDER}/${name}`, name, kind, size_bytes: bytes.length, sha256: sum }
	state.images.push({ path: image.path, name, kind, size_bytes: image.size_bytes })
	const bootable = bytes.subarray(32769, 32774).equals(ISO_MAGIC)
	return { status: 201, body: { data: kind === 'iso' && !bootable ? { ...image, warning: 'iso_signature_missing' } : image } }
}

// The Docker cleanup of a box that removed Immich and kept its data: what is deleted leaves
// the list, and a volume named `busy` is refused as Docker refuses one taken again.
function cleanup(verb, path, body, state) {
	const left = state.cleanup
	const freed = (list, key, names) => {
		const result = { removed: [], refused: {}, size: 0 }
		for (const name of names || []) {
			const item = list.find(candidate => candidate[key] === name)
			if (!item || name === 'busy') {
				result.refused[name] = item ? 'volume is in use' : 'not a leftover any more'
				continue
			}
			list.splice(list.indexOf(item), 1)
			result.removed.push(name)
			result.size += Math.max(item.size, 0)
		}
		return { status: 200, body: { data: result } }
	}
	if (verb === 'GET' && path === '/v2/app_management/cleanup') {
		return { status: 200, body: { data: left } }
	}
	if (verb === 'GET' && path === '/v2/app_management/images/dangling') {
		return { status: 200, body: { data: left.old } }
	}
	if (verb === 'DELETE' && path === '/v2/app_management/images/dangling') {
		const was = left.old
		left.old = { count: 0, size: 0 }
		return { status: 200, body: { data: was } }
	}
	if (verb === 'DELETE' && path === '/v2/app_management/cleanup/build-cache') {
		const size = left.build_cache
		left.build_cache = 0
		left.build_cache_shared = 0
		return { status: 200, body: { data: { removed: [], refused: {}, size } } }
	}
	if (verb === 'POST' && path === '/v2/app_management/cleanup/images') {
		return freed(left.images, 'id', body?.names)
	}
	if (verb === 'POST' && path === '/v2/app_management/cleanup/volumes') {
		return freed(left.volumes, 'name', body?.names)
	}
	if (path === '/v2/app_management/auto-update' && (verb === 'GET' || verb === 'PUT')) {
		if (verb === 'PUT') {
			left.autoUpdate.min_days = body?.min_days ?? left.autoUpdate.min_days
			left.autoUpdate.scan_before_update = body?.scan_before_update ?? left.autoUpdate.scan_before_update
		}
		return { status: 200, body: { data: left.autoUpdate } }
	}
	const autoUpdate = verb === 'PUT' && path.match(/^\/v2\/app_management\/compose\/([^/]+)\/auto-update$/)
	if (autoUpdate) {
		const name = decodeURIComponent(autoUpdate[1])
		const apps = left.autoUpdate.apps.filter(app => app !== name)
		left.autoUpdate.apps = body?.enabled ? [...apps, name].sort() : apps
		left.autoUpdate.next = left.autoUpdate.apps.length ? '2026-11-21T03:00:00Z' : undefined
		return { status: 200, body: { data: left.autoUpdate } }
	}
	if (path === '/v2/app_management/cleanup/schedule' && (verb === 'GET' || verb === 'PUT')) {
		if (verb === 'PUT') {
			left.schedule.weekly = body?.weekly === true
			left.schedule.next = left.schedule.weekly ? '2026-11-22T04:00:00Z' : undefined
		}
		return { status: 200, body: { data: left.schedule } }
	}
	if (verb === 'POST' && path === '/v2/app_management/cleanup/orphans') {
		const removed = (body?.names || []).filter(name => left.orphans.includes(name))
		left.orphans = left.orphans.filter(name => !removed.includes(name))
		return { status: 200, body: { data: { removed, refused: {}, size: 0 } } }
	}
	return null
}

function newCleanup() {
	return {
		old: { count: 4, size: 2.1 * GIB },
		build_cache: 0.85 * GIB,
		// part of it shared with an image built from a repository (CasaOS#314)
		build_cache_shared: 0.6 * GIB,
		held: '',
		autoUpdate: {
			apps: ['jellyfin'],
			min_days: 3,
			scan_before_update: true,
			scan_available: true,
			next: '2026-11-21T02:00:00Z',
			runs: [
				{ at: '2026-11-21T02:00:07Z', apps: [{ id: 'jellyfin', state: 'blocked', message: 'the new version has 2 more critical vulnerabilities than the one installed' }] },
				{ at: '2026-11-20T03:00:04Z', apps: [{ id: 'jellyfin', state: 'updated' }] },
			],
		},
		schedule: {
			weekly: false,
			runs: [
				{ at: '2026-11-15T04:00:12Z', what: 'weekly', scheduled: true, count: 4, size: 1.8 * GIB },
				{ at: '2026-11-11T18:20:00Z', what: 'images', scheduled: false, count: 2, size: 0.6 * GIB },
			],
		},
		// an app that is gone and left its folder
		orphans: ['linuxserver-qbittorrent'],
		images: [
			{ id: 'sha256:1', tags: ['ghcr.io/immich-app/immich-server:v1.118.0'], size: 1.1 * GIB, created: 1760000000 },
			{ id: 'sha256:2', tags: ['alpine:3.20'], size: 8 * 1024 * 1024, created: 1750000000 },
		],
		volumes: [
			{ name: 'immich_pgdata', app: 'immich', size: 5.2 * GIB, created: '2026-08-02T10:00:00Z' },
			{ name: 'busy', size: 0.4 * GIB, created: '2026-10-11T10:00:00Z' },
			{ name: 'scratch', size: -1 },
		],
	}
}

// one domain served, one Let's Encrypt cannot validate yet; the core's checks and Let's Encrypt are not played
function demoDomains() {
	return {
		dashboard_public: false,
		list: [
			{ host: 'jellyfin.example.com', app: 'jellyfin', port: '', cert: 'letsencrypt', state: 'valid', not_after: '2027-03-01T00:00:00Z', issuer: 'R11', error: '', next_try: null },
			{ host: 'cloud.example.com', app: 'nextcloud', port: '', cert: 'letsencrypt', state: 'none', not_after: null, issuer: '', error: 'cloud.example.com points to 198.51.100.9, but this box\'s public address is 203.0.113.7: change its A record', next_try: '2026-12-11T09:00:00Z' },
		],
	}
}

function domains(verb, path, body, state) {
	const d = state.domains ??= demoDomains()
	const refuse = (status, message) => ({ status, body: { success: status, message } })
	const view = () => core({ dashboard_public: d.dashboard_public, locked: d.list.length > 0 && !d.dashboard_public, caller_local: !state.domainsOutside, tos_url: 'https://letsencrypt.org/repository/', domains: d.list })
	if (path === '/v1/domains') {
		if (verb === 'POST') {
			const host = String(body?.host || '').trim().toLowerCase()
			if (!/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(host)) {
				return refuse(400, 'this is not a domain name: type it as app.example.com')
			}
			if (d.list.some(e => e.host === host)) {
				return refuse(409, 'this domain is already set')
			}
			if (!d.list.length) {
				d.dashboard_public = !!state.domainsOutside
			}
			d.list.push({ host, app: body.app, port: body.port || '', cert: 'letsencrypt', state: 'pending', not_after: null, issuer: '', error: '', next_try: null })
		}
		return view()
	}
	if (path === '/v1/domains/access' && verb === 'PUT') {
		if (body?.dashboard_public === false && state.domainsOutside) {
			return refuse(409, 'you are connected from outside your network: closing the dashboard to the internet would cut you off. Connect from your network or through a VPN first')
		}
		d.dashboard_public = body?.dashboard_public === true
		return view()
	}
	const [, host = '', rest = ''] = path.match(/^\/v1\/domains\/([^/]+)(\/.*)?$/) || []
	const entry = d.list.find(e => e.host === decodeURIComponent(host))
	if (!entry) {
		return refuse(404, 'no such domain')
	}
	if (!rest && verb === 'DELETE') {
		d.list = d.list.filter(e => e !== entry)
	} else if (!rest && verb === 'PUT') {
		Object.assign(entry, { app: body?.app, port: body?.port || '' })
	} else if (rest === '/certificate' && verb === 'PUT') {
		Object.assign(entry, { cert: 'imported', state: 'valid', not_after: '2027-06-01T00:00:00Z', issuer: 'Home CA', error: '', next_try: null })
	} else if (rest === '/certificate' && verb === 'DELETE') {
		Object.assign(entry, { cert: 'letsencrypt', state: 'pending', not_after: null, issuer: '' })
	} else if (rest === '/retry' && verb === 'POST') {
		Object.assign(entry, { state: 'pending', error: '', next_try: null })
	}
	return view()
}

export function handleGrid({ method = 'GET', path = '', query = {}, body = null } = {}, state = newGridState()) {
	const verb = method.toUpperCase()
	if (path === '/v2/virt_management/images/upload') {
		return verb === 'PUT' ? upload(query, body, state) : null
	}
	const synced = handleSync({ method, path, query, body }, state.sync)
	if (synced) {
		return synced
	}
	if (path.startsWith('/v1/share')) {
		return share(verb, path, query, body, state)
	}
	// the plan of Update every app: two apps with a newer image; no run has been made since the service started
	if (verb === 'GET' && path === '/v2/app_management/compose/updates') {
		const plan = ['jellyfin', 'myspeed'].map(name => APPS.find(app => app.name === name)).map(app => ({ id: app.name, title: app.title.en_us, icon: '', kind: 'image', copy_room: true, copy_bytes: GIB, services: [{ name: app.name, from: app.image, to: app.image }] }))
		return { status: 200, body: { data: { apps: plan } } }
	}
	if (verb === 'GET' && path === '/v2/app_management/compose/updates/run') {
		return { status: 404, body: { message: 'no update run since the service started' } }
	}
	const composeStatus = verb === 'PUT' && path.match(COMPOSE_STATUS)
	if (composeStatus) {
		return setStatus(state, decodeURIComponent(composeStatus[1]), typeof body === 'string' ? body : body?.status)
	}
	const custom = path.match(CUSTOM)
	if (custom) {
		const key = decodeURIComponent(custom[1])
		if (verb === 'POST') {
			state.custom.set(key, body)
			return core(body)
		}
		// what was never put is an empty string, as the core answers
		return verb === 'GET' ? core(state.custom.has(key) ? state.custom.get(key) : '') : null
	}
	if (verb === 'POST' && path === '/v1/users/login') {
		return core({
			token: {
				access_token: 'mock-access',
				refresh_token: 'mock-refresh',
				expires_at: 2000000000,
			},
			user: {
				id: 1,
				username: 'casaos',
				nickname: 'casaos',
				role: 'admin',
				avatar: '',
				description: '',
			},
		})
	}
	if (verb === 'POST' && path === '/v1/users/refresh') {
		return core({
			access_token: 'mock-access',
			refresh_token: 'mock-refresh',
			expires_at: 2000000000,
		})
	}
	// the gateway refuses the plain port, as it does a taken one
	if (verb === 'PUT' && path === '/v1/gateway/httpsport') {
		return body?.port === '80' ? { status: 200, body: { success: 400, message: 'port 80 is the web UI port' } } : core(body?.port ?? '')
	}
	// the owner's own certificate for the HTTPS port (CasaOS#176): any pasted pair is taken, the gateway's checks are not
	if (path === '/v1/gateway/certificate') {
		if (verb === 'PUT') {
			state.certificate = { names: ['nas.example.com', '192.168.1.10'], issuer: 'Home CA', not_after: '2027-06-01T00:00:00Z', expired: false }
		}
		if (verb === 'DELETE') {
			state.certificate = null
			state.httpsRedirect = false
		}
		return core(state.certificate ?? null)
	}
	if (path === '/v1/gateway/httpsredirect') {
		if (verb === 'PUT') {
			state.httpsRedirect = body?.enabled === true
		}
		return core(state.httpsRedirect ?? false)
	}
	// the owner's domains (CasaOS#294); /__stub/domains?outside=1 answers as to a caller from outside the network
	if (path === '/__stub/domains') {
		state.domainsOutside = query.outside === '1'
		return core({ outside: state.domainsOutside })
	}
	if (path === '/v1/domains' || path.startsWith('/v1/domains/')) {
		return domains(verb, path, body, state)
	}
	const cleaned = cleanup(verb, path, body, state)
	if (cleaned) {
		return cleaned
	}
	// the footer's feeds (CasaOS#180): on, with two headlines; a PUT keeps what it is given
	if (path === '/v1/sys/feeds' && (verb === 'GET' || verb === 'PUT')) {
		state.feeds ??= {
			enabled: true,
			feeds: ['https://github.com/ReCasaOS/CasaOS-Install/releases.atom'],
			items: [
				{ title: 'v0.5.180: each app card says the version it runs', link: 'https://github.com/ReCasaOS/CasaOS-Install/releases/tag/v0.5.180', source: 'Release notes from CasaOS-Install' },
				{ title: 'v0.5.179', link: 'https://github.com/ReCasaOS/CasaOS-Install/releases/tag/v0.5.179', source: 'Release notes from CasaOS-Install' },
			],
		}
		if (verb === 'PUT') {
			state.feeds = { ...state.feeds, enabled: !!body?.enabled, feeds: body?.feeds || [] }
		}
		return core(state.feeds)
	}
	// the weather (CasaOS#188): on, in Vinhedo; a PUT keeps what it is given, a search finds Vinhedo
	if (path === '/v1/sys/weather' && (verb === 'GET' || verb === 'PUT')) {
		state.weather ??= {
			enabled: true,
			place: { name: 'Vinhedo', region: 'São Paulo', country: 'Brazil', latitude: -23.03, longitude: -46.97 },
			units: 'metric',
			forecast: {
				current: { temperature: 24.4, humidity: 61, wind: 11.5, code: 2, day: true },
				days: [
					{ date: '2026-11-25', code: 2, min: 15.2, max: 27.1, rain: 10 },
					{ date: '2026-11-26', code: 61, min: 14, max: 22, rain: 80 },
					{ date: '2026-11-27', code: 95, min: 16, max: 25, rain: 70 },
					{ date: '2026-11-28', code: 3, min: 15, max: 24, rain: 20 },
					{ date: '2026-11-29', code: 0, min: 14, max: 28, rain: 0 },
				],
				updated: new Date().toISOString(),
			},
		}
		if (verb === 'PUT') {
			state.weather = { ...state.weather, enabled: !!body?.enabled, place: body?.place ?? null, units: body?.units === 'imperial' ? 'imperial' : 'metric' }
		}
		return core(state.weather)
	}
	// the modules: virt installed and up to date, mcp offered. `refresh=1` finds a newer catalogue where virt has an update,
	// which later reads keep. shortcut: answered at once, as handleGrid cannot wait; the core takes up to 30 s, so the spinning button is not seen here
	// modules written outside ReCasaOS: a refusal as the core sends it (a 409 with the code in data.error_code), the plans, the install and the night switch
	const refusal = (code, data = {}) => ({ status: 409, body: { success: 409, message: code, data: { error_code: code, error: `refused: ${code}`, data } } })
	const moduleCall = path.match(/^\/v1\/sys\/modules\/([a-z][a-z0-9-]{0,31})\/(plan|install|auto-update)$/)
	if (moduleCall && verb === 'POST' && moduleCall[2] === 'plan') {
		const checks = ['catalogue', 'withdrawn', 'os', 'arch', 'recasaos', 'already_installed', 'foreign_unit', 'busy', 'dpkg_state', 'disk', 'apt'].map(code => ({ code, ok: true, detail: '' }))
		if (moduleCall[1] === 'backup-b2' && body?.mode !== 'update') {
			return core({
				name: 'backup-b2',
				tag: 'v1.0.0',
				tier: 'community',
				checks,
				refused: null,
				packages: { to_install: ['rclone'], to_upgrade: [], download_bytes: 2097152, extra_bytes: 8388608, known: true },
				archive: { url: 'https://github.com/ReCasaOS/modules/releases/download/m-backup-b2-v1.0.0/linux-amd64-casaos-backup-b2-v1.0.0.tar.gz', bytes: 4194304 },
				plan_id: `m1-${'ab'.repeat(16)}`,
			})
		}
		// no system package: a program and its service
		if (moduleCall[1] === 'wake-on-lan' && body?.mode !== 'update') {
			return core({
				name: 'wake-on-lan',
				tag: 'v0.1.0',
				tier: 'community',
				checks,
				refused: null,
				packages: { to_install: [], to_upgrade: [], download_bytes: 0, extra_bytes: 0, known: true },
				archive: { url: 'https://github.com/inkly/recasaos-wake-on-lan/releases/download/v0.1.0/linux-amd64-casaos-wake-on-lan-v0.1.0.tar.gz', bytes: 3145728 },
				plan_id: `m1-${'cd'.repeat(16)}`,
			})
		}
		// a check that could not be made: the plan is not refused, and says so before the details
		if (moduleCall[1] === 'tv-remote' && body?.mode !== 'update') {
			return core({
				name: 'tv-remote',
				tag: 'v0.2.0',
				tier: 'community',
				checks: checks.map(check => check.code === 'busy' ? { ...check, ok: false, detail: 'not_checked' } : check),
				refused: null,
				packages: { to_install: [], to_upgrade: [], download_bytes: 0, extra_bytes: 0, known: true },
				archive: { url: 'https://github.com/example-author/casaos-tv-remote/releases/download/v0.2.0/linux-amd64-casaos-tv-remote-v0.2.0.tar.gz', bytes: 1048576 },
				plan_id: `m1-${'ef'.repeat(16)}`,
			})
		}
		if (moduleCall[1] === 'dns-filter' && body?.mode === 'update') {
			const reason = 'It can stop the network of the box when its list is empty.'
			return core({
				name: 'dns-filter',
				mode: 'update',
				tag: 'v0.3.1',
				tier: 'community',
				checks: checks.map(check => check.code === 'withdrawn' ? { ...check, ok: false, detail: reason } : check),
				refused: 'withdrawn',
				packages: { to_install: [], to_upgrade: [], known: false },
				archive: { url: '', bytes: 0 },
				plan_id: '',
			})
		}
		return null
	}
	// the install never starts a job here: the first call says the plan changed (so that the new plan can be seen), the next ones say the machine is busy
	if (moduleCall && verb === 'POST' && moduleCall[2] === 'install' && ['backup-b2', 'wake-on-lan', 'tv-remote'].includes(moduleCall[1])) {
		if (!state.modulesPlanChanged) {
			state.modulesPlanChanged = true
			return refusal('plan_changed')
		}
		return refusal('busy', { reason: 'another module job is running' })
	}
	if (moduleCall && verb === 'PUT' && moduleCall[2] === 'auto-update') {
		state.modulesNight ||= { 'dns-filter': false, 'photo-sync': true }
		if (moduleCall[1] === 'dns-filter') {
			state.modulesNight['dns-filter'] = !!body?.enabled
			return core({ name: 'dns-filter', auto_update: state.modulesNight['dns-filter'] })
		}
		return refusal(moduleCall[1] === 'photo-sync' ? 'not_installed' : 'not_foreign')
	}
	// the cards that modules show on the home screens: the core lists them (installed modules that are running), each module answers its own route
	if (verb === 'GET' && path === '/v1/sys/modules/cards') {
		return core({
			modules: [
				{ name: 'wake-on-lan', title: 'Wake-on-LAN', route: '/v1/wake_on_lan', foreign: true, repository: 'inkly/recasaos-wake-on-lan' },
				{ name: 'photo-sync', title: 'Photo sync', route: '/v1/photo_sync', foreign: true, repository: 'example-author/casaos-photo-sync' },
				{ name: 'bad-card', title: 'Bad card', route: '/v1/bad_card', foreign: true, repository: 'example-author/casaos-bad-card' },
				{ name: 'tv-remote', title: 'TV remote', route: '/v1/tv_remote', foreign: true, repository: 'example-author/casaos-tv-remote' },
				{ name: 'router-admin', title: 'Router', route: '/v1/router_admin' },
			],
		})
	}
	const cardCall = path.match(/^\/v1\/(wake_on_lan|photo_sync|bad_card|tv_remote|router_admin)\/([a-z-]+)$/)
	if (cardCall && verb === 'GET' && cardCall[2] === 'card') {
		return cardCall[1] === 'tv_remote' ? { status: 401, body: moduleCard('tv_remote') } : { status: 200, body: moduleCard(cardCall[1]) }
	}
	if (cardCall && verb === 'POST') {
		// an action answers its message once, then a 500 once, and so on: both can be seen
		state.cardActions = (state.cardActions || 0) + 1
		return state.cardActions % 2 === 1
			? { status: 200, body: { message: 'Done: the request was sent.' } }
			: { status: 500, body: { message: 'The module could not do it. Try again.' } }
	}
	if (verb === 'GET' && path === '/v1/sys/modules') {
		state.modulesLooked ||= query.refresh === '1'
		const looked = state.modulesLooked
		const system = { supported: true, reasons: [] }
		const night = (state.modulesNight ||= { 'dns-filter': false, 'photo-sync': true })
		return core({
			catalogue: { ok: true, online: { ok: true, serial: looked ? 3 : 2, generated: looked ? '2026-11-25T06:00:00Z' : '2026-11-20T06:00:00Z' } },
			modules: [
				{ name: 'virt', title: 'Virtual machines', description: 'Create and run virtual machines with libvirt and QEMU.', tier: 'core', tag: looked ? 'v0.2.6' : 'v0.2.5', catalogue: true, installed: { version: 'v0.2.5' }, system, ...(looked && { update: { available: true, installed: 'v0.2.5', latest: 'v0.2.6' } }) },
				{ name: 'mcp', title: 'MCP', description: 'Lets an AI assistant read and act on this box, with tokens you give it.', tier: 'core', tag: 'v0.1.0', catalogue: true, installed: null, system },
				{ name: 'backup-b2', title: 'Backups to B2', description: 'Copies the backups of this box to a Backblaze B2 bucket.', tier: 'community', tag: 'v1.0.0', catalogue: true, installed: null, system, repository: 'example-author/casaos-backup-b2', foreign: true },
				{ name: 'wake-on-lan', title: 'Wake-on-LAN', description: 'Wakes up the machines of the house from this box.', tier: 'community', tag: 'v0.1.0', catalogue: true, installed: null, system, repository: 'inkly/recasaos-wake-on-lan', foreign: true },
				{ name: 'tv-remote', title: 'TV remote', description: 'Controls the television from the dashboard.', tier: 'community', tag: 'v0.2.0', catalogue: true, installed: null, system, repository: 'example-author/casaos-tv-remote', foreign: true },
				{ name: 'dns-filter', title: 'DNS filter', description: 'Blocks the names of known trackers for every device on the network.', tier: 'community', tag: 'v0.3.1', catalogue: true, installed: { version: 'v0.3.0' }, system, repository: 'example-author/casaos-dns-filter', foreign: true, auto_update: night['dns-filter'], withdrawn: { tag: 'v0.3.0', reason: 'It can stop the network of the box when its list is empty.' }, update: { available: false, installed: 'v0.3.0', latest: 'v0.3.1' } },
				{ name: 'photo-sync', title: 'Photo sync', description: 'Keeps the photos of the phones of the house in a folder of this box.', tier: 'community', tag: 'v1.2.0', catalogue: true, installed: { version: 'v1.2.0' }, system, repository: 'example-author/casaos-photo-sync', foreign: true, auto_update: night['photo-sync'] },
			],
		})
	}
	if (verb === 'GET' && path === '/v1/sys/weather/places') {
		return core([{ name: 'Vinhedo', region: 'São Paulo', country: 'Brazil', latitude: -23.03, longitude: -46.97 }])
	}
	// the API widgets of the dashboard (widgets.js)
	if (path.startsWith('/v1/sys/widgets')) {
		return handleWidgets(verb, path, body, state.widgets)
	}
	if (path.startsWith('/v2/mcp/')) {
		return mcp(verb, path, body, state)
	}
	// the global variables of app management: kept for the life of the stub
	// the addresses the box watches (core): one that answers, one slow, one down; a new one answers at the next read
	if (path === MONITORS || path.startsWith(`${MONITORS}/`)) {
		const at = minutes => new Date(Date.now() - minutes * 60 * 1000).toISOString()
		const list = (state.monitors ||= [
			{ id: 'immich01', name: 'Immich', url: 'http://192.168.1.20:2283', insecure_tls: false, status: 'up', code: 200, ms: 84, since: at(600), checked: at(0) },
			{ id: 'site0001', name: 'Site vitrine', url: 'https://example.org', insecure_tls: false, status: 'up', code: 200, ms: 312, since: at(4000), checked: at(0) },
			{ id: 'vault001', name: 'Vaultwarden', url: 'https://192.168.1.20:8443', insecure_tls: true, status: 'down', error: 'no answer in time', since: at(14), checked: at(0) },
		])
		const id = path.slice(MONITORS.length + 1)
		const index = list.findIndex(monitor => monitor.id === id)
		if (verb === 'GET' && !id) {
			for (const monitor of list) {
				if (monitor.status === 'pending')
					Object.assign(monitor, { status: 'up', code: 200, ms: 42, since: at(0), checked: at(0) })
			}
			return core({ monitors: list })
		}
		const refused = !/^https?:\/\/\S+$/.test(body?.url || '') || !String(body?.name || '').trim()
		if ((verb === 'POST' && !id) || (verb === 'PUT' && index >= 0)) {
			if (refused)
				return { status: 400, body: { success: 400, message: 'the address starts with http:// or https://' } }
			const monitor = { id: id || `m${String(list.length).padStart(7, '0')}`, name: body.name.trim(), url: body.url, insecure_tls: body.insecure_tls === true, status: 'pending' }
			if (id)
				list[index] = monitor
			else
				list.push(monitor)
			return core(monitor)
		}
		if (verb === 'DELETE' && index >= 0) {
			list.splice(index, 1)
			return core(null)
		}
		return { status: 404, body: { success: 404, message: 'no such address' } }
	}
	// the private registries the box has a login for (app management): a password of "wrong" is refused, as a registry would
	if (path === REGISTRIES) {
		const list = (state.registries ||= [{ server: 'ghcr.io', username: 'octocat' }, { server: 'https://index.docker.io/v1/', username: 'acme' }])
		if (verb === 'GET')
			return { status: 200, body: { message: 'OK', data: list } }
		if (verb === 'PUT') {
			if (!body?.username || !body?.password || body.password === 'wrong')
				return { status: 400, body: { message: 'the registry refused the login: unauthorized: incorrect username or password' } }
			const server = String(body.server || '').trim() || 'https://index.docker.io/v1/'
			const login = { server, username: body.username }
			state.registries = [...list.filter(registry => registry.server !== server), login].sort((a, b) => a.server.localeCompare(b.server))
			return { status: 200, body: { message: 'OK', data: login } }
		}
		if (verb === 'DELETE') {
			const server = query.server
			if (!list.some(registry => registry.server === server))
				return { status: 404, body: { message: 'no login for this registry' } }
			state.registries = list.filter(registry => registry.server !== server)
			return { status: 200, body: { message: 'OK' } }
		}
		return null
	}
	if (path === GLOBALS || path.startsWith(`${GLOBALS}/`)) {
		const globals = (state.globals ||= { OPENAI_API_KEY: 'sk-demo-0000', TZ: 'Europe/Paris' })
		const key = decodeURIComponent(path.slice(GLOBALS.length + 1))
		if (verb === 'GET' && !key)
			return { status: 200, body: { data: Object.entries(globals).map(([k, value]) => ({ key: k, value, description: k })) } }
		if (verb === 'PUT' && key) {
			globals[key] = String(body?.value ?? '')
			return { status: 200, body: { data: { key, value: globals[key], description: key } } }
		}
		if (verb === 'DELETE' && key) {
			delete globals[key]
			return { status: 200, body: {} }
		}
		return null
	}
	if (verb === 'POST' && path === '/v2/vuln_scan/scan') {
		return { status: 202, body: { message: 'scan started' } }
	}
	if (verb !== 'GET') {
		return null
	}
	if (path === '/v2/vuln_scan/apps') {
		return { status: 200, body: { data: VULN_APPS } }
	}
	if (path === '/v2/vuln_scan/status') {
		return { status: 200, body: { data: VULN_STATUS } }
	}
	const scanned = path.match(ONE_VULN_APP)
	if (scanned) {
		const images = VULN_DETAIL[decodeURIComponent(scanned[1])]
		return images ? { status: 200, body: { data: { app: decodeURIComponent(scanned[1]), images } } } : { status: 404, body: { message: 'no app of that name on this box' } }
	}
	if (path === '/v1/fleet/journal') {
		return core(journalPage(query))
	}
	if (CORE_GETS[path]) {
		return CORE_GETS[path]()
	}
	switch (path) {
		case '/v2/virt_management/host':
			return { status: 200, body: { data: HOST } }
		case '/v2/virt_management/vms':
			return { status: 200, body: { data: VMS } }
		case '/v2/virt_management/images':
			return { status: 200, body: { data: state.images } }
		case '/v2/virt_management/images/downloads':
			return { status: 200, body: { data: [] } }
		case '/v2/app_management/web/appgrid':
			return { status: 200, body: { data: APPS.map(app => state.status.has(app.name) ? { ...app, status: state.status.get(app.name) } : app) } }
	}
	const one = path.match(ONE_VM)
	if (one) {
		const vm = VMS.find(candidate => candidate.id === decodeURIComponent(one[1]))
		return vm ? { status: 200, body: { data: vm } } : { status: 404, body: { message: 'vm not found' } }
	}
	return null
}
