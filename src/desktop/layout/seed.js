// The first desktop of an account that has none: Files, an Admin tools folder of the other tools
// it may use, then its apps and links by title; Files and three apps pinned to the taskbar,
// twelve to Start. Everything here can be moved, removed or unpinned by the person.
import { makeFolder, placeItem } from './ops'
import { emptyLayout } from './schema'

/**
 * @param {object[]} catalog the account's DesktopApps, sorted by title
 * @param {number} rows rows of the desktop (gridRows)
 * @param {{ folderName?: string }} [options] the tools folder's name, in the account's language
 * @returns {object} a layout with seeded: true
 */
// folderName: the caller gives it translated ($t('Admin tools')); the default is for the tests
export function seedLayout(catalog, rows, { folderName = 'Admin tools' } = {}) {
	let layout = { ...emptyLayout(), seeded: true }
	const files = catalog.find(app => app.ref === 'tool:files')
	const tools = catalog.filter(app => app.kind === 'tool' && app !== files)
	const apps = catalog.filter(app => app.kind === 'app' || app.kind === 'link')

	if (files)
		layout = placeItem(layout, { kind: 'app', ref: files.ref }, undefined, rows)
	if (tools.length)
		layout = makeFolder(layout, folderName, tools.map(tool => tool.ref), undefined, rows).layout
	for (const app of apps)
		layout = placeItem(layout, { kind: 'app', ref: app.ref }, undefined, rows)

	const firstApps = apps.filter(app => app.kind === 'app').slice(0, 3).map(app => app.ref)
	layout.taskbar = { pinned: [...(files ? [files.ref] : []), ...firstApps] }
	layout.start = { pinned: catalog.slice(0, 12).map(app => app.ref) }
	return layout
}
