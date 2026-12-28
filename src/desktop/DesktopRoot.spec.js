// @vitest-environment happy-dom

import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import i18n from '@/plugins/i18n'
import { listMonitors } from '@/service/monitors'
import { resetMonitorsStatus } from '@/service/monitorsStatus'
import DesktopRoot from './DesktopRoot.vue'
import { unpin } from './layout/ops'
import { emptyLayout } from './layout/schema'
import { accentFrom } from './ui/look'

vi.mock('@/assets/lang', () => ({ default: { en_us: {} } }))
// the box's statistics are not part of these tests: unmocked, every mount would ask a real
// address over the network (whatever listens on this machine would answer)
vi.mock('@/service/logs', () => ({ logsApi: { settings: vi.fn(async () => ({ ok: true, status: 200 })) } }))
vi.mock('@/service/stats', () => ({ statsApi: { list: vi.fn(async () => ({ items: [] })), series: vi.fn(async () => null), alerts: vi.fn(async () => null) } }))
// the optional services and the backups are not asked over the network either
const found = vi.hoisted(() => ({}))
vi.mock('./apps/tools', async importOriginal => ({ ...(await importOriginal()), findModules: vi.fn(async () => ({ ...found })) }))
vi.mock('@/service/backupStatus', async () => ({ backupStatus: (await import('vue')).reactive({ states: [], ok: false }), refresh: vi.fn() }))
vi.mock('@/service/apiWidgets', async importOriginal => ({ ...(await importOriginal()), listWidgets: vi.fn(async () => []), widgetCard: vi.fn(async () => null) }))
// the dashboard's file browser draws on a canvas at import: a stand-in for the Files window
vi.mock('@/components/filebrowser/FilePanel.vue', () => ({ default: { name: 'FilePanel', template: '<div class="file-panel-stub" />' } }))

// the addresses the box watches
const watched = vi.hoisted(() => ({ list: [] }))
vi.mock('@/service/monitors', () => ({ listMonitors: vi.fn(async () => watched.list) }))

const jellyfin = { name: 'jellyfin', title: { en_us: 'Jellyfin' }, app_type: 'v2app', status: 'running', port: '8096', index: '/', hostname: '', icon: '/j.png' }
const frigate = { name: 'frigate', title: { en_us: 'Frigate' }, app_type: 'v2app', status: 'running', port: '5000', index: '/', hostname: '', icon: '/f.png' }

// each test's desktop is unmounted after it: its window and document listeners go with it
const mounted = []

function mountDesktop({ grid = [jellyfin, frigate], links = [], isAdmin = true, saved, readFails = false, gridFails = false, read, gridRead, state = {}, demo = false } = {}) {
	const store = reactive({ state: { user: { username: 'anna' }, roleConfirmed: true, wallpaperObject: { path: '/img/wallpaper/1.jpg', from: 'Built-in' }, ...state }, getters: { canWrite: isAdmin, isAdmin, canReadModule: () => true }, commit: vi.fn() })
	const bus = { $on: vi.fn(), $off: vi.fn(), $emit: vi.fn() }
	// the box keeps what it is given, as the real one does
	const setCustomStorage = vi.fn(async (_key, data) => {
		saved = data
		return { data: { success: 200, data } }
	})
	// readFails: true (always) or how many reads fail before the box answers
	let failing = readFails === true ? Infinity : Number(readFails) || 0
	// gridFails likewise, and changeable: setGridFails
	let gridFailing = gridFails === true ? Infinity : Number(gridFails) || 0
	const getCustomStorage = vi.fn(read || (async () => {
		if (failing > 0) {
			failing -= 1
			throw new Error('offline')
		}
		return { data: { success: 200, data: saved ?? '' } }
	}))
	const toast = vi.fn()
	const wrapper = mount(DesktopRoot, {
		attachTo: document.body,
		global: {
			plugins: [Buefy, i18n],
			provide: { homeShowFiles: vi.fn() },
			// the dashboard's own notice cards are the Classic dashboard's to test; the widgets and the headlines read the box on their own (their specs)
			stubs: { CoreService: true, DesktopWidgets: true, FeedTicker: true },
			mocks: {
				$openAPI: { appGrid: { getAppGrid: vi.fn(gridRead || (async () => {
					if (gridFailing > 0) {
						gridFailing -= 1
						throw new Error('app-management restarting')
					}
					return { data: { data: grid } }
				})) } },
				$api: { users: { getCustomStorage, setCustomStorage, getLinkAppDetail: vi.fn(async () => ({ data: { data: links } })) } },
				$store: store,
				$baseIp: '10.0.0.2',
				$EventBus: bus,
				$buefy: { toast: { open: toast }, modal: { open: vi.fn() } },
				$router: { push: vi.fn() },
				$demo: demo,
			},
		},
	})
	const setGridFails = (value) => {
		gridFailing = value === true ? Infinity : Number(value) || 0
	}
	mounted.push(wrapper)
	return { wrapper, setCustomStorage, getCustomStorage, store, bus, toast, setGridFails }
}

// parts of the desktop loaded on demand (Start, the phone screen, menus) arrive a moment later
async function settle() {
	await flushPromises()
	await vi.dynamicImportSettled()
	await flushPromises()
}

const labels = wrapper => wrapper.findAll('.dk-icon-label').map(label => label.text())
const desktopSaves = spy => spy.mock.calls.filter(([key]) => key === 'desktop')

beforeEach(() => {
	localStorage.clear()
	// the browser is signed in as the desktop's account, as the dashboard's sign-in leaves it
	localStorage.setItem('user', JSON.stringify({ username: 'anna' }))
	vi.useFakeTimers({ shouldAdvanceTime: true })
})
afterEach(() => {
	for (const wrapper of mounted.splice(0)) {
		if (!wrapper.vm.$.isUnmounted)
			wrapper.unmount()
	}
	vi.useRealTimers()
	document.body.innerHTML = ''
})

