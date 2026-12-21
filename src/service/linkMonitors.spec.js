// @vitest-environment happy-dom

// CasaOS#320: the monitor a link made follows the link when it is changed or deleted.
import { afterEach, describe, expect, it, vi } from 'vitest'
import business_LinkApp from '@/mixins/app/Business_LinkApp'
import { linkDeleted, linkSaved, unwatchLink, watchLink } from '@/service/linkMonitors'
import { createMonitor, deleteMonitor, listMonitors, updateMonitor } from '@/service/monitors'
import { follow, monitorsStatus, readMark, refresh, resetMonitorsStatus, share } from '@/service/monitorsStatus'

vi.mock('@/service/monitors', () => ({ listMonitors: vi.fn(), createMonitor: vi.fn(), deleteMonitor: vi.fn(), updateMonitor: vi.fn() }))

const old = { name: 'Nas', hostname: 'http://nas.local', monitor_id: 'n1', app_type: 'LinkApp' }
const moved = { ...old, hostname: 'http://nas.local:5000' }
const mine = { id: 'n1', url: 'http://nas.local/' }

function box({ isAdmin = true, list = [moved] } = {}) {
	let saved = JSON.stringify(list)
	return {
		$store: { getters: { isAdmin } },
		$t: (key, params = {}) => key.replace(/\{(\w+)\}/g, (_, name) => params[name]),
		$buefy: { toast: { open: vi.fn() } },
		$EventBus: { $emit: vi.fn() },
		$api: { users: {
			getLinkAppDetail: () => Promise.resolve({ data: { data: JSON.parse(saved) } }),
			saveLinkAppDetail: (json) => {
				saved = json
				return Promise.resolve({ data: { success: 200 } })
			},
		} },
		list: () => JSON.parse(saved),
	}
}
const toasts = vm => vm.$buefy.toast.open.mock.calls.map(call => call[0].message)
const monitors = (...list) => listMonitors.mockImplementation(() => Promise.resolve(list))

afterEach(() => {
	vi.resetAllMocks()
	resetMonitorsStatus()
})

describe('a link that is renamed', () => {
	it('has its monitor renamed, and nothing else of it changed', async () => {
		monitors({ ...mine, name: 'Nas', insecure_tls: true })
		await linkSaved(box(), old, { ...old, label: 'My NAS' })
		expect(updateMonitor).toHaveBeenCalledWith('n1', { ...mine, name: 'My NAS', insecure_tls: true })
		expect(deleteMonitor).not.toHaveBeenCalled()
		expect(createMonitor).not.toHaveBeenCalled()
	})

	it('leaves a monitor that was given another name in Settings', async () => {
		monitors({ ...mine, name: 'The big one' })
		await linkSaved(box(), old, { ...old, label: 'My NAS' })
		expect(updateMonitor).not.toHaveBeenCalled()
	})

	it('has its new address watched under its new name', async () => {
		monitors(mine)
		deleteMonitor.mockImplementation(() => Promise.resolve(monitors()))
		createMonitor.mockResolvedValue({ id: 'n2' })
		await linkSaved(box(), old, { ...moved, label: 'My NAS' })
		expect(createMonitor).toHaveBeenCalledWith({ name: 'My NAS', url: 'http://nas.local:5000', insecure_tls: false })
	})
})

describe('a link whose address changes', () => {
	it('has its monitor deleted and the new address watched', async () => {
		monitors(mine)
		deleteMonitor.mockImplementation(() => Promise.resolve(monitors()))
		createMonitor.mockResolvedValue({ id: 'n2' })
		const vm = box()
		await linkSaved(vm, old, moved)
		expect(deleteMonitor).toHaveBeenCalledWith('n1')
		expect(createMonitor).toHaveBeenCalledWith({ name: 'Nas', url: 'http://nas.local:5000', insecure_tls: false })
		expect(vm.list()[0].monitor_id).toBe('n2')
		expect(toasts(vm)).toEqual([])
	})

	it('adds no second monitor for an address the Settings window already watches', async () => {
		monitors(mine, { id: 's', url: 'http://nas.local:5000' })
		const vm = box()
		await linkSaved(vm, old, moved)
		expect(deleteMonitor).toHaveBeenCalledWith('n1')
		expect(createMonitor).not.toHaveBeenCalled()
		expect(vm.list()[0]).not.toHaveProperty('monitor_id')
	})

	it('keeps the change and says the old address is still watched when the delete fails', async () => {
		monitors(mine)
		deleteMonitor.mockRejectedValue(new Error('down'))
		const vm = box()
		await linkSaved(vm, old, moved)
		expect(toasts(vm)).toEqual(['http://nas.local is still watched. Remove it in Settings → Address monitoring.'])
		expect(createMonitor).not.toHaveBeenCalled()
		expect(vm.list()).toEqual([{ name: 'Nas', hostname: 'http://nas.local:5000', app_type: 'LinkApp' }])
	})

	it('says why when the new address is refused', async () => {
		monitors(mine)
		deleteMonitor.mockImplementation(() => Promise.resolve(monitors()))
		createMonitor.mockRejectedValue(new Error('20 at most'))
		const vm = box()
		await linkSaved(vm, old, moved)
		expect(toasts(vm)).toEqual(['The change could not be saved: 20 at most'])
		expect(vm.list()[0]).not.toHaveProperty('monitor_id')
	})

	it('does nothing when the address is the same', async () => {
		await linkSaved(box(), old, { ...old, hostname: 'http://NAS.local:80/#/x', icon: 'x' })
		expect(listMonitors).not.toHaveBeenCalled()
	})
})

