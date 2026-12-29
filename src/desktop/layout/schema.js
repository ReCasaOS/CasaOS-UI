import { readPreferences } from './readings'

// The desktop layout of one account, as saved in the account's `desktop` key.
//
// item: { id, kind: 'app'|'folder'|'path', ref, col, row }
//   app: ref is a catalog ref (src/desktop/apps/catalog.js): an app's name, `link:<name>` or
//   `tool:<id>`; folder: ref is a key of `folders`; path: a folder of the box, for File Explorer.
// folders[ref] = { name, items: [catalog refs] }
// openIn.default and openIn.apps[ref]: 'window' | 'tab' | 'self'
// taskbar.pinned, start.pinned: catalog refs; wallpaper: 'scene' (the night scene) or 'mine'
// (the account's dashboard wallpaper); seeded: the layout was made for the account, not by it
// places[block] = { col, row }: a block of the desktop (blocks.js) the person moved, on the icons' grid
// known: the apps and links the desktop has already met (placeNew), or null before it first counted them

export const LAYOUT_VERSION = 1
export const OPEN_IN = ['window', 'tab', 'self']
// the desktop's looks (desktop.scss, ui/scenes): the first is a new account's
export const THEMES = ['aurora', 'dusk', 'daylight']
// the parts of the This box panel, all shown by default
export const PANEL_PARTS = { cpu: true, gpu: true, ram: true, disks: true, drives: true, net: true, top: true }
// the desktop's blocks a person may move (blocks.js): the clock, the API cards, the This box panel
export const BLOCKS = ['clock', 'cards', 'thisBox']

export function emptyLayout() {
	return {
		version: LAYOUT_VERSION,
		desktop: { items: [] },
		phone: { items: [] },
		folders: {},
		openIn: { default: 'window', apps: {} },
		tooltips: true,
		taskbar: { pinned: [] },
		start: { pinned: [] },
		wallpaper: 'scene',
		theme: THEMES[0],
		seeded: false,
		known: null,
		panels: { thisBox: { show: true, parts: { ...PANEL_PARTS } } },
		// where each app's window was last left: { [ref]: { x, y, w, h, max } }
		windows: {},
		// where each block the person moved was left; a block not here keeps its own place
		places: {},
		// the app opened when the account signs in, or none
		startApp: null,
		// the desktop's View menu, as on Windows: icons kept packed in order; icons shown at all
		view: { autoArrange: false, icons: true },
		// counted up by each save: a tab that kept an older count does not save over a newer desktop
		rev: 0,
	}
}

// A layout may come from a file someone was handed (Import desktop): it is read as carefully as
// anything from outside. More than these of anything is not a desktop a person made.
export const MAX_ITEMS = 500
export const MAX_FOLDERS = 200
export const MAX_LAYOUT_CHARS = 512 * 1024
const MAX_NAME = 200
const ITEM_KINDS = ['app', 'folder', 'path', 'tool']

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value)
// a key that every object already answers to (constructor, toString, __proto__) is no name of ours
// (a ref may be a path of the box: longer than a name)
const MAX_REF = 1024
const safeKey = key => typeof key === 'string' && key.length > 0 && key.length <= MAX_REF && !(key in Object.prototype)
const namesOf = list => (Array.isArray(list) ? list.filter(name => typeof name === 'string' && name.length <= MAX_REF).slice(0, MAX_ITEMS) : [])

// an item has an id of its own, a kind we know and a ref; a cell, when it has one, is on the grid
function itemsOf(screen) {
	if (!isObject(screen) || !Array.isArray(screen.items))
		return []
	const ids = new Set()
	const items = []
	for (const item of screen.items) {
		if (items.length >= MAX_ITEMS)
			break
		if (!isObject(item) || !safeKey(item.id) || ids.has(item.id) || !ITEM_KINDS.includes(item.kind) || !safeKey(item.ref))
			continue
		ids.add(item.id)
		// what an item is made of, and nothing else it may carry
		const kept = { id: item.id, kind: item.kind, ref: item.ref }
		for (const axis of ['col', 'row']) {
			if (Number.isInteger(item[axis]))
				kept[axis] = Math.min(Math.max(item[axis], 0), 9999)
		}
		items.push(kept)
	}
	return items
}

// items saved without cells get cells in their saved order, a column of 6 at a time
function withCells(items) {
	if (items.every(item => Number.isInteger(item.col) && Number.isInteger(item.row)))
		return items
	return items.map((item, index) => ({ ...item, col: Math.floor(index / 6), row: index % 6 }))
}

/**
 * Any saved value to a layout of the current version; what cannot be read starts over empty.
 * @param {unknown} raw the saved value, as an object or as JSON text
 * @returns {object} a layout of LAYOUT_VERSION
 */