describe('the desktop', { timeout: 20000 }, () => {
	it('starts an account with no layout on a desktop made for it, and keeps it', async () => {
		const { wrapper, setCustomStorage } = mountDesktop()
		await flushPromises()
		expect(labels(wrapper)).toEqual(expect.arrayContaining(['Files', 'Admin tools', 'Frigate', 'Jellyfin']))
		await vi.advanceTimersByTimeAsync(600)
		expect(desktopSaves(setCustomStorage)).toHaveLength(1)
	})

	// CasaOS#342: what the next load leaves out of the dashboard's wallpaper
	it('says whether its drawn scene covers the dashboard\'s wallpaper', async () => {
		const scene = mountDesktop()
		await flushPromises()
		expect(scene.store.commit).toHaveBeenCalledWith('SET_DESKTOP_SCENE', true)
		const own = mountDesktop({ saved: { ...emptyLayout(), wallpaper: 'mine' } })
		await flushPromises()
		expect(own.store.commit).toHaveBeenCalledWith('SET_DESKTOP_SCENE', false)
		expect(own.store.commit).not.toHaveBeenCalledWith('SET_DESKTOP_SCENE', true)
	})

	// CasaOS#320
	it('says on a link\'s icon whether its address answers, and who watches it in its menu, to the owner only', async () => {
		resetMonitorsStatus()
		watched.list = [{ id: 'm1', name: 'Nas', url: 'http://nas/', status: 'up', code: 200, ms: 4, checked: '2026-12-20T10:00:00Z' }]
		const links = [{ name: 'Nas', label: 'My NAS', hostname: 'http://nas', monitor_id: 'm1' }, { name: 'Wiki', hostname: 'http://wiki' }]
		const saved = { ...emptyLayout(), desktop: { items: [{ id: 'a', kind: 'app', ref: 'link:Nas', col: 0, row: 0 }, { id: 'b', kind: 'app', ref: 'link:Wiki', col: 0, row: 1 }] } }
		const { wrapper } = mountDesktop({ links, saved })
		await settle()
		expect(labels(wrapper)).toEqual(['My NAS', 'Wiki'])
		expect(wrapper.findAll('.dk-icon').map(icon => icon.find('.is-link-ok').exists())).toEqual([true, false])
		const { byRef } = wrapper.vm
		expect(['link:Nas', 'link:Wiki'].map(ref => wrapper.vm.watchOf(byRef[ref]))).toEqual(['own', 'none'])
		wrapper.unmount()

		resetMonitorsStatus()
		listMonitors.mockClear()
		const family = mountDesktop({ links, saved, isAdmin: false })
		await settle()
		expect(family.wrapper.find('.is-link-ok').exists()).toBe(false)
		expect(listMonitors).not.toHaveBeenCalled()
		resetMonitorsStatus()
	})

	it('prunes apps that are gone', async () => {
		const saved = {
			...emptyLayout(),
			desktop: { items: [{ id: 'a', kind: 'app', ref: 'jellyfin', col: 0, row: 0 }, { id: 'b', kind: 'folder', ref: 'f1', col: 0, row: 1 }] },
			folders: { f1: { name: 'Media', items: ['jellyfin', 'frigate'] } },
			taskbar: { pinned: ['jellyfin'] },
		}
		const { wrapper, setCustomStorage } = mountDesktop({ grid: [frigate], saved })
		await flushPromises()
		expect(labels(wrapper)).toEqual(['Media'])
		expect(wrapper.findAll('.dk-task').map(task => task.attributes('aria-label'))).not.toContain('Jellyfin')
		await vi.advanceTimersByTimeAsync(600)
		const kept = desktopSaves(setCustomStorage).at(-1)[1]
		expect(JSON.stringify(kept)).not.toContain('jellyfin')
	})

	it('keeps the places of an app the "existing apps" switch hides: it is not gone', async () => {
		const portainer = { name: 'portainer', title: { en_us: 'Portainer' }, app_type: 'container', status: 'running', port: '9000', index: '/', hostname: '' }
		const saved = { ...emptyLayout(), desktop: { items: [{ id: 'p', kind: 'app', ref: 'portainer', col: 0, row: 0 }] }, taskbar: { pinned: ['portainer'] } }
		const { wrapper } = mountDesktop({ grid: [jellyfin, portainer], saved, state: { existingAppsSwitch: false } })
		await flushPromises()
		expect(wrapper.vm.layout.taskbar.pinned).toEqual(['portainer'])
		expect(wrapper.vm.layout.desktop.items.map(item => item.ref)).toEqual(['portainer'])
	})

	it('lets an older first reading of the apps neither replace a newer one nor drop an app with it', async () => {
		const answers = []
		const gridRead = vi.fn(() => new Promise((resolve) => {
			answers.push(resolve)
		}))
		let layoutAnswer
		const saved = { ...emptyLayout(), desktop: { items: [{ id: 'a', kind: 'app', ref: 'jellyfin', col: 0, row: 0 }] } }
		const read = () => new Promise((resolve) => {
			layoutAnswer = () => resolve({ data: { success: 200, data: saved } })
		})
		const { wrapper } = mountDesktop({ gridRead, read })
		await flushPromises()
		// an update ended: the list is read again, and that reading answers first, with Jellyfin
		const reloading = wrapper.vm.reloadCatalog()
		await flushPromises()
		answers[1]({ data: { data: [jellyfin, frigate] } })
		await reloading
		// the first reading answers late, from before Jellyfin was there
		answers[0]({ data: { data: [frigate] } })
		layoutAnswer()
		await flushPromises()
		expect(wrapper.vm.catalog.map(app => app.ref)).toContain('jellyfin')
		expect(wrapper.vm.layout.desktop.items.map(item => item.ref)).toEqual(['jellyfin'])
	})

	it('keeps for the next first paint the reading it uses, not an older one that answered last', async () => {
		const { wrapper } = mountDesktop({ grid: [jellyfin, frigate] })
		await settle()
		const answers = []
		wrapper.vm.$openAPI.appGrid.getAppGrid.mockImplementation(() => new Promise((resolve) => {
			answers.push(resolve)
		}))
		const older = wrapper.vm.reloadCatalog()
		await flushPromises()
		const newer = wrapper.vm.reloadCatalog()
		await flushPromises()
		// Frigate was removed: the newer reading says so first
		answers[1]({ data: { data: [jellyfin] } })
		await newer
		answers[0]({ data: { data: [jellyfin, frigate] } })
		await older
		const kept = JSON.parse(localStorage.getItem('recasaos.desktop.apps.anna'))
		expect(kept.grid.map(app => app.name)).toEqual(['jellyfin'])
	})

	it('opens the start app once the list that lacked it has it', async () => {
		sessionStorage.clear()
		const saved = { ...emptyLayout(), startApp: 'jellyfin', openIn: { default: 'window', apps: {} } }
		const { wrapper } = mountDesktop({ saved, gridFails: 1 })
		await flushPromises()
		expect(wrapper.vm.wm.list).toHaveLength(0)
		await vi.advanceTimersByTimeAsync(10500)
		await flushPromises()
		expect(wrapper.vm.wm.list.map(win => win.ref)).toEqual(['jellyfin'])
	})

	it('opens the start app when the account\'s layout only arrives on a later reading', async () => {
		sessionStorage.clear()
		const saved = { ...emptyLayout(), startApp: 'jellyfin', openIn: { default: 'window', apps: {} } }
		const { wrapper } = mountDesktop({ saved, readFails: 1 })
		await flushPromises()
		expect(wrapper.vm.wm.list).toHaveLength(0)
		await vi.advanceTimersByTimeAsync(30500)
		await flushPromises()
		expect(wrapper.vm.wm.list.map(win => win.ref)).toEqual(['jellyfin'])
	})

	it('opens no start app from the list drawn before the box answers', async () => {
		sessionStorage.clear()
		// the list the desktop kept last time, while the box's app service does not answer yet
		localStorage.setItem('recasaos.desktop.apps.anna', JSON.stringify({ grid: [jellyfin], links: [], logs: true }))
		const saved = { ...emptyLayout(), startApp: 'jellyfin', openIn: { default: 'window', apps: {} } }
		const { wrapper } = mountDesktop({ saved, gridFails: 1 })
		await flushPromises()
		expect(wrapper.vm.catalogCached).toBe(true)
		expect(wrapper.vm.wm.list).toHaveLength(0)
		// the box answers with the whole list: now it opens
		await wrapper.vm.reloadCatalog()
		await flushPromises()
		expect(wrapper.vm.wm.list.map(win => win.ref)).toEqual(['jellyfin'])
	})

	it('keeps a start app chosen during the session for the next sign-in', async () => {
		sessionStorage.clear()
		const saved = { ...emptyLayout(), openIn: { default: 'window', apps: {} } }
		const { wrapper } = mountDesktop({ saved })
		await flushPromises()
		// "Open when I sign in" on an app, then the list is read again
		wrapper.vm.layout = { ...wrapper.vm.layout, startApp: 'jellyfin' }
		await wrapper.vm.reloadCatalog()
		await flushPromises()
		expect(wrapper.vm.wm.list).toHaveLength(0)
	})

	it('closes a phone folder\'s sheet when its menu opens an app', async () => {
		const { wrapper } = mountDesktop()
		await settle()
		wrapper.vm.width = 390
		await settle()
		const closeSheet = vi.spyOn(wrapper.vm.$refs.phone, 'closeSheet')
		wrapper.vm.openAppMenu(wrapper.vm.byRef.jellyfin, { x: 10, y: 10 }, { where: 'phone' })
		wrapper.vm.pick('open')
		expect(closeSheet).toHaveBeenCalled()
	})

	it('adds an app to the desktop from Start, and takes it off again', async () => {
		const { wrapper } = mountDesktop({ saved: emptyLayout() })
		await settle()
		const onDesk = () => wrapper.vm.layout.desktop.items.filter(item => item.ref === 'jellyfin').length
		const before = onDesk()
		if (before)
			wrapper.vm.layout = { ...wrapper.vm.layout, desktop: { items: wrapper.vm.layout.desktop.items.filter(item => item.ref !== 'jellyfin') } }
		wrapper.vm.openAppMenu(wrapper.vm.byRef.jellyfin, { x: 10, y: 10 }, { where: 'start' })
		wrapper.vm.pick('addToDesk')
		expect(onDesk()).toBe(1)
		wrapper.vm.openAppMenu(wrapper.vm.byRef.jellyfin, { x: 10, y: 10 }, { where: 'taskbar' })
		wrapper.vm.pick('removeFromDesk')
		expect(onDesk()).toBe(0)
		// a stale menu: the app is on the desktop by now, so adding it again does nothing
		wrapper.vm.openAppMenu(wrapper.vm.byRef.jellyfin, { x: 10, y: 10 }, { where: 'start' })
		wrapper.vm.pick('addToDesk')
		wrapper.vm.menu = { rows: [], x: 0, y: 0, target: { app: wrapper.vm.byRef.jellyfin } }
		wrapper.vm.pick('addToDesk')
		expect(onDesk()).toBe(1)
	})

	it('does nothing with a folder menu whose folder was removed meanwhile', async () => {
		const { wrapper } = mountDesktop()
		await flushPromises()
		wrapper.vm.menu = { rows: [], x: 0, y: 0, target: { item: { kind: 'folder', ref: 'gone' } } }
		expect(() => wrapper.vm.pick('rename')).not.toThrow()
		wrapper.vm.menu = { rows: [], x: 0, y: 0, target: { item: { kind: 'folder', ref: 'gone' } } }
		expect(() => wrapper.vm.pick('removeFolder')).not.toThrow()
	})

	it('names the window of a link renamed while open as the link is now', async () => {
		const saved = { ...emptyLayout(), openIn: { default: 'window', apps: { 'link:Nas': 'window' } } }
		const links = [{ name: 'Nas', hostname: 'http://nas', icon: '', app_type: 'LinkApp' }]
		const { wrapper } = mountDesktop({ saved, links })
		await flushPromises()
		wrapper.vm.openApp(wrapper.vm.byRef['link:Nas'])
		await flushPromises()
		expect(wrapper.vm.wm.list[0].title).toBe('Nas')
		links[0] = { ...links[0], label: 'My NAS' }
		await wrapper.vm.reloadCatalog()
		await flushPromises()
		expect(wrapper.vm.wm.list[0].title).toBe('My NAS')
	})

	it('minimises the focused window from its taskbar button', async () => {
		const saved = { ...emptyLayout(), openIn: { default: 'window', apps: {} } }
		const { wrapper } = mountDesktop({ saved })
		await flushPromises()
		wrapper.vm.openApp(wrapper.vm.byRef.jellyfin)
		await flushPromises()
		const task = wrapper.findAll('.dk-task').find(button => button.attributes('data-label') === 'Jellyfin')
		task.element.dispatchEvent(new Event('pointerdown', { bubbles: true }))
		await task.trigger('click')
		expect(wrapper.vm.wm.list[0].min).toBe(true)
	})

	it('lets the taskbar speak the box\'s health when the panel is hidden by a narrow screen', async () => {
		const { wrapper } = mountDesktop()
		await flushPromises()
		wrapper.vm.stats.available = true
		const taskbar = () => wrapper.findComponent({ name: 'Taskbar' })
		wrapper.vm.width = 1440
		await flushPromises()
		expect(taskbar().props('healthShownElsewhere')).toBe(true)
		wrapper.vm.width = 1024
		await flushPromises()
		expect(taskbar().props('healthShownElsewhere')).toBe(false)
	})

	it('follows the dashboard\'s "open installed apps in a new tab" setting', async () => {
		const { wrapper } = mountDesktop({ state: { appLaunchInstalledNewTab: true } })
		await flushPromises()
		expect(wrapper.vm.tabs.jellyfin).toBe(true)
	})

	it('saves nothing over the account\'s layout when the box could not be read', async () => {
		const { wrapper, setCustomStorage } = mountDesktop({ readFails: true })
		await flushPromises()
		expect(labels(wrapper)).toContain('Files')
		await vi.advanceTimersByTimeAsync(2000)
		expect(desktopSaves(setCustomStorage)).toHaveLength(0)
	})

	it('opens an app set to open in a tab in a new tab', async () => {
		const open = vi.spyOn(window, 'open').mockImplementation(() => null)
		const saved = { ...emptyLayout(), desktop: { items: [{ id: 'a', kind: 'app', ref: 'jellyfin', col: 0, row: 0 }] }, openIn: { default: 'tab', apps: {} } }
		const { wrapper } = mountDesktop({ saved })
		await flushPromises()
		await wrapper.find('.dk-icon').trigger('dblclick')
		expect(open).toHaveBeenCalledWith('http://10.0.0.2:8096/', '_blank', 'noreferrer')
		open.mockRestore()
	})

	it('opens a page of the dashboard in a tab that inherits the session', async () => {
		const open = vi.spyOn(window, 'open').mockImplementation(() => null)
		const { wrapper } = mountDesktop()
		await flushPromises()
		wrapper.vm.openTab(`${window.location.pathname}#/files`, true)
		expect(open).toHaveBeenCalledWith(`${window.location.pathname}#/files`, '_blank')
		// an app, even one served from the dashboard's own origin, gets no opener
		wrapper.vm.openTab(`${window.location.origin}/docs`)
		expect(open).toHaveBeenLastCalledWith(`${window.location.origin}/docs`, '_blank', 'noreferrer')
		open.mockRestore()
	})

	it('opens an app in a window on the desktop', async () => {
		const saved = { ...emptyLayout(), desktop: { items: [{ id: 'a', kind: 'app', ref: 'jellyfin', col: 0, row: 0 }] } }
		const { wrapper } = mountDesktop({ saved })
		await flushPromises()
		await wrapper.find('.dk-icon').trigger('dblclick')
		expect(wrapper.find('iframe').attributes('src')).toBe('http://10.0.0.2:8096/')
	})

	it('goes back to Classic from the Start menu', async () => {
		const { wrapper } = mountDesktop()
		await flushPromises()
		await wrapper.find('button[aria-label="Start"]').trigger('click')
		await settle()
		await wrapper.find('button.dk-start-classic').trigger('click')
		expect(wrapper.emitted('leave')).toHaveLength(1)
	})

	it('keeps the account\'s apps when the app list could not be read', async () => {
		const saved = {
			...emptyLayout(),
			desktop: { items: [{ id: 'a', kind: 'app', ref: 'jellyfin', col: 0, row: 0 }] },
			folders: {},
			taskbar: { pinned: ['jellyfin'] },
		}
		const { setCustomStorage } = mountDesktop({ saved, gridFails: true })
		await flushPromises()
		await vi.advanceTimersByTimeAsync(2000)
		expect(desktopSaves(setCustomStorage)).toHaveLength(0)
	})

	it('does not make a first desktop from an app list it could not read', async () => {
		const { setCustomStorage } = mountDesktop({ gridFails: true })
		await flushPromises()
		await vi.advanceTimersByTimeAsync(2000)
		expect(desktopSaves(setCustomStorage)).toHaveLength(0)
	})

	it('shows the phone home screen on a narrow screen, without the taskbar', async () => {
		const width = window.innerWidth
		window.innerWidth = 390
		try {
			const { wrapper } = mountDesktop()
			await settle()
			expect(wrapper.find('.dk-phone').exists()).toBe(true)
			expect(wrapper.find('.dk-taskbar').exists()).toBe(false)
		} finally {
			window.innerWidth = width
		}
	})

	it('opens Files once, in a desktop window', async () => {
		const { wrapper } = mountDesktop()
		await flushPromises()
		const files = wrapper.vm.catalog.find(app => app.ref === 'tool:files')
		wrapper.vm.openApp(files)
		wrapper.vm.openApp(files)
		expect(wrapper.vm.wm.list.filter(win => win.kind === 'files')).toHaveLength(1)
	})

	it('opens no app in the public demo, and still opens its tools', async () => {
		const assign = vi.spyOn(window.location, 'assign').mockImplementation(() => {})
		const saved = { ...emptyLayout(), openIn: { default: 'window', apps: { jellyfin: 'self' } } }
		const { wrapper } = mountDesktop({ saved, demo: true })
		await flushPromises()
		wrapper.vm.openApp(wrapper.vm.byRef.jellyfin)
		wrapper.vm.openApp(wrapper.vm.byRef.frigate)
		expect(wrapper.vm.wm.list.filter(win => win.kind === 'app')).toHaveLength(0)
		expect(assign).not.toHaveBeenCalled()
		wrapper.vm.openApp(wrapper.vm.catalog.find(app => app.ref === 'tool:files'))
		expect(wrapper.vm.wm.list.filter(win => win.kind === 'files')).toHaveLength(1)
		assign.mockRestore()
	})

	it('opens the dashboard\'s settings from Start', async () => {
		const { wrapper, bus } = mountDesktop()
		await flushPromises()
		await wrapper.find('button[aria-label="Start"]').trigger('click')
		await settle()
		await wrapper.find('button.dk-start-settings').trigger('click')
		expect(bus.$emit).toHaveBeenCalledWith('casaUI:openSettings')
	})

	it('reads the apps again every 10 seconds, so their states stay true', async () => {
		const { wrapper } = mountDesktop()
		await flushPromises()
		const reads = wrapper.vm.$openAPI.appGrid.getAppGrid.mock.calls.length
		await vi.advanceTimersByTimeAsync(10500)
		expect(wrapper.vm.$openAPI.appGrid.getAppGrid.mock.calls.length).toBeGreaterThan(reads)
	})

	it('opens the desktop\'s menu only on the desktop itself, not on the taskbar', async () => {
		const { wrapper } = mountDesktop()
		await flushPromises()
		await wrapper.find('.dk-taskbar').trigger('contextmenu')
		// the menu loads on its own: no menu asked is what says it will not open later
		expect(wrapper.vm.menu).toBe(null)
		expect(wrapper.find('[role="menu"]').exists()).toBe(false)
	})

	it('closes a folder\'s window when the folder is removed', async () => {
		const saved = { ...emptyLayout(), desktop: { items: [{ id: 'f', kind: 'folder', ref: 'f1', col: 0, row: 0 }] }, folders: { f1: { name: 'Media', items: ['jellyfin'] } } }
		const { wrapper } = mountDesktop({ saved })
		await flushPromises()
		wrapper.vm.openItem(saved.desktop.items[0])
		expect(wrapper.vm.wm.list).toHaveLength(1)
		wrapper.vm.removeFolder(saved.desktop.items[0])
		expect(wrapper.vm.wm.list).toHaveLength(0)
	})

	it('marks an app that is updating until its update ends', async () => {
		const saved = { ...emptyLayout(), desktop: { items: [{ id: 'a', kind: 'app', ref: 'jellyfin', col: 0, row: 0 }] } }
		const { wrapper } = mountDesktop({ saved })
		await flushPromises()
		const sockets = wrapper.vm.$options.sockets
		sockets['app:update-begin'].call(wrapper.vm, { Properties: { 'app:name': 'jellyfin' } })
		await flushPromises()
		expect(wrapper.find('.dk-badge').classes()).toContain('is-busy')
		sockets['app:update-end'].call(wrapper.vm, { Properties: { 'app:name': 'jellyfin' } })
		await flushPromises()
		expect(wrapper.find('.dk-badge').exists()).toBe(false)
	})

	it('says an app was updated only when the box says so, and opens a blocked update\'s window for an update asked here', async () => {
		const saved = { ...emptyLayout(), desktop: { items: [{ id: 'a', kind: 'app', ref: 'jellyfin', col: 0, row: 0 }] } }
		const { wrapper } = mountDesktop({ saved })
		await flushPromises()
		const sockets = wrapper.vm.$options.sockets
		const add = vi.spyOn(wrapper.vm.notices, 'add')
		const said = () => add.mock.calls.map(call => call[0].kind)
		// an update that ended without a new version: no success said
		sockets['app:update-begin'].call(wrapper.vm, { Properties: { 'app:name': 'jellyfin' } })
		sockets['app:update-end'].call(wrapper.vm, { Properties: { 'app:name': 'jellyfin', 'app:updated': 'false' } })
		expect(said()).not.toContain('app-updated')
		sockets['app:update-end'].call(wrapper.vm, { Properties: { 'app:name': 'jellyfin', 'app:updated': 'true' } })
		expect(said()).toContain('app-updated')
		// asked from here, without a copy, then blocked after its end: the owner's window, with that choice
		const open = vi.fn()
		wrapper.vm.manageWith = run => run({ openUpdateBlocked: open })
		wrapper.vm.updateAsks.set('jellyfin', { at: Date.now(), begun: false, withoutCopy: true })
		sockets['app:update-begin'].call(wrapper.vm, { Properties: { 'app:name': 'jellyfin' } })
		sockets['app:update-end'].call(wrapper.vm, { Properties: { 'app:name': 'jellyfin', 'app:updated': 'false' } })
		sockets['app:update-blocked'].call(wrapper.vm, { Properties: { 'app:name': 'jellyfin', 'app:update-blocked-images': '[]' } })
		expect(said()).toContain('app-update-blocked')
		expect(open).toHaveBeenCalledWith(wrapper.vm, expect.objectContaining({ ref: 'jellyfin' }), expect.any(Object), true)
		// one started elsewhere (Update every app, the night run): said, no window here
		open.mockClear()
		sockets['app:update-blocked'].call(wrapper.vm, { Properties: { 'app:name': 'jellyfin' } })
		expect(open).not.toHaveBeenCalled()
	})

	it('remembers where an app\'s window was left and opens it there next time', async () => {
		const saved = { ...emptyLayout(), desktop: { items: [{ id: 'a', kind: 'app', ref: 'jellyfin', col: 0, row: 0 }] } }
		const { wrapper, setCustomStorage } = mountDesktop({ saved })
		await flushPromises()
		await wrapper.find('.dk-icon').trigger('dblclick')
		const win = wrapper.vm.wm.list[0]
		wrapper.vm.wm.move(win.id, 333, 144)
		wrapper.vm.wm.close(win.id)
		await vi.advanceTimersByTimeAsync(600)
		const kept = desktopSaves(setCustomStorage).at(-1)[1]
		expect(kept.windows.jellyfin).toMatchObject({ x: 333, y: 144 })
		await wrapper.find('.dk-icon').trigger('dblclick')
		expect(wrapper.vm.wm.list[0]).toMatchObject({ x: 333, y: 144 })
	})

	it('lets the pointer through every app page while something is dragged', async () => {
		const { wrapper } = mountDesktop()
		await flushPromises()
		wrapper.vm.wm.setDragging(true)
		await flushPromises()
		expect(wrapper.find('.desktop-root').classes()).toContain('is-dragging')
	})

	it('opens Start with Ctrl+K', async () => {
		const { wrapper } = mountDesktop()
		await flushPromises()
		document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }))
		await settle()
		expect(wrapper.find('.dk-start').exists()).toBe(true)
	})

	it('opens Start with a letter typed on the desktop, keeping the letter', async () => {
		const { wrapper } = mountDesktop()
		await flushPromises()
		document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'j', bubbles: true }))
		await settle()
		expect(wrapper.find('.dk-start input').element.value).toBe('j')
	})

	it('rings the bell when an app stops between two readings', async () => {
		const { wrapper } = mountDesktop()
		await flushPromises()
		wrapper.vm.$openAPI.appGrid.getAppGrid.mockResolvedValueOnce({ data: { data: [{ ...jellyfin, status: 'stopped' }, frigate] } })
		await wrapper.vm.reloadCatalog()
		expect(wrapper.vm.notices.list[0]).toMatchObject({ kind: 'app-stopped', subject: 'jellyfin' })
	})

	it('dresses the desktop as this device asks: bigger text, contrast, light mode', async () => {
		localStorage.setItem('recasaos.desktop.look', JSON.stringify({ biggerText: true, highContrast: true, light: 'on' }))
		const { wrapper } = mountDesktop()
		await flushPromises()
		const root = wrapper.find('.desktop-root').classes()
		expect(root).toEqual(expect.arrayContaining(['is-big-text', 'is-high-contrast', 'is-light']))
	})

	// CasaOS#342
	it('dresses the windows and the pages in its look, and keeps it for the next load', async () => {
		const { wrapper } = mountDesktop({ saved: { ...emptyLayout(), theme: 'dusk' } })
		expect(localStorage.getItem('recasaos.desktop.skin')).toBeNull()
		await flushPromises()
		expect(document.documentElement.dataset.desk).toBe('dusk')
		wrapper.vm.change({ ...wrapper.vm.layout, theme: 'daylight' })
		wrapper.vm.setLook({ ...wrapper.vm.look, highContrast: true })
		await flushPromises()
		expect(localStorage.getItem('recasaos.desktop.skin')).toBe('daylight+contrast')

		// a tab left open after its account signed out dresses nothing
		localStorage.setItem('user', JSON.stringify({ username: 'bob' }))
		localStorage.removeItem('recasaos.desktop.skin')
		wrapper.vm.change({ ...wrapper.vm.layout, theme: 'aurora' })
		await flushPromises()
		expect(localStorage.getItem('recasaos.desktop.skin')).toBeNull()
	})

	it('opens the account\'s start app once when it signs in', async () => {
		sessionStorage.clear()
		const saved = { ...emptyLayout(), startApp: 'jellyfin', openIn: { default: 'window', apps: {} } }
		const first = mountDesktop({ saved })
		await flushPromises()
		expect(first.wrapper.vm.wm.list.map(win => win.ref)).toEqual(['jellyfin'])
		first.wrapper.unmount()
		const again = mountDesktop({ saved })
		await flushPromises()
		expect(again.wrapper.vm.wm.list).toHaveLength(0)
	})

	it('fits icons to a small screen for display only, never saving the move', async () => {
		const items = Array.from({ length: 6 }, (_, i) => ({ id: `i${i}`, kind: 'app', ref: i % 2 ? 'frigate' : 'jellyfin', col: 9, row: i }))
		const saved = { ...emptyLayout(), desktop: { items: items.slice(0, 2) } }
		const { wrapper, setCustomStorage } = mountDesktop({ saved })
		await flushPromises()
		await vi.advanceTimersByTimeAsync(600)
		const before = desktopSaves(setCustomStorage).length
		window.innerWidth = 900
		window.dispatchEvent(new Event('resize'))
		await vi.advanceTimersByTimeAsync(600)
		expect(desktopSaves(setCustomStorage)).toHaveLength(before)
		expect(wrapper.vm.layout.desktop.items.map(item => item.col)).toEqual([9, 9])
		// and drawn in two distinct cells the window shows
		const shown = wrapper.vm.shownItems
		expect(new Set(shown.map(item => `${item.col}:${item.row}`)).size).toBe(2)
		expect(shown.every(item => item.col < wrapper.vm.columns() && item.row < wrapper.vm.rows)).toBe(true)
		window.innerWidth = 1024
	})

	it('never stores two icons in one cell when a folder drawn on a full screen is moved', async () => {
		const { wrapper } = mountDesktop()
		await flushPromises()
		// every cell the window shows taken by an app, the folder past its edge
		const cols = wrapper.vm.columns()
		const rows = wrapper.vm.rows
		const apps = []
		for (let col = 0; col < cols; col++) {
			for (let row = 0; row < rows; row++)
				apps.push({ id: `a${col}-${row}`, kind: 'app', ref: (col + row) % 2 ? 'frigate' : 'jellyfin', col, row })
		}
		wrapper.vm.layout = { ...wrapper.vm.layout, view: { ...wrapper.vm.layout.view, autoArrange: false }, desktop: { items: [...apps, { id: 'f', kind: 'folder', ref: 'f1', col: cols + 3, row: 0 }] }, folders: { f1: { name: 'Media', items: [] } } }
		const shownFolder = wrapper.vm.shownItems.find(item => item.id === 'f')
		expect(shownFolder.col).toBeLessThan(wrapper.vm.columns())
		// the folder is dropped on the first icon
		wrapper.vm.moveIcon('f', { col: 0, row: 0 })
		const cells = wrapper.vm.layout.desktop.items.map(item => `${item.col}:${item.row}`)
		expect(new Set(cells).size).toBe(cells.length)
		expect(wrapper.vm.layout.desktop.items.find(item => item.id === 'f')).toMatchObject({ col: 0, row: 0 })
	})

	it('swaps two icons in the cells they are seen in, not the ones stored for a wider window', async () => {
		const saved = { ...emptyLayout(), desktop: { items: [{ id: 'a', kind: 'app', ref: 'jellyfin', col: 0, row: 0 }, { id: 'b', kind: 'app', ref: 'frigate', col: 9, row: 0 }] } }
		const { wrapper } = mountDesktop({ saved })
		await flushPromises()
		window.innerWidth = 900
		window.dispatchEvent(new Event('resize'))
		await vi.advanceTimersByTimeAsync(600)
		const b = wrapper.vm.shownItems.find(item => item.id === 'b')
		expect(b.col).toBeLessThan(9)
		// b is dropped on a: a takes the cell b was seen in, which the window shows
		wrapper.vm.moveIcon('b', { col: 0, row: 0 })
		const byId = Object.fromEntries(wrapper.vm.layout.desktop.items.map(item => [item.id, item]))
		expect(byId.b).toMatchObject({ col: 0, row: 0 })
		expect(byId.a).toMatchObject({ col: b.col, row: b.row })
		window.innerWidth = 1024
	})

	// the tests below share this desktop: A and C are Large reading tiles (2×2 cells),
	// B the plain icon between them; three rows, so B packs under A's tile and C's tile moves
	// to the next column that fits it. The icons are not drawn (icons off): these tests check
	// the order moveIcon stores, and drawing the tiles would pull the widgets' module cards in
	const arrangedLayout = () => ({
		...emptyLayout(),
		view: { autoArrange: true, icons: false },
		desktop: { items: [
			{ id: 'a', kind: 'app', ref: 'jellyfin', col: 0, row: 0 },
			{ id: 'b', kind: 'app', ref: 'frigate', col: 0, row: 1 },
			{ id: 'c', kind: 'app', ref: 'jellyfin', col: 0, row: 2 },
		] },
		readingTiles: { apps: { jellyfin: { size: 3 } } },
	})

	it('ranks an icon dropped on an empty cell between the drawn tiles, not the cells under them', async () => {
		const { wrapper } = mountDesktop({ saved: arrangedLayout() })
		await flushPromises()
		wrapper.vm.rows = 3
		wrapper.vm.appReadings = new Map([['jellyfin', { widgets: [] }]])
		await wrapper.vm.$nextTick()
		expect(wrapper.vm.placedItems.map(item => `${item.id}@${item.col},${item.row}/span${item.span || 0}`)).toEqual(['a@0,0/span3', 'b@0,2/span0', 'c@2,0/span3'])
		// b is dropped on the empty cell (1, 2), which no tile covers: it belongs between a and c
		wrapper.vm.moveIcon('b', { col: 1, row: 2 })
		expect(wrapper.vm.layout.desktop.items.map(item => item.id)).toEqual(['a', 'b', 'c'])
	})

	it('keeps the Windows swap when an icon is dropped on another icon cell, Auto arrange on', async () => {
		const { wrapper } = mountDesktop({ saved: { ...arrangedLayout(), readingTiles: undefined } })
		await flushPromises()
		wrapper.vm.rows = 3
		await wrapper.vm.$nextTick()
		// b is dropped on a's cell: b takes a's place, the rest move along
		wrapper.vm.moveIcon('b', { col: 0, row: 0 })
		expect(wrapper.vm.layout.desktop.items.map(item => item.id)).toEqual(['b', 'a', 'c'])
		expect(wrapper.vm.layout.desktop.items.map(item => `${item.col},${item.row}`)).toEqual(['0,0', '0,1', '0,2'])
	})

	it('leaves a drop on an empty cell without tiles where the cell count puts it', async () => {
		const { wrapper } = mountDesktop({ saved: { ...arrangedLayout(), readingTiles: undefined } })
		await flushPromises()
		wrapper.vm.rows = 3
		await wrapper.vm.$nextTick()
		// (1, 0) is the fourth packed cell: past a and c, so b goes behind them
		wrapper.vm.moveIcon('b', { col: 1, row: 0 })
		expect(wrapper.vm.layout.desktop.items.map(item => item.id)).toEqual(['a', 'c', 'b'])
	})

	it('puts an icon dropped past the last one at the end without tiles', async () => {
		const { wrapper } = mountDesktop({ saved: { ...arrangedLayout(), readingTiles: undefined } })
		await flushPromises()
		wrapper.vm.rows = 3
		await wrapper.vm.$nextTick()
		wrapper.vm.moveIcon('b', { col: 1, row: 1 })
		expect(wrapper.vm.layout.desktop.items.map(item => item.id)).toEqual(['a', 'c', 'b'])
	})

	it('picks the box\'s readings up again when the page is shown again', async () => {
		const { wrapper } = mountDesktop()
		await flushPromises()
		const spy = vi.spyOn(wrapper.vm.stats, 'visibilityChanged')
		document.dispatchEvent(new Event('visibilitychange'))
		expect(spy).toHaveBeenCalled()
	})

	it('rings the bell once for a failing disk, not at every reading', async () => {
		const { wrapper } = mountDesktop()
		await flushPromises()
		const failing = [{ name: 'sdb', model: 'Old disk', status: 'failed', temperature: null }]
		wrapper.vm.stats.disks = failing.map(d => ({ ...d }))
		await flushPromises()
		wrapper.vm.stats.disks = failing.map(d => ({ ...d }))
		await flushPromises()
		expect(wrapper.vm.notices.list.filter(n => n.kind === 'disk-failing')[0].count).toBe(1)
	})

	it('leaves Ctrl+K to an open settings window', async () => {
		const { wrapper } = mountDesktop()
		await flushPromises()
		const modal = document.createElement('div')
		modal.className = 'modal is-active'
		document.body.appendChild(modal)
		document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }))
		await settle()
		expect(wrapper.find('.dk-start').exists()).toBe(false)
		modal.remove()
	})

	it('reads the account\'s layout again until the box answers, then keeps it', async () => {
		const saved = { ...emptyLayout(), seeded: true, desktop: { items: [{ id: 'j', kind: 'app', ref: 'jellyfin', col: 0, row: 0 }] } }
		const { wrapper, setCustomStorage, getCustomStorage } = mountDesktop({ saved, readFails: 1 })
		await settle()
		expect(getCustomStorage).toHaveBeenCalledTimes(1)
		await vi.advanceTimersByTimeAsync(30000)
		await settle()
		expect(getCustomStorage).toHaveBeenCalledTimes(2)
		expect(labels(wrapper)).toEqual(['Jellyfin'])
		wrapper.vm.change({ ...wrapper.vm.layout, tooltips: false })
		await vi.advanceTimersByTimeAsync(600)
		expect(desktopSaves(setCustomStorage)).toHaveLength(1)
	})

	it('never saves over a layout a newer desktop saved, and says why', async () => {
		const { wrapper, setCustomStorage, toast } = mountDesktop({ saved: { version: 99, desktop: { items: [] } } })
		await settle()
		wrapper.vm.change({ ...wrapper.vm.layout, tooltips: false })
		await vi.advanceTimersByTimeAsync(600)
		expect(desktopSaves(setCustomStorage)).toHaveLength(0)
		expect(toast).toHaveBeenCalledWith(expect.objectContaining({ message: 'Your desktop was saved by a newer Desktop mode: changes made here are not kept.' }))
	})

	it('reads the graphics card\'s apps only while the page is shown', async () => {
		const { wrapper } = mountDesktop()
		const gpu = vi.fn(async () => ({ data: { data: { apps: [] } } }))
		wrapper.vm.$api.gpu = { get: gpu }
		await settle()
		Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
		document.dispatchEvent(new Event('visibilitychange'))
		gpu.mockClear()
		await vi.advanceTimersByTimeAsync(180000)
		expect(gpu).not.toHaveBeenCalled()
		delete document.hidden
		document.dispatchEvent(new Event('visibilitychange'))
		await flushPromises()
		expect(gpu).toHaveBeenCalledTimes(1)
	})

	it('leaves the scene for a wallpaper only when the picker saves one', async () => {
		const { wrapper, store } = mountDesktop()
		await settle()
		wrapper.vm.layout = { ...wrapper.vm.layout, wallpaper: 'scene' }
		wrapper.vm.openDeskMenu({ target: wrapper.vm.$refs.root, clientX: 10, clientY: 10 })
		wrapper.vm.pick('wallpaper')
		const open = wrapper.vm.$buefy.modal.open
		expect(open).toHaveBeenCalledTimes(1)
		// cancelled, then the dashboard's own wallpaper read lands: the scene stays
		store.state.wallpaperObject = { path: '/img/wallpaper/2.jpg', from: 'Built-in' }
		await settle()
		expect(wrapper.vm.layout.wallpaper).toBe('scene')
		// opened again and a wallpaper saved
		wrapper.vm.openDeskMenu({ target: wrapper.vm.$refs.root, clientX: 10, clientY: 10 })
		wrapper.vm.pick('wallpaper')
		open.mock.calls[1][0].events.saved()
		await settle()
		expect(wrapper.vm.layout.wallpaper).toBe('mine')
	})

	it('keeps the accent of the newest wallpaper when an older one is read slower', async () => {
		const { wrapper } = mountDesktop()
		await settle()
		wrapper.vm.layout = { ...wrapper.vm.layout, wallpaper: 'mine' }
		await settle()
		let finishOld
		wrapper.vm.readColour = vi.fn()
			.mockImplementationOnce(() => new Promise((resolve) => { finishOld = resolve }))
			.mockImplementationOnce(async () => '#336699')
		const older = wrapper.vm.readAccent()
		const newer = wrapper.vm.readAccent()
		await newer
		finishOld('#ff0000')
		await older
		expect(wrapper.vm.accent).toBe(accentFrom('#336699'))
	})

	it('closes Start with Esc from anywhere and gives the focus back', async () => {
		const { wrapper } = mountDesktop()
		await settle()
		const before = wrapper.find('.dk-grid').element
		before.focus()
		document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }))
		await settle()
		expect(wrapper.vm.startOpen).toBe(true)
		document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
		await settle()
		expect(wrapper.vm.startOpen).toBe(false)
		expect(document.activeElement).toBe(before)
	})

	it('never drops apps because one reading of the list failed', async () => {
		const saved = { ...emptyLayout(), seeded: true, desktop: { items: [{ id: 'j', kind: 'app', ref: 'jellyfin', col: 0, row: 0 }] } }
		const { wrapper, setGridFails } = mountDesktop({ saved, readFails: 1 })
		await settle()
		setGridFails(true)
		await wrapper.vm.reloadCatalog()
		await vi.advanceTimersByTimeAsync(30000)
		await settle()
		expect(wrapper.vm.layout.desktop.items.map(item => item.ref)).toEqual(['jellyfin'])
	})

	it('makes a new account\'s first desktop again from the whole list when the box comes back', async () => {
		const { wrapper, setCustomStorage } = mountDesktop({ readFails: 1, gridFails: 1 })
		await settle()
		expect(labels(wrapper)).not.toContain('Jellyfin')
		await wrapper.vm.reloadCatalog()
		await vi.advanceTimersByTimeAsync(30000)
		await settle()
		await vi.advanceTimersByTimeAsync(600)
		expect(labels(wrapper)).toContain('Jellyfin')
		const saves = desktopSaves(setCustomStorage)
		expect(saves).toHaveLength(1)
		expect(JSON.stringify(saves[0][1])).toContain('jellyfin')
	})

	it('saves a new account\'s first desktop once the whole app list is read', async () => {
		const { wrapper, setCustomStorage } = mountDesktop({ gridFails: 1 })
		await settle()
		await vi.advanceTimersByTimeAsync(600)
		expect(desktopSaves(setCustomStorage)).toHaveLength(0)
		await wrapper.vm.reloadCatalog()
		await vi.advanceTimersByTimeAsync(600)
		const saves = desktopSaves(setCustomStorage)
		expect(saves).toHaveLength(1)
		expect(JSON.stringify(saves[0][1])).toContain('jellyfin')
	})

	it('says when changes made while the box was out of reach are not kept', async () => {
		const saved = { ...emptyLayout(), seeded: true, desktop: { items: [{ id: 'j', kind: 'app', ref: 'jellyfin', col: 0, row: 0 }] } }
		const { wrapper, toast } = mountDesktop({ saved, readFails: 1 })
		await settle()
		wrapper.vm.change({ ...wrapper.vm.layout, tooltips: false })
		await vi.advanceTimersByTimeAsync(30000)
		await settle()
		expect(toast).toHaveBeenCalledWith(expect.objectContaining({ message: 'Your desktop was read from the box: changes made while it was out of reach were not kept.' }))
	})

	it('says export and import wait until the desktop is read', async () => {
		const { wrapper, toast } = mountDesktop({ readFails: true })
		wrapper.vm.exportDesktop()
		expect(toast).toHaveBeenCalledWith(expect.objectContaining({ message: 'Your desktop is still loading. Try again in a moment.' }))
		await settle()
		toast.mockClear()
		wrapper.vm.importDesktop()
		expect(toast).toHaveBeenCalledWith(expect.objectContaining({ message: 'Your desktop is still loading. Try again in a moment.' }))
		// the stand-in drawn while the box cannot be read is not the account's backup either
		toast.mockClear()
		const download = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
		wrapper.vm.exportDesktop()
		expect(download).not.toHaveBeenCalled()
		expect(toast).toHaveBeenCalledWith(expect.objectContaining({ message: 'Your desktop is still loading. Try again in a moment.' }))
		download.mockRestore()
	})

	it('drops an app\'s More menu read late, when another menu opened meanwhile, and opens it otherwise', async () => {
		const { wrapper } = mountDesktop()
		await settle()
		let finish
		wrapper.vm.readScan = () => new Promise((resolve) => {
			finish = resolve
		})
		const appA = { ref: 'jellyfin', title: 'Jellyfin', kind: 'app', raw: { name: 'jellyfin' } }
		wrapper.vm.menu = { rows: [], x: 0, y: 0, target: { app: appA } }
		wrapper.vm.pick('more:app')
		await vi.advanceTimersByTimeAsync(10)
		const other = { rows: [{ kind: 'item', label: 'Rename', action: 'rename' }], x: 5, y: 5, target: { app: { ...appA, ref: 'beszel' } } }
		wrapper.vm.menu = other
		await settle()
		finish()
		await settle()
		expect(wrapper.vm.menu.target.app.ref).toBe('beszel')
		// nothing else meanwhile: A's More menu opens
		wrapper.vm.menu = { rows: [], x: 0, y: 0, target: { app: appA } }
		await settle()
		wrapper.vm.pick('more:app')
		await vi.advanceTimersByTimeAsync(10)
		finish()
		await settle()
		expect(wrapper.vm.menu.target.app.ref).toBe('jellyfin')
	})

	it.each([[true, true], [false, false]])('offers the copy\'s entries under More to an owner only (owner: %s)', async (admin, offered) => {
		const { wrapper, store } = mountDesktop({ grid: [{ ...jellyfin, before_update: true }] })
		store.getters.isAdmin = admin
		await settle()
		wrapper.vm.menu = { rows: [], x: 0, y: 0, target: { app: wrapper.vm.byRef.jellyfin } }
		wrapper.vm.pick('more:app')
		// the second menu opens once the scans were read
		await vi.waitFor(() => expect(wrapper.vm.menu?.rows.some(row => row.action === 'extra:backup')).toBe(true))
		expect(wrapper.vm.menu.rows.some(row => row.action === 'updates:goBack')).toBe(offered)
	})

	it('carries an update choice to the box', async () => {
		const { default: updates } = await import('@/service/updates')
		const read = vi.spyOn(updates, 'getBeforeUpdate').mockResolvedValue({ data: { data: {} } })
		const { wrapper } = mountDesktop()
		await settle()
		wrapper.vm.menu = { rows: [], x: 0, y: 0, target: { app: wrapper.vm.byRef.jellyfin } }
		wrapper.vm.pick('updates:dropCopy')
		await vi.waitFor(() => expect(read).toHaveBeenCalledWith('jellyfin'))
		read.mockRestore()
	})

	it('leaves the focus to a dialog a menu opened', async () => {
		const { wrapper } = mountDesktop()
		await settle()
		wrapper.find('.dk-grid').element.focus()
		wrapper.vm.menu = { rows: [{ kind: 'item', label: 'Rename', action: 'rename' }], x: 0, y: 0, target: {} }
		await settle()
		document.querySelector('.dk-menu button, .dk-menu [role="menuitem"]').focus()
		const input = document.createElement('input')
		wrapper.vm.menu = null
		document.body.appendChild(input)
		wrapper.vm.$nextTick(() => input.focus())
		await settle()
		expect(document.activeElement).toBe(input)
	})

	it('starts nothing when it is closed before the box answered', async () => {
		const { wrapper, getCustomStorage, setCustomStorage } = mountDesktop({ readFails: true })
		wrapper.unmount()
		await settle()
		await vi.advanceTimersByTimeAsync(60000)
		expect(getCustomStorage).toHaveBeenCalledTimes(1)
		expect(desktopSaves(setCustomStorage)).toHaveLength(0)
	})

	it('keeps the person\'s changes when the box keeps no layout and the app list stays incomplete', async () => {
		const { wrapper, setCustomStorage } = mountDesktop({ gridFails: true })
		await settle()
		await vi.advanceTimersByTimeAsync(600)
		expect(desktopSaves(setCustomStorage)).toHaveLength(0)
		wrapper.vm.change({ ...wrapper.vm.layout, tooltips: false })
		await vi.advanceTimersByTimeAsync(600)
		expect(desktopSaves(setCustomStorage)).toHaveLength(1)
	})

	it('says when changes made before the box answered are not kept', async () => {
		const saved = { ...emptyLayout(), seeded: true, desktop: { items: [{ id: 'j', kind: 'app', ref: 'jellyfin', col: 0, row: 0 }] } }
		localStorage.setItem('recasaos.desktop.layout.anna', JSON.stringify(saved))
		let answer
		const { wrapper, toast } = mountDesktop({ read: () => new Promise((resolve) => {
			answer = resolve
		}) })
		await flushPromises()
		wrapper.vm.change({ ...wrapper.vm.layout, tooltips: false })
		answer({ data: { success: 200, data: saved } })
		await settle()
		expect(toast).toHaveBeenCalledWith(expect.objectContaining({ message: 'Your desktop was read from the box: changes made while it was out of reach were not kept.' }))
	})

	// the desktop waits for the app list before it takes the box's answer: what was done on the
	// cached copy meanwhile stands when the box holds that very copy
	it('keeps a change made on the first paint when the box holds the copy it was made on', async () => {
		const saved = { ...emptyLayout(), seeded: true, rev: 3, nonce: 'abc', taskbar: { pinned: ['jellyfin', 'frigate'] } }
		localStorage.setItem('recasaos.desktop.layout.anna', JSON.stringify(saved))
		let answer
		const { wrapper, toast, setCustomStorage } = mountDesktop({ saved, gridRead: () => new Promise((resolve) => {
			answer = resolve
		}) })
		await flushPromises()
		// chosen for the next sign-in: it does not open now
		wrapper.vm.change({ ...unpin(wrapper.vm.layout, 'taskbar', 'jellyfin'), startApp: 'frigate' })
		answer({ data: { data: [jellyfin, frigate] } })
		await settle()
		await vi.advanceTimersByTimeAsync(600)
		expect(wrapper.vm.wm.list).toEqual([])
		expect(wrapper.vm.layout.taskbar.pinned).toEqual(['frigate'])
		expect(desktopSaves(setCustomStorage).at(-1)[1].taskbar.pinned).toEqual(['frigate'])
		expect(toast).not.toHaveBeenCalled()
	})

	it('tidies a gone app out of a change made on the first paint before the box gets it', async () => {
		const saved = { ...emptyLayout(), seeded: true, rev: 3, nonce: 'abc', taskbar: { pinned: ['frigate'] } }
		localStorage.setItem('recasaos.desktop.layout.anna', JSON.stringify(saved))
		let answer
		const { wrapper, setCustomStorage } = mountDesktop({ saved, gridRead: () => new Promise((resolve) => {
			answer = resolve
		}) })
		await flushPromises()
		wrapper.vm.change({ ...wrapper.vm.layout, taskbar: { pinned: ['frigate', 'gone'] } })
		answer({ data: { data: [jellyfin, frigate] } })
		await settle()
		await vi.advanceTimersByTimeAsync(600)
		expect(desktopSaves(setCustomStorage).map(([, data]) => data.taskbar.pinned)).not.toContainEqual(['frigate', 'gone'])
	})

	it('does not put that change over a desktop saved elsewhere meanwhile', async () => {
		const cached = { ...emptyLayout(), seeded: true, rev: 3, nonce: 'abc', known: ['jellyfin', 'frigate'], taskbar: { pinned: ['jellyfin', 'frigate'] } }
		localStorage.setItem('recasaos.desktop.layout.anna', JSON.stringify(cached))
		let answer
		const { wrapper, toast, setCustomStorage } = mountDesktop({ saved: { ...cached, rev: 4, nonce: 'def' }, gridRead: () => new Promise((resolve) => {
			answer = resolve
		}) })
		await flushPromises()
		wrapper.vm.change(unpin(wrapper.vm.layout, 'taskbar', 'jellyfin'))
		answer({ data: { data: [jellyfin, frigate] } })
		await settle()
		await vi.advanceTimersByTimeAsync(600)
		expect(wrapper.vm.layout.taskbar.pinned).toEqual(['jellyfin', 'frigate'])
		expect(desktopSaves(setCustomStorage)).toHaveLength(0)
		expect(toast).toHaveBeenCalled()
	})

	it('gives an icon to an app installed since the desktop last read its apps, once (CasaOS#384)', async () => {
		const saved = { ...emptyLayout(), seeded: true, rev: 3, nonce: 'abc', known: ['jellyfin'], desktop: { items: [{ id: 'j', kind: 'app', ref: 'jellyfin', col: 0, row: 0 }] } }
		const { wrapper, setCustomStorage } = mountDesktop({ saved })
		await settle()
		await vi.advanceTimersByTimeAsync(600)
		expect(wrapper.vm.layout.desktop.items.map(item => item.ref)).toEqual(['jellyfin', 'frigate'])
		expect(desktopSaves(setCustomStorage).at(-1)[1].known.sort()).toEqual(['frigate', 'jellyfin'])
	})

	it('only counts the apps of a desktop saved before it counted them', async () => {
		const saved = { ...emptyLayout(), seeded: true, rev: 3, nonce: 'abc', desktop: { items: [{ id: 'j', kind: 'app', ref: 'jellyfin', col: 0, row: 0 }] } }
		const { wrapper } = mountDesktop({ saved })
		await settle()
		await vi.advanceTimersByTimeAsync(600)
		expect(wrapper.vm.layout.desktop.items.map(item => item.ref)).toEqual(['jellyfin'])
		expect(wrapper.vm.layout.known.sort()).toEqual(['frigate', 'jellyfin'])
	})

	it('leaves a taskbar the account emptied as it is', async () => {
		const saved = { ...emptyLayout(), seeded: true, rev: 3, nonce: 'abc', known: ['jellyfin', 'frigate'] }
		const { wrapper, setCustomStorage } = mountDesktop({ saved })
		await settle()
		await vi.advanceTimersByTimeAsync(600)
		expect(wrapper.vm.layout.taskbar.pinned).toEqual([])
		expect(desktopSaves(setCustomStorage)).toHaveLength(0)
	})

	it('does not say changes were lost when only gone apps were tidied away', async () => {
		const saved = { ...emptyLayout(), seeded: true, desktop: { items: [{ id: 'j', kind: 'app', ref: 'jellyfin', col: 0, row: 0 }, { id: 'f', kind: 'app', ref: 'frigate', col: 0, row: 1 }] } }
		localStorage.setItem('recasaos.desktop.layout.anna', JSON.stringify(saved))
		const grid = [jellyfin, frigate]
		const { wrapper, toast } = mountDesktop({ grid, saved, readFails: 1 })
		await settle()
		grid.pop()
		await wrapper.vm.reloadCatalog()
		await vi.advanceTimersByTimeAsync(30000)
		await settle()
		expect(toast).not.toHaveBeenCalledWith(expect.objectContaining({ message: 'Your desktop was read from the box: changes made while it was out of reach were not kept.' }))
	})

	it('keeps the apps it knew last time on screen while a reading misses them', async () => {
		localStorage.setItem('recasaos.desktop.apps.anna', JSON.stringify({ grid: [jellyfin, frigate], links: [] }))
		const saved = { ...emptyLayout(), seeded: true, desktop: { items: [{ id: 'j', kind: 'app', ref: 'jellyfin', col: 0, row: 0 }] } }
		const { wrapper } = mountDesktop({ saved, gridFails: true })
		await settle()
		expect(labels(wrapper)).toEqual(['Jellyfin'])
	})

	it('exports nothing from a layout of a newer desktop, and says why', async () => {
		const { wrapper, toast } = mountDesktop({ saved: { version: 99, desktop: { items: [] } } })
		await settle()
		toast.mockClear()
		wrapper.vm.exportDesktop()
		expect(toast).toHaveBeenCalledWith(expect.objectContaining({ message: 'Your desktop was saved by a newer Desktop mode: changes made here are not kept.' }))
	})

	it('shows the desktop saved on another device instead of saving over it', async () => {
		const saved = { ...emptyLayout(), seeded: true, rev: 3, desktop: { items: [{ id: 'j', kind: 'app', ref: 'jellyfin', col: 0, row: 0 }, { id: 'f', kind: 'app', ref: 'frigate', col: 0, row: 1 }] } }
		const { wrapper, setCustomStorage, toast } = mountDesktop({ saved })
		await settle()
		// the phone removed Frigate meanwhile
		const phone = { ...saved, rev: 4, desktop: { items: [saved.desktop.items[0]] } }
		setCustomStorage.mockClear()
		await setCustomStorage('desktop', phone)
		setCustomStorage.mockClear()
		wrapper.vm.change({ ...wrapper.vm.layout, tooltips: false })
		await vi.advanceTimersByTimeAsync(600)
		await settle()
		expect(setCustomStorage).not.toHaveBeenCalled()
		expect(labels(wrapper)).toEqual(['Jellyfin'])
		expect(toast).toHaveBeenCalledWith(expect.objectContaining({ message: 'Your desktop was changed on another device: that one is shown, and your last change here was not kept.' }))
	})

	it('does not strip the desktop for one reading that holds no app at all', async () => {
		const saved = { ...emptyLayout(), seeded: true, desktop: { items: [{ id: 'j', kind: 'app', ref: 'jellyfin', col: 0, row: 0 }] } }
		const grid = [jellyfin, frigate]
		const { wrapper } = mountDesktop({ grid, saved })
		await settle()
		grid.length = 0
		await wrapper.vm.reloadCatalog()
		await settle()
		expect(labels(wrapper)).toEqual(['Jellyfin'])
		// the second reading in a row is believed
		await wrapper.vm.reloadCatalog()
		await settle()
		expect(labels(wrapper)).toEqual([])
	})

	it('does not strip the desktop for a first reading that holds no app at all', async () => {
		const saved = { ...emptyLayout(), seeded: true, desktop: { items: [{ id: 'j', kind: 'app', ref: 'jellyfin', col: 0, row: 0 }] }, taskbar: { pinned: ['jellyfin'] } }
		const grid = []
		const { wrapper, setCustomStorage } = mountDesktop({ grid, saved })
		await settle()
		expect(wrapper.vm.layout.desktop.items.map(item => item.ref)).toEqual(['jellyfin'])
		expect(wrapper.vm.layout.taskbar.pinned).toEqual(['jellyfin'])
		expect(setCustomStorage).not.toHaveBeenCalled()
		// the app service answers again: nothing was lost
		grid.push(jellyfin)
		await wrapper.vm.reloadCatalog()
		await settle()
		expect(labels(wrapper)).toEqual(['Jellyfin'])
	})

	it('believes a first empty reading once the next one is empty too', async () => {
		const saved = { ...emptyLayout(), seeded: true, desktop: { items: [{ id: 'j', kind: 'app', ref: 'jellyfin', col: 0, row: 0 }] } }
		const { wrapper } = mountDesktop({ grid: [], saved })
		await settle()
		await wrapper.vm.reloadCatalog()
		await settle()
		expect(wrapper.vm.layout.desktop.items).toEqual([])
	})

	it('gives a phone, which has no Start, a menu for this device\'s look', async () => {
		const { wrapper } = mountDesktop()
		await settle()
		wrapper.vm.width = 390
		await settle()
		wrapper.vm.openDeskMenu({ target: wrapper.vm.$refs.root, clientX: 10, clientY: 10 })
		expect(wrapper.vm.menu.rows.map(row => row.label).filter(Boolean)).toEqual(['Look', 'Aurora', 'Dusk', 'Daylight', 'On this device', 'Bigger text', 'High contrast', 'Settings', 'Back to the dashboard'])
		wrapper.vm.pick('theme:daylight')
		await settle()
		expect(wrapper.vm.layout.theme).toBe('daylight')
		expect(wrapper.element.dataset.theme).toBe('daylight')
		wrapper.vm.openDeskMenu({ target: wrapper.vm.$refs.root, clientX: 10, clientY: 10 })
		wrapper.vm.pick('look:biggerText')
		expect(wrapper.vm.look.biggerText).toBe(true)
	})

	it('turns a finger held still into the right-click the menus listen to', async () => {
		const { wrapper } = mountDesktop()
		await settle()
		const icon = wrapper.find('.dk-icon').element
		const seen = vi.fn()
		icon.addEventListener('contextmenu', seen)
		wrapper.vm.pressStart({ pointerType: 'touch', isPrimary: true, target: icon, clientX: 40, clientY: 60 })
		await vi.advanceTimersByTimeAsync(300)
		expect(seen).not.toHaveBeenCalled()
		await vi.advanceTimersByTimeAsync(400)
		expect(seen).toHaveBeenCalledTimes(1)
		// a finger that moved is a swipe, not a press
		wrapper.vm.pressStart({ pointerType: 'touch', isPrimary: true, target: icon, clientX: 40, clientY: 60 })
		wrapper.vm.pressMove({ clientX: 40, clientY: 90 })
		await vi.advanceTimersByTimeAsync(700)
		expect(seen).toHaveBeenCalledTimes(1)
	})

	it('lets go of the selected icon at a click on the desktop or Escape, not at a click on an icon', async () => {
		const { wrapper } = mountDesktop()
		await settle()
		await wrapper.find('.dk-grid .dk-icon').trigger('click')
		expect(wrapper.vm.selected).toBeTruthy()
		await wrapper.find('.desktop-root').trigger('click')
		expect(wrapper.vm.selected).toBe(null)
		wrapper.vm.selected = 'x'
		await wrapper.find('.desktop-root').trigger('keydown', { key: 'Escape' })
		expect(wrapper.vm.selected).toBe(null)
	})

	it('leaves every window at a press on the desktop, so none takes a paste meant elsewhere', async () => {
		const { wrapper } = mountDesktop()
		await settle()
		wrapper.vm.openFiles()
		await settle()
		expect(wrapper.vm.wm.top()).not.toBe(null)
		await wrapper.find('.desktop-root').trigger('pointerdown')
		expect(wrapper.vm.wm.top()).toBe(null)
	})

	it('keeps its right-click to itself: the Classic home\'s own menu does not run too', async () => {
		const { wrapper } = mountDesktop()
		await settle()
		const outer = vi.fn()
		wrapper.element.parentElement.addEventListener('contextmenu', outer)
		await wrapper.find('.desktop-root').trigger('contextmenu')
		expect(outer).not.toHaveBeenCalled()
	})

	it('shows an owner the box\'s notice cards, as the Classic dashboard does', async () => {
		const { wrapper } = mountDesktop()
		await settle()
		expect(wrapper.find('.dk-core').exists()).toBe(true)
	})

	it('sorts the icons by name from Start', async () => {
		const { wrapper } = mountDesktop()
		await settle()
		wrapper.vm.startAction('sort:name')
		const titles = wrapper.vm.layout.desktop.items.map(item => wrapper.vm.byRef[item.ref]?.title || wrapper.vm.layout.folders[item.ref]?.name)
		expect(titles).toEqual([...titles].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true })))
	})
})

