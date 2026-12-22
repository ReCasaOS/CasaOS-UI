import { describe, expect, it } from 'vitest'
import { chartPoints, primarySeries, sparkPath } from './historyData'

const data = { from: 0, to: 3600, stepMs: 300 }
const id = 'a'.repeat(32)
const row = { row: 1, eligible: true, inline: true, fieldRef: 'ref', label: 'Temperature' }
const config = { candidates: [row], series: [{ id, fieldRef: 'ref', kind: 'gauge' }] }
const choice = { primary: id, inline: true }
const card = { rows: [{ label: 'Text' }, { label: 'Temperature' }] }

describe('widget histories', () => {
	it('uses UTC positions and retains sparse bins without inventing observations', () => {
		expect(chartPoints(data, { points: [{ i: 0, v: -2 }, { i: 4, v: 0 }] })).toEqual([{ x: 150, y: -2 }, { x: 1350, y: 0 }])
	})
	it('breaks explicit outages and both sides of isolated points', () => {
		const points = chartPoints(data, { points: [{ i: 0, v: 3 }, { i: 1, v: null }, { i: 2, v: 5, q: 'isolated' }, { i: 3, v: 6 }] })
		expect(points.map(p => p.y)).toEqual([3, null, null, 5, null, 6])
	})
	it('handles negative, constant and empty readings in SVG', () => {
		expect(sparkPath(data, { points: [{ i: 0, v: -1 }, { i: 1, v: -1 }] })).toContain('14.00')
		expect(sparkPath(data, { points: [] })).toBe('')
		expect(sparkPath(data, { points: [{ i: 0, v: -2 }, { i: 1, v: 3 }] })).not.toContain('NaN')
	})
	it('uses only a unique visible selected static field for the inline chart', () => {
		expect(primarySeries(config, choice, card, 'Temperature').id).toBe(id)
		expect(primarySeries(config, choice, card, 'Text')).toBeNull()
		expect(primarySeries(config, { ...choice, inline: false }, card)).toBeNull()
		expect(primarySeries(config, choice, { rows: [card.rows[1], card.rows[1]] })).toBeNull()
		expect(primarySeries({ ...config, candidates: [{ row: 0, reason: 'dynamic' }, row] }, choice, card)).toBeNull()
	})
})
