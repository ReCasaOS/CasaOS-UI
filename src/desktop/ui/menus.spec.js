import { describe, expect, it } from 'vitest'
import { emptyLayout } from '../layout/schema'
import { appMenu, deskMenu, folderMenu, sortMenu, viewMenu } from './menus'

const jellyfin = { ref: 'jellyfin', title: 'Jellyfin', kind: 'app' }
const files = { ref: 'tool:files', title: 'Files', kind: 'tool' }
const actions = rows => rows.filter(row => row.action).map(row => row.action)

describe('the menu of an app', () => {
	it('offers the three ways to open it, the current one checked', () => {
		const layout = { ...emptyLayout(), openIn: { default: 'window', apps: { jellyfin: 'tab' } } }
		const radios = appMenu(jellyfin, layout, { where: 'desktop' }).filter(row => row.kind === 'radio')
		expect(radios.map(row => [row.action, row.checked])).toEqual([['openIn:window', false], ['openIn:tab', true], ['openIn:self', false]])
	})

	it('offers a tool with a page of its own a window or a tab, and a tool without one neither', () => {
		const withPage = { ...files, raw: { id: 'files', page: 'files' } }
		const layout = { ...emptyLayout(), openIn: { default: 'window', apps: { 'tool:files': 'tab' } } }
		expect(appMenu(withPage, layout, { where: 'desktop' }).filter(row => row.kind === 'radio').map(row => [row.action, row.checked]))
			.toEqual([['openIn:window', false], ['openIn:tab', true]])
		const monitor = { ref: 'tool:monitor', title: 'Task Manager', kind: 'tool', raw: { id: 'monitor', page: null } }
		expect(appMenu(monitor, emptyLayout(), { where: 'desktop' }).some(row => row.kind === 'radio')).toBe(false)
	})

	it('pins or unpins it from the taskbar', () => {
		expect(actions(appMenu(jellyfin, emptyLayout(), { where: 'desktop' }))).toContain('pin')
		const pinned = { ...emptyLayout(), taskbar: { pinned: ['jellyfin'] } }
		expect(actions(appMenu(jellyfin, pinned, { where: 'desktop' }))).toContain('unpin')
	})

	it('removes it from where it was opened from', () => {
		expect(actions(appMenu(jellyfin, emptyLayout(), { where: 'desktop' }))).toContain('remove')
		expect(actions(appMenu(jellyfin, emptyLayout(), { where: 'folder' }))).toContain('takeOut')
	})
})

describe('the menu of a folder', () => {
	it('opens, renames and removes it', () => {
		expect(actions(folderMenu())).toEqual(['open', 'rename', 'removeFolder'])
	})
})

describe('the menu of the desktop', () => {
	const catalog = [jellyfin, files, { ref: 'frigate', title: 'Frigate', kind: 'app' }, { ref: 'stremio', title: 'Stremio', kind: 'app' }]
	const layout = {
		...emptyLayout(),
		desktop: { items: [{ id: '1', kind: 'app', ref: 'jellyfin', col: 0, row: 0 }, { id: '2', kind: 'folder', ref: 'f1', col: 0, row: 1 }] },
		folders: { f1: { name: 'Media', items: ['stremio'] } },
	}

	it('offers only the apps that are on neither the desktop nor in a folder', () => {
		expect(actions(deskMenu(layout, catalog)).filter(action => action.startsWith('add:'))).toEqual(['add:tool:files', 'add:frigate'])
	})

	it('offers the night scene back only to an account that chose its own wallpaper', () => {
		expect(actions(deskMenu(layout, catalog))).not.toContain('scene')
		expect(actions(deskMenu({ ...layout, wallpaper: 'mine' }, catalog))).toContain('scene')
	})

	it('pins it to Start, or unpins it', () => {
		expect(actions(appMenu(jellyfin, emptyLayout(), { where: 'desktop' }))).toContain('pinStart')
		const pinned = { ...emptyLayout(), start: { pinned: ['jellyfin'] } }
		expect(actions(appMenu(jellyfin, pinned, { where: 'start' }))).toContain('unpinStart')
	})
	it('shows or hides the This box panel', () => {
		expect(actions(deskMenu(layout, catalog))).toContain('hidePanel')
		const hidden = { ...layout, panels: { thisBox: { show: false, parts: {} } } }
		expect(actions(deskMenu(hidden, catalog))).toContain('showPanel')
	})

	it('names the dashboard\'s tools in the account\'s language', () => {
		const rows = deskMenu({ ...layout, desktop: { items: [] }, folders: {} }, catalog)
		expect(rows.find(row => row.action === 'add:tool:files').raw).toBeFalsy()
		expect(rows.find(row => row.action === 'add:frigate').raw).toBe(true)
	})

	it('makes an app open when the account signs in, or stops it', () => {
		expect(actions(appMenu(jellyfin, emptyLayout(), { where: 'desktop' }))).toContain('startApp')
		expect(actions(appMenu(jellyfin, { ...emptyLayout(), startApp: 'jellyfin' }, { where: 'desktop' }))).toContain('noStartApp')
	})

	it('offers the This box panel only to an account that sees it', () => {
		const rows = deskMenu(layout, catalog, { panel: false })
		expect(actions(rows)).not.toContain('hidePanel')
		expect(actions(rows)).not.toContain('showPanel')
	})
})

describe('the desktop\'s View and Sort by menus, as on Windows', () => {
	it('opens them from the desktop\'s menu', () => {
		const rows = deskMenu(emptyLayout(), [])
		expect(rows.filter(row => row.sub).map(row => row.action)).toEqual(['more:view', 'more:sort'])
		expect(actions(rows)).toContain('refresh')
	})

	it('ticks Auto arrange and Show desktop icons as they are', () => {
		const layout = { ...emptyLayout(), view: { autoArrange: true, icons: false } }
		expect(viewMenu(layout).filter(row => row.kind === 'check').map(row => [row.action, row.checked])).toEqual([['view:autoArrange', true], ['view:icons', false]])
	})

	it('sorts by name or by type', () => {
		expect(actions(sortMenu())).toEqual(['sort:name', 'sort:type'])
	})
})