describe('what the Classic dashboard shows, in Desktop mode', () => {
	it('asks for the optional services with what the account\'s kept list says of them', async () => {
		const { findModules } = await import('./apps/tools')
		localStorage.setItem('recasaos.desktop.apps.anna', JSON.stringify({ grid: [], links: [], found: { security: true }, askedAt: 1 }))
		mountDesktop()
		await settle()
		expect(findModules).toHaveBeenCalledWith(expect.anything(), { security: true })
		localStorage.clear()
	})

	it('rings for a backup that had failed before the desktop opened', async () => {
		const { backupStatus } = await import('@/service/backupStatus')
		localStorage.setItem('user', JSON.stringify({ username: 'anna' }))
		localStorage.setItem('access_token', 't')
		backupStatus.states = [{ app: 'jellyfin', destination: 'usb', state: 'failed' }]
		const { wrapper } = mountDesktop({ saved: { ...emptyLayout(), seeded: true } })
		await settle()
		expect(wrapper.vm.notices.list.map(notice => notice.params)).toContainEqual({ app: 'Jellyfin', destination: 'usb' })
		// another account signs in under this desktop: nothing more goes into anna's history
		localStorage.setItem('user', JSON.stringify({ username: 'bob' }))
		wrapper.vm.$store.state.user = { username: 'bob' }
		wrapper.vm.noticeFailedBackups([{ app: 'frigate', destination: 'usb' }])
		expect(wrapper.vm.notices.list.map(notice => notice.subject)).not.toContain('frigate|usb')
		backupStatus.states = []
		localStorage.clear()
	})

	it('rings for a new ReCasaOS and a failed backup, and each notice asks the top bar for its window', async () => {
		const { backupStatus } = await import('@/service/backupStatus')
		const { wrapper, bus } = mountDesktop({ saved: { ...emptyLayout(), seeded: true } })
		await settle()
		const desktop = wrapper.vm
		desktop.$api.sys = { getVersion: vi.fn(async () => ({ data: { data: { need_update: true, version: { version: 'v9.9.9' } } } })) }
		localStorage.setItem('user', JSON.stringify({ username: 'anna' }))
		localStorage.setItem('access_token', 't')
		await desktop.noticeOsUpdate()
		backupStatus.states = [{ app: 'jellyfin', destination: 'nas', state: 'failed' }]
		await flushPromises()
		expect(desktop.notices.list.map(notice => [notice.kind, notice.params])).toEqual(expect.arrayContaining([
			['os-update', { version: 'v9.9.9' }],
			['backup-failed', { app: 'Jellyfin', destination: 'nas' }],
		]))
		backupStatus.ok = true
		await flushPromises()
		expect(desktop.badges.jellyfin.backup.kind).toBe('failed')
		desktop.openNotice('os-update')
		desktop.openNotice('backup-failed')
		expect(bus.$emit).toHaveBeenCalledWith('casaUI:openUpdate')
		expect(bus.$emit).toHaveBeenCalledWith('casaUI:openBackups')
		backupStatus.states = []
		backupStatus.ok = false
		localStorage.clear()
	})
})

