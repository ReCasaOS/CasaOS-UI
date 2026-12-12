// Finding an app by what the person types: case and accents do not matter; names that start
// with the search come first, then names with a word that starts with it, then names that hold
// it, then names one typing slip away (searches of five letters or more), each by title.
const fold = text => String(text).normalize('NFD').replace(/[\u0300-\u036F]/g, '').toLowerCase()
const byTitle = (a, b) => a.title.localeCompare(b.title)
// an app's name in its ref, without the kind before it (`tool:`, `link:`), which nobody types
const nameIn = ref => String(ref).replace(/^(?:tool|link):/, '')

// at most one letter added, dropped or changed (a cheap check, not a full distance)
function oneEditAway(a, b) {
	if (a === b)
		return true
	if (Math.abs(a.length - b.length) > 1)
		return false
	let i = 0
	while (i < a.length && i < b.length && a[i] === b[i])
		i++
	if (a.length === b.length)
		return a.slice(i + 1) === b.slice(i + 1)
	return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1)
}

/**
 * @param {object[]} catalog DesktopApps
 * @param {string} query what the person typed
 * @returns {object[]} the matching apps, best first; every app by title for an empty query
 */
export function search(catalog, query) {
	const q = fold(query).trim().replace(/\s+/g, ' ')
	if (!q)
		return [...catalog].sort(byTitle)
	const tiers = [[], [], [], []]
	for (const app of catalog) {
		const title = fold(app.title).replace(/\s+/g, ' ')
		if (title.startsWith(q))
			tiers[0].push(app)
		else if (title.split(/\s+/).some(word => word.startsWith(q)))
			tiers[1].push(app)
		else if (title.includes(q) || fold(nameIn(app.ref)).includes(q))
			tiers[2].push(app)
		// a typing slip in a longer word still finds the app
		else if (q.length >= 5 && title.split(/\s+/).some(word => oneEditAway(q, word) || oneEditAway(q, word.slice(0, q.length))))
			tiers[3].push(app)
	}
	return tiers.flatMap(tier => tier.sort(byTitle))
}
