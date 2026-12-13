// The dashboard's own tools, as desktop apps: the same gates as the Classic dashboard
// (AppSection builtInsOf, TopBar), opened through the same functions it uses.
import { assetUrl } from '@/plugins/assetUrl'
import { openPage } from '@/router/pageTabs'

const TOOLS = [
	{ id: 'files', page: 'files', title: 'Files', icon: () => assetUrl('/img/app/files.svg'), may: g => g.canReadModule('files') },
	{ id: 'appstore', page: 'appstore', title: 'App Store', icon: () => assetUrl('/img/app/appstore.svg'), may: g => g.canWrite },
	{ id: 'terminal', page: 'terminal', title: 'Terminal', glyph: 'console', may: g => g.canWrite },
	{ id: 'logs', page: 'logs', title: 'Logs', icon: () => assetUrl('/img/app/logs.svg'), may: () => true }, // the page keeps its owner-only parts to itself
	{ id: 'storage', title: 'Storage', glyph: 'harddisk', may: g => g.canWrite }, // the management panel, as in Settings
	{ id: 'monitor', title: 'Task Manager', glyph: 'chart-line', may: g => g.canReadModule('system') },
	{ id: 'stats', page: 'stats', title: 'Statistics', icon: () => assetUrl('/img/app/stats.svg'), may: () => true }, // the page reads each source by its own right
	{ id: 'vms', page: 'vms', title: 'Virtual Machines', icon: () => assetUrl('/img/app/vms.svg'), may: g => g.canReadModule('vm') },
]

/**
 * @param {{ canWrite: boolean, canReadModule: (module: string) => boolean }} getters the store's getters
 * @returns {object[]} the tools this account may open, as DesktopApps of kind 'tool'
 */
// every tool's ref, whoever may open it
export const TOOL_REFS = TOOLS.map(tool => `tool:${tool.id}`)

export function toolsFor(getters) {
	return TOOLS.filter(tool => tool.may(getters)).map(tool => ({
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
	}
}
