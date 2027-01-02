// Every app, link and tool an account may open, in one list of DesktopApps:
//   { ref, title, icon, glyph, kind: 'app'|'link'|'tool', status, url: string|null, raw }
// ref: an app's name, `link:<name>`, `tool:<id>`. The same apps as the Classic dashboard
// (AppSection.getList): v2 apps of the app grid, the account's link apps, the built-in tools.
import { installedApps } from '@/components/backup/backupStatus'
import { hostForUrl } from '@/mixins/app/hostForUrl'
import { linkTitle } from '@/mixins/app/linkAddress'
import { webScheme } from '@/mixins/app/webScheme'
import { timesForgotten } from '../forget'
import { metKey } from '../layout/ops'
import { findModules, TOOL_REFS, toolsFor } from './tools'

/**
 * The address of an app's web page, built as Business_OpenThirdApp.openThirdApp builds it.
 * @param {object} item an app grid item
 * @param {string} baseIp the box's address
 * @returns {string|null} null when the app has no web page (no port, page or host of its own)
 */
export function appUrl(item, baseIp) {
	const port = item.port ? String(item.port) : ''
	const index = item.index || ''
	// a host of its own counts, the box's own address does not: that would be the dashboard
	const ownHost = item.hostname && hostForUrl(item.hostname) !== hostForUrl(baseIp)
	if (!port && !index && !ownHost)
		return null
	return `${webScheme(item.scheme)}://${hostForUrl(item.hostname || baseIp)}${port ? `:${port}` : ''}${index}`
}

function titleOf(title, lang, name) {
	return title?.custom || title?.[lang] || title?.en_us || title?.en_US || name
}

const statusOf = status => (status === 'running' ? 'running' : status ? 'stopped' : 'unknown')

// a link opens at an http(s) address, or one without a scheme ("//box:5000", as the link panel
// suggests); javascript:, data:, file: and the like never
function safeLink(url) {
	// the browser drops tabs and line breaks anywhere in an address, and control characters and
	// spaces at its ends: they are dropped first, so none can hide a scheme
	// eslint-disable-next-line no-control-regex
	const clean = String(url).replace(/[\t\n\r]/g, '').replace(/^[\u0000-\u0020]+|[\u0000-\u0020]+$/g, '')
	const scheme = /^([a-z][a-z\d+.-]*):/i.exec(clean)
	return !scheme || ['http', 'https'].includes(scheme[1].toLowerCase()) ? clean : ''
}

// link apps saved in the old shape (type, host, state), once per name (Business_LinkApp)
function linkApps(links) {
	const seen = new Set()
	return (links || []).filter((link) => {
		if (!link?.name || seen.has(link.name))
			return false
		seen.add(link.name)
		return true
	}).map((link) => {
		const url = safeLink(link.hostname ?? link.host ?? '')
		return {
			ref: `link:${link.name}`,
			title: linkTitle(link),
			icon: link.icon || '',
			glyph: '',
			kind: 'link',
			status: statusOf(link.status ?? link.state ?? 'running'),
			url: url || null,
			raw: link,
		}
	})
}

/**
 * @param {{ grid: object[], links: object[], getters: object, lang: string, baseIp: string }} input
 *   grid: the app grid (getAppGrid), links: the account's link apps, getters: the store's getters;
 *   legacy: the Classic dashboard's "existing apps" switch, which shows its older apps (v1 apps and
 *   containers it does not manage) too; found: which optional services answered (findModules)
 * @returns {object[]} DesktopApps sorted by title
 */
export function buildCatalog({ grid, links, getters, lang, baseIp, legacy = false, found }) {
	const shown = item => item.app_type === 'v2app' || (legacy && (item.app_type === 'v1app' || item.app_type === 'container'))
	const apps = (grid || []).filter(shown).map(item => ({
		ref: item.name,
		title: titleOf(item.title, lang, item.name),
		icon: item.icon || '',
		glyph: '',
		kind: 'app',
		status: statusOf(item.status),
		url: appUrl(item, baseIp),
		raw: item,
	}))
	return [...apps, ...linkApps(links), ...toolsFor(getters, found)]
		.sort((a, b) => a.title.localeCompare(b.title))
}

const cacheKey = username => `recasaos.desktop.apps.${username}`

// which optional services the account's kept list found there (findModules)
function keptFound(username) {
	try {
		return JSON.parse(localStorage.getItem(cacheKey(username)) || 'null')?.found
	} catch {
		return undefined
	}
}

function langOf() {
	try {
		return localStorage.getItem('lang') || 'en_us'
	} catch {
		return 'en_us'
	}
}

