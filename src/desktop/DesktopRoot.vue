<template>
	<div ref="root" class="desktop-root" :class="{ 'is-phone': isPhone, 'is-dragging': wm.dragging, 'is-big-text': look.biggerText, 'is-high-contrast': look.highContrast, 'is-light': isLight, 'is-own-wall': layout.wallpaper === 'mine' }" :data-theme="layout.theme" :style="accentStyle" @click="onClick" @contextmenu.prevent.stop="openDeskMenu" @pointerdown.capture="onPress" @keydown.esc="onEscape">
		<NightScene v-if="layout.wallpaper === 'scene'" :theme="layout.theme" />

		<ReadingSettings v-if="$store.getters.isAdmin" ref="readingDefaults" :defaults="layout.readingTiles?.defaults" @save="(settings, clear) => saveReadings(null, settings, clear)" />
		<PhoneHome v-if="isPhone" ref="phone" :readings="visibleReadings" :badges="badges" :catalog="byRef" :layout="layout" :locale="dateLocale" :now="now" :running="running" :stats="stats" :total="appCount"
			@configure="saveReadings" @defaults="$refs.readingDefaults?.open()" @gone="$refs.widgets?.apiWidgetGone($event)" @menu="(app, pos) => openAppMenu(app, pos, { where: 'phone' })" @open="openApp" />

		<div v-if="!isPhone" :aria-label="$t('Clock')" class="dk-clock-place" role="group" :style="blockStyle('clock')" :tabindex="wide ? 0 : undefined"
			@contextmenu.stop="openBlockMenu('clock', $event)" @keydown.context-menu.self="openBlockMenu('clock', $event)" @keydown.shift.f10.self="openBlockMenu('clock', $event)" @pointerdown="blockDown('clock', $event)">
			<DeskClock :locale="dateLocale" :now="now" :running="running" :total="appCount" />
			<!-- the weather and the API widgets made chips (DesktopWidgets draws them here) -->
			<div id="dk-chips"></div>
		</div>

		<ThisBoxPanel v-if="!isPhone && stats.available && layout.panels.thisBox.show" :gpu-apps="gpuApps" :health="boxHealth" :hidden-drives="$store.state.hiddenDrives" :drive-names="$store.state.driveNames" :parts="layout.panels.thisBox.parts" :stats="stats"
			:style="blockStyle('thisBox')" :top-apps="topApps" @contextmenu="openBlockMenu('thisBox', $event)" @keydown.context-menu="openBlockMenu('thisBox', $event)" @keydown.shift.f10="openBlockMenu('thisBox', $event)"
			@hidden-drives="ids => saveHiddenDrives($api, $store, ids)" @drive-name="({ key, ids, name }) => saveDriveName($api, $store, key, name, ids)" @open-monitor="openMonitor" @parts="parts => change({ ...layout, panels: { thisBox: { ...layout.panels.thisBox, parts } } })" @pointerdown="blockDown('thisBox', $event)" />

		<DesktopWidgets v-if="$store.getters.isAdmin" :key="isPhone" ref="widgets" :targets="readingTargets" :phone="isPhone" :cards-style="blockStyle('cards')" @readings="appReadings = $event" @count="count => { widgetCount = count }" @menu="openWidgetMenu" @press="event => blockDown('cards', event)" />

		<!-- the box's notices as the Classic dashboard shows them (an install or an update under way, a failure), for an owner -->
		<div v-if="$store.getters.canWrite" class="dk-core">
			<CoreService notices-only />
		</div>

		<DesktopGrid v-if="!isPhone && layout.view.icons" :badges="badges" :catalog="byRef" :folders="layout.folders" :items="placedItems" :readings="visibleReadings" :blocked="blocked" :cols="columns()" :rows="rows" :selected="selected" :tabs="tabs" @configure="saveReadings" @defaults="$refs.readingDefaults?.open()" @gone="$refs.widgets?.apiWidgetGone($event)" @dragging="on => wm.setDragging(on)"
			@into="(folderRef, ref) => change(addToFolder(layout, folderRef, ref))" @menu="openItemMenu" @move="moveIcon"
			@open="openItem" @select="id => { selected = id; closeMenus() }" />

		<DesktopWindow v-for="win in wm.list" :key="win.id" :focused="wm.top() === win.id" :open-tab="openTab" :phone="isPhone" :win="titled(win)" :wm="wm">
			<FilesWindowBody v-if="win.kind === 'files'" :active="wm.top() === win.id && !win.min" @close="wm.close(win.id)" />
			<TaskManager v-else-if="win.kind === 'monitor'" :active="!win.min" :can-write="$store.getters.canWrite" :catalog="catalog" :stats="stats" :updating="updating" :usage="appUsage"
				@install="openToolById('appstore')" @manage="manage" @menu="(app, pos) => openAppMenu(app, pos, { where: 'taskmanager' })" @open="openApp" @open-tool="openToolById" />
			<div v-else-if="win.kind === 'folder' && layout.folders[win.ref]" class="dk-folder-body">
				<DesktopIcon v-for="app in folderApps(win.ref)" :key="app.ref" :app="app" :badge="badges[app.ref] || null" :size="52" :tab="Boolean(tabs[app.ref])"
					@keydown.enter.prevent="openApp(app)" @menu="pos => openAppMenu(app, pos, { where: 'folder', folderRef: win.ref })" @open="openApp(app)" />
				<p v-if="!folderApps(win.ref).length" class="dk-folder-empty">
					{{ $t('Drag apps onto this folder\'s icon to add them.') }}
				</p>
			</div>
		</DesktopWindow>

		<StartMenu v-if="startOpen && !isPhone" :catalog="catalog" :initial-query="startQuery" :panel="stats.available" :pinned="layout.start.pinned" :search-engine="$store.state.searchEngine || ''" :username="username"
			:look="look" :theme="layout.theme" :owner="$store.getters.canWrite" @theme="theme => change({ ...layout, theme })" @account="openAccount" @power="openPowerMenu" @action="startAction" @export-desktop="exportDesktop" @import-desktop="importDesktop" @look="setLook" @click.stop @settings="openSettings" @web="url => { startOpen = false; openTab(url) }"
			@close="startOpen = false" @leave="$emit('leave')" @menu="(app, pos) => openAppMenu(app, pos, { where: 'start' })" @open="app => { startOpen = false; openApp(app) }" />

		<Taskbar v-if="!isPhone" :catalog="byRef" :health-shown-elsewhere="stats.available && layout.panels.thisBox.show && width > 1100" :locale="dateLocale" :now="now" :pinned="pinnedApps" :start-open="startOpen" :health="boxHealth" :stats="stats" :wm="wm" @open-monitor="openMonitor"
			@menu="(app, pos) => openAppMenu(app, pos, { where: 'taskbar' })" @open="openApp" @search="openStart('')" @toggle-start="startOpen ? (startOpen = false) : openStart('')">
			<!-- the footer's headlines (CasaOS#180), when the owner turned them on: the bar's free side -->
			<template v-if="$store.getters.isAdmin" #lead>
				<FeedTicker inline />
			</template>
			<template #tray>
				<NoticeBell v-if="notices" :notices="notices" :owner="$store.getters.canWrite" @alert-settings="openAlertSettings" @open="openNotice" />
			</template>
		</Taskbar>

		<ContextMenu v-if="menu" :rows="menu.rows" :x="menu.x" :y="menu.y" @close="menu = null" @pick="pick" />
	</div>
</template>

<script>
// Desktop mode: the account's desktop, read and saved through ./layout, apps through ./apps,
// windows through ./windows. Loaded only by an account that uses Desktop mode.
import escape from 'lodash/escape'
import { defineAsyncComponent, markRaw } from 'vue'
import { forgetAIAccess } from '@/components/AIAccess/entry'
import { driveLabel, saveDriveName, saveHiddenDrives } from '@/components/dashboard/shownDevices'
import { forgetFleet } from '@/components/Fleet/entry'
import { forgetSecurity } from '@/components/Security/entry'
import { SYSTEM_APP } from '@/components/settings/backupScheduleGroups'
import { createPoller } from '@/components/Stats/poller'
import { colourOf } from '@/components/wallpaper/wallpaperUtils'
import { sayNotInDemo } from '@/demo.js'
import events from '@/events/events'
import { normalizeLinkAddress } from '@/mixins/app/linkAddress'
import { setDesk } from '@/mixins/app/themePreference'
import { pageAddress } from '@/router/pageTabs'
import { backupStatus, refresh as refreshBackupStatus } from '@/service/backupStatus'
import { ownMonitor } from '@/service/linkMonitors'
import { follow as followMonitors, monitorsStatus, refresh as refreshMonitors } from '@/service/monitorsStatus'
import { badgeFor, monitorOfLink } from './apps/badges'
import { cachedCatalog, loadCatalog } from './apps/catalog'
import { launch, opensInTab } from './apps/launch'
import { forgetRefusal } from './apps/refusals'
import { openTool } from './apps/tools'
import { BLOCK_SELECTORS, cellsUnder, onLastColumn, placeAt, placeStyle, RIGHT, shownPlace, WIDE } from './blocks'
import { exportLayout, importLayout } from './layout/file'
import { addToFolder, autoMove, fitToScreen, foldersOnScreen, gridRows, makeFolder, moveItem, packItems, pin, placed, placeItem, placeNew, removeFromFolder, removeItem, renameFolder, setOpenIn, sortItems, unpin } from './layout/ops'
import { configuredGroups, fitReadings, readPreferences } from './layout/readings'
import { emptyLayout, pruneLayout } from './layout/schema'
import { seedLayout } from './layout/seed'
import { createSaver, flushLayout, loadLayout, newerLayout, sameSave } from './layout/store'
import { signedInAs } from './signedIn'
import { createAppUsage } from './stats/apps'
import { health, storageFull } from './stats/health'
import { createNotices } from './stats/notices'
import { createStatsSource } from './stats/source'
import DeskClock from './ui/DeskClock.vue'
import DesktopGrid, { CELL_H, CELL_W } from './ui/DesktopGrid.vue'
import DesktopIcon from './ui/DesktopIcon.vue'
import { accentFrom, averageColour, deviceEnv, lightMode, readLook, saveLook } from './ui/look'
import { appMenu, appMoreMenu, appsMenu, blockMenu, deskMenu, folderMenu, phoneMenu, powerMenu, sortMenu, viewMenu, widgetMenu } from './ui/menus'
import NightScene from './ui/NightScene.vue'
import ReadingSettings from './ui/ReadingSettings.vue'
import Taskbar from './ui/Taskbar.vue'
import ThisBoxPanel from './ui/ThisBoxPanel.vue'
import DesktopWindow from './windows/DesktopWindow.vue'
import { createWindowManager } from './windows/manager'
import './desktop.scss'
// the dashboard's own wallpaper picker, loaded when it is first opened
const WallpaperModal = defineAsyncComponent(() => import('@/components/wallpaper/WallpaperModal.vue'))

