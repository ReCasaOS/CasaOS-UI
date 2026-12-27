// Opening a DesktopApp: in a window on the desktop, a new browser tab or this tab, as the account
// chose for it; a tool through the dashboard; a stopped app through the dashboard's own launcher.
import events from '@/events/events'
import { shouldOpenInNewWindow } from '@/mixins/app/appLaunchPreference'
import { pageAddress } from '@/router/pageTabs'
import { refusesFrame } from './refusals'

/**
 * @param {object} layout the account's layout
 * @param {object} app a DesktopApp
 * @returns {'window'|'tab'|'self'|'tool'} how it opens
 */
export function openMode(layout, app) {
	if (app.kind === 'tool')
		return 'tool'
	const chosen = layout.openIn.apps[app.ref]
	if (chosen)
		return chosen
	return app.kind === 'link' ? 'tab' : layout.openIn.default
}

/**
 * @param {object} layout the account's layout
 * @param {object} app a DesktopApp of kind 'tool'
 * @returns {'window'|'tab'} where the tool opens: a tool with a page of its own may open in a tab
 */
export function toolMode(layout, app) {
	return app.raw?.page && layout.openIn.apps[app.ref] === 'tab' ? 'tab' : 'window'
}

/**
 * How an app that can open does open, everything counted: the account's choice, then the
 * dashboard's app launching setting (open installed apps in a new tab, and the apps that always do,
 * qBittorrent and the like), and what was found of the app.
 *
 * @param {object} app a DesktopApp with a url
 * @param {object} layout the account's layout
 * @param {{ inIframe?: boolean, installedInNewTab?: boolean, exceptions: string[] }} [preference] the dashboard's app launching setting ("open installed apps in a new tab" and its exceptions)
 * @returns {'window'|'tab'|'self'} where it opens
 */
export function opensIn(app, layout, preference) {
	const mode = openMode(layout, app)
	if (mode !== 'window')
		return mode
	const kept = preference && !layout.openIn.apps[app.ref]
		&& shouldOpenInNewWindow(app.raw, { ...preference, inIframe: preference.inIframe !== false })
	return kept || refusesFrame(app.url) ? 'tab' : 'window'
}

/**
 * @param {object} app a DesktopApp
 * @param {object} layout the account's layout
 * @param {{ inIframe?: boolean, installedInNewTab?: boolean, exceptions: string[] }} [preference] the dashboard's app launching setting ("open installed apps in a new tab" and its exceptions)
 * @returns {boolean} whether its icon should say that it opens in a new tab
 */
export function opensInTab(app, layout, preference) {
	if (app?.kind === 'tool')
		return toolMode(layout, app) === 'tab'
	if (!app || !app.url || (app.kind === 'app' && app.status === 'stopped'))
		return false
	return opensIn(app, layout, preference) === 'tab'
}

/**
 * @param {object} app a DesktopApp
 * @param {object} layout the account's layout
 * @param {{ windows: { open: Function }, openTab: (url: string, page?: boolean) => void, goTo: (url: string) => void,
 *   emit: (event: string, payload: any) => void, openTool: (id: string) => void, canWrite: boolean,
 *   preference?: { exceptions: string[] } }} ctx (preference: the dashboard's app launching setting)
 * @returns {{ opened: 'window'|'tab'|'self'|'tool'|'launcher'|'none', reason?: 'no-web-ui'|'stopped' }} what happened;
 *   a reason is for the person, as a short message
 */
export function launch(app, layout, ctx) {
	if (app.kind === 'tool') {
		if (toolMode(layout, app) === 'tab') {
			ctx.openTab(pageAddress(app.raw.page), true)
			return { opened: 'tab' }
		}
		ctx.openTool(app.raw.id)
		return { opened: 'tool' }
	}
	if (app.kind === 'app' && app.status === 'stopped') {
		// the launcher starts a compose app: a bare container is started from its Classic card
		if (!ctx.canWrite || app.raw?.app_type === 'container')
			return { opened: 'none', reason: 'stopped' }
		if (!app.url)
			return { opened: 'none', reason: 'no-web-ui' }
		ctx.emit(events.OPEN_APP_LAUNCHER, app.raw)
		return { opened: 'launcher' }
	}
	if (!app.url)
		return { opened: 'none', reason: 'no-web-ui' }

	const mode = opensIn(app, layout, ctx.preference)
	if (mode === 'window') {
		ctx.windows.open({ ref: app.ref, title: app.title, kind: 'app', url: app.url })
		return { opened: 'window' }
	}
	if (mode === 'self') {
		ctx.goTo(app.url)
		return { opened: 'self' }
	}
	ctx.openTab(app.url)
	return { opened: 'tab' }
}
