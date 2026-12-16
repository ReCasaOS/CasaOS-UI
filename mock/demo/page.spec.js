import { afterEach, describe, expect, it, vi } from 'vitest'
import { demoBus, utilizationEvent, waitForWorker } from './page.js'

function fakeWorker({ controller = null, active = true } = {}) {
	const listeners = {}
	return {
		controller,
		register: vi.fn(async () => ({ active: active ? {} : null })),
		addEventListener: (event, listener) => { (listeners[event] ??= []).push(listener) },
		fire: (event, payload) => (listeners[event] ?? []).forEach(listener => listener(payload)),
	}
}

function fakePage(stored = {}) {
	const storage = new Map(Object.entries(stored))
	return {
		sessionStorage: { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v), removeItem: k => storage.delete(k) },
		location: { reload: vi.fn() },
		storage,
	}
}

describe('the demo page', () => {
	afterEach(() => {
		vi.useRealTimers()
	})

	it('goes on at once when the worker already controls the page', async () => {
		const page = fakePage({ 'recasaos-demo-reloaded': '1' })
		await waitForWorker(fakeWorker({ controller: {} }), page)
		expect(page.location.reload).not.toHaveBeenCalled()
		expect(page.storage.size).toBe(0)
	})

	it('reloads once after a hard reload, which leaves an active worker out of the page', async () => {
		const page = fakePage()
		waitForWorker(fakeWorker({ active: true }), page)
		await vi.waitFor(() => expect(page.location.reload).toHaveBeenCalledTimes(1))
	})

	it('does not reload twice: it waits for the worker instead', async () => {
		const page = fakePage({ 'recasaos-demo-reloaded': '1' })
		const sw = fakeWorker({ active: true })
		let done = false
		waitForWorker(sw, page).then(() => {
			done = true
		})
		await Promise.resolve()
		await Promise.resolve()
		expect(page.location.reload).not.toHaveBeenCalled()
		expect(done).toBe(false)
		sw.fire('controllerchange')
		await vi.waitFor(() => expect(done).toBe(true))
	})

	it('waits for a first worker to take the page', async () => {
		const page = fakePage()
		const sw = fakeWorker({ active: false })
		const ready = waitForWorker(sw, page)
		await vi.waitFor(() => expect(sw.register).toHaveBeenCalled())
		sw.fire('controllerchange')
		await ready
		expect(page.location.reload).not.toHaveBeenCalled()
	})

	it('refuses a browser without service workers', async () => {
		await expect(waitForWorker(undefined, fakePage())).rejects.toThrow(/no service worker/)
	})

	it('sends the utilization as the box\'s bus does: each figure a JSON string', () => {
		const data = { cpu: { percent: 10 }, mem: { usedPercent: 40 }, sys_disk: { size: 1 }, net: [{ name: 'eth0', bytesRecv: 0, bytesSent: 0 }] }
		const { Properties } = utilizationEvent(data, 3)
		expect(JSON.parse(Properties.sys_cpu).percent).toBeGreaterThan(0)
		expect(JSON.parse(Properties.sys_net)[0].bytesRecv).toBeGreaterThan(0)
		expect(JSON.parse(Properties.sys_disk)).toEqual({ size: 1 })
	})

	it('never lowers the network counters from one tick to the next', () => {
		const data = { cpu: { percent: 10 }, mem: { usedPercent: 40 }, sys_disk: {}, net: [{ name: 'eth0', bytesRecv: 5, bytesSent: 5 }] }
		const read = tick => JSON.parse(utilizationEvent(data, tick).Properties.sys_net)[0]
		for (let tick = 1; tick <= 20; tick++) {
			expect(read(tick).bytesRecv).toBeGreaterThan(read(tick - 1).bytesRecv)
			expect(read(tick).bytesSent).toBeGreaterThan(read(tick - 1).bytesSent)
		}
	})

	it('passes the worker\'s events to the listeners, and the utilization on a timer', async () => {
		vi.useFakeTimers()
		const sw = fakeWorker()
		const fetchJson = vi.fn(async () => ({ data: { cpu: { percent: 5 }, mem: { usedPercent: 30 }, sys_disk: {} } }))
		const bus = demoBus({ sw, every: 5000, fetchJson })
		const ends = []
		const ticks = []
		const onEnd = payload => ends.push(payload)
		bus.on('app:stop-end', onEnd)
		bus.on('casaos:system:utilization', payload => ticks.push(payload))
		sw.fire('message', { data: { demoBus: 'app:stop-end', Properties: { 'app:name': 'jellyfin' } } })
		expect(ends).toEqual([{ Properties: { 'app:name': 'jellyfin' } }])
		bus.off('app:stop-end', onEnd)
		sw.fire('message', { data: { demoBus: 'app:stop-end', Properties: {} } })
		expect(ends).toHaveLength(1)
		await vi.advanceTimersByTimeAsync(5000)
		expect(ticks.length).toBeGreaterThanOrEqual(1)
		expect(fetchJson).toHaveBeenCalledWith('/v1/sys/utilization')
	})
})
