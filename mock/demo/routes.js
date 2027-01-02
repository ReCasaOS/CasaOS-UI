// The public demo's own routes (CasaOS#362): what the stats stub does not answer and the demo's screens call.
// handleDemo runs before the stub's handlers (backend.js), so a route here wins. Shapes follow what the
// consumers read; each block names the screen that asks.
import { APPS } from '../stats-stub/grid.js'

const core = data => ({ status: 200, body: { success: 200, message: 'ok', data } })
const bare = body => ({ status: 200, body })
const text = body => ({ status: 200, type: 'text/plain', body })

const APP = new Map(APPS.map(app => [app.name, app]))
const at = i => new Date(Date.UTC(2026, 11, 11, 12, 0, 0) + i * 1000).toISOString()
const LOG_LINES = Array.from({ length: 50 }, (_, i) => ({
	at: at(i),
	app: 'jellyfin',
	service: 'jellyfin',
	container: 'jellyfin-1',
	stream: i % 7 === 0 ? 'e' : 'o',
	text: `${i} GET /web/index.html 200 12ms`,
}))

// a compose file as the box keeps it, for an app of the grid
function composeOf({ name, title, port, image }) {
	return `name: ${name}
services:
  ${name}:
    image: ${image}
    container_name: ${name}
    restart: unless-stopped
    ports:
      - target: ${port}
        published: "${port}"
        protocol: tcp
    volumes:
      - type: bind
        source: /DATA/AppData/${name}/config
        target: /config
    environment:
      - TZ=\${TZ}
      - PUID=1000
    deploy:
      resources:
        limits:
          memory: 2048M
    network_mode: bridge
    x-casaos:
      ports:
        - container: "${port}"
          description:
            en_us: WebUI
x-casaos:
  main: ${name}
  index: /
  port_map: "${port}"
  title:
    en_us: ${title.en_us}
`
}

function containersOf({ name, image, health }, status) {
	const running = status !== 'exited'
	return {
		main: name,
		containers: {
			[name]: [{
				ID: `${name}-1`,
				Name: name,
				Image: image,
				State: running ? 'running' : 'exited',
				Status: running ? `Up 3 hours${health ? ` (${health})` : ''}` : 'Exited (0) 1 minute ago',
				Health: running ? (health || '') : '',
				Labels: { 'com.docker.compose.container-number': '1' },
				Publishers: [],
			}],
		},
	}
}

// the App Store: six apps of the catalogue, none installable here (doors.js refuses the install)
const STORE = [
	['jellyfin', 'Jellyfin', 'Media', 'The free software media system'],
	['nextcloud', 'Nextcloud', 'Cloud', 'Files, calendars and contacts on your own box'],
	['immich', 'Immich', 'Media', 'Photo and video backup from your phone'],
	['adguard-home', 'AdGuard Home', 'Network', 'Blocks ads and trackers for the whole house'],
	['syncthing', 'Syncthing', 'Cloud', 'Keeps folders in step between your devices'],
	['vaultwarden', 'Vaultwarden', 'Utilities', 'A password manager you host yourself'],
]
function storeInfo([id, title, category, tagline]) {
	return {
		title: { en_us: title },
		tagline: { en_us: tagline },
		description: { en_us: `${tagline}. This is the public demo: the app is not installed from here.` },
		category,
		icon: '',
		thumbnail: '',
		screenshot_link: [],
		author: 'ReCasaOS',
		developer: title,
		architectures: ['amd64', 'arm64'],
		main: id,
		port_map: '8080',
		index: '/',
		scheme: 'http',
	}
}
const STORE_LIST = Object.fromEntries(STORE.map(app => [app[0], storeInfo(app)]))
const CATEGORIES = ['Media', 'Cloud', 'Network', 'Utilities']

