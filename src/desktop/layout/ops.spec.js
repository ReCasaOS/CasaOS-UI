import { describe, expect, it } from 'vitest'
import { addToFolder, autoMove, fitToScreen, foldersOnScreen, gridRows, inOrder, makeFolder, metKey, moveItem, packItems, pin, placeItem, placeNew, removeFromFolder, removeItem, renameFolder, setOpenIn, sortItems, unpin } from './ops'
import { emptyLayout } from './schema'

const app = ref => ({ kind: 'app', ref })
const cells = layout => layout.desktop.items.map(item => [item.ref, item.col, item.row])
const ROWS = 3

function withApps(...refs) {
	return refs.reduce((layout, ref) => placeItem(layout, app(ref), undefined, ROWS), emptyLayout())
}

describe('placing things on the desktop', () => {
	it('has as many rows as fit above the taskbar', () => {
		expect(gridRows(900)).toBe(6)
		expect(gridRows(100)).toBe(1)
	})

	it('fills a column top to bottom, then the next', () => {
		expect(cells(withApps('a', 'b', 'c', 'd'))).toEqual([['a', 0, 0], ['b', 0, 1], ['c', 0, 2], ['d', 1, 0]])
	})

	it('gives each item an id of its own', () => {
		const ids = withApps('a', 'b').desktop.items.map(item => item.id)
		expect(new Set(ids).size).toBe(2)
	})

	it('puts an item on the cell asked for when it is free', () => {
		expect(cells(placeItem(emptyLayout(), app('a'), { col: 3, row: 1 }, ROWS))).toEqual([['a', 3, 1]])
	})

	it('moves an item to a free cell, and swaps with the one already there', () => {
		const layout = withApps('a', 'b')
		const [a, b] = layout.desktop.items
		expect(cells(moveItem(layout, a.id, { col: 2, row: 2 }))).toEqual([['a', 2, 2], ['b', 0, 1]])
		expect(cells(moveItem(layout, a.id, { col: b.col, row: b.row }))).toEqual([['a', 0, 1], ['b', 0, 0]])
	})

	it('removes an item', () => {
		const layout = withApps('a', 'b')
		expect(cells(removeItem(layout, layout.desktop.items[0].id))).toEqual([['b', 0, 1]])
	})
})

describe('folders', () => {
	it('takes the apps it is made of off the desktop', () => {
		const { layout, id } = makeFolder(withApps('a', 'b', 'c'), 'Media', ['a', 'b'], undefined, ROWS)
		expect(layout.folders[id]).toEqual({ name: 'Media', items: ['a', 'b'] })
		expect(cells(layout).map(([ref]) => ref)).toEqual(['c', id])
		expect(layout.desktop.items.find(item => item.ref === id).kind).toBe('folder')
	})

	it('takes in an app once, and takes its icon off the desktop', () => {
		const { layout, id } = makeFolder(withApps('a', 'b'), 'Media', ['a'], undefined, ROWS)
		const twice = addToFolder(addToFolder(layout, id, 'b'), id, 'b')
		expect(twice.folders[id].items).toEqual(['a', 'b'])
		expect(cells(twice).map(([ref]) => ref)).toEqual([id])
	})

	it('puts an app taken out back on a free cell', () => {
		const { layout, id } = makeFolder(withApps('a'), 'Media', ['a'], undefined, ROWS)
		const out = removeFromFolder(layout, id, 'a', undefined, ROWS)
		expect(out.folders[id].items).toEqual([])
		expect(cells(out).map(([ref]) => ref)).toContain('a')
	})

	it('is renamed, and keeps its old name when the new one is blank', () => {
		const { layout, id } = makeFolder(emptyLayout(), 'Media', [], undefined, ROWS)
		expect(renameFolder(layout, id, '  Films ').folders[id].name).toBe('Films')
		expect(renameFolder(layout, id, '   ').folders[id].name).toBe('Media')
	})
})

