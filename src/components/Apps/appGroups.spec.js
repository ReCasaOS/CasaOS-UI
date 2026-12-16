import { describe, expect, it } from 'vitest'
import { addGroup, deleteGroup, groupOf, groupView, keepUnshown, putInGroup, readGroups, removeFromGroup, renameGroup, setCollapsed, setShownApps } from './appGroups'

const app = name => ({ name })
function two() {
	return [
		{ id: 'm', name: 'Media', collapsed: false, apps: ['jellyfin', 'plex'] },
		{ id: 'n', name: 'Network', collapsed: true, apps: ['pihole'] },
	]
}

describe('groups of apps (CasaOS#327)', () => {
	it('reads nothing saved, or anything else, as no group', () => {
		expect(readGroups('')).toEqual([])
		expect(readGroups(['jellyfin', 'plex'])).toEqual([])
		expect(readGroups(null)).toEqual([])
	})

	it('keeps a name in its first group only', () => {
		const groups = readGroups([{ id: 'a', name: 'A', apps: ['x'] }, { id: 'b', name: 'B', apps: ['x', 'y'], collapsed: true }])
		expect(groups).toEqual([{ id: 'a', name: 'A', collapsed: false, apps: ['x'] }, { id: 'b', name: 'B', collapsed: true, apps: ['y'] }])
	})

	it('adds, renames, folds and deletes a group', () => {
		const { groups, id } = addGroup(two(), '  Home  ', 'h')
		expect(id).toBe('h')
		expect(groups.at(-1)).toEqual({ id: 'h', name: 'Home', collapsed: false, apps: [] })
		expect(renameGroup(groups, 'h', 'House').at(-1).name).toBe('House')
		expect(setCollapsed(groups, 'm', true)[0].collapsed).toBe(true)
		expect(deleteGroup(groups, 'm').map(group => group.id)).toEqual(['n', 'h'])
	})

	it('puts an app in one group at most', () => {
		const groups = putInGroup(two(), 'plex', 'n')
		expect(groups[0].apps).toEqual(['jellyfin'])
		expect(groups[1].apps).toEqual(['pihole', 'plex'])
		expect(groupOf(groups, 'plex').id).toBe('n')
		expect(putInGroup(two(), 'immich', 'm', 'plex')[0].apps).toEqual(['jellyfin', 'immich', 'plex'])
	})

	it('takes an app out of its group, and nothing else', () => {
		expect(removeFromGroup(two(), 'jellyfin')).toEqual([{ ...two()[0], apps: ['plex'] }, two()[1]])
		expect(removeFromGroup(two(), 'nothere')).toEqual(two())
	})

	it('moves an app between groups by a drag, keeping the names not shown in place', () => {
		const groups = [{ id: 'm', name: 'Media', collapsed: false, apps: ['jellyfin', 'gone', 'plex'] }, two()[1]]
		// pihole dragged before plex; "gone" is not shown and stays behind jellyfin
		const moved = setShownApps(groups, 'm', ['jellyfin', 'pihole', 'plex'])
		expect(moved[0].apps).toEqual(['jellyfin', 'gone', 'pihole', 'plex'])
		expect(moved[1].apps).toEqual([])
		// plex dragged out of it: it leaves, the unshown name stays
		expect(setShownApps(groups, 'm', ['jellyfin'], ['plex'])[0].apps).toEqual(['jellyfin', 'gone'])
	})

	it('keeps a name the app list lacks, and does not show it', () => {
		const view = groupView(two(), [app('jellyfin'), app('immich')])
		expect(view.groups[0].items).toEqual([app('jellyfin')])
		expect(view.groups[0].apps).toEqual(['jellyfin', 'plex'])
		expect(view.rest).toEqual([app('immich')])
	})

	it('keeps every group when the app list is slow or empty', () => {
		const view = groupView(two(), [])
		expect(view.groups.map(group => group.apps)).toEqual([['jellyfin', 'plex'], ['pihole']])
		expect(view.groups.every(group => group.items.length === 0)).toBe(true)
		// a drag with nothing shown changes no group either
		expect(setShownApps(two(), 'm', [])).toEqual(two())
	})

	it('keeps an unshown saved name behind the one saved before it', () => {
		expect(keepUnshown(['b', 'a'], ['a', 'x', 'b'])).toEqual(['b', 'a', 'x'])
		expect(keepUnshown(['a'], ['x', 'a'])).toEqual(['x', 'a'])
	})
})