export function newDemoRoutes() {
	return {
		// the settings the demo keeps when a dialog saves them
		settings: new Map(Object.entries({
			'/v1/sys/autoupdate': { enabled: false, window: { start: '03:00', end: '05:00' }, state: 'up_to_date', next: null, last: null },
			'/v1/sys/alerts': {
				channels: [{ id: 'a', name: 'Phone', service: 'ntfy', host: 'ntfy.example.net' }],
				categories: { 'backups': true, 'disks': true, 'updates': true, 'apps': true, 'resources': true, 'fleet': true, 'app-updates': true, 'cleanup': true, 'vulnerabilities': true, 'monitors': true },
				disk_threshold: 90,
				disk_temp_hdd: 50,
				disk_temp_ssd: 70,
				dashboard_url: '',
				last_failure: null,
			},
			'/v2/app_management/logs/settings': { retention_days: 7, max_size_mb: 2048, include_others: false, used_mb: 20, oldest_at: at(0), path: '/DATA/AppData/casaos/logs' },
			'/v2/app_management/auto-heal': { enabled: false },
			'/v2/app_management/backup/exclusions': { paths: ['/DATA/Media'] },
			'/v2/app_management/backup/stop-with': { links: { nextcloud: ['immich'] } },
		})),
		// compose files and .env files saved from the container settings
		compose: new Map(),
		env: new Map(),
	}
}

