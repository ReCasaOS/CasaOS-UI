import { describe, expect, it } from 'vitest'
import { answer, newDemoState, PUBLIC } from './backend.js'
import { closedDoor, DOORS } from './doors.js'

// The owner's list (CasaOS#362): what the public demo answers, screen by screen. A route that leaves this list
// or answers an error fails here before it blanks a screen.
export const ANSWERED = [
	// the dashboards
	'/v1/sys/utilization',
	'/v1/sys/os',
	'/v1/sys/autoupdate',
	'/v1/sys/alerts',
	'/v1/sys/modules',
	'/v1/sys/widgets',
	'/v1/sys/weather',
	'/v1/users/current',
	'/v1/users/avatar',
	'/v2/users/events',
	'/v2/app_management/web/appgrid',
	'/v2/app_management/operations',
	'/v2/app_management/gpu',
	'/v2/app_management/auto-heal',
	'/v1/disks',
	'/v1/disks/raid',
	'/v1/disks/zfs',
	'/v1/disks/snapraid',
	'/v1/disks/unreadable',
	'/v1/storage',
	// Files
	'/v1/file/roots',
	'/v1/file/owner',
	'/v1/file/owner/users',
	'/v1/file/trash',
	'/v1/folder?path=/DATA',
	'/v1/disks/size?path=/DATA',
	'/v1/driver',
	'/v1/cloud',
	'/v1/samba/connections',
	'/v1/disks/usb',
	'/v1/batch/archive',
	'/v2/local_storage/merge',
	// Settings
	'/v1/sys/power-tuning',
	'/v1/sys/packages',
	'/v1/sys/packages/update/status',
	'/v1/sys/docker/update/status',
	'/v1/container/docker-location',
	'/v1/container/docker-location/check?default=true',
	'/v1/users',
	'/v2/app_management/visibility-orphans',
	'/v2/app_management/logs/settings',
	'/v2/app_management/compose',
	'/v1/sys/modules/vuln-scan/status',
	// the App Store
	'/v2/app_management/apps',
	'/v2/app_management/apps?recommend=true',
	'/v2/app_management/categories',
	'/v2/app_management/appstore',
	'/v2/app_management/apps/syncthing',
	'/v2/app_management/apps/syncthing/compose',
	// Logs and Backups
	'/v2/app_management/logs/apps',
	'/v2/app_management/logs',
	'/v2/app_management/backup/runs',
	'/v2/app_management/backup/schedules',
	'/v2/app_management/backup/exclusions',
	'/v2/app_management/backup/stop-with',
	'/v2/app_management/backup/destinations',
	'/v2/app_management/backup/destinations/S3/restic',
	// VMs and Statistics
	'/v2/virt_management/vms',
	'/v1/sys/stats',
	'/v1/sys/stats/host?range=1h',
	'/v2/app_management/stats',
	// the Terminal & Logs page, by its address only
	'/v1/sys/logs',
]

// the container settings of every app on the grid
const APPS = ['jellyfin', 'nextcloud', 'immich', 'plex', 'myspeed']
function PER_APP(app) {
	return [
		`/v2/app_management/compose/${app}`,
		`/v2/app_management/compose/${app}/env`,
		`/v2/app_management/compose/${app}/containers`,
		`/v2/app_management/compose/${app}/containers/stats`,
		`/v2/app_management/git/${app}`,
		`/v2/app_management/visibility/${app}`,
		`/v2/app_management/dashboard-hidden/${app}`,
		`/v2/app_management/compose/${app}/logs`,
		`/v2/app_management/apps/${app}/stable/${app}`,
		'/v2/app_management/info',
		'/v1/container/networks',
	]
}

