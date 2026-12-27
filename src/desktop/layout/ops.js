// Changes to an account's desktop layout. Each returns a new layout and leaves the one it was
// given as it was, so a component can compare, undo or save it.
import { OPEN_IN } from './schema'

// desktop cells are 112 px tall with a 6 px gap, from 28 px down, above a 52 px taskbar
export function gridRows(height) {
	return Math.max(1, Math.floor((height - 60 - 28) / 118))
}

const newId = () => `i${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`
const cellTaken = (items, col, row) => items.some(item => item.col === col && item.row === row)
// no cell is under a block (blocks.js): what a desktop without blocks gives
const NONE = new Set()

// the first `count` cells down each column, then the next, without those under a block
function freeCells(count, rows, blocked) {
	rows = Math.max(1, rows | 0)
	const cells = []
	for (let i = 0; cells.length < count; i++) {
		const cell = { col: Math.floor(i / rows), row: i % rows }
		if (!blocked.has(`${cell.col}:${cell.row}`))
			cells.push(cell)
	}
	return cells
}

function firstFreeCell(items, rows) {
	// a grid with no rows (not measured yet) still has one
	rows = Math.max(1, rows | 0)
	for (let col = 0; ; col++) {
		for (let row = 0; row < rows; row++) {
			if (!cellTaken(items, col, row))
				return { col, row }
		}
	}
}

/**
 * @param {object} layout the account's layout
 * @param {{kind: string, ref: string, id?: string}} item what to place
 * @param {{col: number, row: number}} [cell] where, when it is free
 * @param {number} rows rows of the desktop (gridRows)
 * @returns {object} a new layout
 */
export function placeItem(layout, item, cell, rows) {
	const items = layout.desktop.items
	const where = cell && !cellTaken(items, cell.col, cell.row) ? cell : firstFreeCell(items, rows)
	return { ...layout, desktop: { items: [...items, { id: item.id || newId(), kind: item.kind, ref: item.ref, ...where }] } }
}

export function placed(layout) {
	const refs = new Set(layout.desktop.items.filter(item => item.kind === 'app').map(item => item.ref))
	for (const folder of Object.values(layout.folders))
		folder.items.forEach(ref => refs.add(ref))
	return refs
}

/**
 * What the desktop remembers an app by. A container or an older app is named by its Docker id, which
 * changes each time it is made again (an update by hand, Watchtower): it is remembered by its
 * container name, its title.
 * @param {object} item a grid item
 * @returns {string} the app's name, or `docker:<container name>`
 */
export function metKey(item) {
	if (item?.app_type !== 'container' && item?.app_type !== 'v1app')
		return item?.name
	const name = Object.values(item.title || {})[0]
	return name ? `docker:${name}` : item.name
}

const keyOf = app => (app.kind === 'app' ? metKey(app.raw || { name: app.ref }) : app.ref)

/**
 * An app or link that came after the desktop was made (installed, imported, a container started by
 * hand) gets an icon, once: one the person took off the desktop stays off. A desktop that has not
 * counted its apps yet (made or saved before this) counts every one that exists, shown or not, and
 * places nothing.
 * @param {object} layout the account's layout, already pruned
 * @param {object[]} catalog the account's whole DesktopApps list (never an incomplete one)
 * @param {Set<string>|null} met one key per app or link that exists, shown or not (loadCatalog): a
 *   container by its name only, so the count holds one entry per app
 * @param {number} rows rows of the desktop (gridRows)
 * @returns {object} a new layout, or the one given when nothing changed
 */
export function placeNew(layout, catalog, met, rows) {
	const shown = catalog.filter(app => app.kind === 'app' || app.kind === 'link')
	const before = layout.known
	// an app hidden now but still there stays known: shown again, it is not new
	const kept = before ? before.filter(key => met?.has(key)) : [...(met || [])]
	const known = [...new Set([...shown.map(keyOf), ...kept])]
	let next = layout
	if (before) {
		const seen = new Set(before)
		const on = placed(layout)
		for (const app of shown) {
			if (!seen.has(keyOf(app)) && !on.has(app.ref))
				next = placeItem(next, { kind: 'app', ref: app.ref }, undefined, rows)
		}
	}
	if (before && before.length === known.length && known.every(ref => before.includes(ref)) && next === layout)
		return layout
	return { ...next, known }
}