const LONG_PRESS_MS = 600 // a little after a browser's own long press (about 500 ms), which wins when it has one
const MAX_IMPORT_BYTES = 1024 * 1024
const DAY_MS = 24 * 60 * 60 * 1000 // a lasting condition (a failing disk, a full box) rings once a day
const coupleKey = couple => `${couple.app}|${couple.destination}`
const TOP_BAR = 44 // the dashboard's top bar, kept above a phone's desktop only (desktop.scss)
const PHONE_WIDTH = 768

const READ_AGAIN = 30000 // ms between reads of a layout the box did not give
const ASK_BEGIN_WINDOW_MS = 5 * 60 * 1000 // how soon an update asked here begins (AppCard's)

export default {
	name: 'DesktopRoot',
	components: {
		DeskClock,
		DesktopGrid,
		ReadingSettings,
		DesktopIcon,
		DesktopWindow,
		NightScene,
		Taskbar,
		ThisBoxPanel,
		// opened on demand: not in the first load
		TaskManager: defineAsyncComponent(() => import('./taskmanager/TaskManager.vue')),
		ContextMenu: defineAsyncComponent(() => import('./ui/ContextMenu.vue')),
		PhoneHome: defineAsyncComponent(() => import('./ui/PhoneHome.vue')),
		NoticeBell: defineAsyncComponent(() => import('./ui/NoticeBell.vue')),
		DesktopWidgets: defineAsyncComponent(() => import('./ui/DesktopWidgets.vue')),
		FeedTicker: defineAsyncComponent(() => import('@/components/FeedTicker.vue')),
		CoreService: defineAsyncComponent(() => import('@/components/CoreService.vue')),
		StartMenu: defineAsyncComponent(() => import('./ui/StartMenu.vue')),
		FilesWindowBody: defineAsyncComponent(() => import('./ui/FilesWindowBody.vue')),
	},
	inject: { homeShowFiles: { default: null } },
	emits: ['leave'],
	data() {
		const width = typeof window !== 'undefined' ? window.innerWidth : 1440
		const height = typeof window !== 'undefined' ? window.innerHeight - (width < PHONE_WIDTH ? TOP_BAR : 0) : 900
		return {
			catalog: [],
			layout: emptyLayout(),
			loaded: false,
			catalogComplete: false, // the catalog shown is a whole reading of the account's apps
			catalogCached: false, // the catalog shown is the one kept from last time, until a whole reading
			boxRead: false, // the box gave the account's layout: changes are saved from now on
			newer: false, // the box keeps a layout of a newer desktop: never saved over
			emptyWaiting: false, // the box keeps no layout, and the whole app list is awaited to make one
			partialSeed: null, // a first desktop made from an incomplete list, as it was made
			signInApp: null, // the app to open at this sign-in, as the layout first read said: one chosen later waits for the next
			signInAppTaken: false,
			selected: null,
			startOpen: false,
			startQuery: '', // a letter typed on the desktop, to search with
			look: readLook(), // this device's text size, contrast and light mode (ui/look.js)
			accent: null, // the accent taken from the account's own wallpaper, when it shows
			menu: null,
			now: new Date(),
			rows: gridRows(height),
			width,
			wm: markRaw(createWindowManager({ width, height, onSettle: win => this.rememberWindow(win) })),
			stats: createStatsSource({ vm: this }),
			gpuApps: [], // titles of the apps given the graphics card (owners only)
			appUsage: createAppUsage(this), // what each app uses, and Restart (owners only)
			updating: new Set(), // names of the apps the box is updating (owners: the socket says)
			notices: null, // what the desktop saw happen (stats/notices.js), per account
			appReadings: new Map(),
			widgetCount: 0, // the owner's API widgets drawn on the desktop: a change is measured again (blockRects)
			blockRects: {}, // each block's box on the desktop as last measured: { x, y, w, h } from its top left
			blockDrag: null, // the block being moved, as DesktopGrid's drag
		}
	},
	// the box's figures, about every 5 s, for an account that follows the socket (an owner)
	sockets: {
		'casaos:system:utilization': function (res) {
			this.stats.onSocket(res)
		},
		'app:update-begin': function (res) {
			const name = res?.Properties?.['app:name']
			if (name)
				this.updating = new Set([...this.updating, name])
			// the begin of an update asked here, soon after; a later or a second one was started elsewhere
			const ask = this.updateAsks.get(name)
			if (ask && !ask.begun && Date.now() - ask.at < ASK_BEGIN_WINDOW_MS)
				ask.begun = true
			else
				this.updateAsks.delete(name)
		},
		// the box ends every update so, done or not: only app:updated says it was (AppCard); a failure
		// and a block come on their own events, a block maybe after this one
		'app:update-end': function (res) {
			const name = res?.Properties?.['app:name']
			this.updateDone(name)
			if (res?.Properties?.['app:updated'] === 'true') {
				this.updateAsks.delete(name)
				this.notice('app-updated', name, '{app} was updated', 'ok')
			}
		},
		'app:update-error': function (res) {
			const name = res?.Properties?.['app:name']
			this.updateAsks.delete(name)
			this.updateDone(name)
			this.notice('app-update-failed', name, 'The update of {app} failed', 'bad')
		},
		'app:update-blocked': function (res) {
			const name = res?.Properties?.['app:name']
			const ask = this.updateAsks.get(name)
			this.updateAsks.delete(name)
			this.updateDone(name)
			this.notice('app-update-blocked', name, 'The update of {app} was blocked', 'bad')
			// the update asked here: its window, with the owner's choice to go on
			const app = this.byRef[name]
			if (app && ask && (ask.begun || Date.now() - ask.at < ASK_BEGIN_WINDOW_MS))
				this.manageWith(m => m.openUpdateBlocked(this, app, res.Properties, ask.withoutCopy))
		},
		'app:restart-end': function (res) {
			const name = res?.Properties?.['app:name']
			this.appUsage.onRestartEnd(name)
			this.notice('app-restarted', name, '{app} restarted', 'ok')
		},
		'app:restart-error': function (res) {
			const name = res?.Properties?.['app:name']
			this.appUsage.onRestartError(name, res?.Properties?.message)
			this.notice('app-restart-failed', name, '{app} could not restart', 'bad')
		},
		'resource:alert-firing': function (res) {
			const what = res?.Properties?.message || res?.Properties?.name || ''
			if (this.notices)
				this.notices.add({ kind: 'resource-alert', subject: what, words: 'Alert: {what}', params: { what }, level: 'bad' })
		},
	},
	computed: {
		// a phone: the home screen in place of the desktop, every window filling the screen
		isPhone() {
			return this.width < PHONE_WIDTH
		},
		// wide enough for the blocks to be moved and to keep icons off their cells (blocks.js)
		wide() {
			return !this.isPhone && this.width >= WIDE
		},
		// the cells the clock, the cards and the This box panel cover: no icon is drawn nor dropped there
		blocked() {
			return this.wide ? new Set(Object.values(this.blockRects).flatMap(cellsUnder)) : new Set()
		},
		// what the windows and the pages in frames wear; null until the layout is read
		skin() {
			return this.loaded ? [this.layout.theme, this.look.highContrast] : null
		},
		// whether the drawn scene covers the dashboard's wallpaper; null until the layout is read
		onScene() {
			return this.loaded ? this.layout.wallpaper === 'scene' : null
		},
		username() {
			return this.$store.state.user?.username || ''
		},
		byRef() {
			return Object.fromEntries(this.catalog.map(app => [app.ref, app]))
		},
		pinnedApps() {
			return this.layout.taskbar.pinned.map(ref => this.byRef[ref]).filter(Boolean)
		},
		appCount() {
			return this.catalog.filter(app => app.kind === 'app').length
		},
		// the dashboard's app launching setting (Settings → App launching), as the Classic grid reads it
		launchPreference() {
			return { inIframe: this.$store.state.appLaunchInIframe !== false, installedInNewTab: this.$store.state.appLaunchInstalledNewTab === true, exceptions: this.$store.state.appLaunchExceptions || [] }
		},
		// the apps whose icon says "opens in a new tab"
		tabs() {
			const preference = this.launchPreference
			const tabs = {}
			for (const app of this.catalog) {
				if (opensInTab(app, this.layout, preference))
					tabs[app.ref] = true
			}
			return tabs
		},
		// the box's scheduled backups whose last run failed
		failedBackups() {
			return this.$store.getters.canReadModule('backups') ? backupStatus.states.filter(couple => couple.state === 'failed') : []
		},
		// the marks on each app's icon: its state and its backups (apps/badges.js)
		badges() {
			const context = { canWrite: this.$store.getters.canWrite, updating: this.updating, restarting: this.appUsage.restarting, recreating: this.appUsage.recreating, t: this.$t }
			if (this.$store.getters.canReadModule('backups') && backupStatus.ok) {
				context.backups = backupStatus.states
				context.stoppedFor = backupStatus.stoppedFor
			}
			// the addresses the box watches are the owner's
			if (this.$store.getters.isAdmin && monitorsStatus.ok)
				context.monitors = monitorsStatus.list
			const badges = {}
			for (const app of this.catalog) {
				const badge = badgeFor(app, context)
				if (badge)
					badges[app.ref] = badge
			}
			return badges
		},
		// a link to say the state of, for the owner: the watched addresses are read
		followsLinks() {
			return this.$store.getters.isAdmin === true && this.catalog.some(app => app.kind === 'link')
		},
		isLight() {
			return lightMode(this.look, deviceEnv())
		},
		// Dates in the language the dashboard speaks. The browser's own way of writing them is kept
		// when it is that same language (en-GB under an English dashboard keeps its day before the month).
		dateLocale() {
			const browser = (typeof navigator !== 'undefined' && navigator.language) || 'en-GB'
			const app = String(this.$i18n?.locale || '').replace('_', '-')
			try {
				if (!app || !Intl.DateTimeFormat.supportedLocalesOf([app]).length)
					return browser
			} catch {
				return browser
			}
			return browser.split('-')[0].toLowerCase() === app.split('-')[0].toLowerCase() ? browser : app
		},
		accentStyle() {
			// the accent read from a wallpaper is made to read on dark glass: Daylight keeps its own
			return this.accent && this.layout.theme !== 'daylight' ? { '--dk-accent': this.accent, '--dk-accent-soft': `${this.accent}29` } : null
		},
		// icons a smaller screen would hide are shown on it: for display only, the account's layout keeps
		// where the person put them
		visibleReadings() {
			return this.$store.getters.isAdmin && this.$store.state.roleConfirmed !== false ? configuredGroups(this.appReadings, this.layout.readingTiles) : new Map()
		},
		placedItems() {
			return fitReadings(this.shownItems, this.visibleReadings, this.columns(), this.rows, this.blocked, this.layout.view.autoArrange)
		},
		readingTargets() {
			if (!this.isPhone && !this.layout.view.icons)
				return new Set()
			return new Set(this.shownItems
				.filter(item => item.kind === 'app' && this.byRef[item.ref]?.raw?.app_type === 'v2app')
				.map(item => item.ref))
		},
		shownItems() {
			if (this.isPhone)
				return this.layout.desktop.items
			// Auto arrange: packed down the columns, so a smaller window reflows them as Windows does
			const shown = this.layout.view.autoArrange
				? packItems(this.layout.desktop.items, this.rows, this.blocked)
				: fitToScreen(this.layout, this.rows, this.columns(), this.blocked).desktop.items
			// a folder left past the edge of a full screen could not be reached: it is drawn on it
			return foldersOnScreen(shown, this.rows, this.columns(), this.blocked)
		},
		// the box's health in words: its figures and its disks
		boxHealth() {
			if (!this.stats.available)
				return null
			return health({ sample: this.stats.sample, disks: this.stats.disks, stale: this.stats.stale, names: this.$store.state.driveNames })
		},
		// the three apps using the most memory, by their titles
		topApps() {
			return this.appUsage.items.slice(0, 3).map(item => ({ ...item, title: this.byRef[item.name]?.title || item.name }))
		},
		storageFull() {
			return storageFull(this.stats.sample)
		},
		running() {
			return this.catalog.filter(app => app.kind === 'app' && app.status === 'running').length
		},
	},
	watch: {
		// read once a minute while the page is seen, as the cards do
		followsLinks(on) {
			this.unfollowMonitors?.()
			this.unfollowMonitors = on ? followMonitors() : null
		},
		// over the account's own wallpaper the accent follows its colour; over the night scene it is amber
		'layout.wallpaper': { handler: 'readAccent' },
		// the dashboard's windows and the pages in frames wear the desktop's look (CasaOS#342)
		skin(skin) {
			if (skin && signedInAs(this.username))
				setDesk(...skin)
		},
		onScene(on) {
			// not from a tab left open after its account signed out: nothing would forget it again
			if (on !== null && signedInAs(this.username))
				this.$store.commit('SET_DESKTOP_SCENE', on)
		},
		menu(value) {
			// counts the menus opened and closed, so that a submenu read late does not replace a newer one
			this.menuTurn = (this.menuTurn || 0) + 1
			this.focusOpened(Boolean(value))
		},
		startOpen(value) {
			this.focusOpened(value)
		},
		'$store.state.wallpaperObject.path': { handler: 'readAccent' },
		// a backup that starts failing rings the bell
		failedBackups(couples, before) {
			const was = new Set((before || []).map(coupleKey))
			this.noticeFailedBackups(couples.filter(couple => !was.has(coupleKey(couple))))
		},
		// a disk failing its health check, and a box almost full, ring the bell once each
		'stats.disks': function (disks, before) {
			// once, when a disk starts failing: not at each reading of it
			const was = Object.fromEntries((before || []).map(disk => [disk.name, disk.status]))
			for (const disk of disks || []) {
				if (disk.status === 'failed' && was[disk.name] !== 'failed' && this.notices)
					this.notices.add({ kind: 'disk-failing', subject: disk.name, words: 'A disk needs replacing: {disk}', params: { disk: driveLabel(disk, this.$store.state.driveNames) }, level: 'bad' }, { quietFor: DAY_MS })
			}
		},
		// read from the figures themselves: a failing disk speaks first in the summary
		storageFull(full) {
			if (full && this.notices)
				this.notices.add({ kind: 'storage-full', subject: 'box', words: 'Storage almost full', params: {}, level: 'warn' }, { quietFor: DAY_MS })
		},
	},
	created() {
		// the updates asked from here, by app: { at, begun, withoutCopy } (apps/manage.js updateApp)
		this.updateAsks = new Map()
	},
	async mounted() {
		this.saver = createSaver(this.$api, this.username, {
			onRefused: () => this.$buefy.toast.open({ message: this.$t('The box did not keep your last change to the desktop.'), type: 'is-warning' }),
			onConflict: this.adoptNewer,
		})
		this.notices = createNotices(this.username)
		// whose history the bell writes: the store's user can change under a desktop still open
		this.noticesOf = this.username
		window.addEventListener('resize', this.onResize)
		// the desktop's own box can change without the window: the public demo's banner wraps or unwraps
		this.rootObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => this.onResize()) : null
		this.rootObserver?.observe(this.$refs.root)
		// a block that grows or shrinks (a card read, a part of the panel shown) covers other cells
		this.blockObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => this.measureBlocks()) : null
		this.$nextTick(this.measureBlocks)
		document.addEventListener('keydown', this.onKeys)
		document.addEventListener('visibilitychange', this.onVisibility)
		window.addEventListener('blur', this.onBlur)
		window.addEventListener('pagehide', this.onLeave)
		for (const [name, handler] of this.pressListeners())
			document.addEventListener(name, handler, { capture: true, passive: false })
		this.$EventBus.$on(events.RELOAD_APP_LIST, this.reloadCatalog)
		// a module installed or removed, a box that became a master: its tool comes or goes
		this.$EventBus.$on(events.MODULES_CHANGED, this.findToolsAgain)
		this.$EventBus.$on(events.FLEET_CHANGED, this.findToolsAgain)
		this.$EventBus.$on(events.MONITORS_CHANGED, this.rereadMonitors)
		this.readBackups()
		this.noticeOsUpdate()
		this.onResize()
		this.stats.start()
		// app states every 10 s while the page is shown, as the Classic dashboard reads them
		this.appsPoller = createPoller({ run: this.reloadCatalog, intervalMs: 10000 })
		this.appUsage.start(30000)
		this.readGpuApps()
		this.startClocks()

		// the apps the desktop knew last time, drawn until the box answers
		// the first reading counts in the same order as the later ones (reloadCatalog)
		const asked = (this.catalogAsked = (this.catalogAsked || 0) + 1)
		const quick = cachedCatalog(this, this.username)
		if (quick.length) {
			this.catalog = quick
			this.catalogCached = true
		}
		let painted = null
		const [{ apps, complete: read, present, met, keep }, { layout, source }] = await Promise.all([
			loadCatalog(this, this.username),
			loadLayout(this.$api, this.username, { onCached: (cached) => {
				if (!this.loaded)
					this.layout = painted = cached
			} }),
		])
		// closed (back to Classic) before the box answered: nothing more to start
		if (this.$.isUnmounted)
			return
		// a later reading already answered: its list stands, this older one is not used
		if (asked === this.catalogAsked) {
			// a reading that missed part of the list leaves the apps known last time on screen
			if (read || !this.catalogCached) {
				this.catalog = apps
				this.catalogCached = false
				this.catalogPresent = present
				this.catalogMet = met
			}
			keep?.()
			this.catalogComplete = read
		}
		const complete = this.catalogComplete
		// the box holds the very copy painted first: what was changed on it while the app list was
		// read is a change of the box's layout, and stands
		const onBoxCopy = source === 'server' && sameSave(painted, layout)
		let next = onBoxCopy ? this.layout : layout
		const fresh = !layout.seeded && !layout.desktop.items.length && !Object.keys(layout.folders).length
		if (fresh && (source === 'server-empty' || source === 'empty')) {
			next = seedLayout(this.catalog, this.rows, { folderName: this.$t('Admin tools') })
			// made again from the whole list later, if the person has not changed it meanwhile
			if (!complete)
				this.partialSeed = JSON.stringify(next)
		}
		// an incomplete list (a read failed, the rights not yet confirmed) drops nothing: what it lacks
		// is only not drawn. A first list holding no app at all is more likely the app service still
		// starting than every app gone: it drops nothing either, and the next one confirms it
		// (reloadCatalog believes an empty list the second time in a row)
		const noApps = !this.catalog.some(app => app.kind === 'app' || app.kind === 'link')
		if (complete && noApps)
			this.emptyOnce = true
		else if (complete)
			next = this.pruned(next)
		this.layout = next
		this.loaded = true
		// a failure the box had already told of (Classic read it): the watcher saw no change
		this.noticeFailedBackups(this.failedBackups)
		// the sign-in's app, from the account's own layout (its cached copy too), not from the stand-in
		// drawn while the box cannot be read: that one waits for readAgain
		if (source !== 'empty')
			// the box's choice, not one made on the first paint: that one is for the next sign-in
			this.takeSignInApp(onBoxCopy ? layout : next)
		this.openStartApp()
		this.appsTimer = setTimeout(() => this.appsPoller.start(), 10000)
		// the box could not be read: asked again until it answers
		if (source === 'cache' || source === 'empty')
			this.readTimer = setTimeout(this.readAgain, READ_AGAIN)
		if (source === 'newer') {
			this.newer = true
			this.tellNewer()
		}
		// the box was read: what is shown may be saved over the account's layout from now on, but not
		// a change made on the cached copy, nor a first desktop made from an incomplete list (that one
		// waits for the whole list)
		if (source === 'server' || source === 'server-empty') {
			// what was held is not sent as it was: on the box's copy, the tidied layout is saved below
			if (this.saver.discardHeld() && !onBoxCopy)
				this.tellNotKept()
			this.markRead()
			// a first desktop made from an incomplete list is saved once the whole list is read;
			// the person's own changes are saved from now on
			if (source === 'server-empty' && !complete) {
				this.emptyWaiting = true
				return
			}
			if (JSON.stringify(next) !== JSON.stringify(layout))
				this.saver.save(next, { auto: true })
		}
	},
	updated() {
		this.measureBlocks()
	},
	beforeUnmount() {
		clearInterval(this.clock)
		this.notices?.stop()
		this.stats.stop()
		this.appsPoller?.stop()
		clearTimeout(this.appsTimer)
		clearTimeout(this.readTimer)
		this.appUsage.stop()
		clearInterval(this.gpuTimer)
		window.removeEventListener('resize', this.onResize)
		this.rootObserver?.disconnect()
		this.blockObserver?.disconnect()
		this.stopBlockListening()
		document.removeEventListener('keydown', this.onKeys)
		document.removeEventListener('visibilitychange', this.onVisibility)
		window.removeEventListener('blur', this.onBlur)
		window.removeEventListener('pagehide', this.onLeave)
		for (const [name, handler] of this.pressListeners())
			document.removeEventListener(name, handler, { capture: true })
		clearTimeout(this.press?.timer)
		this.$EventBus.$off(events.RELOAD_APP_LIST, this.reloadCatalog)
		this.$EventBus.$off(events.MODULES_CHANGED, this.findToolsAgain)
		this.$EventBus.$off(events.FLEET_CHANGED, this.findToolsAgain)
		this.$EventBus.$off(events.MONITORS_CHANGED, this.rereadMonitors)
		this.unfollowMonitors?.()
	},
	methods: {
		saveDriveName,
		saveHiddenDrives,
		rereadMonitors() {
			return this.followsLinks && refreshMonitors({ force: true })
		},
		// who watches a link's address, for its menu; not before the list was read: it would be watched twice
		watchOf(app) {
			if (app.kind !== 'link' || !this.followsLinks || !monitorsStatus.ok || !normalizeLinkAddress(app.raw.hostname ?? app.raw.host, window.location))
				return null
			return ownMonitor(monitorsStatus.list, app.raw) ? 'own' : monitorOfLink(app, monitorsStatus.list) ? 'settings' : 'none'
		},
		addToFolder,
		moveItem,
		pruned(layout) {
			const refs = new Set(this.catalog.map(app => app.ref))
			this.wm.keepOnly(new Set([...refs, ...Object.keys(layout.folders)]))
			// only what is gone from the box loses its places: not what is hidden or out of reach now
			const kept = pruneLayout(layout, new Set([...refs, ...(this.catalogPresent || [])]))
			// what came since the desktop last read its apps gets an icon (CasaOS#384)
			return placeNew(kept, this.catalog, this.catalogMet, this.rows)
		},
		tellLoading() {
			this.$buefy.toast.open({ message: this.$t('Your desktop is still loading. Try again in a moment.'), type: 'is-warning' })
		},
		// a layout saved by a newer desktop: shown empty, never saved over
		tellNewer() {
			this.$buefy.toast.open({ message: this.$t('Your desktop was saved by a newer Desktop mode: changes made here are not kept.'), type: 'is-warning', duration: 8000 })
		},
		markRead() {
			this.boxRead = true
			this.saver.markRead()
		},
		// The desktop was saved from another tab or device since this one read it: that one is shown,
		// and the change that found it out is not kept (told: the person just made it). A layout of a
		// newer Desktop mode is not ours to read.
		adoptNewer(layout, { quiet = false } = {}) {
			if (this.$.isUnmounted)
				return
			if (!layout) {
				this.newer = true
				this.tellNewer()
				return
			}
			this.layout = this.catalogComplete ? this.pruned(layout) : layout
			if (!quiet)
				this.$buefy.toast.open({ message: this.$t('Your desktop was changed on another device: that one is shown, and your last change here was not kept.'), type: 'is-warning', duration: 8000 })
		},
		// a tab shown again looks whether the desktop was changed elsewhere meanwhile
		async lookForNewer() {
			if (!this.boxRead || this.newer)
				return
			const layout = await newerLayout(this.$api, this.username)
			if (layout)
				this.adoptNewer(layout, { quiet: true })
		},
		// A finger held still is a right-click: Safari on an iPad or iPhone sends no contextmenu for a
		// long press, so every menu of the desktop (an icon, the taskbar, Start, the desktop itself)
		// would be out of reach by touch. The press is turned into the contextmenu event those menus
		// already listen to. The phone's home screen icons keep their own long press (PhoneHome).
		pressListeners() {
			return [['pointerdown', this.pressStart], ['pointermove', this.pressMove], ['pointerup', this.pressEnd], ['pointercancel', this.pressEnd], ['contextmenu', this.pressNative], ['touchend', this.pressTouchEnd], ['click', this.pressClick]]
		},
		pressStart(event) {
			clearTimeout(this.press?.timer)
			this.press = null
			const target = event.target
			if (event.pointerType !== 'touch' || !event.isPrimary || !this.$refs.root?.contains(target))
				return
			if (target.closest?.('.dk-phone-grid, .dk-phone-sheet-grid, .dk-menu, .dk-win-body, input, select, textarea'))
				return
			const press = { x: event.clientX, y: event.clientY, target, fired: false }
			press.timer = setTimeout(() => {
				press.fired = true
				target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: press.x, clientY: press.y, button: 2 }))
			}, LONG_PRESS_MS)
			this.press = press
		},
		pressMove(event) {
			if (this.press && !this.press.fired && Math.hypot(event.clientX - this.press.x, event.clientY - this.press.y) > 8) {
				clearTimeout(this.press.timer)
				this.press = null
			}
		},
		pressEnd() {
			if (this.press && !this.press.fired) {
				clearTimeout(this.press.timer)
				this.press = null
			}
		},
		// a browser that sends its own contextmenu for a long press (Android) needs none of ours
		pressNative(event) {
			if (event.isTrusted && this.press && !this.press.fired) {
				clearTimeout(this.press.timer)
				this.press = null
			}
		},
		// the finger lifting after a long press is not a tap: no click, and none of the mouse events
		// a browser makes up after a touch (they would close the menu just opened)
		pressTouchEnd(event) {
			if (this.press?.fired) {
				if (event.cancelable)
					event.preventDefault()
				this.press.until = Date.now() + 700
			}
		},
		pressClick(event) {
			if (this.press?.fired && Date.now() < (this.press.until || 0) && !event.target?.closest?.('.dk-menu')) {
				event.preventDefault()
				event.stopPropagation()
				this.press = null
			}
		},
		// the page is closed or reloaded: a change still waiting to be saved is sent now
		onLeave() {
			if (this.boxRead && !this.newer)
				flushLayout(this.username)
		},
		// the box did not answer the first read: the account's layout replaces what is shown when it
		// does (not read while the page is hidden)
		async readAgain() {
			if (document.hidden) {
				this.readTimer = setTimeout(this.readAgain, READ_AGAIN)
				return
			}
			const { layout, source } = await loadLayout(this.$api, this.username)
			if (this.$.isUnmounted)
				return
			if (source === 'cache' || source === 'empty') {
				this.readTimer = setTimeout(this.readAgain, READ_AGAIN)
				return
			}
			if (source === 'newer') {
				this.newer = true
				this.layout = layout
				this.takeSignInApp(layout)
				this.tellNewer()
				return
			}
			if (source === 'server') {
				if (this.saver.discardHeld())
					this.tellNotKept()
				this.layout = this.catalogComplete ? this.pruned(layout) : layout
				this.partialSeed = null
				this.markRead()
				this.takeSignInApp(layout)
				this.openStartApp()
				return
			}
			// the box keeps nothing yet: the desktop shown meanwhile becomes the account's (the whole
			// app list awaited for a first desktop made without it)
			this.saver.discardHeld()
			this.markRead()
			this.emptyWaiting = true
			if (this.catalogComplete)
				this.keepFirstDesktop()
			else if (!this.partialSeed)
				this.saver.save(this.layout)
		},
		// the box keeps no layout and the whole app list is read: what is shown becomes the account's
		// (a first desktop made from an incomplete list, untouched, is made again from the whole one)
		keepFirstDesktop() {
			this.emptyWaiting = false
			// the apps it has counted meanwhile (placeNew) are no change of the person's
			if (this.partialSeed && this.partialSeed === JSON.stringify({ ...this.layout, known: null }))
				this.layout = this.pruned(seedLayout(this.catalog, this.rows, { folderName: this.$t('Admin tools') }))
			else
				this.layout = this.pruned(this.layout)
			this.partialSeed = null
			this.saver.save(this.layout)
		},
		tellNotKept() {
			this.$buefy.toast.open({ message: this.$t('Your desktop was read from the box: changes made while it was out of reach were not kept.'), type: 'is-warning', duration: 8000 })
		},
		// the window of a folder or of a link is named as it is now (renamed while open)
		titled(win) {
			const name = win.kind === 'folder' ? this.layout.folders[win.ref]?.name : win.kind === 'app' ? this.byRef[win.ref]?.title : null
			if (name && name !== win.title)
				win.title = name
			return win
		},
		findToolsAgain() {
			forgetSecurity()
			forgetAIAccess()
			forgetFleet()
			this.reloadCatalog()
		},
		// the service reads at most once a minute, whoever asks
		readBackups() {
			if (this.$store.getters.canReadModule('backups'))
				refreshBackupStatus()
		},
		// a new ReCasaOS: the Classic top bar's red dot is not seen under the desktop
		async noticeOsUpdate() {
			if (!this.$store.getters.canWrite || !this.$api.sys)
				return
			try {
				const data = (await this.$api.sys.getVersion())?.data?.data
				const version = data?.version?.version
				// closed, or signed out, while it was asked: nothing is kept for that account
				if (this.$.isUnmounted || !signedInAs(this.noticesOf))
					return
				if (data?.need_update && version)
					this.notices?.add({ kind: 'os-update', subject: String(version), words: 'ReCasaOS {version} is available', params: { version }, level: 'ok' }, { quietFor: DAY_MS })
			} catch {
				// no answer: said at the next sign-in
			}
		},
		noticeFailedBackups(couples) {
			// not from a tab left open after its account signed out, as onScene
			if (!signedInAs(this.noticesOf))
				return
			for (const couple of couples) {
				const app = couple.app === SYSTEM_APP ? this.$t('This box') : this.byRef[couple.app]?.title || couple.app
				this.notices?.add({ kind: 'backup-failed', subject: coupleKey(couple), words: 'The backup of {app} to {destination} failed', params: { app, destination: couple.destination }, level: 'bad' }, { quietFor: DAY_MS })
			}
		},
		// TopBar opens both windows, as from its Settings menu
		openNotice(kind) {
			this.$EventBus.$emit(kind === 'os-update' ? 'casaUI:openUpdate' : 'casaUI:openBackups')
		},
		async reloadCatalog() {
			this.readBackups()
			const before = Object.fromEntries(this.catalog.map(app => [app.ref, app.status]))
			// several readings may be under way (the poller, an update that ended): only the one asked
			// last counts, whichever answers last
			const asked = (this.catalogAsked = (this.catalogAsked || 0) + 1)
			let { apps, complete, present, met, keep } = await loadCatalog(this, this.username)
			if (this.$.isUnmounted || asked !== this.catalogAsked)
				return
			// the reading used is the one kept for the next first paint: not an older one answering last
			keep?.()
			// A list that suddenly holds no app at all, where there were some, is more likely the box
			// restarting its app service than every app uninstalled at once: it is believed the second
			// time in a row, and until then drops nothing from the desktop.
			const hadApps = this.catalog.some(app => app.kind === 'app' || app.kind === 'link')
			const hasApps = apps.some(app => app.kind === 'app' || app.kind === 'link')
			if (complete && hadApps && !hasApps && !this.emptyOnce) {
				this.emptyOnce = true
				complete = false
			} else {
				this.emptyOnce = false
			}
			// a reading that missed part of the list never replaces a whole one, nor the one known last time
			if (!complete && (this.catalogComplete || this.catalogCached))
				return
			this.catalog = apps
			this.catalogCached = false
			this.catalogComplete = complete
			this.catalogPresent = complete ? present : null
			this.catalogMet = complete ? met : null
			// a start app missing from an earlier list opens once it is there (still once per sign-in)
			if (this.loaded)
				this.openStartApp()
			// an app that stopped or started between two readings rings the bell
			for (const app of apps) {
				if (app.kind !== 'app' || !before[app.ref] || before[app.ref] === app.status)
					continue
				if (app.status === 'stopped')
					this.notice('app-stopped', app.ref, '{app} stopped', 'warn')
				else if (app.status === 'running')
					this.notice('app-started', app.ref, '{app} started', 'ok')
			}
			if (!complete)
				return
			if (this.emptyWaiting) {
				this.keepFirstDesktop()
				return
			}
			const next = this.pruned(this.layout)
			if (JSON.stringify(next) === JSON.stringify(this.layout))
				return
			// before the box has answered, tidying is only shown: the box's layout replaces it
			if (this.boxRead)
				this.change(next, { auto: true })
			else
				this.layout = next
		},
		saveReadings(ref, settings, clear = false) {
			if (!this.$store.getters.isAdmin)
				return
			const current = this.layout.readingTiles || {}
			const apps = Object.fromEntries(Object.entries(current.apps || {}).map(([key, value]) => [key, { ...value }]))
			if (ref) {
				apps[ref] = settings
			} else if (clear) {
				for (const app of Object.values(apps)) {
					delete app.mode
					delete app.size
				}
			}
			const readingTiles = readPreferences({ defaults: ref ? current.defaults : settings, apps }, key => key && !(key in Object.prototype))
			this.change({ ...this.layout, readingTiles })
		},
		// auto: a tidying the desktop made itself, not told as lost when another device saved meanwhile
		change(next, { auto = false } = {}) {
			// with Auto arrange on, what is saved is what is shown: no gaps, in order
			if (next.view?.autoArrange && !this.isPhone)
				next = { ...next, desktop: { ...next.desktop, items: packItems(next.desktop.items, this.rows, this.blocked) } }
			this.layout = next
			this.saver.save(next, { auto })
		},
		onResize() {
			const box = this.$refs.root?.getBoundingClientRect()
			const width = box?.width || window.innerWidth
			const height = box?.height || window.innerHeight - (width < PHONE_WIDTH ? TOP_BAR : 0)
			this.rows = gridRows(height)
			this.width = width
			this.wm.viewport(width, height)
		},
		// the desktop's columns, the whole width: the blocks keep their own cells free of icons (blocked)
		columns() {
			return Math.max(1, Math.floor((this.width - 24) / CELL_W))
		},
		// A block where the person put it, brought in when this window would cut it (blocks.js), and
		// moved along while it is dragged. Not moved, or on a narrow window: where its CSS puts it.
		blockStyle(block) {
			if (!this.wide)
				return null
			const style = {}
			const place = this.layout.places[block]
			if (place) {
				const size = this.blockSize(block)
				const shown = shownPlace(place, size, this.columns(), this.rows)
				Object.assign(style, placeStyle(shown, onLastColumn(shown, size, this.columns())))
				// a column that scrolls ends above the taskbar, as from its own place (ThisBoxPanel, DesktopWidgets)
				if (block !== 'clock')
					style.maxHeight = `max(${CELL_H}px, calc(100% - ${style.top} - ${block === 'thisBox' ? 68 : 80}px))`
			}
			const drag = this.blockDrag
			if (drag?.block === block && drag.moved) {
				style.transform = `translate(${drag.dx}px, ${drag.dy}px)`
				style.zIndex = 6
			}
			return style
		},
		// a column that scrolls needs one row to be seen: it ends above the taskbar wherever it is
		blockSize(block) {
			const rect = this.blockRects[block]
			return { w: rect?.w || 0, h: block === 'clock' ? rect?.h || 0 : Math.min(rect?.h || 0, CELL_H) }
		},
		measureBlocks() {
			const root = this.$refs.root
			// a dragged block is measured where it is dropped
			if (!root || !this.wide || this.blockDrag?.moved)
				return
			const origin = root.getBoundingClientRect()
			const rects = {}
			for (const [block, selector] of Object.entries(BLOCK_SELECTORS)) {
				const el = root.querySelector(selector)
				const box = el?.getBoundingClientRect()
				if (box?.width && box.height) {
					this.blockObserver?.observe(el)
					rects[block] = { x: Math.round(box.left - origin.left), y: Math.round(box.top - origin.top), w: Math.round(box.width), h: Math.round(box.height) }
				}
			}
			if (JSON.stringify(rects) !== JSON.stringify(this.blockRects))
				this.blockRects = rects
		},
		// A block is moved as an icon is (DesktopGrid): pressed anywhere but on a control, it follows the
		// pointer past 5 px and is put on the nearest cell.
		blockDown(block, event) {
			const el = event.target?.closest?.(BLOCK_SELECTORS[block])
			if (!this.wide || event.button !== 0 || this.blockDrag || !el)
				return
			if (event.target.closest('button, a, input, select, textarea, summary, label, [role="button"], [contenteditable], .dropdown'))
				return
			// the block's own scroll bar scrolls it
			if (event.target === el && el.offsetWidth > el.clientWidth && event.offsetX >= el.clientWidth)
				return
			this.blockDrag = { block, el, x: event.clientX, y: event.clientY, dx: 0, dy: 0, moved: false, pointerId: event.pointerId }
			window.addEventListener('pointermove', this.blockMove)
			window.addEventListener('pointerup', this.blockUp)
			window.addEventListener('pointercancel', this.blockCancel)
		},
		otherBlockPointer(event) {
			return event?.pointerId !== undefined && event.pointerId !== this.blockDrag?.pointerId
		},
		blockMove(event) {
			if (!this.blockDrag || this.otherBlockPointer(event))
				return
			const dx = event.clientX - this.blockDrag.x
			const dy = event.clientY - this.blockDrag.y
			if (!this.blockDrag.moved && Math.hypot(dx, dy) < 5)
				return
			if (!this.blockDrag.moved) {
				try {
					this.blockDrag.el.setPointerCapture?.(this.blockDrag.pointerId)
				} catch {
					// the pointer already went: the drag ends with pointerup
				}
				this.wm.setDragging(true)
			}
			this.blockDrag = { ...this.blockDrag, dx, dy, moved: true }
		},
		blockUp(event) {
			if (this.otherBlockPointer(event))
				return
			const drag = this.blockDrag
			this.stopBlockListening()
			if (!drag?.moved) {
				this.blockDrag = null
				return
			}
			// the click the release makes is not a click on what the block holds
			const swallow = e => e.stopPropagation()
			window.addEventListener('click', swallow, { capture: true, once: true })
			setTimeout(() => window.removeEventListener('click', swallow, { capture: true }))
			const origin = this.$refs.root.getBoundingClientRect()
			const box = drag.el.getBoundingClientRect()
			this.blockDrag = null
			this.wm.setDragging(false)
			const dropped = placeAt(box.left - origin.left, box.top - origin.top)
			// its right edge within half a cell of the right margin: the last column (shownPlace brings it in)
			if (box.right - origin.left >= origin.width - RIGHT - CELL_W / 2)
				dropped.col = this.columns()
			const place = shownPlace(dropped, this.blockSize(drag.block), this.columns(), this.rows)
			this.change({ ...this.layout, places: { ...this.layout.places, [drag.block]: place } })
		},
		// the browser took the pointer (a scroll): the block goes back, nothing moves
		blockCancel(event) {
			if (this.otherBlockPointer(event))
				return
			const moved = this.blockDrag?.moved
			this.stopBlockListening()
			this.blockDrag = null
			if (moved)
				this.wm.setDragging(false)
		},
		stopBlockListening() {
			window.removeEventListener('pointermove', this.blockMove)
			window.removeEventListener('pointerup', this.blockUp)
			window.removeEventListener('pointercancel', this.blockCancel)
		},
		// a moved block's menu (right-click, Shift+F10 or the menu key): Put back in its place
		openBlockMenu(block, event) {
			if (!this.wide || !this.layout.places[block]) {
				// as before: the clock is the desktop's, the panel keeps the browser's own menu
				if (block === 'clock' && event.type === 'contextmenu') {
					event.preventDefault()
					this.openDeskMenu(event)
				}
				return
			}
			event.preventDefault()
			event.stopPropagation()
			const box = event.type === 'contextmenu' ? null : event.currentTarget.getBoundingClientRect()
			this.startOpen = false
			this.menu = { rows: blockMenu(), x: box ? box.left + 20 : event.clientX, y: box ? box.top + 20 : event.clientY, target: { block } }
		},
		// which apps the graphics card is given to: an owner's question (HealthStrip.readGpuApps)
		async readGpuApps() {
			if (!this.$store.getters.canWrite || !this.$api.gpu)
				return
			try {
				const res = await this.$api.gpu.get()
				this.gpuApps = (res?.data?.data?.apps || []).map(app => app.title || app.id).filter(Boolean)
			} catch {
				// no answer: the GPU row names no app
			}
		},
		// the dashboard's settings menu, in the top bar (TopBar listens, as for the beta dashboard's phone tab bar)
		openSettings() {
			this.startOpen = false
			this.$EventBus.$emit('casaUI:openSettings')
		},
		notice(kind, name, words, level) {
			if (!this.notices || !name)
				return
			this.notices.add({ kind, subject: name, words, params: { app: this.byRef[name]?.title || name }, level })
		},
		async openAlertSettings() {
			const { default: AlertsModal } = await import('@/components/settings/AlertsModal.vue')
			this.$buefy.modal.open({ component: AlertsModal, hasModalCard: true, trapFocus: true, canCancel: ['escape'], scroll: 'keep', animation: 'zoom-in' })
		},
		updateDone(name) {
			if (!name)
				return
			const next = new Set(this.updating)
			next.delete(name)
			this.updating = next
			this.reloadCatalog()
		},
		// a window opens where it was last left (layout.windows)
		openWindow(spec) {
			return this.wm.open({ ...spec, box: this.layout.windows[spec.ref] })
		},
		rememberWindow(win) {
			// a window filling a phone's screen says nothing of where it belongs on a desktop
			if (win.forcedMax || !this.loaded)
				return
			const box = { x: win.snap && win.restore ? win.restore.x : win.x, y: win.snap && win.restore ? win.restore.y : win.y, w: win.snap && win.restore ? win.restore.w : win.w, h: win.snap && win.restore ? win.restore.h : win.h, max: Boolean(win.max) }
			const old = this.layout.windows[win.ref]
			if (old && ['x', 'y', 'w', 'h', 'max'].every(key => old[key] === box[key]))
				return
			this.change({ ...this.layout, windows: { ...this.layout.windows, [win.ref]: box } })
		},
		// Ctrl+K, or a letter typed on the desktop itself, opens Start to search
		onKeys(event) {
			// a browser filling a field in sends a keydown without a key
			if (this.isPhone || typeof event.key !== 'string')
				return
			// Esc closes Start and the menus wherever the focus is
			if (event.key === 'Escape' && (this.startOpen || this.menu)) {
				this.closeMenus()
				return
			}
			// an open settings window, or Files (which has its own Ctrl+K), keep their keys
			if (document.querySelector('.modal.is-active') || event.target?.closest?.('.dk-win'))
				return
			if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
				event.preventDefault()
				this.openStart('')
				return
			}
			const typing = event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey && event.key.trim()
			const target = event.target
			const onDesktop = target === document.body || target === this.$refs.root || target?.classList?.contains('dk-grid') || target?.classList?.contains('dk-icon')
			if (typing && onDesktop && !this.startOpen && !document.querySelector('.modal.is-active')) {
				event.preventDefault()
				this.openStart(event.key)
			}
		},
		// A click inside an app's page never reaches the desktop (the page is a frame of its own): the
		// window losing the focus to one of our frames is the sign of it. Its window comes to the front
		// and the menus close, as for a click anywhere else.
		onBlur() {
			setTimeout(() => {
				if (this.$.isUnmounted)
					return
				const frame = document.activeElement
				const id = frame?.tagName === 'IFRAME' ? frame.closest?.('.dk-win')?.dataset.win : null
				if (!id)
					return
				this.wm.focus(id)
				this.closeMenus()
			})
		},
		// the pollers pause while the page is hidden: they ask again when it is shown
		onVisibility() {
			this.stats.visibilityChanged()
			this.appUsage.visibilityChanged()
			this.appsPoller?.visibilityChanged()
			// the clock and the graphics card's apps rest too, and are read at once when shown
			clearInterval(this.clock)
			clearInterval(this.gpuTimer)
			if (document.hidden)
				return
			this.now = new Date()
			this.startClocks()
			this.readGpuApps()
			this.lookForNewer()
		},
		startClocks() {
			this.clock = setInterval(() => {
				this.now = new Date()
			}, 15000)
			this.gpuTimer = setInterval(this.readGpuApps, 60000)
		},
		openStart(query) {
			this.menu = null
			this.startQuery = query
			this.startOpen = true
		},
		startAction(action) {
			this.startOpen = false
			if (action === 'settings')
				return this.openSettings()
			if (action === 'togglePanel')
				return this.change({ ...this.layout, panels: { thisBox: { ...this.layout.panels.thisBox, show: !this.layout.panels.thisBox.show } } })
			this.menu = { rows: [], x: 0, y: 0, target: {} }
			this.pick(action)
		},
		// the account's start app, once per sign-in (this browser tab's session)
		// once per sign-in, from the first layout of the account's own: a choice made later waits
		takeSignInApp(layout) {
			if (this.signInAppTaken)
				return
			this.signInAppTaken = true
			this.signInApp = layout.startApp || null
		},
		openStartApp() {
			// the sign-in's own app, still chosen: not one picked during this session; and only from a
			// whole list the box just gave, never from the copy drawn until it answers
			if (!this.catalogComplete || this.catalogCached)
				return
			const ref = this.signInApp
			const app = ref && ref === this.layout.startApp && this.byRef[ref]
			const key = `recasaos.desktop.started.${this.username}`
			try {
				if (!app || sessionStorage.getItem(key))
					return
				sessionStorage.setItem(key, '1')
			} catch {
				return
			}
			this.openApp(app)
		},
		async openVisibility(app) {
			const { default: VisibilityModal } = await import('./ui/VisibilityModal.vue')
			this.$buefy.modal.open({ component: VisibilityModal, props: { appId: app.ref, title: app.title }, hasModalCard: true, trapFocus: true, canCancel: ['escape'] })
		},
		exportDesktop() {
			this.startOpen = false
			if (this.newer) {
				this.tellNewer()
				return
			}
			// the account's own desktop as the box keeps it: not the empty one shown until it is read, nor
			// the stand-in drawn while the box cannot be read
			if (!this.loaded || !this.boxRead) {
				this.tellLoading()
				return
			}
			const file = exportLayout(this.layout, this.username)
			const link = document.createElement('a')
			link.href = URL.createObjectURL(new Blob([file.text], { type: 'application/json' }))
			link.download = file.name
			link.click()
			setTimeout(() => URL.revokeObjectURL(link.href), 1000)
		},
		importDesktop() {
			this.startOpen = false
			// replacing it needs the account's own layout read (a change before would not be kept)
			if (this.newer) {
				this.tellNewer()
				return
			}
			if (!this.loaded || !this.boxRead) {
				this.tellLoading()
				return
			}
			const input = document.createElement('input')
			input.type = 'file'
			input.accept = 'application/json,.json'
			input.onchange = async () => {
				const file = input.files?.[0]
				if (!file)
					return
				// a desktop is a few kilobytes: anything far larger is another kind of file
				const text = file.size > MAX_IMPORT_BYTES ? '' : await file.text().catch(() => '')
				if (!text) {
					this.$buefy.toast.open({ message: this.$t('This file is not a desktop.'), type: 'is-danger' })
					return
				}
				// against an incomplete app list nothing is dropped: what it lacks is only not drawn
				const result = importLayout(text, this.catalogComplete ? new Set([...this.catalog.map(app => app.ref), ...(this.catalogPresent || [])]) : null)
				if (!result.ok) {
					this.$buefy.toast.open({ message: this.$t('This file is not a desktop.'), type: 'is-danger' })
					return
				}
				this.$buefy.dialog.confirm({
					message: this.$t('Replace your desktop with the one in this file?'),
					confirmText: this.$t('Replace'),
					cancelText: this.$t('Cancel'),
					onConfirm: () => {
						// counted against this box's apps at once: one installed before the next reading still gets its icon
						this.change(this.catalogComplete ? this.pruned(result.layout) : result.layout)
						// a window of a folder the new desktop does not have closes
						this.wm.keepOnly(new Set([...this.catalog.map(app => app.ref), ...Object.keys(result.layout.folders)]))
					},
				})
			}
			input.click()
		},
		setLook(look) {
			this.look = look
			saveLook(look)
		},
		async readAccent() {
			// a slower reading of an older wallpaper never replaces the newest one's
			const reading = (this.accentReading = (this.accentReading || 0) + 1)
			if (this.layout.wallpaper !== 'mine') {
				this.accent = null
				return
			}
			const colour = await this.readColour(this.$store.state.wallpaperObject?.path || '')
			if (reading === this.accentReading)
				this.accent = colour ? accentFrom(colour) : null
		},
		async readColour(path) {
			const known = colourOf(path)
			if (known || !path)
				return known || null
			// as CasaWallpaper.parseUrl: the box's own address, so a canvas may read it
			return averageColour(path.replace('SERVER_URL', `${this.$protocol}//${this.$baseURL}`).replace('/ui', '').replace('/user/', '/users/'))
		},
		openFiles() {
			this.openWindow({ ref: 'tool:files', title: this.$t('Files'), kind: 'files' })
		},
		openMonitor() {
			if (this.stats.available)
				this.openWindow({ ref: 'tool:monitor', title: this.$t('Task Manager'), kind: 'monitor' })
		},
		// a tool's own page (App Store, Terminal, Logs…) in a desktop window
		openPageWindow(page) {
			const tool = this.byRef[`tool:${page}`]
			this.openWindow({ ref: `tool:${page}`, title: tool ? this.$t(tool.title) : page, kind: 'page', url: pageAddress(page) })
		},
		// a tool by its id, opened as its icon would be (in a window, or on a tab when so chosen)
		openToolById(id) {
			const tool = this.byRef[`tool:${id}`]
			if (tool)
				this.openApp(tool)
		},
		moveIcon(id, cell) {
			// A drop on any part of a tile addresses its anchor. Auto arrange uses the
			// position in the original one-cell order, not the expanded tile's column.
			const hit = this.placedItems.find(item => cell.col >= item.col && cell.col <= item.col + Number(item.span >= 2)
				&& cell.row >= item.row && cell.row <= item.row + Number(item.span === 3))
			if (hit?.id === id)
				return
			if (hit)
				cell = { col: hit.col, row: hit.row }
			if (this.layout.view.autoArrange) {
				const anchor = hit && this.shownItems.find(item => item.id === hit.id)
				return this.change(autoMove(this.layout, id, anchor || this.cellOfRank(id, cell), this.rows, this.blocked))
			}
			// swapped as drawn: an icon a narrow window shows away from its stored cell trades the cell it is
			// seen in; the other icons keep their stored cells
			const shown = this.placedItems
			const from = shown.find(item => item.id === id)
			const there = shown.find(item => item.id !== id && item.col === cell.col && item.row === cell.row)
			if (!from)
				return
			const key = c => `${c.col}:${c.row}`
			const stored = this.layout.desktop.items
			const moving = stored.find(item => item.id === id)
			const other = there && stored.find(item => item.id === there.id)
			// the cells now given out, and those the two icons leave: an icon drawn elsewhere (a folder
			// past the edge of a full screen) may be stored in a cell given out, and takes a freed one
			const given = new Set([key(cell), ...(there ? [key(from)] : [])])
			const freed = [moving, other].filter(item => item && !given.has(key(item))).map(item => ({ col: item.col, row: item.row }))
			const items = stored.map((item) => {
				if (item.id === id)
					return { ...item, col: cell.col, row: cell.row }
				if (item.id === there?.id)
					return { ...item, col: from.col, row: from.row }
				if (given.has(key(item)) && freed.length)
					return { ...item, ...freed.shift() }
				return item
			})
			this.change({ ...this.layout, desktop: { items } })
		},
		// A drop on an empty cell ranks between the icons drawn there: cells an expanded tile
		// covers hold no icon, so autoMove's count of cells would overrate the drop's place in
		// the order. The drop takes the place of the drawn icons before it; without tiles the
		// cell count and this rank give the same place.
		cellOfRank(id, cell) {
			const rows = this.rows
			const drop = cell.col * rows + cell.row
			let rank = 0
			for (const item of this.placedItems) {
				if (item.id !== id && item.col * rows + item.row < drop)
					rank++
			}
			let seen = 0
			for (let i = 0; i < drop; i++) {
				if (this.blocked.has(`${Math.floor(i / rows)}:${i % rows}`))
					continue
				if (seen++ === rank)
					return { col: Math.floor(i / rows), row: i % rows }
			}
			return cell
		},
		// page: one of the dashboard's own pages (never an app, whatever its address)
		openTab(url, page = false) {
			// the public demo runs no app: only its own pages open
			if (this.$demo && new URL(url, window.location.href).origin !== window.location.origin) {
				return sayNotInDemo()
			}
			// The dashboard's own pages keep the opener, so the browser copies the tab's session into the new tab (a session
			// not kept on this device lives there); an app, from another origin, gets nothing of it.
			if (page) {
				return window.open(url, '_blank')
			}
			window.open(url, '_blank', 'noreferrer')
		},
		openApp(app) {
			// the public demo runs no app: nothing is behind its address, in a window, a tab or this page
			if (this.$demo && app.kind !== 'tool')
				return sayNotInDemo()
			const result = launch(app, this.layout, {
				windows: { open: this.openWindow },
				openTab: this.openTab,
				goTo: url => window.location.assign(url),
				emit: (event, payload) => this.$EventBus.$emit(event, payload),
				openTool: id => openTool(id, { openFiles: this.openFiles, homeShowFiles: this.homeShowFiles, openMonitor: this.openMonitor, openPageWindow: this.openPageWindow, store: this.$store, buefy: this.$buefy, eventBus: this.$EventBus }),
				canWrite: this.$store.getters.canWrite,
				preference: this.launchPreference,
			})
			if (result.reason === 'stopped')
				this.$buefy.toast.open({ message: this.$t('{app} is stopped', { app: escape(app.title) }) })
			else if (result.reason === 'no-web-ui')
				this.$buefy.toast.open({ message: this.$t('{app} has no web page to open', { app: escape(app.title) }) })
		},
		openItem(item) {
			if (item.kind === 'folder') {
				const folder = this.layout.folders[item.ref]
				if (folder)
					this.openWindow({ ref: item.ref, title: folder.name, kind: 'folder' })
				return
			}
			const app = this.byRef[item.ref]
			if (app)
				this.openApp(app)
		},
		folderApps(folderRef) {
			return this.layout.folders[folderRef].items.map(ref => this.byRef[ref]).filter(Boolean)
		},
		closeMenus() {
			this.menu = null
			this.startOpen = false
		},
		// a menu or Start gives the focus back to what had it when it opened
		focusOpened(open) {
			if (open) {
				if (!this.focusBack)
					this.focusBack = document.activeElement
				return
			}
			if (this.menu || this.startOpen)
				return
			const back = this.focusBack
			this.focusBack = null
			// once the menu is gone: only a focus left nowhere (on the page) goes back, never one a
			// dialog the menu opened has taken
			this.$nextTick(() => {
				const active = document.activeElement
				if (back?.isConnected && (!active || active === document.body || !active.isConnected))
					back.focus()
			})
		},
		openItemMenu(item, pos) {
			this.selected = item.id
			if (item.kind === 'folder') {
				this.menu = { rows: folderMenu(), x: pos.x, y: pos.y, target: { item } }
				return
			}
			const app = this.byRef[item.ref]
			if (app)
				this.openAppMenu(app, pos, { where: 'desktop', item })
		},
		// Start, stop, restart, settings, logs, update, uninstall: the Classic dashboard's own calls and
		// windows (apps/manage.js), loaded when first used
		async manageWith(run) {
			return run(await import('./apps/manage'))
		},
		// the image scan's findings (as the Classic cards read them), at most once in five minutes
		async readScan() {
			try {
				this.scan = await import('@/service/vulnScan')
				await this.scan.refresh()
			} catch {
				// no scan module: no Security
			}
		},
		scanned(app) {
			const scan = this.scan?.vulnScan
			return Boolean(scan?.ok && app.raw?.app_type === 'v2app' && scan.apps[app.raw.name])
		},
		// Start's power button: its two choices open as a menu at the button
		openPowerMenu(pos) {
			this.startOpen = false
			this.menu = { rows: powerMenu(), x: pos.x, y: pos.y, target: {} }
		},
		// the dashboard's own account panel lives in its top bar: opened there
		openAccount() {
			this.startOpen = false
			document.querySelector('.top-bar .dropdown-trigger [class*="account"]')?.closest('.dropdown-trigger')?.click()
		},
		async manage(app, what) {
			const m = await import('./apps/manage')
			const changed = () => this.reloadCatalog()
			if (what === 'start' || what === 'stop') {
				if (await m.setAppState(this, app, what)) {
					this.$buefy.toast.open({ message: this.$t(what === 'start' ? '{app} is starting' : '{app} is stopping', { app: escape(app.title) }) })
					// the box takes a moment to say the app's new state
					setTimeout(changed, 1500)
				}
			} else if (what === 'restart') {
				// the Task Manager says a refused restart on its row; the desktop says it as Classic does
				await this.appUsage.restart(app.raw.name)
				const error = this.appUsage.error[app.raw.name]
				if (error)
					this.$buefy.toast.open({ message: escape(error), type: 'is-danger', duration: 5000 })
			} else if (what === 'recreate') {
				m.recreateApp(this, app, async () => {
					await this.appUsage.restart(app.raw.name, 'recreate')
					const error = this.appUsage.error[app.raw.name]
					if (error)
						this.$buefy.toast.open({ message: escape(error), type: 'is-danger', duration: 5000 })
				})
			} else if (what === 'import') {
				m.importContainer(this, app, changed)
			} else if (what === 'deleteGit') {
				m.deleteGitApp(this, app, changed)
			} else if (what === 'settings') {
				m.openAppSettings(this, app, changed)
			} else if (what === 'logs') {
				m.openAppLogs(this, app)
			} else if (what === 'update') {
				m.updateApp(this, app, changed)
			} else if (what === 'uninstall') {
				m.uninstallApp(this, app, changed)
			}
		},
		openAppMenu(app, pos, { where, folderRef, item } = {}) {
			this.startOpen = false
			this.menu = { rows: appMenu(app, this.layout, { where, owner: this.$store.getters.canWrite, watch: this.watchOf(app) }), x: pos.x, y: pos.y, target: { app, folderRef, item } }
		},
		// a click anywhere but on an icon lets go of the selected icon, as a desktop does
		// a press outside every window leaves them: none takes the keys or a paste meant for the
		// page (Files' paste into the folder it shows, its Backspace)
		// a press outside the windows lets go of the focused one; a task button decides that itself
		onPress(event) {
			if (!event.target?.closest?.('.dk-win, .dk-task'))
				this.wm.blur()
		},
		onClick(event) {
			this.closeMenus()
			if (!event.target?.closest?.('.dk-icon'))
				this.selected = null
		},
		onEscape() {
			this.closeMenus()
			this.selected = null
		},
		withReadingDefaults(rows) {
			return this.visibleReadings.size ? [...rows, { kind: 'item', label: 'Desktop defaults', action: 'readingDefaults' }] : rows
		},
		openDeskMenu(event) {
			// only the desktop itself: not the taskbar, a window, Start, the panel or a menu
			if (event.target?.closest?.('.dk-taskbar, .dk-win, .dk-start, .dk-box, .dk-menu, .dk-icon, .dk-phone-dock, .dk-phone-sheet, .dk-phone-scrim'))
				return
			// a phone has no Start: its home screen's own menu holds what Start keeps for this device
			if (this.isPhone) {
				this.menu = { rows: this.withReadingDefaults(phoneMenu(this.look, this.layout)), x: event.clientX, y: event.clientY, target: {} }
				return
			}
			this.startOpen = false
			this.selected = null
			this.menu = { rows: this.withReadingDefaults(deskMenu(this.layout, this.catalog, { panel: this.stats.available, owner: this.$store.getters.canWrite })), x: event.clientX, y: event.clientY, target: { cell: this.cellAt(event) } }
		},
		// a chip or a card of the owner's widgets: shown as the other
		openWidgetMenu(widget, { x, y }) {
			this.startOpen = false
			// a chip is the clock's, a card the cards' column: a moved one can be put back from here too
			const block = widget.compact ? 'clock' : 'cards'
			const back = this.wide && this.layout.places[block] ? [{ kind: 'rule' }, ...blockMenu()] : []
			this.menu = { rows: [...widgetMenu(widget.compact), ...back], x, y, target: { widget: widget.name, block } }
		},
		cellAt(event) {
			const box = this.$refs.root.getBoundingClientRect()
			return {
				col: Math.max(0, Math.floor((event.clientX - box.left - 24) / CELL_W)),
				row: Math.min(this.rows - 1, Math.max(0, Math.floor((event.clientY - box.top - 28) / CELL_H))),
			}
		},
		pick(action) {
			const { target, x, y } = this.menu
			this.menu = null
			const layout = this.layout
			const [verb, arg] = action.split(/:(.*)/s)
			switch (verb) {
				case 'look':
					return this.setLook({ ...this.look, [arg]: !this.look[arg] })
				case 'theme':
					return this.change({ ...layout, theme: arg })
				case 'settings':
					return this.openSettings()
				case 'leave':
					return this.$emit('leave')
				case 'open':
					// an app opened from a phone folder's menu is not left under that folder's sheet
					this.$refs.phone?.closeSheet?.()
					return target.item ? this.openItem(target.item) : this.openApp(target.app)
				case 'openIn':
					// "in a window" again: what was found of the app is forgotten, the window asks anew
					if (arg === 'window')
						forgetRefusal(target.app.url)
					return this.change(setOpenIn(layout, target.app.ref, arg))
				case 'blockHome': {
					const { [target.block]: _, ...places } = layout.places
					return this.change({ ...layout, places })
				}
				case 'widgetSize':
					return this.$refs.widgets?.setSize(target.widget, arg === 'chip')
				case 'pin':
					return this.change(pin(layout, 'taskbar', target.app.ref))
				case 'unpin':
					return this.change(unpin(layout, 'taskbar', target.app.ref))
				case 'startApp':
					return this.change({ ...layout, startApp: target.app.ref })
				case 'noStartApp':
					return this.change({ ...layout, startApp: null })
				case 'visibility':
					return this.openVisibility(target.app)
				case 'manage':
					return this.manage(target.app, arg)
				// a second menu in the place of the first: the rarer things
				case 'more':
					// once the click that chose it is over: that click, reaching the desktop, closes menus
					setTimeout(async () => {
						const sub = { app: () => appMoreMenu(target.app, { security: this.scanned(target.app), write: this.$store.getters.canWrite, admin: this.$store.getters.isAdmin }), view: () => viewMenu(layout), sort: () => sortMenu() }[arg] || appsMenu
						const asked = this.menuTurn
						if (arg === 'app')
							await this.readScan()
						// another menu opened, or menus closed, while the scans were read: this one is late
						if (asked !== this.menuTurn)
							return
						this.menu = { rows: sub(), x, y, target }
					})
					return
				case 'updates':
					return this.manageWith(m => m.appUpdates(this, target.app, arg, this.reloadCatalog))
				case 'extra':
					return this.manageWith(m => m.openAppExtra(this, target.app, arg, this.reloadCatalog))
				case 'link':
					if (['watch', 'unwatch', 'monitors'].includes(arg))
						return this.manageWith(m => m.setLinkWatch(this, target.app, arg, this.reloadCatalog))
					return this.manageWith(m => arg === 'remove' ? m.removeLink(this, target.app, this.reloadCatalog) : m.openLink(this, arg === 'edit' ? target.app : null, this.reloadCatalog))
				case 'install':
					return this.manageWith(m => m.openInstall(this, arg, this.reloadCatalog))
				case 'power':
					return this.manageWith(m => m.powerBox(this, arg))
				case 'pinStart':
					return this.change(pin(layout, 'start', target.app.ref))
				case 'unpinStart':
					return this.change(unpin(layout, 'start', target.app.ref))
				case 'remove':
					return this.change(removeItem(layout, target.item.id))
				case 'addToDesk':
					// the menu may be older than the layout (another device placed the app meanwhile)
					return !placed(layout).has(target.app.ref) && this.change(placeItem(layout, { kind: 'app', ref: target.app.ref }, undefined, this.rows))
				case 'removeFromDesk': {
					const icon = layout.desktop.items.find(item => item.kind === 'app' && item.ref === target.app.ref)
					return icon && this.change(removeItem(layout, icon.id))
				}
				case 'takeOut':
					return this.change(removeFromFolder(layout, target.folderRef, target.app.ref, undefined, this.rows))
				// the folder may have gone meanwhile (removed on another device)
				case 'rename':
					return layout.folders[target.item?.ref] && this.renameFolder(target.item.ref)
				case 'removeFolder':
					return layout.folders[target.item?.ref] && this.removeFolder(target.item)
				case 'newFolder':
					return this.change(makeFolder(layout, this.$t('New folder'), [], target.cell, this.rows).layout)
				case 'readingDefaults':
					return this.$refs.readingDefaults?.open()
				case 'view':
					return this.change({ ...layout, view: { ...layout.view, [arg]: !layout.view[arg] } })
				case 'sort':
					return this.sortBy(arg)
				case 'refresh':
					return this.reloadCatalog()
				case 'wallpaper':
					// the night scene gives way only when the picker saves a wallpaper, not on Cancel
					this.$buefy.modal.open({
						component: WallpaperModal,
						hasModalCard: true,
						trapFocus: true,
						canCancel: ['escape'],
						scroll: 'keep',
						animation: 'zoom-in',
						events: { saved: () => this.change({ ...this.layout, wallpaper: 'mine' }) },
					})
					return
				case 'scene':
					return this.change({ ...layout, wallpaper: 'scene' })
				case 'showPanel':
				case 'hidePanel':
					return this.change({ ...layout, panels: { thisBox: { ...layout.panels.thisBox, show: verb === 'showPanel' } } })
				case 'add':
					return this.change(placeItem(layout, { kind: 'app', ref: arg }, target.cell, this.rows))
			}
		},
		renameFolder(folderRef) {
			this.$buefy.dialog.prompt({
				message: this.$t('Rename'),
				inputAttrs: { value: this.layout.folders[folderRef].name, maxlength: 40 },
				trapFocus: true,
				onConfirm: name => this.change(renameFolder(this.layout, folderRef, name)),
			})
		},
		removeFolder(item) {
			let next = removeItem(this.layout, item.id)
			for (const ref of this.layout.folders[item.ref].items)
				next = placeItem(next, { kind: 'app', ref }, undefined, this.rows)
			const { [item.ref]: _, ...folders } = next.folders
			this.wm.keepOnly(new Set(this.wm.list.map(win => win.ref).filter(ref => ref !== item.ref)))
			this.change({ ...next, folders })
		},
		// Sort by, as on Windows: by name, or by type (folders, then apps, then links, then tools) and name
		sortBy(by) {
			const types = { folder: 0, app: 1, link: 2, tool: 3 }
			const describe = (item) => {
				if (item.kind === 'folder')
					return { name: this.layout.folders[item.ref]?.name || '', type: 0 }
				const app = this.byRef[item.ref]
				return { name: app ? (app.kind === 'tool' ? this.$t(app.title) : app.title) : '', type: types[app?.kind] ?? 4 }
			}
			this.change({ ...this.layout, desktop: { ...this.layout.desktop, items: sortItems(this.layout.desktop.items, by, describe, this.rows, this.blocked) } })
		},
	},
}
</script>

