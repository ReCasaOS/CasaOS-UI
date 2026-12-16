// The three blocks of the desktop a person may move: the clock (with its chips), the column of the
// owner's API cards and the This box panel. A moved block is kept as a cell of the icons' grid
// (layout.places[name] = { col, row }, layout/schema.js); one never moved stays where its CSS puts it.
// Icons are neither dropped nor drawn on the cells a block covers.
import { CELL_H, CELL_W } from './ui/DesktopGrid.vue'

// each block on the desktop (DesktopRoot.vue, ui/DesktopWidgets.vue, ui/ThisBoxPanel.vue)
export const BLOCK_SELECTORS = { clock: '.dk-clock-place', cards: '.dk-widgets', thisBox: '.dk-box' }
// below this width (and on a phone) the blocks stay where the CSS puts them and cover no cell, as before
export const WIDE = 1100
// the grid's first cell (ui/DesktopGrid.vue .dk-grid)
const LEFT = 24
const TOP = 28
// the right margin of the clock and of the This box panel where their CSS puts them; a block on its last column is drawn flush right at it
export const RIGHT = 64

const key = (col, row) => `${col}:${row}`

/**
 * The grid's cells a block's box covers, even in part (a cell with its gap: 106 × 118 px).
 * @param {{x: number, y: number, w: number, h: number}|null} rect the block, from the desktop's top left
 * @returns {string[]} the cells, as "col:row"
 */
export function cellsUnder(rect) {
	if (!rect || !(rect.w > 0) || !(rect.h > 0))
		return []
	const cells = []
	const lastCol = Math.floor((rect.x + rect.w - 1 - LEFT) / CELL_W)
	const lastRow = Math.floor((rect.y + rect.h - 1 - TOP) / CELL_H)
	for (let col = Math.max(0, Math.floor((rect.x - LEFT) / CELL_W)); col <= lastCol; col++) {
		for (let row = Math.max(0, Math.floor((rect.y - TOP) / CELL_H)); row <= lastRow; row++)
			cells.push(key(col, row))
	}
	return cells
}

/**
 * Where a block is drawn: its place, brought in when a smaller window would cut it. For display
 * only: the place kept in the layout does not change, and a bigger window shows it there again.
 * @param {{col: number, row: number}} place the place kept
 * @param {{w: number, h: number}} size the block's size in px (0 while not measured)
 * @param {number} cols columns of the window
 * @param {number} rows rows of the window (gridRows)
 * @returns {{col: number, row: number}} the cell its top left is drawn on
 */
export function shownPlace(place, size, cols, rows) {
	return {
		col: Math.max(0, Math.min(place.col, cols - Math.ceil(size.w / CELL_W))),
		row: Math.max(0, Math.min(place.row, rows - Math.ceil(size.h / CELL_H))),
	}
}

/**
 * The cell a block dropped with its top left there is kept on: the nearest.
 * @param {number} x px from the desktop's left
 * @param {number} y px from the desktop's top
 * @returns {{col: number, row: number}} the cell
 */
export function placeAt(x, y) {
	return { col: Math.max(0, Math.round((x - LEFT) / CELL_W)), row: Math.max(0, Math.round((y - TOP) / CELL_H)) }
}

/**
 * Whether a block sits on the last column it can take: drawn flush right, not on a cell's left edge,
 * so it can reach the window's right side whatever the grid's leftover.
 * @param {{col: number}} shown the cell it is drawn on (shownPlace)
 * @param {{w: number}} size the block's size in px (0 while not measured)
 * @param {number} cols columns of the window
 * @returns {boolean} true on the last column
 */
export const onLastColumn = (shown, size, cols) => size.w > 0 && shown.col === cols - Math.ceil(size.w / CELL_W)

// the block's top left on its cell, in place of its CSS corner; flush right on its last column
export function placeStyle({ col, row }, flushRight = false) {
	const top = `${TOP + row * CELL_H}px`
	return flushRight ? { right: `${RIGHT}px`, left: 'auto', top } : { left: `${LEFT + col * CELL_W}px`, top, right: 'auto' }
}
