import { Buffer } from 'node:buffer'
import { describe, expect, it, vi } from 'vitest'
import { handleGrid, newGridState } from './grid.js'

// What the dashboard asks of a box to draw its home page, its app grid and the
// virtual machine tiles, in the shapes the services answer with.
const ask = (method, path, body = null, state = newGridState()) => handleGrid({ method, path, body }, state)

describe('the stub of the virtual machine module', () => {
	it('answers the probe with a host that has libvirt', () => {
		const { status, body } = ask('GET', '/v2/virt_management/host')

		expect(status).toBe(200)
		expect(body.data).toMatchObject({ libvirt: 'available', kvm: true, network: 'casaos', storage_path: '/DATA/VM' })
	})

	it('lists three VMs, running, shut off and paused, one with a hostile title', () => {
		const { status, body } = ask('GET', '/v2/virt_management/vms')

		expect(status).toBe(200)
		expect(body.data.map(vm => vm.state)).toEqual(['running', 'shut-off', 'paused'])
		expect(body.data.map(vm => vm.title)).toContain('<img src=x onerror=1>')
		for (const vm of body.data) {
			expect(vm.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
			expect(vm).toMatchObject({ name: expect.stringMatching(/^[0-9a-f]{8}$/), managed: true, console: true })
		}
	})

	it('answers one VM by its id, and 404 for one it does not have', () => {
		const [first] = ask('GET', '/v2/virt_management/vms').body.data

		expect(ask('GET', `/v2/virt_management/vms/${first.id}`).body.data).toEqual(first)
		expect(ask('GET', '/v2/virt_management/vms/00000000-0000-0000-0000-000000000000')).toEqual({ status: 404, body: { message: 'vm not found' } })
	})
})

describe('the stub of the global variables', () => {
	it('keeps what is written and forgets what is deleted', () => {
		const state = newGridState()
		const call = (method, path, body) => handleGrid({ method, path, body }, state)
		const keys = () => call('GET', '/v2/app_management/global').body.data.map(row => row.key)

		expect(keys()).toEqual(['OPENAI_API_KEY', 'TZ'])
		expect(call('PUT', '/v2/app_management/global/PUID', { key: 'PUID', value: '1000' }).body.data).toMatchObject({ key: 'PUID', value: '1000' })
		expect(call('DELETE', '/v2/app_management/global/TZ').status).toBe(200)
		expect(keys()).toEqual(['OPENAI_API_KEY', 'PUID'])
	})
})

describe('the stub of the app grid', () => {
	it('lists five compose apps in the grid shape', () => {
		const { status, body } = ask('GET', '/v2/app_management/web/appgrid')

		expect(status).toBe(200)
		expect(body.data.map(app => app.title.en_us)).toEqual(['Jellyfin', 'Nextcloud', 'Immich', 'Plex', 'MySpeed'])
		for (const app of body.data) {
			expect(app).toMatchObject({ app_type: 'v2app', status: 'running', name: expect.any(String), hostname: '', port: expect.any(String) })
		}
	})
})

describe('the stub of the shell', () => {
	it('says the box is set up and who is signed in, in the core envelope', () => {
		expect(ask('GET', '/v1/users/status').body).toEqual({ success: 200, message: 'ok', data: { initialized: true, key: '' } })
		expect(ask('GET', '/v1/users/current').body.data).toMatchObject({ username: 'casaos' })
	})

	it('keeps what is put in custom storage, and answers an empty string for what was never put', () => {
		const state = newGridState()

		expect(ask('GET', '/v1/users/current/custom/app_order', null, state).body.data).toBe('')
		ask('POST', '/v1/users/current/custom/app_order', { data: ['Files', 'Plex'] }, state)

		expect(ask('GET', '/v1/users/current/custom/app_order', null, state).body.data).toEqual({ data: ['Files', 'Plex'] })
	})

	it('answers what the top bar and the widgets read', () => {
		expect(ask('GET', '/v1/sys/version').body.data).toMatchObject({ need_update: false })
		expect(ask('GET', '/v1/sys/hardware').body.data).toMatchObject({ arch: 'amd64' })
		expect(ask('GET', '/v1/sys/utilization').body.data).toMatchObject({ cpu: { num: 4 }, mem: { total: expect.any(Number) } })
		expect(ask('GET', '/v1/sys/telemetry').body.data).toEqual({ enabled: false })
		expect(ask('GET', '/v1/gateway/port').body.data).toBe('80')
		expect(ask('GET', '/v1/gateway/httpsport').body.data).toBe('443')
		expect(ask('GET', '/v1/usb/usb-auto-mount').body.data).toBe('False')
	})

	it('accepts an https port and refuses the plain one', () => {
		expect(ask('PUT', '/v1/gateway/httpsport', { port: '0' }).body).toMatchObject({ success: 200, data: '0' })
		expect(ask('PUT', '/v1/gateway/httpsport', { port: '80' }).body).toMatchObject({ success: 400, message: expect.any(String) })
	})

	it('keeps an imported certificate and its redirect until it is removed', () => {
		const state = newGridState()
		expect(ask('GET', '/v1/gateway/certificate', null, state).body.data).toBeNull()
		expect(ask('PUT', '/v1/gateway/certificate', { certificate: 'c', key: 'k' }, state).body.data).toMatchObject({ names: expect.any(Array), expired: false })
		expect(ask('PUT', '/v1/gateway/httpsredirect', { enabled: true }, state).body.data).toBe(true)
		ask('DELETE', '/v1/gateway/certificate', null, state)
		expect(ask('GET', '/v1/gateway/certificate', null, state).body.data).toBeNull()
		expect(ask('GET', '/v1/gateway/httpsredirect', null, state).body.data).toBe(false)
	})

	it('keeps the domains, and refuses to close the dashboard to a caller from outside', () => {
		const state = newGridState()
		expect(ask('GET', '/v1/domains', null, state).body.data).toMatchObject({ locked: true, caller_local: true, domains: expect.any(Array) })
		expect(ask('POST', '/v1/domains', { host: 'TV.example.com', app: 'jellyfin' }, state).body.data.domains.map(d => d.host)).toContain('tv.example.com')
		expect(ask('POST', '/v1/domains', { host: 'tv.example.com', app: 'jellyfin' }, state).status).toBe(409)
		expect(ask('PUT', '/v1/domains/tv.example.com/certificate', { certificate: 'c', key: 'k' }, state).body.data.domains.find(d => d.host === 'tv.example.com')).toMatchObject({ cert: 'imported', state: 'valid' })
		expect(ask('DELETE', '/v1/domains/tv.example.com', null, state).body.data.domains.map(d => d.host)).not.toContain('tv.example.com')
		expect(ask('DELETE', '/v1/domains/tv.example.com', null, state).status).toBe(404)

		expect(handleGrid({ method: 'GET', path: '/__stub/domains', query: { outside: '1' } }, state).body.data).toEqual({ outside: true })
		expect(ask('PUT', '/v1/domains/access', { dashboard_public: true }, state).body.data).toMatchObject({ dashboard_public: true, locked: false, caller_local: false })
		expect(ask('PUT', '/v1/domains/access', { dashboard_public: false }, state).status).toBe(409)
	})

	it('leaves every other path to the caller', () => {
		expect(ask('GET', '/v1/sys/nothing-here')).toBeNull()
		expect(ask('DELETE', '/v2/virt_management/vms')).toBeNull()
		expect(ask('GET', '/v2/virt_management/stats')).toBeNull()
	})
})

describe('the stub of login and refresh', () => {
	it('answers POST /v1/users/login in the Login.vue envelope', () => {
		const { status, body } = ask('POST', '/v1/users/login', { username: 'x', password: 'secret' })
		expect(status).toBe(200)
		expect(body.data.token.access_token).toBe('mock-access')
		expect(body.data.user.username).toBe('casaos')
		expect(body.success).toBe(200)
	})

	it('answers POST /v1/users/refresh without a nested token', () => {
		const { status, body } = ask('POST', '/v1/users/refresh', { refresh_token: 'x' })
		expect(status).toBe(200)
		expect(body.data.access_token).toBe('mock-access')
		expect(body.data.token).toBeUndefined()
	})

	it('still leaves an unrelated POST to the caller', () => {
		expect(ask('POST', '/v1/samba/shares')).toBeNull()
	})
})

// The upload of an image: the body is the file, the name says what to answer.
describe('the stub of the image upload', () => {
	const UPLOAD = '/v2/virt_management/images/upload'
	const put = (name, bytes, state, sha256) => handleGrid({ method: 'PUT', path: UPLOAD, query: sha256 ? { name, sha256 } : { name }, body: Buffer.from(bytes) }, state)
	// an ISO 9660 volume: CD001 at 32769
	const iso = () => {
		const bytes = Buffer.alloc(32774)
		bytes.write('CD001', 32769)
		return bytes
	}

	it('keeps the file, lists it and gives the host\'s free space', () => {
		const state = newGridState()
		const { status, body } = put('debian.iso', iso(), state)

		expect(status).toBe(201)
		expect(body.data).toEqual({ path: '/DATA/VM/iso/debian.iso', name: 'debian.iso', kind: 'iso', size_bytes: 32774, sha256: expect.stringMatching(/^[0-9a-f]{64}$/) })
		expect(handleGrid({ method: 'GET', path: '/v2/virt_management/images' }, state).body.data.map(image => image.name)).toContain('debian.iso')
		expect(handleGrid({ method: 'GET', path: '/v2/virt_management/host' }, state).body.data.storage_free_bytes).toEqual(expect.any(Number))
	})

	it('warns of an ISO that is not one, and refuses a qcow2 without its magic', () => {
		expect(put('notes.iso', 'hello', newGridState()).body.data.warning).toBe('iso_signature_missing')
		expect(put('disk.qcow2', 'hello', newGridState())).toEqual({ status: 422, body: { message: 'bad_image' } })
		expect(put('disk.qcow2', [0x51, 0x46, 0x49, 0xFB, 0], newGridState()).status).toBe(201)
	})

	it('answers the probe of the route, an empty body, as the module does: 411 once the name is good', () => {
		expect(put('a.iso', [], newGridState())).toEqual({ status: 411, body: { message: 'length_required' } })
		expect(put('notes.txt', [], newGridState())).toEqual({ status: 400, body: { message: 'bad_name' } })
	})

	it('answers as a module older than the upload for oldmodule.iso', () => {
		expect(put('oldmodule.iso', [], newGridState())).toEqual({ status: 400, body: { message: 'no matching operation was found' } })
		expect(put('oldmodule.iso', iso(), newGridState())).toEqual({ status: 400, body: { message: 'no matching operation was found' } })
	})

	it('answers the codes of the contract', () => {
		const state = newGridState()
		put('Taken.iso', iso(), state)

		expect(put('taken.ISO', iso(), state)).toEqual({ status: 409, body: { message: 'exists' } })
		expect(put('notes.txt', 'x', state)).toEqual({ status: 400, body: { message: 'bad_name' } })
		expect(put('a.iso', 'x', state, 'xyz')).toEqual({ status: 400, body: { message: 'bad_sha256' } })
		expect(put('a.iso', 'x', state, '0'.repeat(64))).toEqual({ status: 422, body: { message: 'checksum_mismatch' } })
		// a name made of a code answers that code
		const codes = { exists: 409, too_large: 413, busy: 503, insufficient_storage: 507, stalled: 408, incomplete: 400, too_long: 400, length_required: 411 }
		for (const [code, status] of Object.entries(codes)) {
			expect(put(`${code}.iso`, 'x', state)).toEqual({ status, body: { message: code } })
		}
	})
})

describe('the stub of public sharing', () => {
	it('claims a name, shares and stops an app, and refuses a name without the terms', () => {
		const state = newGridState()
		expect(ask('GET', '/v1/share', null, state).body.data).toMatchObject({ supported: true, name: '', tunnel: { connected: false } })
		expect(ask('PUT', '/v1/share/apps/jellyfin', null, state).status).toBe(400)
		expect(ask('PUT', '/v1/share/name', { name: 'mybox' }, state).status).toBe(400)
		expect(ask('PUT', '/v1/share/name', { name: 'mybox', accept_tos: true }, state).body.data.host).toBe('mybox.box.recasaos.org')

		const shared = ask('PUT', '/v1/share/apps/jellyfin', null, state).body.data
		expect(shared.apps.find(a => a.name === 'jellyfin')).toMatchObject({ shared: true, url: 'https://jellyfin.mybox.box.recasaos.org' })
		expect(shared.tunnel.connected).toBe(true)

		expect(ask('DELETE', '/v1/share/apps', null, state).body.data.apps.some(a => a.shared)).toBe(false)
	})
})

describe('the stub of the protection of shared apps', () => {
	const demo = () => newGridState(true)

	it('lists both apps as shared, and answers the contract example', () => {
		const state = demo()
		const shared = ask('GET', '/v1/share', null, state).body.data.apps.filter(a => a.shared).map(a => a.name)
		const view = ask('GET', '/v1/share/guard', null, state).body.data

		expect(shared).toEqual(['jellyfin', 'nextcloud'])
		expect(view).toMatchObject({ supported: true, protection: true, reset: false, geo: { country: true }, waves: [{ app: 'jellyfin', bans: 23 }] })
		expect(view.apps.jellyfin).toMatchObject({ access: 'code', override: { waf: 'observe', rules_off: [942100] }, effective: { waf: 'observe', rules_off: [942100] } })
		expect(view.apps.nextcloud).toMatchObject({ access: 'open', override: null, effective: { waf: 'block' } })
		expect(view.people).toMatchObject([{ name: 'Maman', apps: ['jellyfin'] }])
	})

	it('keeps the writes in memory and refuses what the core refuses', () => {
		const state = demo()

		expect(ask('PUT', '/v1/share/guard/protection', { on: false }, state).body.data.protection).toBe(false)
		expect(ask('PUT', '/v1/share/guard/apps/nextcloud', { access: 'code', override: null }, state).body.data.apps.nextcloud.access).toBe('code')
		expect(ask('PUT', '/v1/share/guard/apps/immich', { access: 'code' }, state).body.message).toBe('not_shared')
		expect(ask('POST', '/v1/share/guard/people', { name: 'Papa', apps: ['plex'] }, state).body.message).toBe('unknown_app:plex')
		const added = ask('POST', '/v1/share/guard/people', { name: 'Papa', apps: ['nextcloud'] }, state).body.data
		expect(added).toMatchObject({ person: { name: 'Papa' }, code: 'ABCD-EFGH-JKMN' })
		expect(ask('POST', `/v1/share/guard/people/${added.person.id}/code`, null, state).body.data).toEqual({ code: 'ABCD-EFGH-JKMN' })
		expect(ask('DELETE', `/v1/share/guard/people/${added.person.id}`, null, state).status).toBe(204)
		expect(ask('GET', '/v1/share/guard', null, state).body.data.people).toHaveLength(1)
	})

	it('serves the journal and lifts a ban', () => {
		const state = demo()
		const events = ask('GET', '/v1/share/guard/events', null, state).body.data

		expect(events.map(e => e.reason)).toEqual(['waf', 'scan', 'country'])
		expect(events[0]).toMatchObject({ rule: 942100, country: 'FR', asn: 3215, as_org: 'Orange' })
		expect(ask('GET', '/v1/share/guard/bans', null, state).body.data.map(b => b.key)).toEqual(['198.51.100.7', '2001:db8:1:2::/64'])
		expect(ask('DELETE', `/v1/share/guard/bans/${encodeURIComponent('2001:db8:1:2::/64')}`, null, state).status).toBe(204)
		expect(ask('GET', '/v1/share/guard/bans', null, state).body.data).toHaveLength(1)
		expect(ask('PUT', '/v1/share/guard/relay', {}, state).body.message).toBe('bad_request')
		expect(ask('PUT', '/v1/share/guard/relay', { share_bans: true }, state).body.message).toBe('consent_required')
		const relay = ask('PUT', '/v1/share/guard/relay', { share_bans: true, consent: true }, state).body.data.relay
		expect(relay).toMatchObject({ share_bans: true, contributed_month: 3 })
		expect(ask('GET', '/v1/share/guard/relay-refusals', null, state).body.data.map(r => r.reason)).toEqual(['external', 'community', 'manual', 'cap'])
	})
})

describe('the stub of the vulnerability scan module', () => {
	it('lists what the scan found by app, with one app that has something to do', () => {
		const { status, body } = ask('GET', '/v2/vuln_scan/apps')

		expect(status).toBe(200)
		expect(body.data.filter(app => app.actionable).map(app => app.app)).toEqual(['jellyfin'])
		expect(body.data.find(app => app.app === 'jellyfin')).toMatchObject({ critical: 2, high: 1 })
		expect(body.data.find(app => app.app === 'plex').skipped).toBe('not enough room')
	})

	it('answers one app, its status and a scan, and 404 for an app it does not know', () => {
		expect(ask('GET', '/v2/vuln_scan/apps/jellyfin').body.data.images[0].findings).toHaveLength(3)
		expect(ask('GET', '/v2/vuln_scan/apps/nothing').status).toBe(404)
		expect(ask('GET', '/v2/vuln_scan/status').body.data).toMatchObject({ running: false })
		expect(ask('POST', '/v2/vuln_scan/scan').status).toBe(202)
	})

	it('checks an update when asked: running, then what it fixes', () => {
		const box = newGridState()
		const state = () => ask('GET', '/v2/app_management/update-check/jellyfin', null, box).body.data.state
		expect(state()).toBe('none')
		expect(ask('POST', '/v2/app_management/update-check/jellyfin', null, box).status).toBe(202)
		expect([state(), state()]).toEqual(['running', 'done'])
	})
})

describe('the stub of the automatic app updates', () => {
	it('has the scan check on, a blocked night, and keeps what the check is set to', () => {
		const state = newGridState()
		const view = ask('GET', '/v2/app_management/auto-update', null, state).body.data
		expect(view).toMatchObject({ scan_available: true, scan_before_update: true })
		expect(view.runs.flatMap(run => run.apps).find(app => app.state === 'blocked').id).toBe('jellyfin')

		expect(ask('PUT', '/v2/app_management/auto-update', { scan_before_update: false }, state).body.data).toMatchObject({ scan_before_update: false, min_days: 3 })
		expect(ask('GET', '/v2/app_management/auto-update', null, state).body.data.scan_before_update).toBe(false)
	})
})

describe('the stub of the MCP module', () => {
	it('lists two tokens, one never used, and counts them in its status', () => {
		const state = newGridState()
		expect(ask('GET', '/v2/mcp/status', null, state).body).toMatchObject({ endpoint: '/v2/mcp/server', lan_url: 'http://192.168.1.20/v2/mcp/server', tokens: 2 })
		const tokens = ask('GET', '/v2/mcp/tokens', null, state).body
		expect(tokens.map(t => t.name)).toEqual(['Laptop', 'Phone'])
		expect(tokens[0].last_used).toBe('0001-01-01T00:00:00Z')
	})

	it('creates a token with a fake secret, refuses a bad name or level, and refuses the twenty-first', () => {
		const state = newGridState()
		const { status, body } = ask('POST', '/v2/mcp/tokens', { name: 'Desktop' }, state)
		expect(status).toBe(201)
		expect(body).toMatchObject({ name: 'Desktop', level: 'read', token: expect.stringMatching(/^rcm_.{43}$/) })
		expect(ask('GET', '/v2/mcp/tokens', null, state).body.every(t => !('token' in t))).toBe(true)
		expect(ask('POST', '/v2/mcp/tokens', { name: '' }, state).status).toBe(400)
		expect(ask('POST', '/v2/mcp/tokens', { name: 'x', level: 'root' }, state).status).toBe(400)
		for (let i = 0; i < 17; i++) {
			expect(ask('POST', '/v2/mcp/tokens', { name: `t${i}` }, state).status).toBe(201)
		}
		expect(ask('POST', '/v2/mcp/tokens', { name: 'one more' }, state).status).toBe(409)
	})

	it('revokes a token, answers 404 for an unknown one, and cannot save the revocation of one named stuck', () => {
		const state = newGridState()
		expect(ask('DELETE', '/v2/mcp/tokens/a1b2c3d4', null, state).status).toBe(204)
		expect(ask('DELETE', '/v2/mcp/tokens/a1b2c3d4', null, state).status).toBe(404)
		const { body } = ask('POST', '/v2/mcp/tokens', { name: 'stuck' }, state)
		expect(ask('DELETE', `/v2/mcp/tokens/${body.id}`, null, state).status).toBe(500)
		expect(ask('GET', '/v2/mcp/tokens', null, state).body.map(t => t.name)).toEqual(['Phone', 'stuck'])
	})
})

describe('the stub of the cards of the modules', () => {
	it('lists the five modules that have a card, under the core route', () => {
		const { status, body } = ask('GET', '/v1/sys/modules/cards')
		expect(status).toBe(200)
		expect(body.data.modules.map(item => item.name)).toEqual(['wake-on-lan', 'photo-sync', 'bad-card', 'tv-remote', 'router-admin'])
	})

	it('answers a valid card, a card with a confirmation, a hostile one and a 401', () => {
		expect(ask('GET', '/v1/wake_on_lan/card').body).toMatchObject({ schema: 1, title: 'Wake-on-LAN' })
		expect(ask('GET', '/v1/photo_sync/card').body.actions[0].confirm).toBeTruthy()
		expect(ask('GET', '/v1/bad_card/card').body.actions[0].path).toBe('//evil.example/x')
		expect(ask('GET', '/v1/tv_remote/card').status).toBe(401)
		expect(ask('GET', '/v1/router_admin/card').body).toEqual({ schema: 1, title: 'Router', icon: 'internet-outline', link: { label: 'Open', path: '/' } })
	})

	it('answers an action with its message once, then with a 500 once', () => {
		const state = newGridState()
		expect(ask('POST', '/v1/wake_on_lan/wake', {}, state)).toMatchObject({ status: 200, body: { message: expect.any(String) } })
		expect(ask('POST', '/v1/photo_sync/sync-now', {}, state)).toMatchObject({ status: 500, body: { message: expect.any(String) } })
		expect(ask('POST', '/v1/wake_on_lan/wake-all', {}, state).status).toBe(200)
	})
})

describe('the stub of the watched addresses', () => {
	it('lists them, reads a new one at the next list, and refuses what is not an address', () => {
		const state = newGridState()
		const call = (method, path, body) => handleGrid({ method, path, body }, state)
		const list = () => call('GET', '/v1/sys/monitors').body.data.monitors

		expect(list().map(monitor => monitor.status)).toEqual(['up', 'up', 'down'])
		expect(call('POST', '/v1/sys/monitors', { name: 'NAS', url: 'nas.lan' }).status).toBe(400)
		const added = call('POST', '/v1/sys/monitors', { name: 'NAS', url: 'http://nas.lan' }).body.data
		expect(added.status).toBe('pending')
		expect(list().at(-1)).toMatchObject({ id: added.id, status: 'up' })
		expect(call('PUT', `/v1/sys/monitors/${added.id}`, { name: 'Box', url: 'http://nas.lan' }).body.data.name).toBe('Box')
		expect(call('DELETE', `/v1/sys/monitors/${added.id}`).status).toBe(200)
		expect(call('DELETE', `/v1/sys/monitors/${added.id}`).status).toBe(404)
		expect(list()).toHaveLength(3)
	})
})

describe('the stub of the private registries', () => {
	it('lists the logins, refuses a wrong password, replaces a login and forgets one', () => {
		const state = newGridState()
		const call = (method, body, query) => handleGrid({ method, path: '/v2/app_management/registries', body, query }, state)
		const servers = () => call('GET').body.data.map(registry => `${registry.server} ${registry.username}`)

		expect(servers()).toEqual(['ghcr.io octocat', 'https://index.docker.io/v1/ acme'])
		expect(call('PUT', { server: 'ghcr.io', username: 'hubot', password: 'wrong' }).status).toBe(400)
		expect(call('PUT', { server: 'ghcr.io', username: 'hubot', password: 't0ken' }).body.data).toEqual({ server: 'ghcr.io', username: 'hubot' })
		expect(call('PUT', { server: '', username: 'me', password: 'p' }).body.data.server).toBe('https://index.docker.io/v1/')
		expect(call('DELETE', null, { server: 'ghcr.io' }).status).toBe(200)
		expect(call('DELETE', null, { server: 'ghcr.io' }).status).toBe(404)
		expect(servers()).toEqual(['https://index.docker.io/v1/ me'])
	})
})

describe('the stub of an app\'s start, stop and restart (CasaOS#327)', () => {
	it('gives the containers of an app and their load, empty once it is stopped', () => {
		const state = newGridState()
		const call = (method, path, body) => handleGrid({ method, path, body }, state)
		const held = call('GET', '/v2/app_management/compose/plex/containers').body.data.containers.web[0]
		expect(held).toMatchObject({ ID: 'plex-web-1', State: 'running', Labels: { 'com.docker.compose.container-number': '1' } })
		expect(call('GET', '/v2/app_management/compose/plex/containers/stats').body.data[0].container_id).toBe('plex-web-1')
		call('PUT', '/v2/app_management/compose/plex/status', 'stop')
		expect(call('GET', '/v2/app_management/compose/plex/containers').body.data.containers.web[0].State).toBe('exited')
		expect(call('GET', '/v2/app_management/compose/plex/containers/stats').body.data).toEqual([])
	})

	it('puts the app in its new state, and refuses for immich', () => {
		const state = newGridState()
		const call = (method, path, body) => handleGrid({ method, path, body }, state)
		const status = name => call('GET', '/v2/app_management/web/appgrid').body.data.find(app => app.name === name).status

		expect(call('PUT', '/v2/app_management/compose/plex/status', 'stop').status).toBe(200)
		expect(status('plex')).toBe('exited')
		expect(call('PUT', '/v2/app_management/compose/plex/status', 'start').status).toBe(200)
		expect(status('plex')).toBe('running')
		expect(call('PUT', '/v2/app_management/compose/immich/status', 'stop')).toEqual({ status: 500, body: { message: 'stub: immich refuses to change its state' } })
		expect(call('PUT', '/v2/app_management/compose/nothere/status', 'stop').status).toBe(404)
		expect(call('GET', '/v2/app_management/compose/updates').body.data.apps.map(app => app.id)).toEqual(['jellyfin', 'myspeed'])
	})

	it('takes an app down for a moment on a restart', () => {
		vi.useFakeTimers()
		const state = newGridState()
		const status = () => handleGrid({ method: 'GET', path: '/v2/app_management/web/appgrid' }, state).body.data.find(app => app.name === 'plex').status
		handleGrid({ method: 'PUT', path: '/v2/app_management/compose/plex/status', body: 'restart' }, state)
		expect(status()).toBe('exited')
		vi.advanceTimersByTime(3000)
		expect(status()).toBe('running')
		vi.useRealTimers()
	})
})