<style scoped>
/* the Classic dashboard's notice cards, centred at the top of the desktop, over the icons and under the windows */
.dk-core {
	position: absolute;
	top: 16px;
	left: 50%;
	z-index: 5;
	width: min(560px, calc(100% - 32px));
	transform: translateX(-50%);
}

.dk-core:empty {
	display: none;
}

.desktop-root {
	position: fixed;
	/* below the public demo's banner (DemoBanner.vue); 0 on a box */
	inset: var(--demo-banner-height, 0px) 0 0;
	z-index: 15;
	overflow: hidden;
	user-select: none;
}

/* a phone has no taskbar nor Start: the dashboard's bar stays above it (desktop.scss) */
.desktop-root.is-phone {
	inset: calc(2.75rem + var(--demo-banner-height, 0px)) 0 0;
}

.dk-clock-place {
	position: absolute;
	top: 28px;
	right: 64px;
}

.dk-folder-body {
	flex: 1;
	padding: 6px 16px 16px;
	display: grid;
	grid-template-columns: repeat(auto-fill, 100px);
	align-content: start;
	gap: 6px;
	overflow: auto;
}

.dk-folder-empty {
	grid-column: 1 / -1;
	padding: 12px 14px;
	border: 1px dashed rgb(var(--dk-ink) / 0.18);
	border-radius: 10px;
	color: var(--dk-muted);
	font-size: 13px;
}

