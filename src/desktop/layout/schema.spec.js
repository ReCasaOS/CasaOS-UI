import { describe, expect, it } from 'vitest'
import { emptyLayout, LAYOUT_VERSION, MAX_ITEMS, MAX_LAYOUT_CHARS, migrateLayout, pruneLayout } from './schema'

describe('the desktop layout of an account', () => {
	it('starts empty, opening apps in a window, with the term tooltips on', () => {
		expect(LAYOUT_VERSION).toBe(1)
		expect(emptyLayout()).toEqual({
			version: 1,
			desktop: { items: [] },
			phone: { items: [] },
			folders: {},
			openIn: { default: 'window', apps: {} },
			tooltips: true,
			taskbar: { pinned: [] },
			start: { pinned: [] },
			wallpaper: 'scene',
			theme: 'aurora',
			seeded: false,
			known: null,
			panels: { thisBox: { show: true, parts: { cpu: true, gpu: true, ram: true, disks: true, drives: true, net: true, top: true } } },
			windows: {},
			places: {},
			startApp: null,
			view: { autoArrange: false, icons: true },
			rev: 0,
		})
	})

	it('gives a fresh copy each time, so one account cannot change another\'s', () => {
		const a = emptyLayout()
		a.desktop.items.push({ id: 'x', kind: 'app', ref: 'jellyfin' })
		expect(emptyLayout().desktop.items).toEqual([])
	})

	it.each([
		['nothing saved', undefined],
		['an empty string, as the store answers for a missing key', ''],
		['text that is not a layout', 'garbage'],
		['a layout from a newer build', { version: 99, desktop: { items: [{ id: 'a' }] } }],
		['an array', []],
	])('starts over from an empty layout for %s', (_, raw) => {
		expect(migrateLayout(raw)).toEqual(emptyLayout())
	})

	it('fills what a version 1 layout is missing, keeping what it has', () => {
		const items = [{ id: 'a', kind: 'app', ref: 'jellyfin', col: 2, row: 1 }]
		const layout = migrateLayout({ version: 1, desktop: { items } })
		expect(layout.desktop.items).toEqual(items)
		expect(layout.openIn).toEqual({ default: 'window', apps: {} })
		expect(layout.phone).toEqual({ items: [] })
		expect(layout.tooltips).toBe(true)
	})

	it('reads a layout saved as JSON text', () => {
		const saved = JSON.stringify({ ...emptyLayout(), tooltips: false })
		expect(migrateLayout(saved).tooltips).toBe(false)
	})

	it('fills the shell\'s keys a layout saved before them is missing', () => {
		const layout = migrateLayout({ version: 1, desktop: { items: [] } })
		expect(layout.taskbar).toEqual({ pinned: [] })
		expect(layout.start).toEqual({ pinned: [] })
		expect(layout.wallpaper).toBe('scene')
		expect(layout.seeded).toBe(false)
	})

	it('keeps pins, the wallpaper choice and the seeded mark, and drops what is not a list of names', () => {
		const layout = migrateLayout({ version: 1, taskbar: { pinned: ['Files', 3] }, start: { pinned: 'x' }, wallpaper: 'mine', seeded: true })
		expect(layout.taskbar.pinned).toEqual(['Files'])
		expect(layout.start.pinned).toEqual([])
		expect(layout.wallpaper).toBe('mine')
		expect(layout.seeded).toBe(true)
	})

	it('keeps the apps the desktop has met, as names only', () => {
		expect(migrateLayout({ version: 1, known: ['it-tools', 4, 'link:nas'] }).known).toEqual(['it-tools', 'link:nas'])
		expect(migrateLayout({ version: 1, known: 'x' }).known).toBe(null)
	})

	it('gives items saved with x and y a cell, in their order', () => {
		const layout = migrateLayout({ version: 1, desktop: { items: [{ id: 'a', kind: 'app', ref: 'a', x: 0, y: 0 }, { id: 'b', kind: 'app', ref: 'b', x: 0, y: 1 }] } })
		expect(layout.desktop.items.map(item => [item.col, item.row])).toEqual([[0, 0], [0, 1]])
	})

	it('drops a tool or a link the account may no longer open, and unpins what is gone', () => {
		const layout = migrateLayout({
			version: 1,
			desktop: { items: [{ id: '1', kind: 'app', ref: 'tool:terminal' }, { id: '2', kind: 'app', ref: 'link:wiki' }, { id: '3', kind: 'app', ref: 'tool:files' }] },
			taskbar: { pinned: ['tool:terminal', 'tool:files'] },
			start: { pinned: ['link:wiki', 'jellyfin'] },
		})
		const pruned = pruneLayout(layout, new Set(['tool:files', 'jellyfin']))
		expect(pruned.desktop.items.map(item => item.id)).toEqual(['3'])
		expect(pruned.taskbar.pinned).toEqual(['tool:files'])
		expect(pruned.start.pinned).toEqual(['jellyfin'])
	})

	it('drops an uninstalled app from the desktop, the phone and the folders, and keeps the rest', () => {
		const layout = migrateLayout({
			version: 1,
			desktop: { items: [
				{ id: '1', kind: 'app', ref: 'jellyfin' },
				{ id: '2', kind: 'app', ref: 'frigate' },
				{ id: '3', kind: 'path', ref: '/DATA/Media' },
				{ id: '4', kind: 'folder', ref: 'media' },
				{ id: '5', kind: 'app', ref: 'tool:settings' },
			] },
			phone: { items: [{ id: '6', kind: 'app', ref: 'jellyfin' }] },
			folders: { media: { name: 'Media', items: ['jellyfin', 'stremio'] } },
		})
		const pruned = pruneLayout(layout, new Set(['frigate', 'stremio', 'tool:settings']))
		expect(pruned.desktop.items.map(item => item.id)).toEqual(['2', '3', '4', '5'])
		expect(pruned.phone.items).toEqual([])
		expect(pruned.folders.media).toEqual({ name: 'Media', items: ['stremio'] })
	})

	it('forgets the open-in choice of an uninstalled app', () => {
		const layout = migrateLayout({ version: 1, openIn: { default: 'tab', apps: { jellyfin: 'window', frigate: 'self' } } })
		expect(pruneLayout(layout, new Set(['frigate'])).openIn).toEqual({ default: 'tab', apps: { frigate: 'self' } })
	})
	it('keeps the This box panel as the account left it, filling what it is missing', () => {
		const layout = migrateLayout({ version: 1, panels: { thisBox: { show: false, parts: { gpu: false, extra: true } } } })
		expect(layout.panels.thisBox).toEqual({ show: false, parts: { cpu: true, gpu: false, ram: true, disks: true, drives: true, net: true, top: true } })
	})

	it('keeps where each app\'s window was left, and drops what is not a box', () => {
		const layout = migrateLayout({ version: 1, windows: { jellyfin: { x: 10, y: 20, w: 800, h: 500, max: false }, bad: { x: 'no' }, frigate: 3 } })
		expect(layout.windows).toEqual({ jellyfin: { x: 10, y: 20, w: 800, h: 500, max: false } })
	})

	it('keeps the app an account opens when it signs in', () => {
		expect(migrateLayout({ version: 1, startApp: 'jellyfin' }).startApp).toBe('jellyfin')
		expect(migrateLayout({ version: 1, startApp: 3 }).startApp).toBe(null)
	})

	it('forgets where a removed app\'s window was left', () => {
		const layout = migrateLayout({ version: 1, windows: { jellyfin: { x: 1, y: 1, w: 400, h: 300 }, gone: { x: 1, y: 1, w: 400, h: 300 } } })
		expect(Object.keys(pruneLayout(layout, new Set(['jellyfin'])).windows)).toEqual(['jellyfin'])
	})

	it('drops a folder the box keeps in a shape it cannot be', () => {
		const layout = migrateLayout({ version: 1, folders: { ok: { name: 'Media', items: ['a', 2] }, bad: { name: 3, items: 'x' }, worse: 'nope' } })
		expect(layout.folders).toEqual({ ok: { name: 'Media', items: ['a'] } })
	})

	it('keeps no window place under a name every object has', () => {
		const layout = migrateLayout({ version: 1, windows: { constructor: { x: 1, y: 1, w: 400, h: 300 } } })
		expect(pruneLayout(layout, new Set()).windows).toEqual({})
	})
})

