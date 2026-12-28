// The rows of the desktop's right-click menus. A row: { kind: 'item'|'radio'|'head'|'rule',
// label?, params?, action?, checked? }. Labels are i18n keys; DesktopRoot carries out the actions.
import { withoutContainer } from '@/components/Apps/gitApps'
import { openMode, toolMode } from '../apps/launch'

// an app the box can start, stop and restart: a v2 app with a container (not a git app no deployment
// gave one, nor an older app), as the Classic app card offers them
export function managesState(app) {
	return app?.kind === 'app' && !withoutContainer(app.raw || {}) && (app.raw?.app_type ?? 'v2app') === 'v2app'
}

const OPEN_IN_ROWS = [['window', 'A window here'], ['tab', 'A new browser tab'], ['self', 'This tab']]
// watching a link's address, as on its card; an address the Settings window watches is changed there
const WATCH_ROWS = {
	none: { kind: 'item', label: 'Watch this address', action: 'link:watch' },
	own: { kind: 'item', label: 'Stop watching', action: 'link:unwatch' },
	settings: { kind: 'item', label: 'Watched in Settings', action: 'link:monitors' },
}
// the desktop's looks by name (layout/schema.js THEMES)
export const THEME_ROWS = [['aurora', 'Aurora'], ['dusk', 'Dusk'], ['daylight', 'Daylight']]
function themeRows(layout) {
	return [
		{ kind: 'head', label: 'Look' },
		...THEME_ROWS.map(([theme, label]) => ({ kind: 'radio', label, action: `theme:${theme}`, checked: layout.theme === theme })),
	]
}

/**
 * @param {object} app a DesktopApp
 * @param {object} layout the account's layout
 * @param {{ where: 'desktop'|'folder'|'start'|'taskbar'|'phone', owner?: boolean, watch?: 'none'|'own'|'settings'|null }} context
 *   where the menu was opened, whether the account may choose who sees an app, and for a link who watches its
 *   address: nobody, the link itself, or the Settings window (null: unknown, nothing is offered)
 * @returns {object[]} menu rows
 */
export function appMenu(app, layout, { where, owner = false, watch = null }) {
	const rows = [{ kind: 'item', label: 'Open', action: 'open' }]
	if (app.kind !== 'tool') {
		const current = openMode(layout, app)
		rows.push({ kind: 'rule' }, { kind: 'head', label: 'Open {app} in', params: { app: app.title } })
		for (const [mode, label] of OPEN_IN_ROWS)
			rows.push({ kind: 'radio', label, action: `openIn:${mode}`, checked: current === mode })
	} else if (app.raw?.page) {
		// a tool with a page of its own: in a window here, or on a tab
		const current = toolMode(layout, app)
		rows.push({ kind: 'rule' }, { kind: 'head', label: 'Open {app} in', params: { app: app.title } })
		for (const [mode, label] of OPEN_IN_ROWS.slice(0, 2))
			rows.push({ kind: 'radio', label, action: `openIn:${mode}`, checked: current === mode })
	}
	rows.push({ kind: 'rule' })
	rows.push(layout.taskbar.pinned.includes(app.ref)
		? { kind: 'item', label: 'Unpin from taskbar', action: 'unpin' }
		: { kind: 'item', label: 'Pin to taskbar', action: 'pin' })
	rows.push(layout.start.pinned.includes(app.ref)
		? { kind: 'item', label: 'Unpin from Start', action: 'unpinStart' }
		: { kind: 'item', label: 'Pin to Start', action: 'pinStart' })
	rows.push(layout.startApp === app.ref
		? { kind: 'item', label: 'Do not open when I sign in', action: 'noStartApp' }
		: { kind: 'item', label: 'Open when I sign in', action: 'startApp' })
	if (owner && app.kind === 'app')
		rows.push({ kind: 'item', label: 'Who can see this app…', action: 'visibility' })
	// managing the app, as on the Classic dashboard's app card: for an account that may. A git app
	// no deployment gave a container has only its settings and its own deletion there (AppCard,
	// gitApps.withoutContainer); an older app (v1, or a container nothing here manages) none of these
	if (owner && app.kind === 'app' && withoutContainer(app.raw || {})) {
		rows.push(
			{ kind: 'rule' },
			{ kind: 'head', label: 'Manage {app}', params: { app: app.title } },
			{ kind: 'item', label: 'Settings', action: 'manage:settings' },
			{ kind: 'item', label: 'Delete…', action: 'manage:deleteGit' },
			{ kind: 'rule' },
		)
	} else if (owner && managesState(app)) {
		rows.push({ kind: 'rule' }, { kind: 'head', label: 'Manage {app}', params: { app: app.title } })
		rows.push(app.status === 'running'
			? { kind: 'item', label: 'Stop', action: 'manage:stop' }
			: { kind: 'item', label: 'Start', action: 'manage:start' })
		if (app.status === 'running')
			rows.push({ kind: 'item', label: 'Restart', action: 'manage:restart' }, { kind: 'item', label: 'Recreate…', action: 'manage:recreate' })
		rows.push(
			{ kind: 'item', label: 'Settings', action: 'manage:settings' },
			{ kind: 'item', label: 'Logs', action: 'manage:logs' },
			{ kind: 'item', label: 'Check for an update', action: 'manage:update' },
			{ kind: 'item', label: 'More…', action: 'more:app' },
			{ kind: 'item', label: 'Uninstall…', action: 'manage:uninstall' },
			{ kind: 'rule' },
		)
	}
	// a container nothing here manages, as its Classic card: made an app of the box (CasaOS#384)
	if (owner && app.kind === 'app' && app.raw?.app_type === 'container')
		rows.push({ kind: 'rule' }, { kind: 'item', label: 'Import to CasaOS', action: 'manage:import' }, { kind: 'rule' })
	// a link is the account's own: changed or removed by whoever may manage apps
	if (owner && app.kind === 'link') {
		rows.push(
			{ kind: 'rule' },
			{ kind: 'item', label: 'Edit link…', action: 'link:edit' },
			...(WATCH_ROWS[watch] ? [WATCH_ROWS[watch]] : []),
			{ kind: 'item', label: 'Remove link…', action: 'link:remove' },
			{ kind: 'rule' },
		)
	}
	if (where === 'desktop')
		rows.push({ kind: 'item', label: 'Remove from desktop', action: 'remove' })
	// from Start and the taskbar too: an app in a folder is already on the desktop, nothing to offer
	if (where === 'start' || where === 'taskbar') {
		const icon = layout.desktop.items.some(item => item.kind === 'app' && item.ref === app.ref)
		const inFolder = Object.values(layout.folders).some(folder => folder.items.includes(app.ref))
		if (icon)
			rows.push({ kind: 'item', label: 'Remove from desktop', action: 'removeFromDesk' })
		else if (!inFolder)
			rows.push({ kind: 'item', label: 'Add to the desktop', action: 'addToDesk' })
	}
	if (where === 'folder')
		rows.push({ kind: 'item', label: 'Take out of the folder', action: 'takeOut' })
	return rows
}