// [method, path, body]: one call per door of doors.js
const REFUSED = [
	['GET', '/v1/sys/wsssh'],
	['GET', '/v1/container/abc/terminal'],
	['POST', '/v2/casaos/file/upload'],
	['POST', '/v2/app_management/container/jellyfin/files/upload'],
	['PUT', '/v2/virt_management/images/upload'],
	['GET', '/v1/file/ws'],
	['GET', '/v2/virt_management/vms/abc/console'],
	['POST', '/v1/sys/update'],
	['POST', '/v1/sys/os/upgrade/start'],
	['POST', '/v1/sys/packages/update'],
	['PUT', '/v1/sys/state/off'],
	['GET', '/v2/app_management/logs/stream'],
	['POST', '/v2/app_management/compose', 'name: x\n'],
	['DELETE', '/v2/app_management/compose/jellyfin'],
	['PATCH', '/v2/app_management/compose/jellyfin'],
	['POST', '/v2/app_management/compose/jellyfin/rebuild'],
	['POST', '/v2/app_management/git'],
]

function call(state, method, target, body = null, accept = '') {
	const url = new URL(target, 'http://demo')
	return answer({ method, path: url.pathname, query: Object.fromEntries(url.searchParams), body, accept }, state)
}

describe('the public demo backend', () => {
	it.each([...ANSWERED, ...APPS.flatMap(PER_APP)])('answers GET %s', (target) => {
		const out = call(newDemoState(), 'GET', target)
		expect(out.unknown).toBeFalsy()
		expect(out.status).toBe(200)
	})

	it('gives the compose file as text when the page asks for YAML', () => {
		const out = call(newDemoState(), 'GET', '/v2/app_management/compose/plex', null, 'application/yaml')
		expect(out.type).toBe('text/plain')
		expect(out.body).toMatch(/image: plexinc\/pms-docker:1\.40\.2/)
	})

	it('keeps a container settings save, and the next read gives it back', () => {
		const state = newDemoState()
		expect(call(state, 'PUT', '/v2/app_management/compose/myspeed', 'name: myspeed\n').status).toBe(200)
		expect(call(state, 'GET', '/v2/app_management/compose/myspeed', null, 'application/yaml').body).toBe('name: myspeed\n')
	})

	it('keeps a settings dialog save', () => {
		const state = newDemoState()
		call(state, 'PUT', '/v1/sys/autoupdate', { enabled: true })
		expect(call(state, 'GET', '/v1/sys/autoupdate').body.data.enabled).toBe(true)
	})

	it('lets every app stop, Immich too', () => {
		const state = newDemoState()
		expect(call(state, 'PUT', '/v2/app_management/compose/immich/status', 'stop').status).toBe(200)
		expect(call(state, 'GET', '/v2/app_management/compose/immich/containers').body.data.containers.immich[0].State).toBe('exited')
	})

	it('keeps a box the browser can store: every accepted write leaves the state cloneable', () => {
		const state = newDemoState()
		call(state, 'PUT', '/v2/app_management/compose/myspeed', 'name: myspeed\n')
		call(state, 'PUT', '/v2/app_management/compose/myspeed/env', 'TZ=UTC\n')
		call(state, 'PUT', '/v1/sys/alerts', { disk_threshold: 80 })
		call(state, 'PUT', '/v2/app_management/compose/plex/status', 'stop')
		call(state, 'POST', '/v1/users/current/custom/system', { dashboard_style: 'classic' })
		expect(() => structuredClone(state)).not.toThrow()
	})

	it('sends the -end event of a start, stop or restart', () => {
		const out = call(newDemoState(), 'PUT', '/v2/app_management/compose/jellyfin/status', 'stop')
		expect(out.status).toBe(200)
		expect(out.events).toEqual([{ name: 'app:stop-end', properties: { 'app:name': 'jellyfin' }, delay: 300 }])
	})

	it('shows a stopped app stopped in its container settings', () => {
		const state = newDemoState()
		call(state, 'PUT', '/v2/app_management/compose/myspeed/status', 'stop')
		expect(call(state, 'GET', '/v2/app_management/compose/myspeed/containers').body.data.containers.myspeed[0].State).toBe('exited')
	})

	it.each(REFUSED)('refuses %s %s', (method, path, body) => {
		const out = call(newDemoState(), method, path, body)
		expect(closedDoor(method, path)).toBeTruthy()
		expect(out.status).toBe(403)
		expect(out.body.message).toBe('not_in_demo')
	})

	it('has one refused call per door', () => {
		expect(DOORS.map(([, method, pattern]) => REFUSED.some(([m, p]) => (!method || method === m) && pattern.test(p)))).not.toContain(false)
	})

	it('answers an unknown GET 404 and refuses an unknown write, both marked unknown', () => {
		const state = newDemoState()
		expect(call(state, 'GET', '/v9/nothing')).toMatchObject({ status: 404, unknown: true })
		expect(call(state, 'POST', '/v1/nothing')).toMatchObject({ status: 403, unknown: true, body: { message: 'not_in_demo' } })
	})

	it('keeps nothing from a check of the compose file or the .env (dry_run)', () => {
		const state = newDemoState()
		const app = '/v2/app_management/compose/jellyfin'
		const before = call(state, 'GET', app, null, 'application/yaml').body
		call(state, 'PUT', `${app}?dry_run=true`, 'name: draft\n')
		call(state, 'PUT', `${app}/env?dry_run=true`, 'DRAFT=1\n')
		expect(call(state, 'GET', app, null, 'application/yaml').body).toBe(before)
		expect(call(state, 'GET', `${app}/env`).body).toBe('TZ=UTC\n')
		call(state, 'PUT', app, 'name: kept\n')
		expect(call(state, 'GET', app, null, 'application/yaml').body).toBe('name: kept\n')
	})

	it('refuses a compose file it cannot keep instead of answering a save', () => {
		expect(call(newDemoState(), 'PUT', '/v2/app_management/compose/jellyfin', { name: 'jellyfin' }).status).toBe(400)
	})

	it('moves the update window as the box does', () => {
		const state = newDemoState()
		const view = call(state, 'PUT', '/v1/sys/autoupdate', { window_start: '01:00' }).body.data
		expect(view.window).toEqual({ start: '01:00', end: '05:00' })
		expect(view).not.toHaveProperty('window_start')
		expect(call(state, 'GET', '/v1/sys/autoupdate').body.data.window.start).toBe('01:00')
	})

	it('answers what a visitor saved as saved, a fixture word too', () => {
		const state = newDemoState()
		const globals = '/v2/app_management/global'
		expect(call(state, 'PUT', `${globals}/Bureau`, { value: 'Maison' }).status).toBe(200)
		const listed = call(state, 'GET', globals).body.data.find(row => row.key === 'Bureau')
		expect(listed.value).toBe('Maison')
		call(state, 'DELETE', `${globals}/Bureau`)
		expect(call(state, 'GET', globals).body.data.some(row => row.key === 'Bureau')).toBe(false)
	})

	it('answers a watched address as saved, a fixture word too', () => {
		const state = newDemoState()
		call(state, 'POST', '/v1/sys/monitors', { name: 'Bureau', url: 'https://inkly.example' })
		const saved = call(state, 'GET', '/v1/sys/monitors').body.data.monitors.find(m => m.name === 'Bureau')
		expect(saved?.url).toBe('https://inkly.example')
	})

	it('answers a person saved in the share guard as saved, a fixture word too', () => {
		const state = newDemoState()
		const guard = '/v1/share/guard'
		const made = call(state, 'POST', `${guard}/people`, { name: 'Bureau', apps: ['jellyfin'] })
		expect(made.status).toBe(200)
		expect(call(state, 'GET', guard).body.data.people.some(person => person.name === 'Bureau')).toBe(true)
	})

	it('shows the public none of the fixtures meant for tests', () => {
		const state = newDemoState()
		const seen = [...ANSWERED, ...APPS.flatMap(PER_APP), '/v2/virt_management/vms', '/v1/fleet', '/v1/sys/weather/search?q=x']
			.map(target => JSON.stringify(call(state, 'GET', target).body))
			.join('\n')
		for (const [from] of PUBLIC) {
			// as it reads inside a JSON string
			expect(seen).not.toContain(JSON.stringify(from).slice(1, -1))
			expect(seen).not.toContain(from)
		}
	})
})