/* light mode: no blur, no animation (weak devices, or asked for) */
.desktop-root.is-light :deep(*) {
	backdrop-filter: none !important;
	animation: none !important;
	transition: none !important;
}

/* the scene's lights unblurred: Fewer effects means no blur at all */
.desktop-root.is-light :deep(.dk-scene [filter]) {
	filter: none !important;
}

.desktop-root.is-light :deep(.dk-glass),
.desktop-root.is-light :deep(.dk-taskbar),
.desktop-root.is-light :deep(.dk-box) {
	background: rgb(var(--dk-panel));
}

/* high contrast: solid panels, white text, clear edges */
/* light text on dark glass in every look, Daylight's dark ink included */
.desktop-root.is-high-contrast {
	--dk-ink: 255 255 255;
	--dk-text: #ffffff;
	--dk-on-wall: #ffffff;
	--dk-label-bg: rgba(0, 0, 0, 0.72);
	--dk-text-2: #ffffff;
	--dk-secondary: #e3e9ef;
	--dk-muted: #c9d3dd;
	--dk-edge: rgba(255, 255, 255, 0.55);
}

.desktop-root.is-high-contrast :deep(.dk-glass),
.desktop-root.is-high-contrast :deep(.dk-taskbar),
.desktop-root.is-high-contrast :deep(.dk-box),
.desktop-root.is-high-contrast :deep(.dk-phone-stat),
.desktop-root.is-high-contrast :deep(.dk-phone-dock),
.desktop-root.is-high-contrast :deep(.dk-phone-sheet) {
	background: #0e141d;
	border-color: rgba(255, 255, 255, 0.55);
}