export function moveItem(layout, id, cell) {
	const moving = layout.desktop.items.find(item => item.id === id)
	if (!moving)
		return layout
	const items = layout.desktop.items.map((item) => {
		if (item.id === id)
			return { ...item, col: cell.col, row: cell.row }
		if (item.col === cell.col && item.row === cell.row)
			return { ...item, col: moving.col, row: moving.row }
		return item
	})
	return { ...layout, desktop: { items } }
}

export function removeItem(layout, id) {
	return { ...layout, desktop: { items: layout.desktop.items.filter(item => item.id !== id) } }
}

const withoutAppIcon = (items, ref) => items.filter(item => !(item.kind === 'app' && item.ref === ref))

/**
 * @returns {{layout: object, id: string}} the new layout and the folder's ref
 */
export function makeFolder(layout, name, refs, cell, rows) {
	const id = `f${newId()}`
	let items = layout.desktop.items
	for (const ref of refs)
		items = withoutAppIcon(items, ref)
	const next = { ...layout, desktop: { items }, folders: { ...layout.folders, [id]: { name, items: [...new Set(refs)] } } }
	return { layout: placeItem(next, { kind: 'folder', ref: id }, cell, rows), id }
}

export function addToFolder(layout, folderRef, ref) {
	const folder = layout.folders[folderRef]
	if (!folder)
		return layout
	return {
		...layout,
		desktop: { items: withoutAppIcon(layout.desktop.items, ref) },
		folders: { ...layout.folders, [folderRef]: { ...folder, items: folder.items.includes(ref) ? folder.items : [...folder.items, ref] } },
	}
}

export function removeFromFolder(layout, folderRef, ref, cell, rows) {
	const folder = layout.folders[folderRef]
	if (!folder || !folder.items.includes(ref))
		return layout
	const next = { ...layout, folders: { ...layout.folders, [folderRef]: { ...folder, items: folder.items.filter(r => r !== ref) } } }
	return placeItem(next, { kind: 'app', ref }, cell, rows)
}

export function renameFolder(layout, folderRef, name) {
	const folder = layout.folders[folderRef]
	const clean = String(name ?? '').trim()
	if (!folder || !clean)
		return layout
	return { ...layout, folders: { ...layout.folders, [folderRef]: { ...folder, name: clean } } }
}

/**
 * @param {object} layout the account's layout
 * @param {'taskbar'|'start'} where which pins
 * @param {string} ref a catalog ref
 * @returns {object} a new layout
 */
export function pin(layout, where, ref) {
	const pinned = layout[where].pinned
	return pinned.includes(ref) ? layout : { ...layout, [where]: { pinned: [...pinned, ref] } }
}

export function unpin(layout, where, ref) {
	return { ...layout, [where]: { pinned: layout[where].pinned.filter(r => r !== ref) } }
}

export function setOpenIn(layout, ref, mode) {
	if (!OPEN_IN.includes(mode))
		return layout
	return { ...layout, openIn: { ...layout.openIn, apps: { ...layout.openIn.apps, [ref]: mode } } }
}

/**
 * Icons a smaller screen leaves past its right or bottom edge, or a moved block covers, come back
 * to the nearest free cell on screen; the others stay where they are.
 * @param {object} layout the account's layout
 * @param {number} rows rows on screen
 * @param {number} cols columns on screen
 * @param {Set<string>} [blocked] cells under a block, as "col:row"
 * @returns {object} the layout, the same object when nothing moved
 */
export function fitToScreen(layout, rows, cols, blocked = NONE) {
	const inside = item => item.row < rows && item.col < cols && !blocked.has(`${item.col}:${item.row}`)
	const off = layout.desktop.items.filter(item => !inside(item))
	if (!off.length)
		return layout
	let items = layout.desktop.items.filter(inside)
	for (const item of off) {
		let best = null
		for (let col = 0; col < cols; col++) {
			for (let row = 0; row < rows; row++) {
				if (cellTaken(items, col, row) || blocked.has(`${col}:${row}`))
					continue
				const d = Math.hypot(col - Math.min(item.col, cols - 1), row - Math.min(item.row, rows - 1))
				if (!best || d < best.d)
					best = { col, row, d }
			}
		}
		// a full screen keeps the icon where it was: Arrange lays everything out again; one under a block
		// goes past the right edge, as an icon a smaller screen leaves there (a folder: foldersOnScreen)
		const kept = blocked.has(`${item.col}:${item.row}`) ? { ...item, col: cols } : item
		items = [...items, best ? { ...item, col: best.col, row: best.row } : kept]
	}
	return { ...layout, desktop: { items } }
}

