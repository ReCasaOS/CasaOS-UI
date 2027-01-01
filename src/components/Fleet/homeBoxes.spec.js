import { describe, expect, it } from 'vitest'
import { appAddress, boxSection, otherBoxes, vmAddress } from './homeBoxes'

const ok = data => ({ ok: true, data })
const no = status => ({ ok: false, status, error: 'x' })
const LAPTOP = { id: 'b', name: 'laptop', online: true, url: 'http://192.168.1.20:81/' }
const app = (name, over) => ({ name, title: { en_us: name }, status: 'running', app_type: 'v2app', port: '8080', ...over })
const titles = section => section.tiles.map(tile => tile.title)

describe('the address of an app of another box', () => {
	it('is on that box, at the app\'s own port, scheme and index', () => {
		expect(appAddress(LAPTOP.url, { port: '2283' })).toBe('http://192.168.1.20:2283/')
		expect(appAddress(LAPTOP.url, { port: 8443, scheme: 'https', index: '/ui/' })).toBe('https://192.168.1.20:8443/ui/')
		expect(appAddress(LAPTOP.url, { port: '80', index: 'admin' })).toBe('http://192.168.1.20/admin')
		expect(appAddress('http://[fd00::5]:81', { port: '9000' })).toBe('http://[fd00::5]:9000/')
	})

	it('is the app\'s own host when it names one, even on a box without an address', () => {
		expect(appAddress('', { hostname: 'photos.example.org', scheme: 'https' })).toBe('https://photos.example.org/')
	})

	it('is empty when the app names no web interface or the box has no address', () => {
		expect(appAddress(LAPTOP.url, { hostname: '', port: '', index: '' })).toBe('')
		expect(appAddress('', { port: '2283' })).toBe('')
	})

	it('is never anything but http or https, whatever the box sends', () => {
		expect(appAddress(LAPTOP.url, { port: '80', scheme: 'javascript' })).toBe('http://192.168.1.20/')

		expect(vmAddress('javascript:alert(1)', 'v')).toBe('')
		expect(appAddress(LAPTOP.url, { port: {}, hostname: ['x'], index: null })).toBe('')
	})
})

it('a virtual machine opens on the dashboard of its box, under the path that box is served at', () => {
	expect(vmAddress(LAPTOP.url, 'a b')).toBe('http://192.168.1.20:81/#/vms?vm=a%20b')
	expect(vmAddress('https://home.example.org/casa/', 'v1')).toBe('https://home.example.org/casa/#/vms?vm=v1')
})

describe('the sections of the home', () => {
	it('are the other boxes of a master, by name, and none on any other box', () => {
		const boxes = [{ id: 'z', name: 'shop' }, { id: 'a', name: 'Home', self: true }, { id: 'c', name: 'Cabin' }]
		expect(otherBoxes({ role: 'master', master: { boxes } }).map(box => box.id)).toEqual(['c', 'z'])
		expect(otherBoxes({ role: 'member', master: { boxes } })).toEqual([])
		expect(otherBoxes(null)).toEqual([])
	})

	it('list the apps then the machines with their state and their address', () => {
		const section = boxSection(LAPTOP, { grid: ok([app('Tailscale', { status: 'exited' }), app('Immich')]), vms: ok([{ id: 'v1', title: 'agent-dev', state: 'running' }]) })
		expect(section.state).toBe('online')
		expect(section.tiles.map(({ title, state, url }) => [title, state, url])).toEqual([
			['Immich', 'running', 'http://192.168.1.20:8080/'],
			// stopped: nothing answers there
			['Tailscale', 'exited', ''],
			['agent-dev', 'running', 'http://192.168.1.20:81/#/vms?vm=v1'],
		])
	})

	it('leave out what that box hides, and the containers outside an app when this home hides its own', () => {
		const grid = ok([app('Immich'), app('Secret', { hidden_on_dashboard: true }), app('loose', { app_type: 'container' })])
		expect(titles(boxSection(LAPTOP, { grid, vms: no(404) }, null, true))).toEqual(['Immich', 'loose'])
		expect(titles(boxSection(LAPTOP, { grid, vms: no(404) }, null, false))).toEqual(['Immich'])
	})

	it('keep an offline box, without tiles', () => {
		expect(boxSection({ ...LAPTOP, online: false }, null)).toMatchObject({ name: 'laptop', state: 'offline', tiles: [] })
		expect(boxSection(LAPTOP, { grid: no(503), vms: no(503) }).state).toBe('offline')
	})

	it('show what could be read when the other list could not, and take a box without the module as read', () => {
		const partial = boxSection(LAPTOP, { grid: ok([app('Immich')]), vms: no(503) })
		expect([partial.state, titles(partial)]).toEqual(['failed', ['Immich']])
		expect(boxSection(LAPTOP, { grid: ok([]), vms: no(404) }).state).toBe('online')
	})

	it('keep the tiles they had while the box is asked again, except those of a box that was offline', () => {
		const before = boxSection(LAPTOP, { grid: ok([app('Immich')]), vms: no(404) })
		expect(boxSection(LAPTOP, null, before)).toMatchObject({ state: 'online', tiles: before.tiles })
		expect(boxSection(LAPTOP, null, boxSection({ ...LAPTOP, online: false }, null)).state).toBe('loading')
		expect(boxSection(LAPTOP, null).state).toBe('loading')
	})
})
