// @vitest-environment happy-dom

import { beforeEach, describe, expect, it, vi } from 'vitest'
import events from '@/events/events'
import { emptyLayout } from '../layout/schema'
import { launch, openMode, opensInTab, toolMode } from './launch'
import { forgetRefusal, forgetRefusals, refusesFrame, rememberRefusal } from './refusals'

const jellyfin = { ref: 'jellyfin', title: 'Jellyfin', kind: 'app', status: 'running', url: 'http://box:8096/', raw: { name: 'jellyfin' } }
const wiki = { ref: 'link:wiki', title: 'wiki', kind: 'link', status: 'running', url: 'https://wiki.example.org', raw: {} }
const files = { ref: 'tool:files', title: 'Files', kind: 'tool', status: 'running', url: null, raw: { id: 'files' } }

function context(over = {}) {
	return {
		windows: { open: vi.fn(() => 'w1') },
		openTab: vi.fn(),
		goTo: vi.fn(),
		emit: vi.fn(),
		openTool: vi.fn(),
		canWrite: true,
		...over,
	}
}

beforeEach(() => forgetRefusals())

describe('what the launch setting and the app say', () => {
	it('opens every installed app in a tab when the setting says so', () => {
		const preference = { inIframe: true, installedInNewTab: true, exceptions: [] }
		expect(launch(jellyfin, emptyLayout(), context({ preference }))).toEqual({ opened: 'tab' })
		expect(opensInTab(jellyfin, emptyLayout(), preference)).toBe(true)
	})

	it('starts no launcher for a stopped app without a web page, nor for a bare container', () => {
		const ctx = context()
		expect(launch({ ...jellyfin, status: 'stopped', url: null }, emptyLayout(), ctx)).toEqual({ opened: 'none', reason: 'no-web-ui' })
		expect(launch({ ...jellyfin, status: 'stopped', raw: { name: 'bare', app_type: 'container' } }, emptyLayout(), ctx)).toEqual({ opened: 'none', reason: 'stopped' })
		expect(ctx.emit).not.toHaveBeenCalled()
		expect(launch({ ...jellyfin, status: 'stopped' }, emptyLayout(), ctx)).toEqual({ opened: 'launcher' })
	})
})

describe('how an app opens', () => {
	it('follows the account\'s choice for the app, else its default', () => {
		const layout = { ...emptyLayout(), openIn: { default: 'self', apps: { jellyfin: 'tab' } } }
		expect(openMode(layout, jellyfin)).toBe('tab')
		expect(openMode(layout, { ...jellyfin, ref: 'other' })).toBe('self')
	})

	it('opens a link in a tab unless the account chose otherwise', () => {
		expect(openMode(emptyLayout(), wiki)).toBe('tab')
		expect(openMode({ ...emptyLayout(), openIn: { default: 'window', apps: { 'link:wiki': 'window' } } }, wiki)).toBe('window')
	})

	it('opens a tool as a tool', () => {
		expect(openMode(emptyLayout(), files)).toBe('tool')
	})
})

describe('opening an app', () => {
	it('opens it in a window on the desktop', () => {
		const ctx = context()
		expect(launch(jellyfin, emptyLayout(), ctx)).toEqual({ opened: 'window' })
		expect(ctx.windows.open).toHaveBeenCalledWith({ ref: 'jellyfin', title: 'Jellyfin', kind: 'app', url: 'http://box:8096/' })
	})

	it('opens it in a new tab', () => {
		const ctx = context()
		const layout = { ...emptyLayout(), openIn: { default: 'tab', apps: {} } }
		expect(launch(jellyfin, layout, ctx)).toEqual({ opened: 'tab' })
		expect(ctx.openTab).toHaveBeenCalledWith('http://box:8096/')
	})

	it('opens it in this tab', () => {
		const ctx = context()
		expect(launch(jellyfin, { ...emptyLayout(), openIn: { default: 'self', apps: {} } }, ctx)).toEqual({ opened: 'self' })
		expect(ctx.goTo).toHaveBeenCalledWith('http://box:8096/')
	})

	it('opens an app that refused a frame in a tab, even when set to a window', () => {
		rememberRefusal('http://box:8096/')
		const ctx = context()
		expect(launch(jellyfin, emptyLayout(), ctx)).toEqual({ opened: 'tab' })
		expect(ctx.windows.open).not.toHaveBeenCalled()
	})

	it('says so for an app with no web page', () => {
		const ctx = context()
		expect(launch({ ...jellyfin, url: null }, emptyLayout(), ctx)).toEqual({ opened: 'none', reason: 'no-web-ui' })
	})

	it('hands a stopped app to the dashboard\'s launcher for an account that may start it', () => {
		const ctx = context()
		const stopped = { ...jellyfin, status: 'stopped' }
		expect(launch(stopped, emptyLayout(), ctx)).toEqual({ opened: 'launcher' })
		expect(ctx.emit).toHaveBeenCalledWith(events.OPEN_APP_LAUNCHER, stopped.raw)
	})

	it('only says a stopped app is stopped to an account that may not start it', () => {
		const ctx = context({ canWrite: false })
		expect(launch({ ...jellyfin, status: 'stopped' }, emptyLayout(), ctx)).toEqual({ opened: 'none', reason: 'stopped' })
		expect(ctx.emit).not.toHaveBeenCalled()
	})

	it('opens a tool through the dashboard', () => {
		const ctx = context()
		expect(launch(files, emptyLayout(), ctx)).toEqual({ opened: 'tool' })
		expect(ctx.openTool).toHaveBeenCalledWith('files')
	})
	it('opens a link whatever state it was saved with: a link cannot be started', () => {
		const ctx = context()
		expect(launch({ ...wiki, status: 'stopped' }, emptyLayout(), ctx)).toEqual({ opened: 'tab' })
		expect(ctx.emit).not.toHaveBeenCalled()
	})

	it('opens an app the dashboard keeps out of frames in a tab, unless the account chose for it', () => {
		const ctx = context({ preference: { inIframe: true, exceptions: ['qbittorrent'] } })
		const qbit = { ...jellyfin, ref: 'qbittorrent', title: 'qBittorrent', raw: { name: 'qbittorrent' } }
		expect(launch(qbit, emptyLayout(), ctx)).toEqual({ opened: 'tab' })
		const chosen = { ...emptyLayout(), openIn: { default: 'window', apps: { qbittorrent: 'window' } } }
		expect(launch(qbit, chosen, context({ preference: { inIframe: true, exceptions: ['qbittorrent'] } }))).toEqual({ opened: 'window' })
	})
})

