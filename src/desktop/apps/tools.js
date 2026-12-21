// The dashboard's own tools, as desktop apps: the same gates as the Classic dashboard
// (AppSection builtInsOf, TopBar), opened through the same functions it uses.
import { aiAccessApplication, hasAIAccess, openAIAccess } from '@/components/AIAccess/entry'
import { fleetApplication, hasFleet, openFleet } from '@/components/Fleet/entry'
import { hasMultipass, multipassApplication } from '@/components/Multipass/entry'
import { hasSecurity, openSecurity, securityApplication } from '@/components/Security/entry'
import { withTimeout } from '@/components/VirtualMachines/entry'
import { DEMO } from '@/demo.js'
import { assetUrl } from '@/plugins/assetUrl'
import { openPage } from '@/router/pageTabs'

const TOOLS = [
	{ id: 'files', page: 'files', title: 'Files', icon: () => assetUrl('/img/app/files.svg'), may: g => g.canReadModule('files') },
	{ id: 'appstore', page: 'appstore', title: 'App Store', icon: () => assetUrl('/img/app/appstore.svg'), may: g => g.canWrite },
	{ id: 'terminal', page: 'terminal', title: 'Terminal', glyph: 'console', may: g => g.canWrite && !DEMO }, // the public demo has no shell
	{ id: 'logs', page: 'logs', title: 'Logs', icon: () => assetUrl('/img/app/logs.svg'), may: () => true }, // the page keeps its owner-only parts to itself
	{ id: 'storage', title: 'Storage', glyph: 'harddisk', may: g => g.canWrite }, // the management panel, as in Settings
	{ id: 'monitor', title: 'Task Manager', glyph: 'chart-line', may: g => g.canReadModule('system') },
	{ id: 'stats', page: 'stats', title: 'Statistics', icon: () => assetUrl('/img/app/stats.svg'), may: () => true }, // the page reads each source by its own right
	{ id: 'vms', page: 'vms', title: 'Virtual Machines', icon: () => assetUrl('/img/app/vms.svg'), may: g => g.canReadModule('vm') },
	{ id: 'multipass', page: 'multipass', title: 'Multipass', icon: () => multipassApplication().icon, may: (g, found) => g.canWrite && found.multipass },
	{ id: 'backups', title: 'Backups', glyph: 'backup-restore', may: g => g.canWrite }, // the window Settings opens
	// the owner's, and only where its service answered (findModules), as their Classic cards
	{ id: 'fleet', title: 'Fleet', icon: () => fleetApplication().icon, may: (g, found) => g.canWrite && found.fleet },
	{ id: 'security', title: 'Security', icon: () => securityApplication().icon, may: (g, found) => g.canWrite && found.security },
	{ id: 'ai', title: 'AI access', icon: () => aiAccessApplication().icon, may: (g, found) => g.canWrite && found.ai },
]

// a module that has not answered by then is left out of this reading; the next one asks again
const FIND_MS = 3000
// what each said last: a module busy for a moment (a scan) keeps its tool, only a "no" takes it away
const known = {}
// and which reading that answer was for: an older one that ends late does not take its place
const answeredAt = {}
let readings = 0

/**
 * @param {{ canWrite: boolean }} getters the store's getters
 * @param {{ fleet?: boolean, security?: boolean, ai?: boolean, multipass?: boolean }} [last] what the account's kept list
 *   says, for a service that has not answered since the page was loaded
 * @returns {Promise<{ fleet?: boolean, security?: boolean, ai?: boolean, multipass?: boolean }>} which optional services are there
 */
export async function findModules(getters, last) {
	// their routes are the owner's: nobody else asks
	if (!getters.canWrite)
		return {}
	const asked = ++readings
	const probes = { fleet: hasFleet, security: hasSecurity, ai: hasAIAccess, multipass: hasMultipass }
	await Promise.all(Object.entries(probes).map(([name, probe]) => withTimeout(probe(), FIND_MS).then((there) => {
		if (there !== null && !(answeredAt[name] > asked)) {
			known[name] = there
			answeredAt[name] = asked
		}
	}, () => {})))
	return Object.fromEntries(Object.keys(probes).map(name => [name, Boolean(known[name] ?? last?.[name])]))
}

/**
 * @param {{ canWrite: boolean, canReadModule: (module: string) => boolean }} getters the store's getters
 * @param {object} [found] findModules' answer; without one, no optional tool
 * @returns {object[]} the tools this account may open, as DesktopApps of kind 'tool'
 */
// every tool's ref, whoever may open it
export const TOOL_REFS = TOOLS.map(tool => `tool:${tool.id}`)

export function toolsFor(getters, found = {}) {
	return TOOLS.filter(tool => tool.may(getters, found)).map(tool => ({
		ref: `tool:${tool.id}`,
		title: tool.title,
		icon: tool.icon ? tool.icon() : '',
		glyph: tool.glyph || '',
		kind: 'tool',
		status: 'running',
		url: null,
		raw: { id: tool.id, page: tool.page || null },
	}))
}

/**
 * Opens a tool in the desktop: Files and the Task Manager in windows of their own, a tool with a
 * page of its own (App Store, Terminal, Logs…) as that page in a window, Storage as its dialog.
 * @param {string} id the tool's id (the part after `tool:`)
 * @param {{ openFiles?: Function, homeShowFiles?: Function, openMonitor?: Function, openPageWindow?: (page: string) => void, store: object, buefy: object, eventBus: object }} ctx what the desktop has at hand
 */
export function openTool(id, ctx) {
	switch (id) {
		case 'files':
			if (ctx.openFiles)
				ctx.openFiles()
			else if (ctx.homeShowFiles)
				ctx.homeShowFiles()
			else
				openPage('files')
			break
		// a tool with a page of its own opens it in a desktop window (the page in a frame)
		case 'appstore':
		case 'terminal':
		case 'logs':
		case 'stats':
		case 'vms':
		case 'multipass':
			if (ctx.openPageWindow)
				ctx.openPageWindow(id)
			else
				openPage(id)
			break
		case 'storage':
			ctx.eventBus.$emit('casaUI:openStorageManager')
			break
		case 'monitor':
			ctx.openMonitor?.()
			break
		case 'backups':
			ctx.eventBus.$emit('casaUI:openBackups') // TopBar listens
			break
		case 'fleet':
			openFleet(ctx.buefy, ctx.store.state)
			break
		case 'security':
			openSecurity(ctx.buefy)
			break
		case 'ai':
			openAIAccess(ctx.buefy)
			break
	}
}
