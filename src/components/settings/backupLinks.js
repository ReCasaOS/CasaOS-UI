// The apps stopped along with another while it is copied (GET and PUT /backup/stop-with), as
// the window shows them.

// The apps of the list, then any app a link names that is not installed any more: left out,
// it would be saved again without anybody seeing it. `apps` is [{ name, title }].
export function linkChoices(apps, links) {
	const known = new Set(apps.map(app => app.name))
	const gone = new Set(Object.entries(links).flat(2).filter(name => !known.has(name)))

	return [...apps, ...[...gone].sort().map(name => ({ name, title: name }))]
}

// What the box is sent: an app linked to none is no entry.
export function withoutEmpty(links) {
	return Object.fromEntries(Object.entries(links).filter(([, others]) => others.length))
}

// How long the last copy of an app that stopped it took, in ms; null when none is known.
export function lastStop(runs, app) {
	const run = runs.find(run => run.app === app && !run.restore && !run.error && run.containers_stopped)
	const took = run ? Date.parse(run.finished_at) - Date.parse(run.started_at) : Number.NaN

	return took >= 0 ? took : null
}

// What other apps, or the owner, are reached through: stopped, more than the app itself goes down.
// shortcut: known by name, so a proxy installed under another name gets no warning.
const GATEWAYS = /cloudflared|tunnel|tailscale|headscale|netbird|zerotier|wireguard|wg-easy|pangolin|newt|traefik|caddy|nginx|npmplus|swag|haproxy|zoraxy/i

export function isGateway(name) {
	return GATEWAYS.test(name)
}