describe('a layout from a file someone was handed', () => {
	it('drops folders and items named like what every object has', () => {
		const layout = migrateLayout(JSON.parse(`{"version":1,
			"desktop":{"items":[{"id":"1","kind":"folder","ref":"constructor","col":0,"row":0},{"id":"2","kind":"folder","ref":"__proto__","col":0,"row":1},{"id":"3","kind":"app","ref":"jellyfin","col":0,"row":2}]},
			"folders":{"__proto__":{"name":"x","items":[]},"constructor":{"name":"y","items":[]}},
			"windows":{"__proto__":{"x":1,"y":1,"w":1,"h":1}},
			"openIn":{"apps":{"jellyfin":"tab","frigate":"somewhere","__proto__":"tab"}}}`))
		expect(Object.keys(layout.folders)).toEqual([])
		expect(Object.getPrototypeOf(layout.folders)).toBe(Object.prototype)
		expect(layout.desktop.items.map(item => item.id)).toEqual(['3'])
		expect(Object.keys(layout.windows)).toEqual([])
		expect(layout.openIn.apps).toEqual({ jellyfin: 'tab' })
	})

	it('drops items without an id, a known kind or a ref, and a second item of the same id', () => {
		const layout = migrateLayout({ version: 1, desktop: { items: [
			{ kind: 'app', ref: 'a', col: 0, row: 0 },
			{ id: 'x', kind: 'weird', ref: 'a', col: 0, row: 1 },
			{ id: 'y', kind: 'app', col: 0, row: 2 },
			{ id: 'z', kind: 'app', ref: 'a', col: -4, row: 3 },
			{ id: 'z', kind: 'app', ref: 'b', col: 1, row: 3 },
		] } })
		expect(layout.desktop.items).toEqual([{ id: 'z', kind: 'app', ref: 'a', col: 0, row: 3 }])
	})

	it('keeps only a folder\'s name and items, and no more items than a person would make', () => {
		const items = Array.from({ length: MAX_ITEMS + 50 }, (_, i) => ({ id: `i${i}`, kind: 'app', ref: `app${i}`, col: i, row: 0 }))
		const layout = migrateLayout({ version: 1, desktop: { items }, folders: { f: { name: 'Media', items: ['a'], extra: { big: true } } } })
		expect(layout.desktop.items).toHaveLength(MAX_ITEMS)
		expect(layout.folders.f).toEqual({ name: 'Media', items: ['a'] })
	})
})