/**
 * The home screen's own menu on a phone, where there is no Start.
 * @param {{ biggerText: boolean, highContrast: boolean }} look this device's look (ui/look.js)
 * @returns {object[]} menu rows
 */
export function phoneMenu(look, layout) {
	return [
		...(layout ? [...themeRows(layout), { kind: 'rule' }] : []),
		{ kind: 'head', label: 'On this device' },
		{ kind: 'radio', label: 'Bigger text', action: 'look:biggerText', checked: Boolean(look.biggerText) },
		{ kind: 'radio', label: 'High contrast', action: 'look:highContrast', checked: Boolean(look.highContrast) },
		{ kind: 'rule' },
		{ kind: 'item', label: 'Settings', action: 'settings' },
		{ kind: 'item', label: 'Back to the dashboard', action: 'leave' },
	]
}

/**
 * The rarer things to do with an app, behind "More…" of its menu.
 * @param {object} app a DesktopApp of kind 'app'
 * @param {{ security?: boolean }} [found] whether the image scan has a report for it
 * @returns {object[]} menu rows
 */
export function appMoreMenu(app, { security = false, write = false, admin = false } = {}) {
	const updates = updateRows(app.raw || {}, { write, admin })
	return [
		{ kind: 'head', label: 'Manage {app}', params: { app: app.title } },
		{ kind: 'item', label: 'Containers', action: 'extra:containers' },
		{ kind: 'item', label: 'Back up…', action: 'extra:backup' },
		// as the Classic card: only when the scan module has something to show for the app
		...(security ? [{ kind: 'item', label: 'Security', action: 'extra:security' }] : []),
		{ kind: 'item', label: 'Share outside your home…', action: 'extra:share' },
		...(updates.length ? [{ kind: 'rule' }, { kind: 'head', label: 'Updates' }, ...updates] : []),
	]
}

// what the Classic card offers under "Update" besides the check itself, on the same conditions
// (AppCard.menu): the owner's choices are for an app ReCasaOS runs that no git deployment updates
function updateRows(item, { write, admin }) {
	const row = (label, verb) => ({ kind: 'item', label, action: `updates:${verb}` })
	const v2 = item.app_type === 'v2app'
	const owner = admin && v2 && !item.git
	return [
		...(owner ? [row(item.update_checks_off ? 'Check for updates again' : 'Do not check for updates', 'checks')] : []),
		...(owner && item.before_update ? [row('Go back to the version before', 'goBack'), row('Delete the copy before the update', 'dropCopy')] : []),
		// on Podman an update makes no copy yet: nothing to choose
		...(owner && item.engine !== 'podman' ? [row(item.update_without_copy ? 'Update with a copy again' : 'Update without a copy', 'withoutCopy')] : []),
		...(item.release_notes ? [row('Release notes', 'notes')] : []),
		...(write && v2 && item.built && !item.git ? [row('Rebuild images', 'rebuild')] : []),
	]
}