.desktop-root.is-high-contrast :deep(.dk-icon-label) {
	background: rgba(0, 0, 0, 0.75);
	color: #ffffff;
	border-radius: 4px;
	padding: 0 4px;
}

/* Daylight's wall is a light sky: what sits straight on it (the clock, its date, on a phone too) stays
   dark. Over the account's own wallpaper the light words stay (desktop.scss, is-own-wall) */
.desktop-root.is-high-contrast[data-theme='daylight']:not(.is-own-wall) {
	--dk-on-wall: #0b1730;
}

.desktop-root.is-high-contrast[data-theme='daylight']:not(.is-own-wall) :deep(.desk-date),
.desktop-root.is-high-contrast[data-theme='daylight']:not(.is-own-wall) :deep(.dk-phone-date) {
	color: var(--dk-on-wall);
}

.desktop-root.is-high-contrast :deep(.dk-phone-stat) {
	color: #ffffff;
}

.desktop-root.is-high-contrast :deep(.desk-status),
.desktop-root.is-high-contrast :deep(.dk-phone-status) {
	background: rgba(0, 0, 0, 0.75);
	color: #ffffff;
}

/* bigger text: labels, menus, Start and the panel */
.desktop-root.is-big-text {
	font-size: 16px;
}

.desktop-root.is-big-text :deep(.dk-icon-label),
.desktop-root.is-big-text :deep(.dk-menu),
.desktop-root.is-big-text :deep(.dk-start),
.desktop-root.is-big-text :deep(.dk-box-row),
.desktop-root.is-big-text :deep(.dk-win-title),
.desktop-root.is-big-text :deep(.dk-bell-list li),
.desktop-root.is-big-text :deep(.dk-bell-empty),
.desktop-root.is-big-text :deep(.dk-cal-grid),
.desktop-root.is-big-text :deep(.dk-health),
.desktop-root.is-big-text :deep(.dk-box-check),
.desktop-root.is-big-text :deep(.dk-box-net),
.desktop-root.is-big-text :deep(.tm-table),
.desktop-root.is-big-text :deep(.dk-task-clock),
.desktop-root.is-big-text :deep(.dk-search-pill),
.desktop-root.is-big-text :deep(.desk-status),
.desktop-root.is-big-text :deep(.dk-phone-status),
.desktop-root.is-big-text :deep(.dk-start-search input),
.desktop-root.is-big-text :deep(.dk-start-device) {
	font-size: 15.5px;
}