export function migrateLayout(raw) {
	let value = raw
	// more than a person's desktop could ever be: not read at all
	try {
		if ((typeof value === 'string' ? value : JSON.stringify(value) ?? '').length > MAX_LAYOUT_CHARS)
			return emptyLayout()
	} catch {
		return emptyLayout()
	}
	if (typeof value === 'string') {
		try {
			value = JSON.parse(value)
		} catch {
			return emptyLayout()
		}
	}
	if (!isObject(value) || value.version !== LAYOUT_VERSION)
		return emptyLayout()

	const layout = emptyLayout()
	layout.desktop.items = withCells(itemsOf(value.desktop))
	layout.phone.items = itemsOf(value.phone)
	// a folder in a shape it cannot be is dropped; its items are names
	if (isObject(value.folders)) {
		for (const [key, folder] of Object.entries(value.folders).slice(0, MAX_FOLDERS)) {
			if (safeKey(key) && isObject(folder) && typeof folder.name === 'string' && Array.isArray(folder.items))
				layout.folders[key] = { name: folder.name.slice(0, MAX_NAME), items: namesOf(folder.items) }
		}
	}
	// a folder's icon without its folder is nobody's
	const hasFolder = item => item.kind !== 'folder' || Object.hasOwn(layout.folders, item.ref)
	layout.desktop.items = layout.desktop.items.filter(hasFolder)
	layout.phone.items = layout.phone.items.filter(hasFolder)
	if (isObject(value.readingTiles))
		layout.readingTiles = readPreferences(value.readingTiles, safeKey)
	if (isObject(value.openIn)) {
		if (OPEN_IN.includes(value.openIn.default))
			layout.openIn.default = value.openIn.default
		if (isObject(value.openIn.apps)) {
			for (const [ref, how] of Object.entries(value.openIn.apps).slice(0, MAX_ITEMS)) {
				if (safeKey(ref) && OPEN_IN.includes(how))
					layout.openIn.apps[ref] = how
			}
		}
	}
	if (typeof value.tooltips === 'boolean')
		layout.tooltips = value.tooltips
	if (isObject(value.taskbar))
		layout.taskbar.pinned = namesOf(value.taskbar.pinned)
	if (isObject(value.start))
		layout.start.pinned = namesOf(value.start.pinned)
	if (value.wallpaper === 'mine')
		layout.wallpaper = 'mine'
	if (THEMES.includes(value.theme))
		layout.theme = value.theme
	if (value.seeded === true)
		layout.seeded = true
	if (Array.isArray(value.known))
		layout.known = namesOf(value.known)
	if (Number.isInteger(value.rev) && value.rev > 0)
		layout.rev = value.rev
	// told apart from another save with the same count (layout/store.js)
	if (typeof value.nonce === 'string' && /^[a-z0-9]{1,40}$/.test(value.nonce))
		layout.nonce = value.nonce
	if (isObject(value.view)) {
		if (typeof value.view.autoArrange === 'boolean')
			layout.view.autoArrange = value.view.autoArrange
		if (typeof value.view.icons === 'boolean')
			layout.view.icons = value.view.icons
	}
	if (safeKey(value.startApp))
		layout.startApp = value.startApp
	if (isObject(value.windows)) {
		for (const [ref, win] of Object.entries(value.windows).slice(0, MAX_ITEMS)) {
			if (safeKey(ref) && isObject(win) && ['x', 'y', 'w', 'h'].every(key => Number.isFinite(win[key])))
				layout.windows[ref] = { x: win.x, y: win.y, w: win.w, h: win.h, max: win.max === true }
		}
	}
	// A place is kept only as a cell. Still version 1: a file or a box from before places reads as
	// before (no block moved), and a desktop from before reads this one without them.
	if (isObject(value.places)) {
		for (const block of BLOCKS) {
			const place = value.places[block]
			if (isObject(place) && Number.isInteger(place.col) && Number.isInteger(place.row))
				layout.places[block] = { col: Math.min(Math.max(place.col, 0), 9999), row: Math.min(Math.max(place.row, 0), 9999) }
		}
	}
	const box = isObject(value.panels) && isObject(value.panels.thisBox) ? value.panels.thisBox : null
	if (box) {
		if (typeof box.show === 'boolean')
			layout.panels.thisBox.show = box.show
		if (isObject(box.parts)) {
			for (const part of Object.keys(PANEL_PARTS)) {
				if (typeof box.parts[part] === 'boolean')
					layout.panels.thisBox.parts[part] = box.parts[part]
			}
		}
	}
	return layout
}

/**
 * The layout without what the account can no longer open (an uninstalled app, a removed link, a
 * tool it lost the right to): off the desktop, the phone, the folders, the pins, openIn and the
 * app opened at sign-in.
 * Folders and paths stay.
 * @param {object} layout a migrated layout
 * @param {Set<string>} knownAppRefs the catalog refs the account may open
 * @returns {object} a new layout
 */
export function pruneLayout(layout, knownAppRefs) {
	const keep = item => (item.kind !== 'app' && item.kind !== 'tool') || knownAppRefs.has(item.ref)
	const known = ref => knownAppRefs.has(ref)
	const folders = Object.fromEntries(Object.entries(layout.folders).map(([key, folder]) =>
		[key, { ...folder, items: (folder.items || []).filter(ref => knownAppRefs.has(ref)) }]))
	const apps = Object.fromEntries(Object.entries(layout.openIn.apps).filter(([ref]) => knownAppRefs.has(ref)))
	// a window's place is kept for an app it may open or a folder that is still there
	const windows = Object.fromEntries(Object.entries(layout.windows || {}).filter(([ref]) => knownAppRefs.has(ref) || Object.hasOwn(folders, ref)))
	return {
		...layout,
		desktop: { items: layout.desktop.items.filter(keep) },
		phone: { items: layout.phone.items.filter(keep) },
		folders,
		openIn: { ...layout.openIn, apps },
		windows,
		taskbar: { pinned: layout.taskbar.pinned.filter(known) },
		start: { pinned: layout.start.pinned.filter(known) },
		startApp: layout.startApp && known(layout.startApp) ? layout.startApp : null,
	}
}
