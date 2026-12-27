import { describe, expect, it } from 'vitest'
import { emptyLayout } from '../layout/schema'
import { appMenu, appMoreMenu, appsMenu, deskMenu, folderMenu, powerMenu, sortMenu, viewMenu, widgetMenu } from './menus'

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

	it('adds it to or removes it from the desktop from Start and the taskbar', () => {
		const on = { ...emptyLayout(), desktop: { items: [{ id: 'a', kind: 'app', ref: 'jellyfin', col: 0, row: 0 }] } }
		const inFolder = { ...emptyLayout(), folders: { f1: { name: 'F', items: ['jellyfin'] } } }
		for (const where of ['start', 'taskbar']) {
			expect(actions(appMenu(jellyfin, emptyLayout(), { where }))).toContain('addToDesk')
			expect(actions(appMenu(jellyfin, on, { where }))).toContain('removeFromDesk')
			expect(actions(appMenu(jellyfin, on, { where }))).not.toContain('addToDesk')
			const folded = actions(appMenu(jellyfin, inFolder, { where }))
			expect(folded).not.toContain('addToDesk')
			expect(folded).not.toContain('removeFromDesk')
		}
		expect(actions(appMenu(jellyfin, emptyLayout(), { where: 'desktop' }))).not.toContain('addToDesk')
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

	it('lets an owner choose who sees an app, and no one else', () => {
		expect(actions(appMenu(jellyfin, emptyLayout(), { where: 'desktop', owner: true }))).toContain('visibility')
		expect(actions(appMenu(jellyfin, emptyLayout(), { where: 'desktop', owner: false }))).not.toContain('visibility')
		expect(actions(appMenu(files, emptyLayout(), { where: 'desktop', owner: true }))).not.toContain('visibility')
	})

	it('offers the This box panel only to an account that sees it', () => {
		const rows = deskMenu(layout, catalog, { panel: false })
		expect(actions(rows)).not.toContain('hidePanel')
		expect(actions(rows)).not.toContain('showPanel')
	})

	it('lets an owner manage an app: stop and restart one that runs, start one that does not', () => {
		const layout = emptyLayout()
		const labels = app => appMenu(app, layout, { where: 'desktop', owner: true }).map(row => row.action).filter(action => action?.startsWith('manage:'))
		expect(labels({ ref: 'jellyfin', title: 'Jellyfin', kind: 'app', status: 'running' })).toEqual(['manage:stop', 'manage:restart', 'manage:recreate', 'manage:settings', 'manage:logs', 'manage:update', 'manage:uninstall'])
		expect(appMenu({ ref: 'jellyfin', title: 'Jellyfin', kind: 'app', status: 'running' }, layout, { where: 'desktop', owner: true }).map(row => row.action)).toContain('more:app')
		expect(labels({ ref: 'jellyfin', title: 'Jellyfin', kind: 'app', status: 'stopped' })).toEqual(['manage:start', 'manage:settings', 'manage:logs', 'manage:update', 'manage:uninstall'])
	})

	it('offers no managing to an account that may not, nor for a link or a tool', () => {
		const layout = emptyLayout()
		const manages = (app, owner) => appMenu(app, layout, { where: 'desktop', owner }).some(row => row.action?.startsWith('manage:'))
		expect(manages({ ref: 'jellyfin', title: 'Jellyfin', kind: 'app', status: 'running' }, false)).toBe(false)
		expect(manages({ ref: 'link:wiki', title: 'Wiki', kind: 'link', status: 'running' }, true)).toBe(false)
		expect(manages({ ref: 'tool:files', title: 'Files', kind: 'tool', status: 'running' }, true)).toBe(false)
	})

	it('offers to watch a link, to stop, or the Settings window, as its address is watched', () => {
		const link = { ref: 'link:wiki', title: 'Wiki', kind: 'link', status: 'running' }
		const watching = context => appMenu(link, emptyLayout(), { where: 'desktop', owner: true, ...context }).map(row => row.action).filter(action => /^link:(?:un)?watch|^link:monitors/.test(action))
		expect(watching({ watch: 'none' })).toEqual(['link:watch'])
		expect(watching({ watch: 'own' })).toEqual(['link:unwatch'])
		expect(watching({ watch: 'settings' })).toEqual(['link:monitors'])
		// the list of the watched addresses could not be read
		expect(watching({ watch: null })).toEqual([])
		expect(watching({ watch: 'none', owner: false })).toEqual([])
	})

	it('lets an owner change or remove a link, and nobody else', () => {
		const layout = emptyLayout()
		const link = { ref: 'link:wiki', title: 'Wiki', kind: 'link', status: 'running' }
		const actions = owner => appMenu(link, layout, { where: 'desktop', owner }).map(row => row.action).filter(action => action?.startsWith('link:'))
		expect(actions(true)).toEqual(['link:edit', 'link:remove'])
		expect(actions(false)).toEqual([])
	})

	it('keeps the rarer things behind More and Apps, and the box\'s power behind its button', () => {
		expect(appMoreMenu({ title: 'Jellyfin' }, { security: true }).map(row => row.action).filter(Boolean)).toEqual(['extra:containers', 'extra:backup', 'extra:security', 'extra:share'])
		expect(appsMenu().map(row => row.action).filter(Boolean)).toEqual(['link:add', 'install:custom', 'install:git', 'install:updateAll', 'install:images'])
		expect(powerMenu().map(row => row.action)).toEqual(['power:restart', 'power:off'])
		const layout = emptyLayout()
		expect(deskMenu(layout, [], { owner: true }).map(row => row.action)).toContain('more:apps')
		expect(deskMenu(layout, [], { owner: false }).map(row => row.action)).not.toContain('more:apps')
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

describe('the apps the Classic card manages in its own way', () => {
	it('gives a git app no deployment gave a container only its settings and its own deletion', () => {
		const jarvis = { ref: 'jarvis', title: 'jarvis', kind: 'app', status: 'unknown', raw: { name: 'jarvis', app_type: 'v2app', status: '', git: { deployed: false, state: 'build_failed' } } }
		const rows = appMenu(jarvis, emptyLayout(), { where: 'desktop', owner: true }).map(row => row.action).filter(action => action?.startsWith('manage:'))
		expect(rows).toEqual(['manage:settings', 'manage:deleteGit'])
	})

	it('offers no compose management for an older app (v1, or a container nothing here manages)', () => {
		const old = { ref: 'portainer', title: 'Portainer', kind: 'app', status: 'running', raw: { name: 'portainer', app_type: 'v1app' } }
		expect(appMenu(old, emptyLayout(), { where: 'desktop', owner: true }).some(row => row.action?.startsWith('manage:'))).toBe(false)
	})

	it('offers to import a container nothing here manages, to an account that may (CasaOS#384)', () => {
		const loose = { ref: 'it-tools', title: 'it-tools', kind: 'app', status: 'running', raw: { name: 'it-tools', app_type: 'container' } }
		const manage = owner => appMenu(loose, emptyLayout(), { where: 'desktop', owner }).map(row => row.action).filter(action => action?.startsWith('manage:'))
		expect(manage(true)).toEqual(['manage:import'])
		expect(manage(false)).toEqual([])
	})

	it('offers Security only when the scan has a report for the app', () => {
		expect(actions(appMoreMenu({ title: 'Jellyfin' }))).not.toContain('extra:security')
		expect(actions(appMoreMenu({ title: 'Jellyfin' }, { security: true }))).toContain('extra:security')
	})
})

describe('the menu of an API widget on the desktop', () => {
	it('makes a chip a card, and a card a chip', () => {
		expect(widgetMenu(true)).toEqual([{ kind: 'item', label: 'Show as a card', action: 'widgetSize:card' }])
		expect(widgetMenu(false)).toEqual([{ kind: 'item', label: 'Show as a chip', action: 'widgetSize:chip' }])
	})
})

describe('the update choices of an app', () => {
	const rows = (raw, rights = { write: true, admin: true }) => appMoreMenu({ title: 'Jellyfin', raw }, rights).map(row => row.action).filter(action => action?.startsWith('updates:'))
	const v2 = { app_type: 'v2app' }

	it('offers the copy\'s two entries to an owner, only for an app that has a copy', () => {
		expect(rows({ ...v2, before_update: true })).toEqual(['updates:checks', 'updates:goBack', 'updates:dropCopy', 'updates:withoutCopy'])
		expect(rows(v2)).toEqual(['updates:checks', 'updates:withoutCopy'])
		expect(rows({ ...v2, engine: 'podman', update_without_copy: true })).toEqual(['updates:checks'])
		expect(rows({ ...v2, before_update: true }, { write: true, admin: false })).toEqual([])
	})

	it('is reachable from the app\'s menu, running or not', () => {
		for (const status of ['running', 'stopped', 'unknown']) {
			const app = { ref: 'jellyfin', title: 'Jellyfin', kind: 'app', status, raw: { ...v2, before_update: true } }
			expect(appMenu(app, emptyLayout(), { where: 'desktop', owner: true }).map(row => row.action)).toContain('more:app')
		}
	})

	it('keeps them from an app git deploys and one ReCasaOS does not run', () => {
		expect(rows({ ...v2, before_update: true, git: {} })).toEqual([])
		expect(rows({ app_type: 'v1app', before_update: true })).toEqual([])
	})

	it('says what each choice turns back, and offers release notes and a rebuild when there are any', () => {
		const labels = raw => appMoreMenu({ title: 'x', raw }, { write: true, admin: true }).map(row => row.label)
		expect(labels({ ...v2, update_checks_off: true, update_without_copy: true })).toEqual(expect.arrayContaining(['Check for updates again', 'Update with a copy again']))
		expect(rows({ ...v2, release_notes: 'https://github.com/x/y/releases', built: true }, { write: true, admin: false })).toEqual(['updates:notes', 'updates:rebuild'])
	})
})