/* what was small print stays the smaller of the two, and readable */
.desktop-root.is-big-text :deep(.dk-menu-head),
.desktop-root.is-big-text :deep(.dk-start-pin .dk-start-app-name),
.desktop-root.is-big-text :deep(.dk-start-device-title),
.desktop-root.is-big-text :deep(.dk-bell-settings),
.desktop-root.is-big-text :deep(.dk-bell-times),
.desktop-root.is-big-text :deep(.dk-cal-grid th),
.desktop-root.is-big-text :deep(.dk-box-dim),
.desktop-root.is-big-text :deep(.dk-box-bad),
.desktop-root.is-big-text :deep(.dk-box-custom-title),
.desktop-root.is-big-text :deep(.tm-th),
.desktop-root.is-big-text :deep(.tm-error),
.desktop-root.is-big-text :deep(.dk-meters),
.desktop-root.is-big-text :deep(.dk-phone-stat-name) {
	font-size: 14.5px;
}

.desktop-root.is-big-text :deep(.dk-phone-date) {
	font-size: 19px;
}

/* while a window or an icon is dragged, no app page takes the pointer */
.desktop-root.is-dragging :deep(iframe) {
	pointer-events: none;
}

@media (max-width: 900px) {
	.dk-clock-place {
		right: 24px;
	}
}
</style>