describe('pins and how apps open', () => {
	it('pins once, and unpins', () => {
		const pinned = pin(pin(emptyLayout(), 'taskbar', 'a'), 'taskbar', 'a')
		expect(pinned.taskbar.pinned).toEqual(['a'])
		expect(unpin(pinned, 'taskbar', 'a').taskbar.pinned).toEqual([])
		expect(pin(emptyLayout(), 'start', 'a').start.pinned).toEqual(['a'])
	})

	it('remembers how an app opens, and ignores a way it does not know', () => {
		const layout = setOpenIn(emptyLayout(), 'a', 'tab')
		expect(layout.openIn.apps).toEqual({ a: 'tab' })
		expect(setOpenIn(layout, 'a', 'sideways')).toBe(layout)
	})

	it('never changes the layout it was given', () => {
		const layout = withApps('a')
		const before = JSON.stringify(layout)
		pin(layout, 'taskbar', 'a')
		moveItem(layout, layout.desktop.items[0].id, { col: 4, row: 0 })
		makeFolder(layout, 'X', ['a'], undefined, ROWS)
		expect(JSON.stringify(layout)).toBe(before)
	})

	it('brings icons that are off screen back to free cells on it', () => {
		let layout = emptyLayout()
		layout = placeItem(layout, app('a'), { col: 0, row: 0 }, 6)
		layout = placeItem(layout, app('b'), { col: 0, row: 5 }, 6)
		layout = placeItem(layout, app('c'), { col: 20, row: 1 }, 6)
		const fitted = fitToScreen(layout, 3, 4)
		for (const item of fitted.desktop.items)
			expect(item.row < 3 && item.col < 4).toBe(true)
		expect(fitted.desktop.items.find(item => item.ref === 'a')).toMatchObject({ col: 0, row: 0 })
		expect(fitToScreen(fitted, 3, 4)).toBe(fitted)
	})

	it('draws a folder left past the edge of a full screen in the last app\'s cell, Start finding that app', () => {
		const at = (id, kind, col, row) => ({ id, kind, ref: id, col, row })
		const items = [at('a', 'app', 0, 0), at('b', 'app', 0, 1), at('c', 'app', 1, 0), at('d', 'app', 1, 1), at('f', 'folder', 9, 0), at('g', 'app', 9, 1)]
		const shown = Object.fromEntries(foldersOnScreen(items, 2, 2).map(item => [item.id, [item.col, item.row]]))
		expect(shown.f).toEqual([1, 1])
		expect(shown.d).toEqual([9, 0])
		expect(shown.a).toEqual([0, 0])
		// nothing to do when every folder is on screen
		expect(foldersOnScreen(items.slice(0, 4), 2, 2)).toEqual(items.slice(0, 4))
	})
})

describe('auto arrange and sort by, as on Windows', () => {
	const at = (id, col, row) => ({ id, kind: 'app', ref: id, col, row })
	const cells = items => Object.fromEntries(items.map(item => [item.id, [item.col, item.row]]))

	it('packs the icons down each column from the top left, in their order, with no gaps', () => {
		const items = [at('c', 3, 1), at('a', 0, 2), at('b', 0, 5)]
		expect(inOrder(items).map(item => item.id)).toEqual(['a', 'b', 'c'])
		expect(cells(packItems(items, 2))).toEqual({ a: [0, 0], b: [0, 1], c: [1, 0] })
	})

	it('puts a dragged icon in the place it was dropped and moves the others along', () => {
		const layout = { ...emptyLayout(), desktop: { items: packItems([at('a', 0, 0), at('b', 0, 1), at('c', 0, 2), at('d', 1, 0)], 3) } }
		// d dropped on a's cell: first, the rest one place on
		expect(cells(autoMove(layout, 'd', { col: 0, row: 0 }, 3).desktop.items)).toEqual({ d: [0, 0], a: [0, 1], b: [0, 2], c: [1, 0] })
		// a dropped on c's cell: b and c one place back
		expect(cells(autoMove(layout, 'a', { col: 0, row: 2 }, 3).desktop.items)).toEqual({ b: [0, 0], c: [0, 1], a: [0, 2], d: [1, 0] })
	})

	it('puts an icon dropped past the last one at the end', () => {
		const layout = { ...emptyLayout(), desktop: { items: packItems([at('a', 0, 0), at('b', 0, 1)], 3) } }
		expect(cells(autoMove(layout, 'a', { col: 5, row: 2 }, 3).desktop.items)).toEqual({ b: [0, 0], a: [0, 1] })
		expect(autoMove(layout, 'gone', { col: 0, row: 0 }, 3)).toBe(layout)
	})

	it('sorts by name, or by type and then name, numbers in their order', () => {
		const items = [at('app10', 0, 0), at('app2', 0, 1), { id: 'f', kind: 'folder', ref: 'f', col: 2, row: 2 }]
		const describe = item => ({ name: item.kind === 'folder' ? 'Zeta' : item.id, type: item.kind === 'folder' ? 0 : 1 })
		expect(sortItems(items, 'name', describe, 5).map(item => item.id)).toEqual(['app2', 'app10', 'f'])
		expect(cells(sortItems(items, 'type', describe, 2))).toEqual({ f: [0, 0], app2: [0, 1], app10: [1, 0] })
	})
})