const GETS = {
	'/v1/sys/os': () => core({ id: 'debian', version_id: '12', codename: 'bookworm', pretty_name: 'Debian GNU/Linux 12 (bookworm)', arch: 'amd64', known: true, support: { state: 'supported', ends: '2028-06-30', precision: 'day', source: 'table' }, next: null }),
	// the module cards of the home: the stub's hostile test cards (one refused, one answering 401) left out
	'/v1/sys/modules/cards': () => core({
		modules: [
			{ name: 'wake-on-lan', title: 'Wake-on-LAN', route: '/v1/wake_on_lan', foreign: true, repository: 'example/recasaos-wake-on-lan' },
			{ name: 'photo-sync', title: 'Photo sync', route: '/v1/photo_sync', foreign: true, repository: 'example/casaos-photo-sync' },
			{ name: 'router-admin', title: 'Router', route: '/v1/router_admin' },
		],
	}),
	'/v2/app_management/engines': () => core([
		{ kind: 'docker', running: true, default: true, version: '29.1.3', api_version: '1.52', lacks: [] },
	]),
	'/v1/sys/podman/status': () => core({ supported: true, added: false, state: 'idle', error_code: '', log: '' }),
	'/v2/app_management/host/devices': () => core([
		{ path: '/dev/dri/renderD128', kind: 'render', group: 'render', gid: 105 },
		{ path: '/dev/ttyUSB0', kind: 'serial', group: 'dialout', gid: 20 },
	]),
	// the system log of the Terminal & Logs page, as text
	'/v1/sys/logs': () => core(LOG_LINES.slice(0, 20).map(line => `${line.at} casaos[812]: ${line.text}`).join('\n')),
	'/v1/sys/power-tuning': () => core({
		items: [
			{ id: 'sys:nmi_watchdog', kind: 'system', name: 'NMI watchdog off', saving: false, chosen: false, status: 'active' },
			{ id: 'pci:0000:00:14.0', kind: 'usb-controller', name: 'USB controller 0000:00:14.0 (8086:a36d)', saving: true, chosen: true, status: 'suspended' },
		],
		cpu: { preference: 'balance_performance', available: ['performance', 'balance_performance', 'balance_power', 'power'], chosen: true },
		package_watts: 0.5234,
	}),
	'/v1/sys/packages': () => core({ supported: true, manager: 'apt', reason: '', updates: [{ name: 'libc6', current_version: '2.36-9', candidate_version: '2.36-9+deb12u10' }], count: 1 }),
	'/v1/sys/packages/update/status': () => core({ supported: true, manager: 'apt', state: 'idle', log: '', error: '', reboot_required: false }),
	'/v1/sys/docker/update/status': () => core({ supported: true, state: 'idle' }),
	'/v2/users/events': () => bare([]),
	'/v2/app_management/operations': () => bare({ operations: [], os_upgrade_open: false }),
	'/v2/app_management/gpu': () => core({ cards: [], usable: false, services: {}, apps: [] }),
	'/v2/app_management/backup/runs': () => core([
		{ app: 'nextcloud', destination: 'S3', started_at: '2026-12-10T03:00:00Z', stamp: '2026-12-10T03-00-00Z', copied: '120 MB', containers_stopped: true },
		{ app: 'casaos-system', destination: 'S3', started_at: '2026-12-10T03:05:00Z', stamp: '2026-12-10T03-05-00Z', copied: '4 MB', containers_stopped: true },
	]),
	'/v2/app_management/backup/schedules': () => core([
		{ app: 'nextcloud', destination: 'S3', every: 'daily', at: '03:00', keep: 7, hold_still: true, enabled: true },
		{ app: 'casaos-system', destination: 'S3', every: 'daily', at: '03:05', keep: 7, hold_still: true, enabled: true },
	]),
	'/v2/app_management/logs/apps': () => core([{ app: 'jellyfin', title: { en_us: 'Jellyfin' }, uninstalled: false, services: [{ service: 'jellyfin', container: 'jellyfin-1', running: true }] }]),
	'/v1/disks': () => core({ disks: [{ name: 'nvme0n1', path: '/dev/nvme0n1', model: 'Samsung SSD 970', size: 500000000000, disk_type: 'NVMe', smart_status: 'passed', health: 'true', temperature: 34, serial: 'DEMO0001', need_format: false, children_number: 1, supported: true, children: [{ mount_point: '/' }] }], avail: [] }),
	'/v1/disks/raid': () => core([]),
	'/v1/disks/zfs': () => core({ available: false, pools: [] }),
	'/v1/disks/snapraid': () => core({ configured: false }),
	'/v1/disks/unreadable': () => core([]),
	'/v1/disks/usb': () => core([]),
	'/v1/disks/size': () => core({ path: '/DATA', free: 400000000000, used: 100000000000 }),
	'/v1/users/avatar': () => ({ status: 200, type: 'image/svg+xml', asset: '/default-avatar.svg' }),
	// the login screen's own wallpaper and the account's picture, which the box keeps as files
	'/v1/users/image': query => (/avatar/.test(query.path ?? '') ? { status: 200, type: 'image/svg+xml', asset: '/default-avatar.svg' } : { status: 200, type: 'image/jpeg', picture: 'wallpaper01.jpg' }),
	'/v1/container/usage': () => core(['Jellyfin', 'Immich', 'Nextcloud'].map((title, i) => ({ title, icon: '', data: { cpu_stats: { cpu_usage: { total_usage: 90 - i * 30 }, system_cpu_usage: 999 }, memory_stats: { usage: (3 - i) * 400e6, stats: {} } }, previous: { cpu_stats: { cpu_usage: { total_usage: 0 }, system_cpu_usage: 0 } } }))),
	'/v1/container/networks': () => core([{ id: 'n1', name: 'bridge', driver: 'bridge' }, { id: 'n2', name: 'host', driver: 'host' }, { id: 'n3', name: 'none', driver: 'null' }]),
	'/v1/container/docker-location': () => core({ location: '', phase: '', old_copy: [] }),
	'/v1/container/docker-location/check': () => core({ ok: true, used_bytes: 8589934592, containers: APPS.length, fs_type: 'ext4', free_bytes: 400000000000, need_bytes: 8589934592 }),
	'/v1/file/roots': () => core({ roots: ['/DATA'] }),
	// root's own owner (the default), and the accounts the Files owner dialog offers
	'/v1/file/owner': () => core(null),
	'/v1/file/owner/users': () => core([{ name: 'demo', uid: 1000, gid: 1000 }]),
	'/v1/file/trash': () => core({ items: [], size: 0, retention_days: 30 }),
	'/v1/driver': () => core([{ name: 'Google Drive', icon: '' }, { name: 'Dropbox', icon: '' }, { name: 'OneDrive', icon: '' }]),
	'/v1/cloud': () => core([]),
	'/v1/samba/connections': () => core([]),
	'/v1/batch/archive': () => core({ extract: ['zip', 'tar.gz'], compress: ['zip'] }),
	'/v2/local_storage/merge': () => core([]),
	'/v2/app_management/visibility-orphans': () => core([]),
	'/v2/app_management/info': () => bare({ features: ['labels'] }),
	'/v2/app_management/appstore': () => core([{ id: 1, url: 'https://github.com/ReCasaOS/_appstore/archive/refs/heads/main.zip' }]),
	'/v2/app_management/categories': () => core([
		{ id: 0, name: 'All', count: STORE.length, font: 'apps' },
		...CATEGORIES.map((name, i) => ({ id: i + 1, name, count: STORE.filter(app => app[2] === name).length, font: 'apps' })),
	]),
	'/v2/app_management/apps': query => core({ list: query.recommend === 'true' ? {} : STORE_LIST, installed: APPS.map(app => app.name), recommend: [] }),
	'/v2/app_management/compose': () => core(Object.fromEntries(APPS.map(app => [app.name, { store_info: { title: app.title } }]))),
	'/v2/app_management/logs': query => core(query.before || query.since ? { lines: [], events: [], next: '' } : { lines: LOG_LINES, events: [], next: '1:1:_' }),
}

