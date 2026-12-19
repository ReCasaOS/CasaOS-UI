// @vitest-environment happy-dom

// CasaOS#320 lot 2: the owner can watch the address of an external link, and its card says what the box last read of it.
import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { afterEach, describe, expect, it, vi } from 'vitest'
import AppCard from '@/components/Apps/AppCard.vue'
import events from '@/events/events'
import { monitorFor } from '@/mixins/app/linkAddress'
import i18n from '@/plugins/i18n'
import { createMonitor, deleteMonitor, listMonitors } from '@/service/monitors'
import { monitorsStatus, resetMonitorsStatus } from '@/service/monitorsStatus'

vi.mock('@/service/monitors', () => ({ listMonitors: vi.fn(() => Promise.resolve([])), createMonitor: vi.fn(() => Promise.resolve({})), deleteMonitor: vi.fn(() => Promise.resolve()) }))
vi.mock('@/components/Logs/entry', async importOriginal => ({ ...await importOriginal(), openLogs: vi.fn(), hasLogs: vi.fn(() => Promise.resolve(true)) }))
vi.mock('@/service/backupStatus', () => ({ backupStatus: { states: [], ok: false }, refresh: vi.fn() }))
vi.mock('@/service/publicShare', () => ({ publicShare: { status: null, ok: false }, refresh: vi.fn() }))
vi.mock('@/service/vulnScan', () => ({ vulnScan: { apps: {}, ok: false }, refresh: vi.fn() }))
vi.mock('@/assets/lang', () => ({ default: { en_us: {} } }))

const OWNER = { canWrite: true, isAdmin: true }
const WRITER = { canWrite: true, isAdmin: false }
const LINK = { name: 'Nas', app_type: 'LinkApp', hostname: 'http://NAS.local:80', title: { en_us: 'Nas' } }
const seen = { id: 'n1', name: 'Nas', url: 'http://nas.local/', status: 'up' }

async function card(role = OWNER, item = LINK) {
	const bus = { $on: vi.fn(), $off: vi.fn(), $emit: vi.fn() }
	const wrapper = mount(AppCard, {
		props: { item, compact: true },
		global: {
			plugins: [Buefy, i18n],
			provide: { homeShowFiles: () => {}, openAppStore: () => {} },
			mocks: { $baseIp: 'localhost', $messageBus: () => {}, $EventBus: bus, $store: { getters: { ...role, canReadModule: () => true } } },
		},
		attachTo: document.body,
	})
	await flushPromises()
	return { wrapper, bus }
}

const note = wrapper => wrapper.find('[data-link-note]').text()
const entry = () => document.body.querySelector('[data-watch]')

afterEach(() => {
	document.body.innerHTML = ''
	resetMonitorsStatus()
	vi.clearAllMocks()
	listMonitors.mockImplementation(() => Promise.resolve([]))
})

describe('monitorFor', () => {
	it('matches an address as URL reads it, and nothing else', () => {
		const list = [null, { url: 'not an address' }, seen]
		for (const url of ['http://nas.local', 'http://NAS.local:80/', 'HTTP://nas.local'])
			expect(monitorFor(list, url)).toBe(seen)
		for (const url of ['https://nas.local', 'http://nas.local:5000', 'http://nas.local/docs', null, ''])
			expect(monitorFor(list, url)).toBeNull()
		expect(monitorFor(undefined, 'http://nas.local')).toBeNull()
		expect(monitorFor(list, 'http://nas.local/#/home')).toBe(seen)
	})
})

describe('a watched external link (CasaOS#320)', () => {
	it.each([
		['Online · nas.local', { status: 'up' }],
		['Unreachable · nas.local', { status: 'down', since: 'nonsense' }],
		['Pending · nas.local', { status: 'pending' }],
	])('says %s', async (text, read) => {
		listMonitors.mockResolvedValue([{ ...seen, ...read }])
		const { wrapper } = await card()
		expect(note(wrapper)).toBe(text)
		expect(entry().textContent.trim()).toBe('Stop watching')
	})

	it('says since when it is unreachable', async () => {
		listMonitors.mockResolvedValue([{ ...seen, status: 'down', since: new Date().toISOString() }])
		const { wrapper } = await card()
		expect(note(wrapper)).toMatch(/^Unreachable since \{time\}|^Unreachable since \d/)
	})

	it('creates the monitor from the link, then tells the home card', async () => {
		const { wrapper, bus } = await card()
		expect(note(wrapper)).toBe('Link · nas.local')
		listMonitors.mockResolvedValue([{ ...seen, status: 'pending' }])
		entry().click()
		await flushPromises()
		expect(createMonitor).toHaveBeenCalledWith({ name: 'Nas', url: 'http://NAS.local:80', insecure_tls: false })
		expect(bus.$emit).toHaveBeenCalledWith(events.MONITORS_CHANGED)
		expect(note(wrapper)).toBe('Pending · nas.local')
	})

	it('leaves the # part out, which the box refuses', async () => {
		await card(OWNER, { ...LINK, hostname: 'http://ha.lan/#/lovelace' })
		entry().click()
		await flushPromises()
		expect(createMonitor).toHaveBeenCalledWith({ name: 'Nas', url: 'http://ha.lan/', insecure_tls: false })
	})

	it('deletes the monitor of this address', async () => {
		listMonitors.mockResolvedValue([seen])
		const { wrapper } = await card()
		listMonitors.mockResolvedValue([])
		entry().click()
		await flushPromises()
		expect(deleteMonitor).toHaveBeenCalledWith('n1')
		expect(note(wrapper)).toBe('Link · nas.local')
	})

	it('reads again when the addresses change elsewhere, and stops listening with the card', async () => {
		const { wrapper, bus } = await card()
		const [event, reread] = bus.$on.mock.calls.find(call => call[0] === events.MONITORS_CHANGED)
		listMonitors.mockResolvedValue([seen])
		await reread()
		await flushPromises()
		expect(note(wrapper)).toBe('Online · nas.local')
		wrapper.unmount()
		expect(bus.$off).toHaveBeenCalledWith(event, reread)
	})

	it('offers nothing to another account, and reads nothing for it', async () => {
		monitorsStatus.list = [seen]
		monitorsStatus.ok = true
		const { wrapper } = await card(WRITER)
		expect(entry()).toBeNull()
		expect(note(wrapper)).toBe('Link · nas.local')
		expect(listMonitors).not.toHaveBeenCalled()
	})

	it('offers nothing while the list cannot be read, for a bad address, or on another kind of app', async () => {
		listMonitors.mockRejectedValue(new Error('400'))
		await card()
		expect(entry()).toBeNull()
		document.body.innerHTML = ''
		resetMonitorsStatus()
		listMonitors.mockResolvedValue([])
		await card(OWNER, { ...LINK, hostname: 'javascript:alert(1)' })
		expect(entry()).toBeNull()
		await card(OWNER, { name: 'x', app_type: 'v2app', status: 'running', title: { en_us: 'x' } })
		expect(entry()).toBeNull()
	})

	it('one read a minute for all the cards', async () => {
		await card()
		await card()
		expect(listMonitors).toHaveBeenCalledTimes(1)
	})
})
