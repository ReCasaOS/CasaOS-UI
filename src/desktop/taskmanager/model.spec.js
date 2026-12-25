import { describe, expect, it } from 'vitest'
import { cpuShare, detailRows, filterRows, graphPath, heat, niceTop, processGroups, pushPoint, sortRows, upFor } from './model'

const jellyfin = { ref: 'jellyfin', title: 'Jellyfin', kind: 'app', status: 'running' }
const immich = { ref: 'immich', title: 'Immich', kind: 'app', status: 'running' }
const beszel = { ref: 'beszel', title: 'Beszel', kind: 'app', status: 'stopped' }
const files = { ref: 'tool:files', title: 'Files', kind: 'tool', status: 'running' }
const item = over => ({ id: over.name, kind: 'app-container', app: null, state: 'running', cpu_percent: 0, memory_used: 0, memory_limit: null, started_at: null, removed: false, ...over })

describe('the Task Manager\'s processes', () => {
	const items = [
		item({ name: 'jellyfin / app', app: 'jellyfin', cpu_percent: 80, memory_used: 300 }),
		item({ name: 'immich / server', app: 'immich', cpu_percent: 20, memory_used: 500 }),
		item({ name: 'immich / db', app: 'immich', cpu_percent: 20, memory_used: 200 }),
		item({ name: 'watchtower', kind: 'container', cpu_percent: 4, memory_used: 10 }),
		item({ name: 'Debian', kind: 'vm', cpu_percent: 40, memory_used: 2048 }),
		item({ name: 'old / app', app: 'old', removed: true }),
	]
	const groups = processGroups({ items, apps: [jellyfin, immich, beszel, files], cores: 4, restarting: new Set(['jellyfin']) })

	it('puts each app with its containers, then the machines, then the other containers', () => {
		expect(groups.map(group => group.id)).toEqual(['apps', 'vms', 'other'])
		const immichRow = groups[0].rows.find(row => row.name === 'immich')
		expect(immichRow.children.map(child => child.title)).toEqual(['server', 'db'])
		expect(immichRow.memory).toBe(700)
	})

	it('puts a container under the app of its name, not one whose title is that name, and under none when two titles share it', () => {
		// "media" is one app's name and another's title: the container is the first one's
		const media = { ref: 'media', title: 'Media', kind: 'app', status: 'running' }
		const plex = { ref: 'plex', title: 'media', kind: 'app', status: 'running' }
		const [apps] = processGroups({ items: [item({ name: 'media / app', app: 'media', cpu_percent: 8 })], apps: [plex, media], cores: 4, restarting: new Set() })
		expect(apps.rows.find(row => row.name === 'media').children).toHaveLength(1)
		expect(apps.rows.find(row => row.name === 'plex').children).toHaveLength(0)
		// two apps titled alike, neither named so: the container stays out of both
		const a = { ref: 'a1', title: 'Photos', kind: 'app', status: 'running' }
		const b = { ref: 'b1', title: 'Photos', kind: 'app', status: 'running' }
		const groups2 = processGroups({ items: [item({ name: 'Photos / app', app: 'Photos' })], apps: [a, b], cores: 4, restarting: new Set() })
		expect(groups2.find(group => group.id === 'apps').rows.every(row => row.children.length === 0)).toBe(true)
		expect(groups2.find(group => group.id === 'other').rows.map(row => row.name)).toEqual(['Photos / app'])
	})

	it('counts CPU as a share of the whole box, as Windows does', () => {
		expect(groups[0].rows.find(row => row.name === 'immich').cpu).toBe(10)
		expect(cpuShare(250, 2)).toBe(100)
		expect(cpuShare(null, 4)).toBe(null)
	})

	it('lists a stopped app with no figures, leaves out tools and uninstalled apps, and says what the box is busy with', () => {
		const stopped = groups[0].rows.find(row => row.name === 'beszel')
		expect(stopped).toMatchObject({ state: 'stopped', cpu: null, memory: null })
		expect(groups[0].rows.map(row => row.name)).not.toContain('tool:files')
		expect(groups.flatMap(group => group.rows).some(row => row.name.startsWith('old'))).toBe(false)
		expect(groups[0].rows.find(row => row.name === 'jellyfin').busy).toBe('restarting')
	})

	it('says a recreated app is being recreated', () => {
		const [apps] = processGroups({ items, apps: [jellyfin, immich, beszel, files], cores: 4, restarting: new Set(['jellyfin']), recreating: new Set(['jellyfin']) })
		expect(apps.rows.find(row => row.name === 'jellyfin').busy).toBe('recreating')
	})

	it('sorts by a figure with the rows that have none last, and by name', () => {
		const rows = groups[0].rows
		expect(sortRows(rows, { key: 'memory', dir: -1 }).map(row => row.name)).toEqual(['immich', 'jellyfin', 'beszel'])
		expect(sortRows(rows, { key: 'memory', dir: 1 }).map(row => row.name)).toEqual(['jellyfin', 'immich', 'beszel'])
		expect(sortRows(rows, { key: 'name', dir: 1 }).map(row => row.name)).toEqual(['beszel', 'immich', 'jellyfin'])
	})

	it('finds an app by its name or one of its containers', () => {
		expect(filterRows(groups[0].rows, 'db').map(row => row.name)).toEqual(['immich'])
		expect(filterRows(groups[0].rows, '  ')).toHaveLength(3)
	})

	it('shades a busier cell more, and an idle one not at all', () => {
		expect(heat(0)).toBe(0)
		expect(heat(null)).toBe(0)
		expect(heat(50)).toBeGreaterThan(heat(5))
		expect(heat(100)).toBe(1)
	})
})

describe('the Task Manager\'s details and graphs', () => {
	it('lists every container and machine with its limit, a stopped one with no figures', () => {
		const rows = detailRows([item({ name: 'a', app: 'x', memory_limit: 1024 }), item({ name: 'b', state: 'stopped', cpu_percent: 9 })], 2)
		expect(rows[0]).toMatchObject({ name: 'a', app: 'x', limit: 1024 })
		expect(rows[1]).toMatchObject({ cpu: null, memory: null, limit: null })
	})

	it('says how long something has run', () => {
		const now = Date.parse('2026-12-11T12:00:00Z')
		expect(upFor('2026-12-09T09:30:00Z', now)).toEqual({ d: 2, h: 2, m: 30 })
		expect(upFor(null, now)).toBe(null)
		expect(upFor('2026-12-12T00:00:00Z', now)).toBe(null)
	})

	it('keeps the last points, a missing figure as a gap', () => {
		expect(pushPoint([1, 2], 3, 2)).toEqual([2, 3])
		expect(pushPoint([], Number.NaN)).toEqual([null])
	})

	it('draws the newest point on the right edge and breaks the line at a gap', () => {
		const { line, area } = graphPath([50, 50, null, 100, 0], 100, 5)
		expect(line.match(/M/g)).toHaveLength(2)
		expect(line.endsWith('100.00,100.00')).toBe(true)
		expect(area).toContain('Z')
		expect(graphPath([], 100).line).toBe('')
	})

	it('gives a speed graph a round top above its highest point', () => {
		expect(niceTop([0, 340, 120])).toBe(500)
		expect(niceTop([])).toBe(1)
		expect(niceTop([null, 0.4])).toBe(0.5)
	})
})
