// The address of an external link app. The text is typed by a person, or saved by an older
// dashboard: only http and https open, in a new tab (`javascript:` and `data:` would run).
// Completed in this order so `//host:port` and `host:port` (what the panel used to suggest)
// keep working: no scheme -> the page's (for //) or http; /path -> the page's origin; then parsed and checked.
// Returns the completed address, or null when it is not a web address.
export function normalizeLinkAddress(text, page = {}) {
	let address = String(text ?? '').trim()
	if (!address)
		return null
	if (address.startsWith('//'))
		address = `${page.protocol === 'https:' ? 'https:' : 'http:'}${address}`
	// a path from the root (`/docs`) stays on the dashboard's own address, as window.open read it before
	else if (address.startsWith('/'))
		address = `${/^https?:\/\/[^/]+$/i.test(page.origin || '') ? page.origin : 'http://localhost'}${address}`
	else if (!/^[a-z][a-z\d+.-]*:\/\//i.test(address))
		address = `http://${address}`
	try {
		const url = new URL(address)
		return ['http:', 'https:'].includes(url.protocol) && url.hostname && !url.username && !url.password ? address : null
	} catch {
		return null
	}
}

// What a link is called. `name` is what it is known by (its place, its folder, its favorite): a renamed link keeps it, and
// carries the name shown as `label`.
export const linkTitle = link => link?.label || link?.name || ''

// The name a new link is known by: its title, unless a link renamed since is still known by it.
export function freeLinkName(list, title) {
	const taken = new Set(list.map(link => link.name))
	let name = title
	for (let n = 2; taken.has(name); n++)
		name = `${title} (${n})`
	return name
}

// The watched address that is this link's, or null. Compared as URL reads them: `http://NAS:80` and `http://nas/` are one address.
export function monitorFor(list, url) {
	const read = (address) => {
		try {
			// the box takes no # part (it is never sent to the server): compared without it
			return new URL(address).href.split('#')[0]
		} catch {
			return null
		}
	}
	const wanted = url ? read(url) : null
	return (wanted && (list || []).find(monitor => read(monitor?.url) === wanted)) || null
}