/**
 * A full screen leaves some icons past its edge. An app there is still found in Start, a folder only
 * on the desktop: each folder past the edge is drawn in the cell of one of the last apps on screen,
 * which takes the folder's place instead. For display only: what is stored does not move.
 * @returns {object[]} the items as drawn
 */
export function foldersOnScreen(items, rows, cols, blocked = NONE) {
	const on = item => item.row < rows && item.col < cols && !blocked.has(`${item.col}:${item.row}`)
	const folders = items.filter(item => item.kind === 'folder' && !on(item))
	if (!folders.length)
		return items
	const apps = inOrder(items.filter(item => item.kind !== 'folder' && on(item))).reverse()
	const places = new Map()
	folders.forEach((folder, i) => {
		const app = apps[i]
		if (!app)
			return
		places.set(folder.id, { col: app.col, row: app.row })
		places.set(app.id, { col: folder.col, row: folder.row })
	})
	return items.map(item => places.has(item.id) ? { ...item, ...places.get(item.id) } : item)
}

// the icons in the order Windows reads a desktop: down each column, then the next column
export function inOrder(items) {
	return [...items].sort((a, b) => a.col - b.col || a.row - b.row)
}

/**
 * Auto arrange: the icons packed down the columns from the top left, in their order, no gaps but
 * the cells under a block.
 * @param {object[]} items the desktop's items
 * @param {number} rows rows on screen
 * @param {Set<string>} [blocked] cells under a block, as "col:row"
 * @returns {object[]} the items on their packed cells
 */
export function packItems(items, rows, blocked = NONE) {
	const cells = freeCells(items.length, rows, blocked)
	return inOrder(items).map((item, index) => ({ ...item, ...cells[index] }))
}

/**
 * An icon dropped on a cell while Auto arrange is on: it takes that place in the order and the
 * others make room, as on Windows; dropped past the last icon it goes last.
 * @param {object} layout the account's layout
 * @param {string} id the icon moved
 * @param {{col: number, row: number}} cell where it was dropped
 * @param {number} rows rows on screen
 * @param {Set<string>} [blocked] cells under a block, as "col:row": not counted in the order
 * @returns {object} a new layout
 */
export function autoMove(layout, id, cell, rows, blocked = NONE) {
	const order = inOrder(layout.desktop.items)
	const from = order.findIndex(item => item.id === id)
	if (from < 0)
		return layout
	const [moving] = order.splice(from, 1)
	let index = 0
	for (let i = 0; i < cell.col * rows + cell.row; i++) {
		if (!blocked.has(`${Math.floor(i / rows)}:${i % rows}`))
			index++
	}
	order.splice(Math.min(index, order.length), 0, moving)
	const cells = freeCells(order.length, rows, blocked)
	return { ...layout, desktop: { items: order.map((item, index) => ({ ...item, ...cells[index] })) } }
}

/**
 * Sort by, as on Windows: the icons laid out again, column after column, in that order.
 * @param {object[]} items the desktop's items
 * @param {'name'|'type'} by the order
 * @param {(item: object) => {name: string, type: number}} describe an icon's name and type rank
 * @param {number} rows rows on screen
 * @param {Set<string>} [blocked] cells under a block, as "col:row"
 * @returns {object[]} the items on their new cells
 */
export function sortItems(items, by, describe, rows, blocked = NONE) {
	const sorted = [...items].sort((a, b) => {
		const x = describe(a)
		const y = describe(b)
		return (by === 'type' ? x.type - y.type : 0) || x.name.localeCompare(y.name, undefined, { sensitivity: 'base', numeric: true })
	})
	const cells = freeCells(sorted.length, rows, blocked)
	return sorted.map((item, index) => ({ ...item, ...cells[index] }))
}