describe('a layout read with care', () => {
	it('keeps only what an icon is made of', () => {
		const layout = migrateLayout({ version: 1, desktop: { items: [{ id: 'a', kind: 'app', ref: 'jellyfin', col: 1, row: 2, html: '<b>x</b>', onclick: 'x' }] } })
		expect(layout.desktop.items).toEqual([{ id: 'a', kind: 'app', ref: 'jellyfin', col: 1, row: 2 }])
	})

	it('reads nothing of a layout larger than any desktop', () => {
		const huge = { version: 1, tooltips: false, folders: { f: { name: 'x'.repeat(MAX_LAYOUT_CHARS), items: [] } } }
		expect(migrateLayout(huge)).toEqual(emptyLayout())
		expect(migrateLayout(JSON.stringify(huge))).toEqual(emptyLayout())
	})

	it('keeps the nonce that tells two saves apart, and nothing that is not one', () => {
		expect(migrateLayout({ version: 1, nonce: 'abc123' }).nonce).toBe('abc123')
		expect(migrateLayout({ version: 1, nonce: '<script>' }).nonce).toBeUndefined()
	})

	it('forgets an app to open at sign-in that the account can no longer open', () => {
		const layout = { ...emptyLayout(), startApp: 'gone' }
		expect(pruneLayout(layout, new Set(['jellyfin'])).startApp).toBe(null)
		expect(pruneLayout({ ...layout, startApp: 'jellyfin' }, new Set(['jellyfin'])).startApp).toBe('jellyfin')
	})

	it('keeps where each block was moved, as a cell, and nothing else', () => {
		const layout = migrateLayout({ version: 1, places: {
			clock: { col: 3, row: 0, x: 900 },
			cards: { col: -4, row: 20000 },
			thisBox: { col: 1.5, row: 2 },
			taskbar: { col: 1, row: 1 },
			__proto__: { col: 1, row: 1 },
		} })
		expect(layout.places).toEqual({ clock: { col: 3, row: 0 }, cards: { col: 0, row: 9999 } })
		expect(migrateLayout({ version: 1, places: [{ col: 1, row: 1 }] }).places).toEqual({})
		expect(migrateLayout({ version: 1, places: { clock: 'top' } }).places).toEqual({})
	})

	it('reads a layout saved before blocks could move as one with no block moved', () => {
		const layout = migrateLayout({ version: 1, desktop: { items: [{ id: 'a', kind: 'app', ref: 'jellyfin', col: 0, row: 0 }] } })
		expect(layout.places).toEqual({})
		expect(layout.desktop.items).toHaveLength(1)
	})

	it('keeps the places when apps the account lost are taken out', () => {
		const layout = { ...emptyLayout(), places: { thisBox: { col: 2, row: 1 } } }
		expect(pruneLayout(layout, new Set()).places).toEqual({ thisBox: { col: 2, row: 1 } })
	})
})
