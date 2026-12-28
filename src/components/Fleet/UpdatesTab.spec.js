// @vitest-environment happy-dom

import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '@/plugins/i18n'
import { fleetApi } from '@/service/fleet'
import UpdatesTab from './UpdatesTab.vue'

vi.mock('@/assets/lang', async () => ({ default: { en_us: (await import('@/assets/lang/en_US.json')).default } }))
vi.mock('@/service/fleet', () => ({ fleetApi: { status: vi.fn(), relay: vi.fn(), waiting: vi.fn(), wait: vi.fn(), cancelWaiting: vi.fn() } }))

const A = { id: 'a', name: 'Home', self: true, online: true }
const B = { id: 'b', name: 'Shop', self: false, online: true }
const app = (name, update_available = true) => ({ name, app_type: 'v2app', status: 'running', title: { en_us: name }, update_available })
const DEFAULTS = {
	'/v1/sys/version/check': { current_version: '0.4.80', need_update: true, version: { version: '0.4.81' } },
	'/v1/sys/autoupdate': { enabled: true, state: 'waiting' },
}
const GRIDS = { a: [app('jellyfin')], b: [app('plex'), app('sonarr'), app('radarr', false)] }
const failure = (status, body) => Object.assign(new Error(`Request failed with status code ${status}`), { response: { status, data: body } })

// what each box answers to each call: `path` for a GET, `method path` for the rest; an Error rejects, a function answers in turn
function serve(table = {}) {
	fleetApi.relay.mockImplementation((boxId, method, path) => {
		let a = table[boxId]?.[`${method} ${path}`] ?? table[boxId]?.[path] ?? (path === '/v2/app_management/web/appgrid' ? GRIDS[boxId] : DEFAULTS[path]) ?? {}
		if (typeof a === 'function') {
			a = a()
		}
		return a instanceof Error ? Promise.reject(a) : Promise.resolve({ status: 200, data: { success: 200, data: a } })
	})
}
// answers one after the other, the last one for ever
function inTurn(...answers) {
	let i = 0
	return () => answers[Math.min(i++, answers.length - 1)]
}

let wrapper
async function mountTab() {
	wrapper = mount(UpdatesTab, { attachTo: document.body, global: { plugins: [Buefy, i18n] } })
	await flushPromises()
	return wrapper
}
const rows = () => wrapper.findAll('article.fleet-tcard')
const rowOf = text => rows().find(r => r.text().includes(text))
const check = row => row.find('label.b-checkbox').trigger('click')
const toolbarButton = label => wrapper.findAll('.fleet-toolbar button').find(b => b.text().includes(label))
const dialogButton = label => [...document.querySelectorAll('.dialog button')].find(b => b.textContent.includes(label))
const relayCalls = (boxId, method) => fleetApi.relay.mock.calls.filter(c => c[0] === boxId && (!method || c[1] === method))

