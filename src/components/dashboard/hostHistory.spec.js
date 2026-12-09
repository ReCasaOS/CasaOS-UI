// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createHostHistory } from './hostHistory'

vi.mock('@/service/stats', () => ({ statsApi: { series: vi.fn() } }))

const pts = v => Array.from({ length: 3 }, (_, i) => [1000 + i * 5, v, v, v])
const serie = (chart, name, v) => ({ chart, name, points: pts(v) })
const response = {
	step_seconds: 5,
	series: [serie('cpu', 'total', 200), serie('cpu', 'vcpus', 4)],
}

describe('createHostHistory', () => {
	beforeEach(() => vi.useFakeTimers())
	afterEach(() => vi.useRealTimers())

	it('reads once at start and again only after 60 s', async () => {
		const fetch = vi.fn().mockResolvedValue(response)
		const h = createHostHistory({ fetch, isHidden: () => false })
		h.start()
		await vi.advanceTimersByTimeAsync(59000)
		expect(fetch).toHaveBeenCalledTimes(1)
		await vi.advanceTimersByTimeAsync(1500)
		expect(fetch).toHaveBeenCalledTimes(2)
		h.stop()
	})

	it('moves to another interface from the last read, without reading again', async () => {
		const net = name => [{ chart: 'network', name: `rx:${name}`, points: pts(name === 'eth0' ? 1 : 2) }, { chart: 'network', name: `tx:${name}`, points: pts(3) }]
		const fetch = vi.fn().mockResolvedValue({ ...response, series: [...response.series, ...net('eth0'), ...net('eth1')] })
		const onChange = vi.fn()
		const h = createHostHistory({ fetch, iface: 'eth0', isHidden: () => false, onChange })
		h.start()
		await vi.advanceTimersByTimeAsync(0)
		expect(h.curves().rx.at(-1).v).toBe(1)
		onChange.mockClear()
		h.follow('eth1')
		expect(fetch).toHaveBeenCalledTimes(1)
		expect(h.available()).toBe(true)
		expect(h.curves().rx.at(-1).v).toBe(2)
		expect(h.curves().cpu).toHaveLength(3)
		expect(onChange).toHaveBeenCalled()
		h.stop()
	})

	it('keeps the live network points of an interface across a switch away and back, without reading again', async () => {
		const net = name => [{ chart: 'network', name: `rx:${name}`, points: pts(1) }, { chart: 'network', name: `tx:${name}`, points: pts(1) }]
		const fetch = vi.fn().mockResolvedValue({ ...response, series: [...response.series, ...net('eth0'), ...net('eth1')] })
		const h = createHostHistory({ fetch, iface: 'eth0', isHidden: () => false })
		h.start()
		await vi.advanceTimersByTimeAsync(0)
		h.push({ t: 1015, cpu: 30, mem: 40, rx: 7, tx: 8 })
		h.follow('eth1')
		expect(h.curves().rx.at(-1)).toEqual({ t: 1010, v: 1 })
		h.follow('eth0')
		expect(h.curves().rx.at(-1)).toEqual({ t: 1015, v: 7 })
		expect(h.curves().tx.at(-1)).toEqual({ t: 1015, v: 8 })
		expect(fetch).toHaveBeenCalledTimes(1)
		h.stop()
	})

	it('reads an interface named like an object property from the last read', async () => {
		const h = createHostHistory({ fetch: async () => response, iface: 'eth0', isHidden: () => false })
		h.start()
		await vi.advanceTimersByTimeAsync(0)
		h.follow('constructor')
		expect(h.curves().rx).toEqual([])
		expect(h.curves().tx).toEqual([])
		h.stop()
	})

	it('extends the curves with a pushed sample and tells onChange', async () => {
		const onChange = vi.fn()
		const h = createHostHistory({ fetch: async () => response, isHidden: () => false, onChange })
		h.start()
		await vi.advanceTimersByTimeAsync(0)
		expect(h.curves().cpu).toHaveLength(3)
		onChange.mockClear()
		h.push({ t: 1015, cpu: 30, mem: 40, rx: 1, tx: 2 })
		expect(h.curves().cpu.at(-1)).toEqual({ t: 1015, v: 30 })
		expect(h.curves().tx.at(-1)).toEqual({ t: 1015, v: 2 })
		expect(onChange).toHaveBeenCalled()
		h.stop()
	})

	it('extends a graphics card curve only when it already has points and the value is a number', async () => {
		const withGpu = { ...response, series: [...response.series, serie('gpu', 'load:0', 20)] }
		const h = createHostHistory({ fetch: async () => withGpu, isHidden: () => false })
		h.start()
		await vi.advanceTimersByTimeAsync(0)
		h.push({ t: 1015, cpu: 30, gpu: [55, 60] })
		expect(h.curves().gpu[0].at(-1)).toEqual({ t: 1015, v: 55 })
		expect(h.curves().gpu[0]).toHaveLength(4)
		expect(h.curves().gpu[1]).toEqual([])
		// a spell with no reading breaks the line with a null, it does not join across it
		h.push({ t: 1020, gpu: [undefined, 10] })
		expect(h.curves().gpu[0]).toHaveLength(5)
		expect(h.curves().gpu[0].at(-1)).toEqual({ t: 1020, v: null })
		expect(h.curves().gpu[1]).toEqual([])
		h.stop()
	})

	it('is unavailable with no curves after a refused read, until a read works', async () => {
		const fetch = vi.fn().mockRejectedValueOnce({ response: { status: 403 } }).mockResolvedValue(response)
		const h = createHostHistory({ fetch, isHidden: () => false })
		h.start()
		await vi.advanceTimersByTimeAsync(0)
		expect(h.available()).toBe(false)
		expect(h.curves().cpu).toEqual([])
		h.push({ t: 1015, cpu: 30 })
		expect(h.curves().cpu).toEqual([])
		await vi.advanceTimersByTimeAsync(60500)
		expect(h.available()).toBe(true)
		expect(h.curves().cpu).toHaveLength(3)
		h.stop()
	})

	it('reads nothing while the tab is hidden', async () => {
		const fetch = vi.fn().mockResolvedValue(response)
		const h = createHostHistory({ fetch, isHidden: () => true })
		h.start()
		await vi.advanceTimersByTimeAsync(120000)
		expect(fetch).not.toHaveBeenCalled()
		h.stop()
	})

	it('is unavailable until the first read has answered', async () => {
		const h = createHostHistory({ fetch: async () => response, isHidden: () => false })
		expect(h.available()).toBe(false)
		h.start()
		await vi.advanceTimersByTimeAsync(0)
		expect(h.available()).toBe(true)
		h.stop()
	})

	it('reads again on return to the tab', async () => {
		let hidden = true
		const fetch = vi.fn().mockResolvedValue(response)
		const h = createHostHistory({ fetch, isHidden: () => hidden })
		h.start()
		await vi.advanceTimersByTimeAsync(120000)
		expect(fetch).not.toHaveBeenCalled()
		hidden = false
		document.dispatchEvent(new Event('visibilitychange'))
		await vi.advanceTimersByTimeAsync(0)
		expect(fetch).toHaveBeenCalledTimes(1)
		h.stop()
		document.dispatchEvent(new Event('visibilitychange'))
		await vi.advanceTimersByTimeAsync(0)
		expect(fetch).toHaveBeenCalledTimes(1)
	})

	it('ignores a read that answers after stop', async () => {
		let answer
		const onChange = vi.fn()
		const h = createHostHistory({ fetch: () => new Promise(r => (answer = r)), isHidden: () => false, onChange })
		h.start()
		await vi.advanceTimersByTimeAsync(0)
		h.stop()
		answer(response)
		await vi.advanceTimersByTimeAsync(0)
		expect(onChange).not.toHaveBeenCalled()
		expect(h.curves().cpu).toEqual([])
	})
})