describe('a deleted link', () => {
	it('takes its own monitor with it', async () => {
		monitors(mine)
		await linkDeleted(box(), old)
		expect(deleteMonitor).toHaveBeenCalledWith('n1')
	})

	it.each([['another address', { id: 'n1', url: 'http://else.lan' }], ['another id', { ...mine, id: 's' }]])('leaves a monitor with %s', async (_, monitor) => {
		monitors(monitor)
		await linkDeleted(box(), old)
		expect(deleteMonitor).not.toHaveBeenCalled()
	})

	it('says it is still watched when the list cannot be read', async () => {
		listMonitors.mockRejectedValue(new Error('unreadable'))
		const vm = box()
		await linkDeleted(vm, old)
		expect(toasts(vm)[0]).toContain('is still watched')
	})

	it('calls no monitor route for another account, nor for a link without a monitor', async () => {
		await linkDeleted(box({ isAdmin: false }), old)
		await linkSaved(box({ isAdmin: false }), old, moved)
		await linkDeleted(box(), { ...old, monitor_id: undefined })
		for (const route of [listMonitors, createMonitor, deleteMonitor])
			expect(route).not.toHaveBeenCalled()
	})
})

describe('a link changed by another session meanwhile', () => {
	it('gets no id for the address it left: the new monitor is removed', async () => {
		monitors()
		createMonitor.mockResolvedValue({ id: 'n3' })
		deleteMonitor.mockResolvedValue()
		const vm = box({ list: [moved] })
		expect(await watchLink(vm, { ...old, monitor_id: undefined }, 'Nas')).toBeNull()
		expect(deleteMonitor).toHaveBeenCalledWith('n3')
		expect(vm.list()).toEqual([moved])
	})

	it('keeps the newer id it was given', async () => {
		monitors(mine)
		deleteMonitor.mockResolvedValue()
		const vm = box({ list: [{ ...moved, monitor_id: 'n2' }] })
		await unwatchLink(vm, old)
		expect(vm.list()[0].monitor_id).toBe('n2')
	})
})

describe('the once-a-minute read', () => {
	it('is not put off by a forced read', async () => {
		vi.useFakeTimers()
		monitors()
		const stop = follow()
		await vi.advanceTimersByTimeAsync(30000)
		await refresh({ force: true })
		await vi.advanceTimersByTimeAsync(30000)
		expect(listMonitors).toHaveBeenCalledTimes(3)
		stop()
		vi.useRealTimers()
	})
})

describe('the shared list of watched addresses', () => {
	it('is read every ten seconds while an address waits for its first read, then once a minute', async () => {
		vi.useFakeTimers()
		monitors({ id: 'n1', url: 'http://nas/' })
		const stop = follow()
		await vi.advanceTimersByTimeAsync(20000)
		expect(listMonitors).toHaveBeenCalledTimes(3)
		monitors({ id: 'n1', url: 'http://nas/', status: 'up', checked: '2026-12-20T10:00:00Z' })
		await vi.advanceTimersByTimeAsync(10000)
		expect(listMonitors).toHaveBeenCalledTimes(4)
		await vi.advanceTimersByTimeAsync(50000)
		expect(listMonitors).toHaveBeenCalledTimes(4)
		await vi.advanceTimersByTimeAsync(10000)
		expect(listMonitors).toHaveBeenCalledTimes(5)
		stop()
		vi.useRealTimers()
	})

	it('takes a list read by the Settings window, over a read still on its way', async () => {
		let answer
		listMonitors.mockImplementation(() => new Promise((resolve) => {
			answer = resolve
		}))
		const late = refresh()
		await vi.waitFor(() => expect(answer).toBeTypeOf('function'))
		const seen = [{ id: 'n1', url: 'http://nas/', status: 'up', checked: '2026-12-20T10:00:00Z' }]
		share(seen, readMark())
		expect(monitorsStatus).toMatchObject({ list: seen, ok: true })
		answer([])
		await late
		expect(monitorsStatus.list).toEqual(seen)
		// and a later read is not stuck behind the one it overtook
		monitors()
		await refresh({ force: true })
		expect(monitorsStatus.list).toEqual([])
	})

	it('does not take a list read before a change made meanwhile', async () => {
		const mark = readMark()
		const made = [{ id: 'n2', url: 'http://wiki/' }]
		monitors(...made)
		// "Watch this address": the monitor is made, then the list is read again
		await refresh({ force: true })
		share([], mark)
		expect(monitorsStatus.list).toEqual(made)
	})
})

describe('the writers of the link list', () => {
	it('keep monitor_id, also through the former shape', async () => {
		const links = business_LinkApp.methods.transferLinkAppList([{ name: 'a', type: 'LinkApp', host: 'http://a', monitor_id: 'n1' }, { ...old }])
		expect(links.map(link => link.monitor_id)).toEqual(['n1', 'n1'])
	})
})