describe('the Updates tab', () => {
	beforeEach(() => {
		document.body.innerHTML = ''
		vi.clearAllMocks()
		fleetApi.status.mockResolvedValue({ data: { data: { role: 'master', master: { address: 'https://m', boxes: [A, B] } } } })
		fleetApi.waiting.mockResolvedValue({ data: { data: { waiting: [] } } })
		serve()
	})
	afterEach(() => {
		vi.useRealTimers()
		wrapper?.unmount()
		wrapper = null
	})

	it('shows each box\'s release, automatic updates and apps to update', async () => {
		await mountTab()
		expect(rows()).toHaveLength(2)
		expect(rowOf('Shop').text()).toContain('0.4.80')
		expect(rowOf('Shop').text()).toContain('0.4.81')
		expect(rowOf('Shop').text()).toContain('Waiting')
		expect(rowOf('Shop').text()).toContain('2 apps to update')
		expect(rowOf('Home').text()).toContain('Update the master from its own settings')
	})

	it('filters the boxes by name, and a box the search hides is no longer acted on', async () => {
		await mountTab()
		await check(rowOf('Shop'))
		await wrapper.find('input.fleet-search').setValue('hom')
		expect(rows().map(r => r.text())).toEqual([expect.stringContaining('Home')])
		expect(toolbarButton('Update packages').text()).toContain('(0)')
		await wrapper.find('input.fleet-search').setValue('')
		expect(rows()).toHaveLength(2)
		expect(toolbarButton('Update packages').text()).toContain('(0)')
	})

	it('excludes the master\'s own row from "Update ReCasaOS"', async () => {
		await mountTab()
		await check(rowOf('Home'))
		await check(rowOf('Shop'))
		expect(toolbarButton('Update ReCasaOS').text()).toContain('(1)')
		await toolbarButton('Update ReCasaOS').trigger('click')
		await flushPromises()
		expect(document.body.textContent).toContain('Update ReCasaOS on 1 boxes?')
		dialogButton('Update').click()
		await flushPromises()
		expect(relayCalls('a', 'post')).toEqual([])
		expect(relayCalls('b', 'post')).toEqual([['b', 'post', '/v1/sys/update']])
		expect(rowOf('Shop').text()).toContain('Updating…')
	})

	it('checks packages on demand and follows the update', async () => {
		serve({ b: { '/v1/sys/packages': { count: 3 }, '/v1/sys/packages/update/status': inTurn({ state: 'running' }, { state: 'succeeded' }) } })
		await mountTab()
		expect(relayCalls('b').some(c => c[2] === '/v1/sys/packages')).toBe(false)
		await rowOf('Shop').findAll('button').find(b => b.text() === 'Check').trigger('click')
		await flushPromises()
		expect(rowOf('Shop').text()).toContain('3 packages pending')
		await check(rowOf('Shop'))
		await toolbarButton('Update packages').trigger('click')
		await flushPromises()
		expect(document.body.textContent).toContain('Update the system packages on 1 boxes?')
		expect(document.body.textContent).toContain('Docker is left out, as on a box.')
		vi.useFakeTimers()
		dialogButton('Update packages').click()
		await vi.advanceTimersByTimeAsync(0)
		expect(relayCalls('b', 'post')).toEqual([['b', 'post', '/v1/sys/packages/update']])
		expect(rowOf('Shop').text()).toContain('Updating…')
		await vi.advanceTimersByTimeAsync(2000)
		expect(rowOf('Shop').text()).toContain('Up to date')
		expect(rowOf('Shop').text()).not.toContain('3 packages pending')
	})

	it('updates the apps of each selected box with its own ids', async () => {
		const run = { started_at: 't0', finished_at: 't1', apps: [{ id: 'plex', state: 'updated' }, { id: 'sonarr', state: 'failed', error: 'pull failed' }] }
		serve({ b: { '/v2/app_management/compose/updates/run': run }, a: { '/v2/app_management/compose/updates/run': { started_at: 't0', finished_at: 't1', apps: [{ id: 'jellyfin', state: 'updated' }] } } })
		await mountTab()
		await check(rowOf('Home'))
		await check(rowOf('Shop'))
		await toolbarButton('Update apps').trigger('click')
		await flushPromises()
		expect(document.body.textContent).toContain('Update the apps on 2 boxes?')
		dialogButton('Update apps').click()
		await flushPromises()
		expect(relayCalls('a', 'post')).toEqual([['a', 'post', '/v2/app_management/compose/updates', { data: { ids: ['jellyfin'] } }]])
		expect(relayCalls('b', 'post')).toEqual([['b', 'post', '/v2/app_management/compose/updates', { data: { ids: ['plex', 'sonarr'] } }]])
		expect(rowOf('Shop').text()).toContain('1/2')
		expect(rowOf('Shop').text()).toContain('sonarr')
		expect(rowOf('Home').text()).toContain('1/1')
	})

	it('says when a box cannot check its packages, instead of "Up to date"', async () => {
		serve({ b: { '/v1/sys/packages': { supported: false, reason: 'the core does not run as root', count: 0 } } })
		await mountTab()
		await rowOf('Shop').findAll('button').find(b => b.text() === 'Check').trigger('click')
		await flushPromises()
		expect(rowOf('Shop').text()).toContain('Not supported: the core does not run as root')
		expect(rowOf('Shop').text()).not.toContain('Up to date')
	})

	// recorded on AlmaLinux 9.9: GET /v1/sys/packages; the core answers the update itself with a 501 and its message (route/v1/system.go)
	it('says an AlmaLinux box cannot check its packages, and says so again, not as a failure, on its own row if an update is sent to it', async () => {
		const reason = 'System package updates are supported on Debian-family Linux systems only.'
		serve({ b: { '/v1/sys/packages': { supported: false, reason, updates: [], count: 0, reboot_required: false }, 'post /v1/sys/packages/update': failure(501, { success: 501, message: reason }) } })
		await mountTab()
		await rowOf('Shop').findAll('button').find(b => b.text() === 'Check').trigger('click')
		await flushPromises()
		expect(rowOf('Shop').text()).toContain(`Not supported: ${reason}`)
		expect(rowOf('Shop').text()).not.toContain('Up to date')

		await check(rowOf('Shop'))
		await toolbarButton('Update packages').trigger('click')
		await flushPromises()
		dialogButton('Update packages').click()
		await flushPromises()

		expect(rowOf('Shop').find('.fleet-result').text()).toBe(`Not supported: ${reason}`)
		expect(rowOf('Shop').find('.fleet-result').classes()).toContain('is-unsupported')
		expect(rowOf('Shop').text()).not.toContain('Updating…')
		expect(relayCalls('b').some(c => c[2] === '/v1/sys/packages/update/status')).toBe(false)
	})

	it('stops following a package update when the tab goes away', async () => {
		serve({ b: { '/v1/sys/packages/update/status': { state: 'running' } } })
		await mountTab()
		await check(rowOf('Shop'))
		await toolbarButton('Update packages').trigger('click')
		await flushPromises()
		vi.useFakeTimers()
		dialogButton('Update packages').click()
		await vi.advanceTimersByTimeAsync(0)
		const asked = () => relayCalls('b').filter(c => c[2] === '/v1/sys/packages/update/status').length
		expect(asked()).toBe(1)
		wrapper.unmount()
		wrapper = null
		await vi.advanceTimersByTimeAsync(10000)
		expect(asked()).toBe(1)
	})

	it('follows a package update whose start did not answer in time', async () => {
		serve({ b: { 'post /v1/sys/packages/update': failure(504, { message: '' }), '/v1/sys/packages/update/status': inTurn({ state: 'running' }, { state: 'succeeded' }) } })
		await mountTab()
		await check(rowOf('Shop'))
		await toolbarButton('Update packages').trigger('click')
		await flushPromises()
		vi.useFakeTimers()
		dialogButton('Update packages').click()
		await vi.advanceTimersByTimeAsync(0)
		expect(rowOf('Shop').text()).toContain('Updating…')
		await vi.advanceTimersByTimeAsync(2000)
		expect(rowOf('Shop').text()).toContain('Up to date')
		expect(rowOf('Shop').find('.fleet-result').text()).toBe('Done')
	})

	it('shows a refused update on its row only', async () => {
		serve({ b: { 'post /v1/sys/update': failure(409, { message: 'a backup is running' }) } })
		fleetApi.status.mockResolvedValue({ data: { data: { role: 'master', master: { address: 'https://m', boxes: [{ ...A, self: false }, B] } } } })
		await mountTab()
		await check(rowOf('Home'))
		await check(rowOf('Shop'))
		await toolbarButton('Update ReCasaOS').trigger('click')
		await flushPromises()
		dialogButton('Update').click()
		await flushPromises()
		expect(rowOf('Shop').find('.fleet-result').text()).toBe('Refused: a backup is running')
		expect(rowOf('Home').text()).toContain('Updating…')
	})

	describe('an update that waits for an offline box', () => {
		const C = { id: 'c', name: 'Cabin', self: false, online: false }
		const queued = { id: 'w1', box: 'c', method: 'POST', path: '/v1/sys/update', created: '2026-12-15T10:00:00Z', expires: '2026-12-22T10:00:00Z' }
		beforeEach(() => {
			fleetApi.status.mockResolvedValue({ data: { data: { role: 'master', master: { address: 'https://m', boxes: [A, B, C] } } } })
		})

		it('is offered on an offline box only, and asked after a confirmation', async () => {
			fleetApi.wait.mockResolvedValue({ data: { data: queued } })
			await mountTab()
			expect(rowOf('Shop').text()).not.toContain('Update when it is back')
			expect(rowOf('Home').text()).not.toContain('Update when it is back')
			await rowOf('Cabin').findAll('button').find(b => b.text() === 'Update when it is back').trigger('click')
			await flushPromises()
			expect(document.querySelector('.dialog').textContent).toContain('It waits 7 days')
			expect(fleetApi.wait).not.toHaveBeenCalled()
			fleetApi.waiting.mockResolvedValue({ data: { data: { waiting: [queued] } } })
			dialogButton('Update when it is back').click()
			await flushPromises()
			expect(fleetApi.wait).toHaveBeenCalledWith('c', 'POST', '/v1/sys/update')
			expect(rowOf('Cabin').text()).toContain('Update waiting for the box, until')
			expect(relayCalls('c', 'post')).toEqual([])
		})

		it('says the box refused to queue it on its row', async () => {
			fleetApi.wait.mockRejectedValue(failure(409, { message: 'the box is online: send the action now' }))
			await mountTab()
			await rowOf('Cabin').findAll('button').find(b => b.text() === 'Update when it is back').trigger('click')
			await flushPromises()
			dialogButton('Update when it is back').click()
			await flushPromises()
			expect(rowOf('Cabin').find('.fleet-result').text()).toContain('the box is online: send the action now')
		})

		it('can be cancelled while it waits', async () => {
			fleetApi.waiting.mockResolvedValue({ data: { data: { waiting: [queued] } } })
			fleetApi.cancelWaiting.mockResolvedValue({})
			await mountTab()
			expect(rowOf('Cabin').text()).not.toContain('Update when it is back')
			fleetApi.waiting.mockResolvedValue({ data: { data: { waiting: [] } } })
			await rowOf('Cabin').findAll('button').find(b => b.text() === 'Cancel').trigger('click')
			await flushPromises()
			expect(fleetApi.cancelWaiting).toHaveBeenCalledWith('w1')
			expect(rowOf('Cabin').text()).toContain('Update when it is back')
		})

		it('is not offered by a master whose core cannot make an update wait', async () => {
			fleetApi.waiting.mockRejectedValue(failure(400, {}))
			await mountTab()
			expect(rowOf('Cabin').text()).not.toContain('Update when it is back')
		})
	})
})