// whether AppManagement keeps logs, once the box said it (a 404 is "no"); no answer is asked again
let logsKnown = null

/**
 * @returns {Promise<boolean|null>} true or false as the box said, null when it did not answer
 */
function logsKept() {
	if (logsKnown !== null)
		return Promise.resolve(logsKnown)
	return import('@/service/logs').then(({ logsApi }) => logsApi.settings()).then((res) => {
		if (res.ok || res.status === 404)
			logsKnown = Boolean(res.ok)
		return res.ok ? true : res.status === 404 ? false : null
	}, () => null)
}

// for tests
export function forgetLogsAnswer() {
	logsKnown = null
}

const withLogs = (apps, logs) => (logs === false ? apps.filter(app => app.ref !== 'tool:logs') : apps)

/**
 * The account's apps as the last complete reading found them, for the first paint only (until the
 * box answers); empty when there is none.
 * @param {object} vm the desktop
 * @param {string} username the account
 * @returns {object[]} DesktopApps
 */
export function cachedCatalog(vm, username) {
	try {
		const saved = JSON.parse(localStorage.getItem(cacheKey(username)) || 'null')
		if (!saved || !Array.isArray(saved.grid) || !Array.isArray(saved.links))
			return []
		return withLogs(buildCatalog({ grid: saved.grid, links: saved.links, getters: vm.$store.getters, lang: langOf(), baseIp: vm.$baseIp, legacy: vm.$store.state?.existingAppsSwitch !== false, found: saved.found }), saved.logs)
	} catch {
		return []
	}
}

/**
 * Reads the apps and links from the box; either read failing still gives the other and the tools.
 * @param {object} vm a component with $openAPI, $api, $store and $baseIp
 * @param {string} username the account (its list is kept for the next first paint)
 * @returns {Promise<{ apps: object[], complete: boolean, present: Set<string>, met: Set<string>, installed: Set<string>, keep: () => void }>} the DesktopApps; complete
 *   only when both reads answered and the account's rights are confirmed. keep() stores the list for
 *   the next first paint: called by the desktop only for the reading it uses, so an older answer
 *   that came last does not bring a removed app back. An incomplete list must not be used to
 *   drop anything from the account's layout (AppSection guards its app order the same way).
 */
export async function loadCatalog(vm, username) {
	let complete = vm.$store.state?.roleConfirmed !== false
	const forgotten = timesForgotten()
	// when this reading was asked: the account's tabs share the kept list, the latest asked stays
	const askedAt = Date.now()
	const failed = () => {
		complete = false
		return []
	}
	// Logs only where AppManagement keeps them, as the Classic card
	const [grid, links, logs, found] = await Promise.all([
		vm.$openAPI.appGrid.getAppGrid().then(res => res.data.data || []).catch(failed),
		vm.$api.users.getLinkAppDetail().then(res => res.data.data || []).catch(failed),
		logsKept(),
		// not part of `complete`: a service that is away only hides its tool, its places stay (present)
		findModules(vm.$store.getters, keptFound(username)),
	])
	// Logs unanswered: the list may not be used to drop the account's Logs from its layout
	if (logs === null)
		complete = false
	// rights withdrawn while reading (a sign-out) make the list incomplete too
	complete = complete && vm.$store.state?.roleConfirmed !== false
	// not for an account signed out meanwhile (its data was forgotten), even if it signed in again
	const keep = () => {
		if (!complete || !username || vm.$store.state?.user?.username !== username || timesForgotten() !== forgotten)
			return
		try {
			const kept = JSON.parse(localStorage.getItem(cacheKey(username)) || 'null')
			if (kept?.askedAt > askedAt)
				return
			localStorage.setItem(cacheKey(username), JSON.stringify({ grid, links, logs, found, askedAt }))
		} catch {
			// a full or blocked storage only costs the quick first paint
		}
	}
	const apps = buildCatalog({ grid, links, getters: vm.$store.getters, lang: langOf(), baseIp: vm.$baseIp, legacy: vm.$store.state?.existingAppsSwitch !== false, found })
	// what still exists, shown or not: an app the "existing apps" switch hides, or a tool the account
	// may not open now, is not gone, and its places on the desktop stay
	// by name, and by what the desktop remembers an app by (placeNew)
	// met: one key per app or link that exists, shown or not, as the desktop remembers it (placeNew)
	const met = new Set([...grid.map(metKey), ...links.map(link => `link:${link.name}`)])
	const present = new Set([...grid.map(item => item.name), ...met, ...TOOL_REFS.filter(ref => logs !== false || ref !== 'tool:logs')])
	return { apps: withLogs(apps, logs), complete, present, met, installed: installedApps(grid), keep }
}
