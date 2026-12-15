// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createStatsSource, parseSample } from './source'

const cpu = { percent: 14, temperature: 46, num: 8, model: 'i5' }
const mem = { usedPercent: 45, total: 12 * 1024 ** 3, used: 5.4 * 1024 ** 3 }
const disk = { size: 256e9, used: 56e9 }
const net = at => [{ name: 'eth0', bytesSent: 1000, bytesRecv: 1000 + (at - 100) * 200000, time: at }]
const gpus = [
	{ index: 0, name: 'Intel UHD 630', state: 'ok', load: 23, temperature: 52 },
	{ index: 1, name: 'Asleep card', state: 'asleep', load: null, temperature: null },
]
const rest = (at = 100) => ({ cpu, mem, sys_disk: disk, net: net(at), gpu: gpus })
function socket(at = 100) {
	return {
		sys_cpu: JSON.stringify(cpu),
		sys_mem: JSON.stringify(mem),
		sys_disk: JSON.stringify(disk),
		sys_net: JSON.stringify(net(at)),
		sys_gpu: JSON.stringify(gpus),
	}
}

const fakeHistory = () => ({ start: vi.fn(), stop: vi.fn(), push: vi.fn(), curves: () => ({ cpu: [], mem: [] }), available: () => true })

function source({ canRead = true, canWrite = true, storage = false, clock, pick = '' } = {}) {
	const getUtilization = vi.fn(async () => ({ data: { data: rest() } }))
	// the box's own shape: { disks, avail }
	const getDiskList = vi.fn(async () => ({ data: { data: { disks: [{ name: 'sda', model: 'WD Red', smart_status: 'passed', temperature: 34, size: 4e12 }], avail: [] } } }))
	const vm = {
		$api: { sys: { getUtilization }, disks: { getDiskList } },
		$store: { state: { networkInterface: pick }, getters: { canWrite, canReadModule: m => (m === 'system' && canRead) || (m === 'storage' && storage) } },
	}
	const stats = createStatsSource({ vm, createHistory: fakeHistory, now: clock })
	return { stats, getUtilization, getDiskList }
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('a sample of the box', () => {
	it('reads the same from the socket as from the box\'s answer', () => {
		expect(parseSample(socket())).toEqual(parseSample(rest()))
	})

	it('holds the figures the desktop shows', () => {
		const sample = parseSample(rest())
		expect(sample.cpu).toEqual({ percent: 14, temperature: 46, cores: 8 })
		expect(sample.mem).toEqual({ used: mem.used, total: mem.total, percent: 45 })
		expect(sample.disk).toEqual({ used: 56e9, size: 256e9 })
	})

	it('leaves out a graphics card that is asleep or has no load', () => {
		expect(parseSample(rest()).gpus).toEqual([{ index: 0, name: 'Intel UHD 630', load: 23, temperature: 52 }])
	})

	it('copes with a box that sends no graphics card at all', () => {
		expect(parseSample({ ...rest(), gpu: undefined }).gpus).toEqual([])
	})
})

describe('the figures as they come', () => {
	it('asks nothing for an account that may not read the box\'s figures', async () => {
		const { stats, getUtilization } = source({ canRead: false })
		stats.start()
		await vi.advanceTimersByTimeAsync(30000)
		expect(stats.available).toBe(false)
		expect(getUtilization).not.toHaveBeenCalled()
		stats.stop()
	})

	it('reads once for an owner, then follows the socket', async () => {
		const { stats, getUtilization } = source()
		stats.start()
		await vi.advanceTimersByTimeAsync(30000)
		expect(getUtilization).toHaveBeenCalledTimes(1)
		expect(stats.sample.cpu.percent).toBe(14)
		stats.stop()
	})

	it('asks every 10 seconds for an account that reads the figures but gets no socket', async () => {
		const { stats, getUtilization } = source({ canWrite: false })
		stats.start()
		await vi.advanceTimersByTimeAsync(25000)
		expect(getUtilization.mock.calls.length).toBeGreaterThanOrEqual(3)
		stats.stop()
	})

	it('turns two samples into a speed', () => {
		const { stats } = source()
		stats.onSocket({ Properties: socket(100) })
		stats.onSocket({ Properties: socket(105) })
		expect(stats.speed.down).toBe(200000)
	})

	const two = at => [
		{ name: 'eth0', bytesSent: 0, bytesRecv: 0, time: at },
		{ name: 'eth1', bytesSent: 0, bytesRecv: (at - 100) * 1000, time: at, default: true },
	]
	const two_ = at => ({ sys_net: JSON.stringify(two(at)) })

	it('follows the card of the default route, not the first of the list', () => {
		const { stats } = source()
		stats.onSocket({ Properties: two_(100) })
		stats.onSocket({ Properties: two_(105) })
		expect(stats.speed.down).toBe(1000)
	})

	it('follows the card the account chose over the default route', () => {
		const { stats } = source({ pick: 'eth0' })
		stats.onSocket({ Properties: two_(100) })
		stats.onSocket({ Properties: two_(105) })
		expect(stats.speed.down).toBe(0)
		const other = source({ pick: 'eth1' })
		const swapped = at => ({ sys_net: JSON.stringify(two(at).map(card => ({ ...card, default: card.name === 'eth0' }))) })
		other.stats.onSocket({ Properties: swapped(100) })
		other.stats.onSocket({ Properties: swapped(105) })
		expect(other.stats.speed.down).toBe(1000)
		// and says which card that is, for the Task Manager's Network label
		expect(other.stats.iface).toBe('eth1')
		expect(stats.iface).toBe('eth0')
	})

	it('forgets the speed of a card that is no longer followed, but keeps it across a repeated sample', () => {
		const { stats } = source()
		stats.onSocket({ Properties: socket(100) })
		stats.onSocket({ Properties: socket(105) })
		stats.onSocket({ Properties: socket(105) })
		expect(stats.speed.down).toBe(200000)
		stats.onSocket({ Properties: two_(110) })
		expect(stats.speed).toBe(null)
	})

	it('moves to the busier card when no card is marked as the default route', () => {
		const { stats } = source()
		// eth0 is idle, eth1 moves 100000 B/s: eth1 is the one followed once it clearly leads
		const none = at => ({ sys_net: JSON.stringify(two(at).map(card => ({ ...card, default: false, bytesRecv: card.name === 'eth1' ? (at - 100) * 100000 : 0 }))) })
		for (const at of [100, 105, 110, 115])
			stats.onSocket({ Properties: none(at) })
		expect(stats.speed.down).toBe(100000)
	})

	it('drops a reply that a newer socket sample overtook', async () => {
		const { stats, getUtilization } = source()
		let answer
		getUtilization.mockImplementationOnce(() => new Promise(resolve => (answer = resolve)))
		stats.start()
		stats.onSocket({ Properties: socket(150) })
		answer({ data: { data: { ...rest(100), cpu: { ...cpu, percent: 99 } } } })
		await vi.advanceTimersByTimeAsync(0)
		expect(stats.sample.cpu.percent).toBe(14)
		stats.stop()
	})

	it('says the figures are old after 30 seconds without a sample, and new again with one', async () => {
		let t = 0
		const { stats, getUtilization } = source({ clock: () => t })
		stats.start()
		await vi.advanceTimersByTimeAsync(0)
		getUtilization.mockRejectedValue(new Error('offline'))
		stats.onSocket({ Properties: socket(100) })
		t = 31000
		await vi.advanceTimersByTimeAsync(6000)
		expect(stats.stale).toBe(true)
		stats.onSocket({ Properties: socket(140) })
		expect(stats.stale).toBe(false)
		stats.stop()
	})
	it('reads the disks once a minute for an account that may see them', async () => {
		const { stats, getDiskList } = source()
		stats.start()
		await vi.advanceTimersByTimeAsync(130000)
		expect(getDiskList.mock.calls.length).toBe(3)
		expect(stats.disks[0]).toMatchObject({ model: 'WD Red', status: 'passed', temperature: 34 })
		stats.stop()
	})

	it('reads no disks for an account without the right', async () => {
		const { stats, getDiskList } = source({ canWrite: false })
		stats.start()
		await vi.advanceTimersByTimeAsync(130000)
		expect(getDiskList).not.toHaveBeenCalled()
		stats.stop()
	})

	it('asks again once the page is shown again after being hidden', async () => {
		const { stats, getUtilization } = source({ canWrite: false })
		const hidden = Object.getOwnPropertyDescriptor(Document.prototype, 'hidden')
		let isHidden = false
		Object.defineProperty(document, 'hidden', { configurable: true, get: () => isHidden })
		stats.start()
		await vi.advanceTimersByTimeAsync(100)
		isHidden = true
		await vi.advanceTimersByTimeAsync(30000)
		const asked = getUtilization.mock.calls.length
		isHidden = false
		stats.visibilityChanged()
		await vi.advanceTimersByTimeAsync(100)
		expect(getUtilization.mock.calls.length).toBeGreaterThan(asked)
		stats.stop()
		delete document.hidden
		if (hidden)
			Object.defineProperty(Document.prototype, 'hidden', hidden)
	})

	it('does not count the time the page was hidden against the figures', async () => {
		let t = 0
		const { stats } = source({ clock: () => t })
		Object.defineProperty(document, 'hidden', { configurable: true, get: () => t > 1000 && t < 60000 })
		stats.start()
		await vi.advanceTimersByTimeAsync(0)
		stats.onSocket({ Properties: socket(100) })
		t = 2000
		stats.visibilityChanged()
		t = 120000
		stats.visibilityChanged()
		await vi.advanceTimersByTimeAsync(6000)
		expect(stats.stale).toBe(false)
		stats.stop()
		delete document.hidden
	})

	it('still calls figures old that were old before the page was hidden, and new ones new at once', async () => {
		let t = 0
		let hiddenNow = false
		const { stats, getUtilization } = source({ clock: () => t })
		Object.defineProperty(document, 'hidden', { configurable: true, get: () => hiddenNow })
		stats.start()
		await vi.advanceTimersByTimeAsync(0)
		getUtilization.mockRejectedValue(new Error('offline'))
		stats.onSocket({ Properties: socket(100) })
		t = 25000
		hiddenNow = true
		stats.visibilityChanged()
		t = 40000
		await vi.advanceTimersByTimeAsync(6000)
		t = 100000
		hiddenNow = false
		stats.visibilityChanged()
		expect(stats.stale).toBe(false)
		t = 106000
		await vi.advanceTimersByTimeAsync(6000)
		expect(stats.stale).toBe(true)
		stats.stop()
		delete document.hidden
	})

	it('asks the box itself when an owner\'s socket falls silent', async () => {
		let t = 0
		const { stats, getUtilization } = source({ clock: () => t })
		stats.start()
		await vi.advanceTimersByTimeAsync(0)
		expect(getUtilization).toHaveBeenCalledTimes(1)
		t = 31000
		await vi.advanceTimersByTimeAsync(6000)
		expect(getUtilization).toHaveBeenCalledTimes(2)
		expect(stats.stale).toBe(false)
		stats.stop()
	})

	it('does not call a box that never answered "fresh"', async () => {
		let t = 0
		const { stats, getUtilization } = source({ clock: () => t })
		getUtilization.mockRejectedValue(new Error('offline'))
		stats.start()
		await vi.advanceTimersByTimeAsync(0)
		expect(stats.stale).toBe(false)
		t = 31000
		await vi.advanceTimersByTimeAsync(6000)
		expect(stats.sample).toBe(null)
		expect(stats.stale).toBe(true)
		stats.stop()
	})

	it('shows no temperature for a box without a sensor (it says 0)', () => {
		expect(parseSample({ ...rest(), cpu: { ...cpu, temperature: 0 } }).cpu.temperature).toBe(null)
	})

	it('keeps figures that came while the page was hidden as they are', async () => {
		let t = 0
		let hiddenNow = false
		const { stats, getUtilization } = source({ clock: () => t })
		Object.defineProperty(document, 'hidden', { configurable: true, get: () => hiddenNow })
		stats.start()
		await vi.advanceTimersByTimeAsync(0)
		getUtilization.mockRejectedValue(new Error('offline'))
		hiddenNow = true
		stats.visibilityChanged()
		t = 7200000
		stats.onSocket({ Properties: socket(100) })
		hiddenNow = false
		stats.visibilityChanged()
		t = 7200000 + 31000
		await vi.advanceTimersByTimeAsync(6000)
		expect(stats.stale).toBe(true)
		stats.stop()
		delete document.hidden
	})
})