describe('cells under a block of the desktop', () => {
	const at = (id, col, row) => ({ id, kind: 'app', ref: id, col, row })
	const cells = items => Object.fromEntries(items.map(item => [item.id, [item.col, item.row]]))
	// a block over the top of the second column
	const blocked = new Set(['1:0', '1:1'])

	it('draw the icon stored there in the nearest free cell, its own cell kept', () => {
		const layout = { ...emptyLayout(), desktop: { items: [at('a', 0, 0), at('b', 1, 0)] } }
		const fitted = fitToScreen(layout, 3, 3, blocked)
		expect(cells(fitted.desktop.items)).toEqual({ a: [0, 0], b: [2, 0] })
		expect(cells(layout.desktop.items).b).toEqual([1, 0])
		// the block moved away: the icon is drawn on its own cell again
		expect(fitToScreen(layout, 3, 3)).toBe(layout)
	})

	it('are skipped when icons are packed, sorted or dropped with Auto arrange', () => {
		const items = [at('a', 0, 0), at('b', 0, 1), at('c', 0, 2), at('d', 2, 0)]
		expect(cells(packItems(items, 3, blocked))).toEqual({ a: [0, 0], b: [0, 1], c: [0, 2], d: [1, 2] })
		const describe = item => ({ name: item.id, type: 1 })
		expect(cells(sortItems(items, 'name', describe, 3, blocked)).d).toEqual([1, 2])
		// dropped on the first free cell after the block: fourth in the order
		const layout = { ...emptyLayout(), desktop: { items: packItems(items, 3, blocked) } }
		expect(cells(autoMove(layout, 'a', { col: 1, row: 2 }, 3, blocked).desktop.items)).toEqual({ b: [0, 0], c: [0, 1], d: [0, 2], a: [1, 2] })
	})

	it('draw nothing under the block on a full screen: the icon goes past the edge, its cell kept', () => {
		const layout = { ...emptyLayout(), desktop: { items: [at('a', 0, 0), at('b', 1, 0)] } }
		const fitted = fitToScreen(layout, 1, 2, new Set(['1:0']))
		expect(cells(fitted.desktop.items)).toEqual({ a: [0, 0], b: [2, 0] })
		expect(cells(layout.desktop.items).b).toEqual([1, 0])
	})

	it('keep a folder from being drawn under the block', () => {
		const items = [at('a', 0, 0), { id: 'f', kind: 'folder', ref: 'f', col: 1, row: 0 }]
		expect(cells(foldersOnScreen(items, 1, 2, new Set(['1:0']))).f).toEqual([0, 0])
	})
})

describe('a grid not measured yet', () => {
	it('places an icon even with no rows, rather than looping for ever', () => {
		for (const rows of [0, undefined, Number.NaN]) {
			const layout = placeItem(emptyLayout(), { kind: 'app', ref: 'jellyfin' }, undefined, rows)
			expect(layout.desktop.items[0]).toMatchObject({ col: 0, row: 0 })
		}
	})
})

describe('an app that came after the desktop was made (CasaOS#384)', () => {
	const cat = (...refs) => refs.map(ref => ({ ref, kind: ref.startsWith('tool:') ? 'tool' : ref.startsWith('link:') ? 'link' : 'app' }))
	const present = refs => new Set(refs)

	it('counts the apps of a desktop saved before, hidden ones too but no tool, and places none of them', () => {
		const layout = withApps('a')
		const next = placeNew(layout, cat('a', 'b'), present(['a', 'b', 'docker:hidden', 'tool:logs']), ROWS)
		expect(cells(next)).toEqual([['a', 0, 0]])
		expect(next.known.sort()).toEqual(['a', 'b', 'docker:hidden'])
	})

	it('remembers a container by its name, not by its Docker id, which changes when it is made again', () => {
		expect(metKey({ name: '3f2a', app_type: 'container', title: { en_us: 'it-tools' } })).toBe('docker:it-tools')
		expect(metKey({ name: 'jellyfin', app_type: 'v2app', title: { en_us: 'Jellyfin' } })).toBe('jellyfin')
		const made = id => [{ ref: id, kind: 'app', raw: { name: id, app_type: 'container', title: { en_us: 'it-tools' } } }]
		// taken off the desktop, then made again under a new id: it stays off
		const layout = { ...emptyLayout(), known: ['docker:it-tools'] }
		expect(placeNew(layout, made('9b1c'), present(['9b1c', 'docker:it-tools']), ROWS).desktop.items).toEqual([])
	})

	it('places a new app or link once, in the first free cell, and no tool', () => {
		const layout = { ...withApps('a'), known: ['a'] }
		const next = placeNew(layout, cat('a', 'it-tools', 'link:nas', 'tool:logs'), present(['a', 'it-tools', 'link:nas', 'tool:logs']), ROWS)
		expect(cells(next)).toEqual([['a', 0, 0], ['it-tools', 0, 1], ['link:nas', 0, 2]])
		expect(placeNew(next, cat('a', 'it-tools', 'link:nas'), present(['a', 'it-tools', 'link:nas']), ROWS)).toBe(next)
	})

	it('leaves off an app the person took off the desktop', () => {
		const layout = { ...emptyLayout(), known: ['a'] }
		expect(placeNew(layout, cat('a'), present(['a']), ROWS)).toBe(layout)
	})

	it('does not place again an app already in a folder', () => {
		const { layout } = makeFolder({ ...emptyLayout(), known: [] }, 'Tools', ['a'], undefined, ROWS)
		expect(placeNew(layout, cat('a'), present(['a']), ROWS).desktop.items.filter(item => item.kind === 'app')).toEqual([])
	})

	it('keeps knowing an app hidden now but still there, and forgets one that is gone', () => {
		const layout = { ...emptyLayout(), known: ['a', 'gone'] }
		const next = placeNew(layout, cat(), present(['a']), ROWS)
		expect(next.known).toEqual(['a'])
		// installed again later: new again
		expect(cells(placeNew(next, cat('a', 'gone'), present(['a', 'gone']), ROWS))).toEqual([['gone', 0, 0]])
	})
})
