// @vitest-environment happy-dom

import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import events from '@/events/events'
import i18n from '@/plugins/i18n'
import { fleetApi } from '@/service/fleet'
import HomeSections from './HomeSections.vue'

vi.mock('@/assets/lang', async () => ({ default: { en_us: (await import('@/assets/lang/en_US.json')).default } }))
vi.mock('@/service/fleet', () => ({ fleetApi: { status: vi.fn(), relay: vi.fn(), renameBox: vi.fn() } }))

const HOME = { id: 'a', name: 'Home', self: true, online: true, url: 'http://home.local' }
const LAPTOP = { id: 'b', name: 'laptop', online: true, url: 'http://laptop.local' }
const CABIN = { id: 'c', name: 'Cabin', online: false, url: '' }
const GRID = [
	{ name: 'immich', title: { en_us: 'Immich' }, status: 'running', app_type: 'v2app', port: '2283' },
	{ name: 'paused', title: { en_us: 'Paused app' }, status: 'exited', app_type: 'v2app', port: '1' },
]
const fleetOf = (...boxes) => ({ data: { data: { role: 'master', master: { boxes } } } })

let wrapper
let bus
async function mountHome() {
	bus = {}
	wrapper = mount(HomeSections, { attachTo: document.body, global: { plugins: [Buefy, i18n], mocks: {
		$asset: path => path,
		$store: { state: { existingAppsSwitch: true } },
		$EventBus: { $on: (name, run) => (bus[name] = run), $off: name => delete bus[name] },
	} } })
	await flushPromises()
}
const box = id => wrapper.find(`[data-fleet-box="${id}"]`)

describe('the fleet\'s other boxes on the home page', () => {
	beforeEach(() => {
		vi.useFakeTimers()
		vi.clearAllMocks()
		localStorage.clear()
		document.body.innerHTML = ''
		fleetApi.status.mockResolvedValue(fleetOf(HOME, LAPTOP, CABIN))
		fleetApi.relay.mockImplementation((id, method, path) => path.endsWith('appgrid')
			? Promise.resolve({ data: { data: GRID } })
			: Promise.resolve({ data: { data: [{ id: 'v1', title: 'agent-dev', state: 'running' }] } }))
	})
	afterEach(() => {
		wrapper?.unmount()
		wrapper = null
		vi.useRealTimers()
	})

	it('has a section per other box, each app and machine a link to that box', async () => {
		await mountHome()
		expect(box('a').exists()).toBe(false)
		const links = box('b').findAll('a')
		expect(links.map(a => a.attributes('href'))).toEqual(['http://laptop.local:2283/', 'http://laptop.local/#/vms?vm=v1'])
		expect(links[0].attributes()).toMatchObject({ target: '_blank', rel: 'noopener noreferrer' })
		expect(box('b').find('[data-tile="app/paused"]').element.tagName).toBe('DIV')
		expect(box('b').text()).toContain('Online · 2 of 3 running')
	})

	it('marks an offline box and never asks it, nor this box', async () => {
		await mountHome()
		expect(box('c').text()).toContain('Offline')
		expect([...new Set(fleetApi.relay.mock.calls.map(([id]) => id))]).toEqual(['b'])
	})

	it('reads the boxes again by itself, and stops when it leaves the page', async () => {
		await mountHome()
		fleetApi.status.mockResolvedValue(fleetOf(HOME, { ...LAPTOP, online: false }, CABIN))
		await vi.advanceTimersByTimeAsync(30000)
		expect(box('b').text()).toContain('Offline')
		wrapper.unmount()
		wrapper = null
		fleetApi.status.mockClear()
		await vi.advanceTimersByTimeAsync(90000)
		expect(fleetApi.status).not.toHaveBeenCalled()
		expect(bus).toEqual({})
	})

	it('keeps the boxes on screen when the fleet cannot be read, and says so', async () => {
		await mountHome()
		fleetApi.status.mockRejectedValue(new Error('down'))
		await vi.advanceTimersByTimeAsync(30000)
		expect(wrapper.text()).toContain('The fleet could not be read.')
		expect(box('b').findAll('a')).toHaveLength(2)
	})

	it('draws nothing on a box that is not a master', async () => {
		fleetApi.status.mockResolvedValue({ data: { data: { role: 'none' } } })
		await mountHome()
		expect(wrapper.find('.fleet-home').exists()).toBe(false)
	})

	// the switch is hidden there, but may have been left on: the box was a master before
	it('asks once on a box that is no longer a master, and again when it becomes one', async () => {
		fleetApi.status.mockResolvedValue({ data: { data: { role: 'none' } } })
		await mountHome()
		fleetApi.status.mockClear()
		fleetApi.status.mockRejectedValue(new Error('down'))
		await vi.advanceTimersByTimeAsync(90000)
		expect(fleetApi.status).not.toHaveBeenCalled()
		expect(wrapper.text()).toBe('')
		fleetApi.status.mockResolvedValue(fleetOf(HOME, LAPTOP))
		bus[events.FLEET_CHANGED]()
		await flushPromises()
		expect(box('b').exists()).toBe(true)
	})

	it('says nothing of a fleet it never read, and shows it once it can', async () => {
		fleetApi.status.mockRejectedValue(new Error('down'))
		await mountHome()
		expect(wrapper.text()).toBe('')
		fleetApi.status.mockResolvedValue(fleetOf(HOME, LAPTOP))
		await vi.advanceTimersByTimeAsync(30000)
		expect(box('b').exists()).toBe(true)
	})

	it('hears that the box became a master while an older answer is on its way', async () => {
		let answer
		fleetApi.status.mockReturnValueOnce(new Promise(resolve => (answer = resolve)))
		await mountHome()
		bus[events.FLEET_CHANGED]()
		answer({ data: { data: { role: 'none' } } })
		await flushPromises()
		expect(box('b').exists()).toBe(true)
	})

	it('remembers a folded box in this browser', async () => {
		await mountHome()
		await box('b').find('.fleet-home-toggle').trigger('click')
		wrapper.unmount()
		await mountHome()
		expect(box('b').find('.fleet-home-toggle').attributes('aria-expanded')).toBe('false')
		expect(box('b').find('#fleet-home-b').attributes('style')).toContain('display: none')
	})

	it('asks for the address of a box that has none, saves it and reads again', async () => {
		fleetApi.status.mockResolvedValue(fleetOf({ ...LAPTOP, url: '' }))
		fleetApi.renameBox.mockResolvedValue({})
		await mountHome()
		expect(box('b').findAll('a')).toHaveLength(0)
		const prompt = vi.spyOn(wrapper.vm.$buefy.dialog, 'prompt').mockImplementation(() => {})
		await box('b').find('[data-set-address]').trigger('click')
		fleetApi.status.mockResolvedValue(fleetOf(LAPTOP))
		await prompt.mock.calls[0][0].onConfirm(' http://laptop.local ')
		await flushPromises()
		expect(fleetApi.renameBox).toHaveBeenCalledWith('b', { url: 'http://laptop.local' })
		expect(box('b').findAll('a')).toHaveLength(2)
		// a mistyped one can be corrected
		await box('b').find('[data-set-address]').trigger('click')
		expect(prompt.mock.calls[1][0].inputAttrs.value).toBe('http://laptop.local')
	})
})
