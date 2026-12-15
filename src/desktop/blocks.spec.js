import { describe, expect, it } from 'vitest'
import { cellsUnder, placeAt, placeStyle, shownPlace } from './blocks'

describe('the cells a block covers', () => {
	it('are every cell its box touches, even in part', () => {
		// the This box panel where its CSS puts it on a 1440 px window: 356 px wide from 1020 px, 298 px down
		const cells = cellsUnder({ x: 1020, y: 298, w: 356, h: 400 })
		expect(cells).toHaveLength(16)
		expect(cells).toContain('9:2')
		expect(cells).toContain('12:5')
		expect(cells).not.toContain('8:2')
		expect(cells).not.toContain('9:1')
	})

	it('start at the grid\'s first cell for a block left of it or above it', () => {
		expect(cellsUnder({ x: 0, y: 0, w: 50, h: 50 })).toEqual(['0:0'])
	})

	it('are none for a block not drawn (hidden, not measured)', () => {
		expect(cellsUnder(null)).toEqual([])
		expect(cellsUnder({ x: 100, y: 100, w: 0, h: 300 })).toEqual([])
	})
})

describe('a moved block', () => {
	it('is kept on the cell nearest to where it was dropped', () => {
		expect(placeAt(24 + 3 * 106 + 40, 28 + 2 * 118 - 50)).toEqual({ col: 3, row: 2 })
		expect(placeAt(-200, -10)).toEqual({ col: 0, row: 0 })
	})

	it('is drawn on its cell, from the left', () => {
		expect(placeStyle({ col: 2, row: 1 })).toEqual({ left: '236px', top: '146px', right: 'auto' })
	})

	it('is drawn whole on a smaller window, its place unchanged', () => {
		const place = { col: 10, row: 4 }
		// 356 px wide takes 4 columns of 13, 230 px tall 2 rows of 5
		expect(shownPlace(place, { w: 356, h: 230 }, 13, 5)).toEqual({ col: 9, row: 3 })
		expect(shownPlace(place, { w: 356, h: 230 }, 20, 8)).toEqual(place)
		// wider than the window: at its left edge
		expect(shownPlace(place, { w: 2000, h: 10 }, 13, 5)).toEqual({ col: 0, row: 4 })
		expect(place).toEqual({ col: 10, row: 4 })
	})
})
