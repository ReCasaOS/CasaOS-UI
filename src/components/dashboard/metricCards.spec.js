import { describe, expect, it } from 'vitest'
import { appendPoint, backupDays, hostCurves, latest, shortSize, sparkPath } from './metricCards'

const pts = fn => Array.from({ length: 3 }, (_, i) => [1000 + i * 5, fn(i), fn(i), fn(i)])
function serie(key, fn) {
	const slash = key.indexOf('/')
	return { chart: key.slice(0, slash), name: key.slice(slash + 1), points: pts(fn) }
}
const response = {
	step_seconds: 5,
	series: [
		serie('cpu/total', () => 200),
		serie('cpu/vcpus', () => 4),
		serie('memory/rss', () => 512),
		serie('memory/limit', () => 1024),
		serie('network/rx:eth0', () => 10),
		serie('network/tx:eth0', () => 20),
		serie('network/rx:docker0', () => 99),
		serie('disk/read', () => 7),
		serie('disk/write', i => (i === 1 ? null : 8)),
	],
}

describe('hostCurves', () => {
	it('puts cpu and memory on the scale of the whole machine', () => {
		const c = hostCurves(response, { iface: 'eth0' })
		expect(c.cpu.map(p => p.v)).toEqual([50, 50, 50])
		expect(c.mem.map(p => p.v)).toEqual([50, 50, 50])
		expect(c.rx.map(p => p.v)).toEqual([10, 10, 10])
		expect(c.tx[0]).toEqual({ t: 1000, v: 20 })
		expect(c.read[0].v).toBe(7)
	})

	it('keeps a gap as null, never 0', () => {
		expect(hostCurves(response, { iface: 'eth0' }).write.map(p => p.v)).toEqual([8, null, 8])
	})

	it('gives no network curve without an interface', () => {
		const c = hostCurves(response)
		expect(c.rx).toEqual([])
		expect(c.tx).toEqual([])
	})

	it('gives empty curves without a response', () => {
		expect(hostCurves(null)).toEqual({ cpu: [], mem: [], rx: [], tx: [], read: [], write: [], gpu: [[], []] })
	})

	it('gives a curve per graphics card, empty for a card the history does not know', () => {
		const withGpu = { ...response, series: [...response.series, serie('gpu/load:0', () => 29)] }
		const c = hostCurves(withGpu)
		expect(c.gpu).toHaveLength(2)
		expect(c.gpu[0].map(p => p.v)).toEqual([29, 29, 29])
		expect(c.gpu[1]).toEqual([])
		expect(hostCurves(response).gpu).toEqual([[], []])
	})
})

describe('appendPoint and latest', () => {
	it('caps at 180 points, oldest dropped', () => {
		let c = []
		for (let i = 0; i < 200; i++) {
			c = appendPoint(c, i, i)
		}
		expect(c).toHaveLength(180)
		expect(c[0].t).toBe(20)
	})

	it('replaces a t already present, without mutating', () => {
		const a = [{ t: 1, v: 1 }]
		const b = appendPoint(a, 1, 5)
		expect(b).toEqual([{ t: 1, v: 5 }])
		expect(a[0].v).toBe(1)
	})

	it('reads the last value', () => {
		expect(latest([{ t: 1, v: 1 }, { t: 2, v: 3 }])).toBe(3)
		expect(latest([])).toBeNull()
	})
})

describe('backupDays', () => {
	const now = new Date(2026, 11, 7, 12, 0).getTime()
	const at = (day, h, m = 0) => new Date(2026, 11, day, h, m).toISOString()
	const run = (day, h, m, over = {}) => ({ app: 'A', destination: 'd1', started_at: at(day, h, m), error: '', ...over })
	const states = runs => backupDays(runs, now).map(d => d.state)

	it('returns seven days, oldest first, in local dates', () => {
		const days = backupDays([run(1, 1)], now)
		expect(days.map(d => d.date)).toEqual(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07'])
	})

	it('a backup stopped by hand is not a failed day', () => {
		// AM's ErrStoppedFromInterface, as wasStopped reads it
		const STOPPED = 'stopped from the interface'
		expect(states([run(7, 2, 0, { error: `${STOPPED}: by the user` }), run(1, 1)])[6]).toBe('none')
		expect(states([run(7, 3, 0), run(7, 2, 0, { app: 'B', error: STOPPED })])[6]).toBe('ok')
	})

	it('a failure then a success for another app stays failed', () => {
		expect(states([run(7, 2, 10, { app: 'B' }), run(7, 2, 0, { error: 'x' }), run(1, 1)])[6]).toBe('failed')
	})

	it('a failure redone for the same app and destination is ok', () => {
		expect(states([run(7, 3), run(7, 2, 0, { error: 'x' }), run(1, 1)])[6]).toBe('ok')
	})

	it('a success then a later failure the same day is failed', () => {
		expect(states([run(7, 3, 0, { error: 'x' }), run(7, 2), run(1, 1)])[6]).toBe('failed')
	})

	it('ignores restores', () => {
		expect(states([run(7, 2, 0, { error: 'x', restore: true }), run(1, 1)])[6]).toBe('none')
	})

	it('an old restore makes the days after it none, not unknown', () => {
		const s = states([run(2, 1, 0, { restore: true }), run(5, 1)])
		expect(s.slice(0, 1)).toEqual(['unknown'])
		expect(s.slice(1, 4)).toEqual(['none', 'none', 'none'])
	})

	it('is unknown before the oldest run and none on a quiet day since', () => {
		const s = states([run(4, 1)])
		expect(s.slice(0, 3)).toEqual(['unknown', 'unknown', 'unknown'])
		expect(s.slice(3)).toEqual(['ok', 'none', 'none', 'none'])
	})

	it('is unknown everywhere without runs', () => {
		expect(states([])).toEqual(Array.from({ length: 7 }).fill('unknown'))
	})
})

describe('sparkPath', () => {
	const box = { width: 100, height: 20, max: 100 }
	it('starts a new segment after a gap', () => {
		const d = sparkPath([{ t: 0, v: 10 }, { t: 5, v: null }, { t: 10, v: 20 }], box)
		expect(d.match(/M/g)).toHaveLength(2)
		expect(d).not.toContain('NaN')
	})

	it('is empty without points', () => {
		expect(sparkPath([], box)).toBe('')
	})

	it('puts the maximum at the top and zero at the bottom', () => {
		expect(sparkPath([{ t: 0, v: 100 }, { t: 1, v: 0 }], box)).toBe('M0 0L100 20')
	})
})

describe('shortSize', () => {
	it('keeps three significant digits', () => {
		expect(shortSize(252 * 1024 ** 2, 'en')).toBe('252 MB')
		expect(shortSize(23.4 * 1024 ** 3, 'en')).toBe('23.4 GB')
		expect(shortSize(null, 'en')).toBe('-')
		expect(shortSize(1000 * 1024 ** 2, 'en')).toBe('1,000 MB')
		expect(shortSize(1020 * 1024 ** 2, 'en')).toBe('0.996 GB')
		expect(shortSize(1023 * 1024 ** 2, 'en')).toBe('0.999 GB')
	})
})
