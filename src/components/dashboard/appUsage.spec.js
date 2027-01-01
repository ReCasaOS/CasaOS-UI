import { describe, expect, it } from 'vitest'
import { topApps } from './appUsage'

function stats(total, system) {
	return { cpu_stats: { cpu_usage: { total_usage: total }, system_cpu_usage: system } }
}
function app(title, { cpu = 0, mem, cache = {} } = {}) {
	return {
		title,
		icon: `${title}.png`,
		data: { ...stats(cpu, 999), memory_stats: mem === undefined ? {} : { usage: mem, stats: cache } },
		previous: stats(0, 0),
	}
}

describe('topApps', () => {
	it('orders by CPU and by memory on their own', () => {
		const { cpu, mem } = topApps([app('a', { cpu: 10, mem: 500 }), app('b', { cpu: 500, mem: 100 })])
		expect(cpu.map(x => [x.title, x.usage])).toEqual([['b', 50], ['a', 1]])
		expect(mem.map(x => [x.title, x.usage])).toEqual([['a', 500], ['b', 100]])
	})

	it.each(['inactive_file', 'cache', 'total_inactive_file'])('leaves the %s out of the memory', (key) => {
		expect(topApps([app('a', { mem: 500, cache: { [key]: 200 } })]).mem[0].usage).toBe(300)
	})

	it('says 0 with no sample before, no memory figures, or a counter that went back', () => {
		const first = { ...app('a', { cpu: 10 }), previous: null }
		const restarted = { ...app('b'), previous: stats(50, 0) }
		expect(topApps([first, restarted]).cpu.map(x => x.usage)).toEqual([0, 0])
		expect(topApps([first]).mem[0].usage).toBe(0)
	})

	it('keeps 8 apps, and takes an empty answer', () => {
		expect(topApps(Array.from({ length: 12 }, (_, i) => app(`a${i}`))).cpu).toHaveLength(8)
		expect(topApps(null)).toEqual({ cpu: [], mem: [] })
	})
})