describe('which icons say that the app opens in a new tab', () => {
	const preference = { exceptions: ['qbittorrent'] }

	it('marks a link, an app the account chose a tab for, and one on the dashboard\'s list', () => {
		expect(opensInTab(wiki, emptyLayout(), preference)).toBe(true)
		expect(opensInTab(jellyfin, { ...emptyLayout(), openIn: { default: 'window', apps: { jellyfin: 'tab' } } }, preference)).toBe(true)
		expect(opensInTab({ ...jellyfin, ref: 'qbittorrent', raw: { name: 'qbittorrent' } }, emptyLayout(), preference)).toBe(true)
	})

	it('does not mark an app that opens in a window, a tool, a stopped app or one with no page', () => {
		expect(opensInTab(jellyfin, emptyLayout(), preference)).toBe(false)
		expect(opensInTab(files, emptyLayout(), preference)).toBe(false)
		expect(opensInTab({ ...wiki, kind: 'app', status: 'stopped' }, { ...emptyLayout(), openIn: { default: 'tab', apps: {} } }, preference)).toBe(false)
		expect(opensInTab({ ...jellyfin, url: null }, emptyLayout(), preference)).toBe(false)
	})

	it('marks an app found to refuse a window, on a later visit too, until a window is asked for again', () => {
		rememberRefusal(jellyfin.url)
		expect(opensInTab(jellyfin, emptyLayout(), preference)).toBe(true)
		expect(JSON.parse(localStorage.getItem('recasaos.desktop.noFrame'))[jellyfin.url]).toBeGreaterThan(0)
		forgetRefusal(jellyfin.url)
		expect(refusesFrame(jellyfin.url)).toBe(false)
		expect(opensInTab(jellyfin, emptyLayout(), preference)).toBe(false)
	})
})

describe('a tool in a window or on a tab', () => {
	const terminal = { ref: 'tool:terminal', title: 'Terminal', kind: 'tool', status: 'running', url: null, raw: { id: 'terminal', page: 'terminal' } }
	const onTab = { ...emptyLayout(), openIn: { default: 'window', apps: { 'tool:terminal': 'tab' } } }

	it('opens in the desktop unless a tab was chosen for it', () => {
		const ctx = context()
		expect(launch(terminal, emptyLayout(), ctx)).toEqual({ opened: 'tool' })
		expect(ctx.openTool).toHaveBeenCalledWith('terminal')
		expect(launch(terminal, onTab, ctx)).toEqual({ opened: 'tab' })
		expect(ctx.openTab.mock.calls[0][0]).toMatch(/#\/terminal$/)
	})

	it('marks a tool that opens on a tab, and never one without a page', () => {
		expect(toolMode(onTab, terminal)).toBe('tab')
		expect(opensInTab(terminal, onTab)).toBe(true)
		expect(opensInTab(terminal, emptyLayout())).toBe(false)
		const monitor = { ...terminal, ref: 'tool:monitor', raw: { id: 'monitor', page: null } }
		expect(toolMode({ ...emptyLayout(), openIn: { default: 'window', apps: { 'tool:monitor': 'tab' } } }, monitor)).toBe('window')
	})
})

describe('the dashboard\'s "open installed apps in a new tab" setting', () => {
	it('opens apps in a tab unless the account chose a window for one', () => {
		const ctx = context({ preference: { inIframe: false, exceptions: [] } })
		expect(launch(jellyfin, emptyLayout(), ctx)).toEqual({ opened: 'tab' })
		const chosen = { ...emptyLayout(), openIn: { default: 'window', apps: { jellyfin: 'window' } } }
		expect(launch(jellyfin, chosen, ctx)).toEqual({ opened: 'window' })
	})
})
