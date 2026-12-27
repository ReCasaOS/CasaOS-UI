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
import { monitorsStatus, refresh, resetMonitorsStatus } from '@/service/monitorsStatus'

vi.mock('@/service/monitors', () => ({ listMonitors: vi.fn(() => Promise.resolve([])), createMonitor: vi.fn(() => Promise.resolve({})), deleteMonitor: vi.fn(() => Promise.resolve()) }))
vi.mock('@/components/settings/MonitorsModal.vue', () => ({ default: { name: 'MonitorsModal', render: () => null } }))
vi.mock('@/components/Logs/entry', async importOriginal => ({ ...await importOriginal(), openLogs: vi.fn(), hasLogs: vi.fn(() => Promise.resolve(true)) }))
vi.mock('@/service/backupStatus', () => ({ backupStatus: { states: [], ok: false }, refresh: vi.fn() }))
vi.mock('@/service/publicShare', () => ({ publicShare: { status: null, ok: false }, refresh: vi.fn() }))
vi.mock('@/service/vulnScan', () => ({ vulnScan: { apps: {}, ok: false }, refresh: vi.fn() }))
vi.mock('@/assets/lang', async () => ({ default: { en_us: (await import('@/assets/lang/en_US.json')).default } }))

const OWNER = { canWrite: true, isAdmin: true }
const WRITER = { canWrite: true, isAdmin: false }
const LINK = { name: 'Nas', app_type: 'LinkApp', hostname: 'http://NAS.local:80', title: { en_us: 'Nas' } }
const seen = { id: 'n1', name: 'Nas', url: 'http://nas.local/', status: 'up', code: 200, ms: 5, checked: '2026-12-20T10:00:00Z' }
// the link as it is once it made that monitor
const OWNED = { ...LINK, monitor_id: 'n1' }

