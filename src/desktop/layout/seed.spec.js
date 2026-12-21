import { describe, expect, it } from 'vitest'
import { seedLayout } from './seed'

const tool = id => ({ ref: `tool:${id}`, title: id, kind: 'tool' })
const app = (ref, title) => ({ ref, title, kind: 'app' })
const link = name => ({ ref: `link:${name}`, title: name, kind: 'link' })

const owner = [app('frigate', 'Frigate'), app('ha', 'Home Assistant'), app('jellyfin', 'Jellyfin'), app('stremio', 'Stremio'), link('wiki'),	tool('files'), tool('appstore'), tool('terminal'), tool('logs'), tool('storage'), tool('stats'), tool('vms')]
const family = [app('jellyfin', 'Jellyfin'), tool('files')]

const refsOnDesktop = layout => layout.desktop.items.map(item => item.kind === 'folder' ? `folder:${layout.folders[item.ref].name}` : item.ref)

describe('the first desktop of an account', () => {
	it('gives the owner Files, an Admin tools folder of the other six tools, then the apps', () => {
		const layout = seedLayout(owner, 6)
		expect(refsOnDesktop(layout)).toEqual(['tool:files', 'folder:Admin tools', 'frigate', 'ha', 'jellyfin', 'stremio', 'link:wiki'])
		const folder = Object.values(layout.folders)[0]
		expect(folder.items.sort()).toEqual(['tool:appstore', 'tool:logs', 'tool:stats', 'tool:storage', 'tool:terminal', 'tool:vms'])
	})

	it('counts its apps and links as met, so that none is placed a second time', () => {
		expect(seedLayout(owner, 6).known).toEqual(['frigate', 'ha', 'jellyfin', 'stremio', 'link:wiki'])
	})

	it('gives a family account no Admin tools folder', () => {
		const layout = seedLayout(family, 6)
		expect(refsOnDesktop(layout)).toEqual(['tool:files', 'jellyfin'])
		expect(layout.folders).toEqual({})
	})

	it('pins Files alone to the taskbar, and twelve apps to Start', () => {
		const layout = seedLayout(owner, 6)
		expect(layout.taskbar.pinned).toEqual(['tool:files'])
		expect(layout.start.pinned).toHaveLength(12)
	})

	it('is marked as made for the account', () => {
		expect(seedLayout(family, 6).seeded).toBe(true)
	})

	it('lays the icons in columns of the rows that fit', () => {
		const cells = seedLayout(owner, 3).desktop.items.map(item => [item.col, item.row])
		expect(cells.slice(0, 4)).toEqual([[0, 0], [0, 1], [0, 2], [1, 0]])
	})
})