const SETTINGS_WRITE = ['PUT', 'POST']
const COMPOSE = /^\/v2\/app_management\/compose\/([^/]+)(\/.*)?$/
const STORE_APP = /^\/v2\/app_management\/apps\/([^/]+)(?:\/(compose|stable\/[^/]+))?$/
const PER_APP = /^\/v2\/app_management\/(git|visibility|dashboard-hidden)\/[^/]+$/
const RESTIC = /^\/v2\/app_management\/backup\/destinations\/[^/]+\/restic$/
const MODULE_STATUS = /^\/v1\/sys\/modules\/[a-z][a-z0-9-]{0,31}\/status$/

function composeApp({ verb, rest, app, accept, body, dryRun }, demo, grid) {
	const name = app.name
	// start, stop, restart: every app obeys (the stub's Immich refuses, for its tests). A restarting app still reads
	// running on a box, and the card reads the grid once, right after the call: its end comes on the fake bus.
	if (rest === '/status' && verb === 'PUT') {
		const action = typeof body === 'string' ? body : body?.status
		if (!['start', 'stop', 'restart'].includes(action)) {
			return { status: 400, body: { message: 'invalid compose app status' } }
		}
		grid.status.set(name, action === 'stop' ? 'exited' : 'running')
		return core('compose app status is being changed asynchronously')
	}
	if (!rest) {
		if (verb === 'PUT') {
			if (typeof body !== 'string') {
				return { status: 400, body: { message: 'the compose file is sent as YAML' } }
			}
			// the container settings save: kept, nothing is redeployed; a check (dry_run) keeps nothing
			if (!dryRun) {
				demo.compose.set(name, body)
			}
			return core('compose app is being updated asynchronously')
		}
		if (verb !== 'GET') {
			return null
		}
		if (/yaml/.test(accept)) {
			return text(demo.compose.get(name) ?? composeOf(app))
		}
		return core({
			store_info: { title: app.title, scheme: app.scheme, hostname: '', port_map: app.port, index: app.index },
			compose: { name, services: { [name]: { image: app.image } } },
			status: grid.status.get(name) ?? app.status,
		})
	}
	if (rest === '/env') {
		if (verb === 'PUT') {
			if (!dryRun) {
				demo.env.set(name, typeof body === 'string' ? body : '')
			}
			return core('ok')
		}
		return verb === 'GET' ? text(demo.env.get(name) ?? 'TZ=UTC\n') : null
	}
	if (verb !== 'GET') {
		return null
	}
	const status = grid.status.get(name) ?? app.status
	if (rest === '/containers') {
		return core(containersOf(app, status))
	}
	if (rest === '/containers/stats') {
		return core(status === 'exited' ? [] : [{ container_id: `${name}-1`, service: name, cpu_percent: 2.4, memory_used: 268435456, memory_limit: 2147483648 }])
	}
	if (/^\/containers\/[^/]+\/health$/.test(rest)) {
		return core({ command: `curl -f http://localhost:${app.port}/ || exit 1`, interval: 30, timeout: 5, retries: 3, start_period: 0, checks: [] })
	}
	if (rest === '/logs') {
		return core(LOG_LINES.slice(0, 20).map(line => `${name}  | ${line.text}`).join('\n'))
	}
	if (rest === '/healthcheck') {
		return core('ok')
	}
	return null
}