async function card(role = OWNER, item = LINK) {
	// the account's list, as the box keeps it
	let saved = JSON.stringify([item])
	const users = {
		getLinkAppDetail: vi.fn(() => Promise.resolve({ data: { data: JSON.parse(saved) } })),
		saveLinkAppDetail: vi.fn((json) => {
			saved = json
			return Promise.resolve({ data: { success: 200 } })
		}),
	}
	const buefy = { toast: { open: vi.fn() }, modal: { open: vi.fn() } }
	const bus = { $on: vi.fn(), $off: vi.fn(), $emit: vi.fn() }
	const wrapper = mount(AppCard, {
		props: { item, compact: true },
		global: {
			plugins: [Buefy, i18n],
			provide: { homeShowFiles: () => {}, openAppStore: () => {} },
			mocks: { $baseIp: 'localhost', $messageBus: () => {}, $EventBus: bus, $api: { users }, $store: { getters: { ...role, canReadModule: () => true } } },
		},
		attachTo: document.body,
	})
	// after Buefy installed its own
	wrapper.vm.$.appContext.config.globalProperties.$buefy = buefy
	await flushPromises()
	return { wrapper, bus, buefy, list: () => JSON.parse(saved) }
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
		['Online · nas.local', {}],
		['Unreachable · nas.local', { status: 'down', since: 'nonsense' }],
		['Pending · nas.local', { status: 'pending', checked: undefined }],
		// one or two failed reads: still 'up', and said as the Addresses panel says it
		['No answer · nas.local', { code: 0, error: 'no answer in time' }],
		['Answered 503 · nas.local', { code: 503, error: 'answered 503' }],
	])('says %s', async (text, read) => {
		listMonitors.mockResolvedValue([{ ...seen, ...read }])
		const { wrapper } = await card(OWNER, OWNED)
		expect(note(wrapper)).toBe(text)
		expect(entry().textContent.trim()).toBe('Stop watching')
	})

	it('says since when it is unreachable', async () => {
		listMonitors.mockResolvedValue([{ ...seen, status: 'down', since: new Date().toISOString() }])
		const { wrapper } = await card()
		expect(note(wrapper)).toMatch(/^Unreachable since \d/)
	})

	it('creates the monitor from the link, keeps its id with the link, then tells the home card', async () => {
		createMonitor.mockResolvedValue({ id: 'n1' })
		const { wrapper, bus, list } = await card()
		expect(note(wrapper)).toBe('Link · nas.local')
		listMonitors.mockResolvedValue([{ ...seen, status: 'pending', checked: undefined }])
		entry().click()
		await flushPromises()
		expect(createMonitor).toHaveBeenCalledWith({ name: 'Nas', url: 'http://NAS.local:80', insecure_tls: false })
		expect(list()[0].monitor_id).toBe('n1')
		expect(bus.$emit).toHaveBeenCalledWith(events.MONITORS_CHANGED)
		expect(bus.$emit).toHaveBeenCalledWith(events.RELOAD_APP_LIST)
		expect(note(wrapper)).toBe('Pending · nas.local')
		expect(entry().textContent.trim()).toBe('Stop watching')
	})

	it('takes the id the list brings back over the one it wrote itself', async () => {
		createMonitor.mockResolvedValue({ id: 'n1' })
		const { wrapper } = await card()
		entry().click()
		await flushPromises()
		// the address was then changed in the link's panel, which watches the new one under a new id
		listMonitors.mockResolvedValue([{ ...seen, id: 'n2', url: 'http://nas.local:5000' }])
		await wrapper.setProps({ item: { ...LINK, hostname: 'http://nas.local:5000', monitor_id: 'n2' } })
		await refresh({ force: true })
		await flushPromises()
		expect(entry().textContent.trim()).toBe('Stop watching')
	})

	it('ignores a Watch answer that comes after the link was changed', async () => {
		let answer
		createMonitor.mockReturnValue(new Promise(resolve => answer = resolve))
		const { wrapper, list } = await card()
		entry().click()
		await flushPromises()
		await wrapper.setProps({ item: { ...LINK, hostname: 'http://nas.local:5000', monitor_id: 'n2' } })
		listMonitors.mockResolvedValue([{ ...seen, id: 'n2', url: 'http://nas.local:5000' }])
		answer({ id: 'n1' })
		await flushPromises()
		expect(list()[0].monitor_id).toBe('n1')
		expect(entry().textContent.trim()).toBe('Stop watching')
	})

	it('removes the monitor again when its id cannot be kept', async () => {
		createMonitor.mockResolvedValue({ id: 'n1' })
		const { wrapper, buefy } = await card()
		wrapper.vm.$api.users.saveLinkAppDetail.mockRejectedValue(new Error('disk full'))
		entry().click()
		await flushPromises()
		expect(deleteMonitor).toHaveBeenCalledWith('n1')
		expect(buefy.toast.open).toHaveBeenCalled()
	})

	it('leaves the # part out, which the box refuses', async () => {
		createMonitor.mockResolvedValue({ id: 'n1' })
		await card(OWNER, { ...LINK, hostname: 'http://ha.lan/#/lovelace' })
		entry().click()
		await flushPromises()
		expect(createMonitor).toHaveBeenCalledWith({ name: 'Nas', url: 'http://ha.lan/', insecure_tls: false })
	})

	it('stops watching: deletes its own monitor and forgets the id', async () => {
		listMonitors.mockResolvedValue([seen])
		const { wrapper, list } = await card(OWNER, OWNED)
		deleteMonitor.mockImplementation(() => {
			listMonitors.mockResolvedValue([])
			return Promise.resolve()
		})
		entry().click()
		await flushPromises()
		expect(deleteMonitor).toHaveBeenCalledWith('n1')
		expect(list()[0]).not.toHaveProperty('monitor_id')
		expect(note(wrapper)).toBe('Link · nas.local')
	})

	it('deletes nothing when the monitor was given another address since the card read it', async () => {
		listMonitors.mockResolvedValue([seen])
		await card(OWNER, OWNED)
		listMonitors.mockResolvedValue([{ ...seen, url: 'http://elsewhere.lan' }])
		entry().click()
		await flushPromises()
		expect(deleteMonitor).not.toHaveBeenCalled()
	})

	it.each([['no id', LINK], ['another id', { ...LINK, monitor_id: 'gone' }]])('only shows an address the Settings window watches (%s), and opens that window', async (_, item) => {
		listMonitors.mockResolvedValue([seen])
		const { wrapper, buefy } = await card(OWNER, item)
		expect(note(wrapper)).toBe('Online · nas.local')
		expect(entry()).toBeNull()
		const settings = document.body.querySelector('[data-watched-settings]')
		expect(settings.textContent.trim()).toBe('Watched in Settings')
		settings.click()
		await vi.dynamicImportSettled()
		await flushPromises()
		expect(buefy.modal.open.mock.calls[0][0].component.name).toBe('MonitorsModal')
		expect(deleteMonitor).not.toHaveBeenCalled()
	})

	it('takes its own monitor with it when the link is deleted', async () => {
		listMonitors.mockResolvedValue([seen])
		const { wrapper, list } = await card(OWNER, OWNED)
		wrapper.vm.uninstallApp(true)
		await flushPromises()
		expect(list()).toEqual([])
		expect(deleteMonitor).toHaveBeenCalledWith('n1')
	})

	it('takes the monitor of a watch started in another tab, from the entry the list holds', async () => {
		listMonitors.mockResolvedValue([seen])
		const { wrapper } = await card()
		// the card was drawn before that watch: its own entry has no id
		wrapper.vm.$api.users.getLinkAppDetail.mockResolvedValueOnce({ data: { data: [OWNED] } })
		wrapper.vm.uninstallApp(true)
		await flushPromises()
		expect(deleteMonitor).toHaveBeenCalledWith('n1')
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
		const { wrapper } = await card(WRITER, OWNED)
		expect(entry()).toBeNull()
		expect(document.body.querySelector('[data-watched-settings]')).toBeNull()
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

	it('one timer reads once a minute for all the cards, while the page is seen and one is there', async () => {
		vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] })
		const first = (await card()).wrapper
		const second = (await card()).wrapper
		expect(listMonitors).toHaveBeenCalledTimes(1)
		await vi.advanceTimersByTimeAsync(60000)
		expect(listMonitors).toHaveBeenCalledTimes(2)
		// the home card read a moment ago: the tick does not read again
		await vi.advanceTimersByTimeAsync(59000)
		await refresh()
		await vi.advanceTimersByTimeAsync(1000)
		expect(listMonitors).toHaveBeenCalledTimes(3)
		const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
		await vi.advanceTimersByTimeAsync(120000)
		expect(listMonitors).toHaveBeenCalledTimes(3)
		hidden.mockRestore()
		first.unmount()
		second.unmount()
		await vi.advanceTimersByTimeAsync(120000)
		expect(listMonitors).toHaveBeenCalledTimes(3)
		vi.useRealTimers()
	})
})