/**
 * Adding and updating apps, behind "Apps…" of the desktop's menu (the Classic dashboard's "+").
 * @returns {object[]} menu rows
 */
export function appsMenu() {
	return [
		{ kind: 'head', label: 'Add' },
		{ kind: 'item', label: 'Add a link…', action: 'link:add' },
		{ kind: 'item', label: 'Install a custom app…', action: 'install:custom' },
		{ kind: 'item', label: 'Install from a git repository…', action: 'install:git' },
		{ kind: 'rule' },
		{ kind: 'head', label: 'Update' },
		{ kind: 'item', label: 'Update every app…', action: 'install:updateAll' },
		{ kind: 'item', label: 'Check for image updates', action: 'install:images' },
	]
}

/**
 * @returns {object[]} the rows of Start's power button
 */
export function powerMenu() {
	return [
		{ kind: 'item', label: 'Restart the box…', action: 'power:restart' },
		{ kind: 'item', label: 'Shut down the box…', action: 'power:off' },
	]
}

export function folderMenu() {
	return [
		{ kind: 'item', label: 'Open', action: 'open' },
		{ kind: 'item', label: 'Rename', action: 'rename' },
		{ kind: 'rule' },
		{ kind: 'item', label: 'Remove folder', action: 'removeFolder' },
	]
}

/**
 * @param {object} layout the account's layout
 * @param {object[]} catalog the account's DesktopApps
 * @returns {object[]} menu rows, ending with the apps that can be added to the desktop
 */
export function deskMenu(layout, catalog, { panel = true, owner = false } = {}) {
	const placed = new Set(layout.desktop.items.filter(item => item.kind === 'app').map(item => item.ref))
	for (const folder of Object.values(layout.folders))
		folder.items.forEach(ref => placed.add(ref))
	const rows = [
		{ kind: 'item', label: 'New folder', action: 'newFolder' },
		{ kind: 'item', label: 'View', action: 'more:view', sub: true },
		{ kind: 'item', label: 'Sort by', action: 'more:sort', sub: true },
		{ kind: 'item', label: 'Refresh', action: 'refresh' },
		{ kind: 'rule' },
		{ kind: 'item', label: 'Change wallpaper', action: 'wallpaper' },
	]
	rows.splice(5, 0, ...themeRows(layout), { kind: 'rule' })
	if (owner)
		rows.splice(4, 0, { kind: 'item', label: 'Apps…', action: 'more:apps' })
	if (layout.wallpaper === 'mine')
		rows.push({ kind: 'item', label: 'Use the night scene', action: 'scene' })
	// the panel is offered only to an account that reads the box's figures
	if (panel) {
		rows.push(layout.panels.thisBox.show
			? { kind: 'item', label: 'Hide the This box panel', action: 'hidePanel' }
			: { kind: 'item', label: 'Show the This box panel', action: 'showPanel' })
	}
	const missing = catalog.filter(app => !placed.has(app.ref))
	if (missing.length) {
		rows.push({ kind: 'rule' }, { kind: 'head', label: 'Add to the desktop' })
		for (const app of missing)
			rows.push({ kind: 'item', label: app.title, raw: app.kind !== 'tool', action: `add:${app.ref}` })
	}
	return rows
}

/**
 * The desktop's View menu, as on Windows.
 * @param {object} layout the account's layout
 * @returns {object[]} menu rows
 */
export function viewMenu(layout) {
	return [
		{ kind: 'head', label: 'View' },
		{ kind: 'check', label: 'Auto arrange icons', action: 'view:autoArrange', checked: layout.view.autoArrange },
		{ kind: 'check', label: 'Show desktop icons', action: 'view:icons', checked: layout.view.icons },
	]
}

/**
 * @returns {object[]} the desktop's Sort by menu, as on Windows
 */
export function sortMenu() {
	return [
		{ kind: 'head', label: 'Sort by' },
		{ kind: 'item', label: 'Name', action: 'sort:name' },
		{ kind: 'item', label: 'Item type', action: 'sort:type' },
	]
}

// a block of the desktop the person moved (blocks.js): its own place again
export function blockMenu() {
	return [{ kind: 'item', label: 'Put back in its place', action: 'blockHome' }]
}

/**
 * The menu of an API widget on the desktop: a chip (`compact`) can become a card, and a card a chip.
 * @param {boolean} compact whether the widget is a chip now
 * @returns {object[]} menu rows
 */
export function widgetMenu(compact) {
	return [compact
		? { kind: 'item', label: 'Show as a card', action: 'widgetSize:card' }
		: { kind: 'item', label: 'Show as a chip', action: 'widgetSize:chip' }]
}