/**
 * @param {{ method?: string, path?: string, query?: object, body?: any, accept?: string }} request
 * @param {ReturnType<typeof newDemoRoutes>} demo
 * @param {{ status: Map<string, string> }} grid the stub's grid state: where start, stop and restart left each app
 */
// a settings write as the box takes it: the update window comes as window_start / window_end, and is read nested
function merged(path, before, change) {
	if (path !== '/v1/sys/autoupdate') {
		return { ...before, ...change }
	}
	const { window_start: start, window_end: end, resume: _resume, ...rest } = change
	return { ...before, ...rest, window: { start: start ?? before.window.start, end: end ?? before.window.end } }
}

export function handleDemo({ method = 'GET', path = '', query = {}, body = null, accept = '' }, demo, grid) {
	const verb = method.toUpperCase()
	if (demo.settings.has(path)) {
		if (SETTINGS_WRITE.includes(verb) && body && typeof body === 'object') {
			demo.settings.set(path, merged(path, demo.settings.get(path), body))
		} else if (verb !== 'GET') {
			return null
		}
		return core(demo.settings.get(path))
	}
	// the message bus the box's own services post to: nothing listens in the demo
	if (verb === 'POST' && path.startsWith('/v2/message_bus/event/')) {
		return core('ok')
	}
	const compose = path.match(COMPOSE)
	if (compose && APP.has(decodeURIComponent(compose[1])) && (compose[2] !== '/status' || verb === 'PUT')) {
		return composeApp({ verb, rest: compose[2], app: APP.get(decodeURIComponent(compose[1])), accept, body, dryRun: String(query.dry_run) === 'true' }, demo, grid)
	}
	// the Files owner save: the demo keeps nothing
	if (verb === 'PUT' && path === '/v1/file/owner') {
		return core('ok')
	}
	if (verb !== 'GET') {
		return null
	}
	if (GETS[path]) {
		return GETS[path](query)
	}
	const storeApp = path.match(STORE_APP)
	if (storeApp) {
		const id = decodeURIComponent(storeApp[1])
		const info = STORE_LIST[id] ?? (APP.has(id) ? storeInfo([id, APP.get(id).title.en_us, 'Media', APP.get(id).title.en_us]) : null)
		if (!info) {
			return null
		}
		if (storeApp[2] === 'compose') {
			return core({ store_info: info, compose: { name: id, services: { [id]: { image: `example/${id}:latest` } } } })
		}
		if (storeApp[2]) {
			return core({ tag: 'latest' })
		}
		return core(info)
	}
	const perApp = path.match(PER_APP)
	if (perApp) {
		// no app of the demo comes from a Git repository: the panel takes an empty answer as "not a git app"
		return perApp[1] === 'git' ? core(null) : perApp[1] === 'visibility' ? core({ hidden_for: [] }) : core({ hidden: false })
	}
	if (RESTIC.test(path)) {
		return core({ available: true, enabled: false, kept: false })
	}
	if (MODULE_STATUS.test(path)) {
		return core({ job: null, status: { installed: true } })
	}
	return null
}