describe('the blocks of the desktop', { timeout: 20000 }, () => {
	const rect = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) })

	async function wide() {
		const width = window.innerWidth
		window.innerWidth = 1440
		const { wrapper, setCustomStorage } = mountDesktop()
		await flushPromises()
		window.dispatchEvent(new Event('resize'))
		await flushPromises()
		const clock = wrapper.find('.dk-clock-place')
		// where the clock's CSS puts it on a 1440 px window, and where a drag of (dx, dy) takes it
		let at = rect(1100, 28, 300, 200)
		clock.element.getBoundingClientRect = () => at
		wrapper.vm.$refs.root.getBoundingClientRect = () => rect(0, 0, 1440, 768)
		const moveTo = (left, top) => {
			at = rect(left, top, 300, 200)
		}
		const restore = () => {
			window.innerWidth = width
		}
		return { wrapper, setCustomStorage, clock, moveTo, restore }
	}

	it('moves the clock to the cell it is dropped on, kept in the account\'s desktop', async () => {
		const { wrapper, setCustomStorage, clock, moveTo, restore } = await wide()
		try {
			await clock.trigger('pointerdown', { button: 0, clientX: 1200, clientY: 100 })
			window.dispatchEvent(new MouseEvent('pointermove', { clientX: 900, clientY: 300 }))
			expect(wrapper.vm.blockStyle('clock').transform).toBe('translate(-300px, 200px)')
			moveTo(800, 228)
			window.dispatchEvent(new MouseEvent('pointerup', { clientX: 900, clientY: 300 }))
			expect(wrapper.vm.layout.places.clock).toEqual({ col: 7, row: 2 })
			expect(wrapper.vm.blockStyle('clock')).toMatchObject({ left: '766px', top: '264px', right: 'auto' })
			await vi.advanceTimersByTimeAsync(600)
			expect(desktopSaves(setCustomStorage).at(-1)[1].places).toEqual({ clock: { col: 7, row: 2 } })
		} finally {
			restore()
		}
	})

	it('leaves the clock where it is for a press without a move, or on a control', async () => {
		const { wrapper, clock, restore } = await wide()
		try {
			await clock.trigger('pointerdown', { button: 0, clientX: 1200, clientY: 100 })
			window.dispatchEvent(new MouseEvent('pointermove', { clientX: 1202, clientY: 101 }))
			window.dispatchEvent(new MouseEvent('pointerup', { clientX: 1202, clientY: 101 }))
			expect(wrapper.vm.layout.places).toEqual({})
			expect(wrapper.vm.blockStyle('clock')).toEqual({})
		} finally {
			restore()
		}
	})

	it('draws an icon under a moved block in a free cell, and puts the block back from its menu', async () => {
		const { wrapper, clock, restore } = await wide()
		try {
			wrapper.vm.layout = { ...wrapper.vm.layout, view: { ...wrapper.vm.layout.view, autoArrange: false }, desktop: { items: [{ id: 'j', kind: 'app', ref: 'jellyfin', col: 7, row: 2 }] }, places: { clock: { col: 7, row: 2 } } }
			// the clock as drawn on its cell
			clock.element.getBoundingClientRect = () => rect(766, 264, 300, 200)
			wrapper.vm.measureBlocks()
			expect(wrapper.vm.blocked.has('7:2')).toBe(true)
			const shown = wrapper.vm.shownItems.find(item => item.id === 'j')
			expect(wrapper.vm.blocked.has(`${shown.col}:${shown.row}`)).toBe(false)
			expect(wrapper.vm.layout.desktop.items[0]).toMatchObject({ col: 7, row: 2 })
			await clock.trigger('contextmenu', { clientX: 800, clientY: 300 })
			expect(wrapper.vm.menu.rows.map(row => row.action)).toEqual(['blockHome'])
			wrapper.vm.pick('blockHome')
			expect(wrapper.vm.layout.places).toEqual({})
		} finally {
			restore()
		}
	})

	it('stay where their CSS puts them on a narrow window, their places kept', async () => {
		const { wrapper } = mountDesktop()
		await flushPromises()
		wrapper.vm.layout = { ...wrapper.vm.layout, places: { thisBox: { col: 0, row: 0 } } }
		// jsdom's window: 1024 px
		expect(wrapper.vm.blockStyle('thisBox')).toBe(null)
		expect(wrapper.vm.blocked.size).toBe(0)
		expect(wrapper.vm.layout.places).toEqual({ thisBox: { col: 0, row: 0 } })
	})
})
