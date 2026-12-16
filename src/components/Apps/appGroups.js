// The account's own groups of apps on the dashboard (CasaOS#327), kept under the key `app_groups`:
// [{ id, name, collapsed, apps: [app name…] }]. An app is in one group at most, and the order of `apps` is the order shown.
// A name the app list lacks (an app uninstalled, renamed, or a list not read yet) stays where it is and is not shown:
// nothing here drops a name on its own, or a slow or empty list would empty the groups. Every function returns a new list.

export const GROUPS_KEY = 'app_groups'

// the shown names in their new order + the saved names not shown, each behind the name saved before it (first where none is shown)
export function keepUnshown(shown, saved) {
	const order = [...shown]
	saved.forEach((name, i) => {
		if (order.includes(name)) {
			return
		}
		const before = saved.slice(0, i).reverse().find(previous => order.includes(previous))
		order.splice(before === undefined ? 0 : order.indexOf(before) + 1, 0, name)
	})
	return order
}

// what storage gave back, as groups: anything else (nothing saved yet answers '') is no group;
// a name in two groups stays in the first
export function readGroups(raw) {
	if (!Array.isArray(raw)) {
		return []
	}
	const seen = new Set()
	return raw.filter(group => group && typeof group.id === 'string' && typeof group.name === 'string' && Array.isArray(group.apps))
		.map((group) => {
			const apps = group.apps.filter(name => typeof name === 'string' && !seen.has(name))
			apps.forEach(name => seen.add(name))
			return { id: group.id, name: group.name, collapsed: group.collapsed === true, apps }
		})
}

export const groupOf = (groups, name) => groups.find(group => group.apps.includes(name))

const newId = () => `g${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

/** @returns {{groups: object[], id: string}} the new list, and the id of the group added */
export function addGroup(groups, name, id = newId()) {
	return { groups: [...groups, { id, name: name.trim(), collapsed: false, apps: [] }], id }
}

export const renameGroup = (groups, id, name) => groups.map(group => group.id === id ? { ...group, name: name.trim() } : group)

// the apps stay installed: they go back among the apps with no group
export const deleteGroup = (groups, id) => groups.filter(group => group.id !== id)

export const setCollapsed = (groups, id, collapsed) => groups.map(group => group.id === id ? { ...group, collapsed } : group)

export const removeFromGroup = (groups, name) => groups.map(group => group.apps.includes(name) ? { ...group, apps: group.apps.filter(app => app !== name) } : group)

// into the group, out of any other; at the end, or before the shown app `before` when given
export function putInGroup(groups, name, id, before) {
	return removeFromGroup(groups, name).map((group) => {
		if (group.id !== id) {
			return group
		}
		const at = before === undefined ? -1 : group.apps.indexOf(before)
		const apps = [...group.apps]
		apps.splice(at < 0 ? apps.length : at, 0, name)
		return { ...group, apps }
	})
}

// A drag leaves the group with these shown names, in this order: the names it had and does not show keep their place,
// but those in `left`, which the drag took out of it; the names new to it leave their other group.
export function setShownApps(groups, id, shown, left = []) {
	const target = groups.find(group => group.id === id)
	if (!target) {
		return groups
	}
	const others = groups.map(group => group.id === id ? group : { ...group, apps: group.apps.filter(name => !shown.includes(name)) })
	const apps = keepUnshown(shown, target.apps.filter(name => !left.includes(name)))
	return others.map(group => group.id === id ? { ...group, apps } : group)
}

// each group with its apps found in `apps` (by name, in the group's order), and the apps in no group
export function groupView(groups, apps) {
	const byName = new Map(apps.map(app => [app.name, app]))
	const grouped = new Set(groups.flatMap(group => group.apps))
	return {
		groups: groups.map(group => ({ ...group, items: group.apps.map(name => byName.get(name)).filter(Boolean) })),
		rest: apps.filter(app => !grouped.has(app.name)),
	}
}
