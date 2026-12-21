<template>
	<div class="home-section has-text-left">
		<!-- System row (beta dashboard): the built-ins first, out of the draggable grid -->
		<template v-if="systemFirst && systemApps.length > 0">
			<div class="is-flex is-align-items-center mb-4">
				<app-section-title-tip id="appTitleSystem"
					class="is-flex-grow-1 has-text-sub-04"
					label="Built into CasaOS."
					title="System">
				</app-section-title-tip>
			</div>
			<div :class="{ 'is-compact': compact, 'is-tiles': compact }" class="app-list contextmenu-canvas mb-5">
				<div v-for="item in systemApps" :id="`app-${item.name}`" :key="item.name" :class="item.vmTile ? 'vm-tile-item' : 'handle'">
					<vm-tile v-if="item.vmTile" :compact="compact" :vm="item.vm"></vm-tile>
					<app-card v-else :compact="compact" :item="item" :subtitle="systemSubtitle(item)"
						@configApp="showConfigPanel"
						@importApp="showContainerPanel"
						@updateState="getList"></app-card>
				</div>
			</div>
		</template>

		<!-- Favorites (beta dashboard): the apps pinned from a card's menu, above the whole list -->
		<template v-if="compact && favoriteApps.length > 0">
			<div class="is-flex is-align-items-center mb-4">
				<app-section-title-tip id="appTitleFavorites"
					class="is-flex-grow-1 has-text-sub-04"
					label="Pinned apps."
					title="Favorites">
				</app-section-title-tip>
			</div>
			<!-- dragged among themselves only: the group keeps a favorite out of the main grid -->
			<draggable :draggable="draggable"
				:model-value="favoriteApps"
				v-bind="favoriteDragOptions"
				class="app-list is-compact is-tiles contextmenu-canvas mb-5"
				item-key="name"
				tag="div"
				@update:model-value="reorderFavorites">
				<template #item="{ element: item }">
					<div :id="`favorite-${item.name}`" class="handle">
						<app-card :api-widgets="widgetsForApp(item)" :favorite="true"
							:item="item"
							:containers="containers[item.name] || 0"
							:memory="memory[item.name] || 0"
							compact
							@configApp="showConfigPanel"
							@importApp="showContainerPanel"
							@toggleFavorite="toggleFavorite"
							@updateState="getList"></app-card>
					</div>
				</template>
			</draggable>
		</template>

		<!-- Title Bar Start -->
		<div class="apps-title-bar is-flex is-align-items-center mb-4">
			<!-- a phone does not drag (draggable is off there): no tip asking to -->
			<app-section-title-tip id="appTitle1"
				class="is-flex-grow-1 has-text-sub-04"
				:label="draggable ? 'Drag icons to sort.' : ''"
				title="Apps">
			</app-section-title-tip>

			<!-- beta dashboard: which apps to show; the order can only be changed on the whole list -->
			<div v-if="compact" class="filters mr-3" role="group">
				<button v-for="option in filterOptions"
					:key="option.id"
					:class="{ 'is-active': filter === option.id }"
					class="filter-chip"
					type="button"
					@click="filter = option.id">
					{{ option.label }} <span class="filter-count">{{ option.count }}</span>
				</button>
			</div>

			<!-- beta dashboard: the order shown (CasaOS#183); only the custom one is dragged. A chip like the
				filters', opening the dashboard's own menu, as the + beside it -->
			<b-dropdown v-if="compact" v-model="sort" animation="fade1" aria-role="list" class="file-dropdown app-sort is-glass mr-3" data-app-sort position="is-bottom-left">
				<template #trigger>
					<button :aria-label="$t('Sort by')" :class="{ 'is-sorted': sort !== 'custom' }" class="filter-chip sort-chip" data-app-sort-trigger type="button">
						<b-icon custom-size="mdi-14px" icon="sort" />
						{{ $t(sortLabels[sort]) }}
					</button>
				</template>
				<b-dropdown-item v-for="id in sorts" :key="id" :data-app-sort-option="id" :value="id" aria-role="listitem">
					<span class="sort-option">
						{{ $t(sortLabels[id]) }}
						<b-icon v-if="sort === id" custom-size="mdi-16px" icon="check" />
					</span>
				</b-dropdown-item>
			</b-dropdown>

			<b-dropdown v-if="$store.getters.canWrite" animation="fade1" aria-role="menu" class="file-dropdown is-glass" position="is-bottom-left">
				<template #trigger>
					<b-icon class="polymorphic is-clickable has-text-grey-100"
						icon="plus-outline"
						pack="casa"
						size="is-24"></b-icon>
				</template>
				<b-dropdown-item aria-role="menuitem" @click="showInstall(0, 'custom')">
					{{ $t('Custom Install APP') }}
				</b-dropdown-item>
				<b-dropdown-item aria-role="menuitem" @click="showGitApp">
					{{ $t('From a git repository…') }}
				</b-dropdown-item>
				<b-dropdown-item aria-role="menuitem" @click="showExternalLinkPanel">
					{{ $t('Add external link/APP') }}
				</b-dropdown-item>
				<b-dropdown-item :disabled="isCheckingImages" aria-role="menuitem" @click="checkImageUpdates">
					{{ $t('Check for image updates') }}
				</b-dropdown-item>
				<b-dropdown-item aria-role="menuitem" @click="showUpdateAll">
					{{ $t('Update every app…') }}
				</b-dropdown-item>
			</b-dropdown>
		</div>
		<!-- Title Bar End -->

		<!-- CasaOS#327: the account's own groups, above the apps in no group; on the whole list in its own order only, as the drag -->
		<template v-if="groupsShown">
			<section v-for="group in groupedView.groups" :key="group.id" :data-app-group="group.id" class="app-group mb-4">
				<div class="app-group-head">
					<button :aria-controls="`app-group-${group.id}`" :aria-expanded="String(!group.collapsed)" class="app-group-toggle" data-group-toggle type="button" @click="foldGroup(group)">
						<b-icon :icon="group.collapsed ? 'chevron-right' : 'chevron-down'" class="app-group-chevron" />
						<span class="app-group-name">{{ group.name }}</span>
						<span class="app-group-facts">{{ groupFacts(group) }}</span>
					</button>
					<!-- the outcome of the group's last start, stop or restart, readable again -->
					<button v-if="groupRuns[group.id]?.started" class="app-group-menu app-group-result" data-group-result type="button" @click="showGroupRun(group)">
						{{ $t(groupRuns[group.id].finished ? 'Last result' : 'In progress…') }}
					</button>
					<!-- Buefy's items are links without an address: Enter and Space click them, as they would a button -->
					<b-dropdown animation="fade1" aria-role="menu" class="file-dropdown is-glass" position="is-bottom-left" :trigger-tabindex="-1">
						<template #trigger>
							<button :aria-label="$t('Group menu')" class="app-group-menu" data-group-menu type="button">
								<b-icon icon="dots-vertical" />
							</button>
						</template>
						<template v-if="canWrite">
							<b-dropdown-item v-for="action in groupActions" :key="action.id" :data-group-action="action.id" :disabled="Boolean(groupRuns[group.id]?.started && !groupRuns[group.id].finished)" aria-role="menuitem"
								@click="askGroupAction(group, action.id)" @keydown.enter.prevent="$event.target.click()" @keydown.space.prevent="$event.target.click()">
								{{ $t(action.label) }}
							</b-dropdown-item>
							<b-dropdown-item aria-role="menuitem" data-group-update @click="updateGroup(group)" @keydown.enter.prevent="$event.target.click()" @keydown.space.prevent="$event.target.click()">
								{{ $t('Update…') }}
							</b-dropdown-item>
							<hr class="dropdown-divider">
						</template>
						<b-dropdown-item aria-role="menuitem" data-group-rename @click="askRenameGroup(group)" @keydown.enter.prevent="$event.target.click()" @keydown.space.prevent="$event.target.click()">
							{{ $t('Rename') }}
						</b-dropdown-item>
						<b-dropdown-item aria-role="menuitem" class="has-text-danger" data-group-delete @click="askDeleteGroup(group)" @keydown.enter.prevent="$event.target.click()" @keydown.space.prevent="$event.target.click()">
							{{ $t('Delete the group') }}
						</b-dropdown-item>
					</b-dropdown>
				</div>
				<!-- the same drag group as the grid: a card goes from a group to another, or back among the apps -->
				<draggable v-show="!group.collapsed" :id="`app-group-${group.id}`"
					:draggable="draggable"
					:model-value="group.items"
					:move="checkGroupMove"
					v-bind="dragOptions"
					class="app-list is-compact contextmenu-canvas app-group-list"
					item-key="name"
					tag="div"
					@update:model-value="dropInGroup(group.id, $event)">
					<template #item="{ element: item }">
						<div :id="`app-${item.name}`" class="handle" :class="[{ 'is-dashboard-hidden': isHiddenApp(item) }]">
							<app-card :api-widgets="widgetsForApp(item)" :app-groups="groupChoices" :compact="compact" :containers="containers[item.name] || 0" :favorite="isFavorite(item)" :group-id="group.id" :item="item" :memory="memory[item.name] || 0"
								@configApp="showConfigPanel"
								@groupApp="groupApp"
								@importApp="showContainerPanel"
								@toggleFavorite="toggleFavorite"
								@updateState="getList"></app-card>
						</div>
					</template>
				</draggable>
			</section>
		</template>

		<!-- App List Start -->
		<!-- vuedraggable 4 renders the list itself through the item slot and
			throws without one; the skeletons are not list items, so they get
			their own grid while loading. -->
		<draggable v-if="!isLoading"
			v-bind="dragOptions"
			v-model="gridList"
			:draggable="draggable"
			:move="checkMove"
			:class="{ 'is-compact': compact }"
			class="app-list contextmenu-canvas"
			item-key="name"
			tag="div"
			@end="onSortEnd"
			@start="drag = true">
			<!-- App Icon Card Start -->
			<!-- a VM tile is no handle: it is neither dragged nor dropped on -->
			<template #item="{ element: item }">
				<div :id="`app-${item.name}`" :class="[item.vmTile ? 'vm-tile-item' : 'handle', { 'is-dashboard-hidden': isHiddenApp(item) }]">
					<vm-tile v-if="item.vmTile" :vm="item.vm"></vm-tile>
					<app-card v-else :api-widgets="widgetsForApp(item)" :app-groups="groupChoices" :compact="compact" :containers="containers[item.name] || 0" :favorite="isFavorite(item)" :group-id="groupIdOf(item)" :item="item" :memory="memory[item.name] || 0"
						@groupApp="groupApp"
						@toggleFavorite="toggleFavorite"
						@configApp="showConfigPanel"
						@importApp="showContainerPanel"
						@updateState="getList"></app-card>
				</div>
			</template>
			<!-- App Icon Card End -->
		</draggable>
		<div v-else :class="{ 'is-compact': compact }" class="app-list contextmenu-canvas">
			<div v-for="index in skCount" :id="`app-${index}`" :key="`app-${index}`" class="handle">
				<app-card-skeleton :index="index"></app-card-skeleton>
			</div>
		</div>
		<!-- App List End -->

		<!-- the apps left out of the dashboard (an app's Settings > Visibility): the admin's way back to them -->
		<p v-if="$store.getters.isAdmin && hiddenApps.length > 0" class="hidden-apps is-size-7 has-text-sub-04 mt-3">
			{{ $t('Hidden apps: {n}', { n: hiddenApps.length }) }} ·
			<button class="hidden-apps-toggle" type="button" @click="showHidden = !showHidden">
				{{ $t(showHidden ? 'Hide' : 'Show') }}
			</button>
		</p>

		<!-- Three groups, because one heading covered three populations and was a
			wrong instruction for two of them: a container Portainer started is
			managed, and one somebody ran by hand is not an app to rebuild. -->
		<template v-for="group in legacyGroups" :key="group.id">
			<template v-if="group.items.length > 0">
				<div class="title-bar is-flex is-align-items-center mt-2rem mb-5">
					<app-section-title-tip :id="`appTitle-${group.id}`"
						:label="$t(group.label)"
						:title="$t(group.title)"
						class="is-flex-grow-1 has-text-sub-04">
					</app-section-title-tip>
				</div>

				<div :class="{ 'is-compact': compact }" class="app-list contextmenu-canvas">
					<div v-for="item in group.items" :id="`app-${item.name}`" :key="`app-${item.name}`" class="handle">
						<app-card :compact="compact" :is-casa="false"
							:item="item"
							@configApp="showConfigPanel"
							@importApp="showContainerPanel"
							@updateState="getList"></app-card>
					</div>
				</div>
			</template>
		</template>
	</div>
</template>

<script>
import concat from 'lodash/concat'
import escape from 'lodash/escape'
import isEqual from 'lodash/isEqual'
import last from 'lodash/last'
import xor from 'lodash/xor'
import { defineAsyncComponent, reactive } from 'vue'
import draggable from 'vuedraggable'
import { AI_ACCESS_APP_NAME, aiAccessApplication, forgetAIAccess, hasAIAccess } from '@/components/AIAccess/entry'
import { containersByApp, memoryByApp } from '@/components/Apps/appMemory'
import ExternalLinkPanel from '@/components/Apps/ExternalLinkPanel'
import GitAppModal from '@/components/Apps/GitAppModal.vue'
import { withoutContainer } from '@/components/Apps/gitApps'
import { imageUpdateSummary } from '@/components/Apps/imageUpdateSummary'
import UpdateAllModal from '@/components/Apps/UpdateAllModal.vue'
import { FLEET_APP_NAME, fleetApplication, forgetFleet, hasFleet } from '@/components/Fleet/entry'
import { hasLogs, LOGS_APP_NAME, logsApplication } from '@/components/Logs/entry'
import { cardsMixin } from '@/components/moduleCards/cardsMixin'
import { CARD_TEXT } from '@/components/moduleCards/moduleCards'
import { hasMultipass, MULTIPASS_APP_NAME, multipassApplication } from '@/components/Multipass/entry'
import { forgetSecurity, hasSecurity, SECURITY_APP_NAME, securityApplication } from '@/components/Security/entry'
import { STATS_APP_NAME } from '@/components/Stats/entry'
import { createPoller } from '@/components/Stats/poller'
import { forgetVirtualMachines, hasVirtualMachines, listVirtualMachines, VM_APP_NAME, vmApplication, withTimeout } from '@/components/VirtualMachines/entry'
import { signedInAs } from '@/desktop/signedIn'
import events from '@/events/events'
import { APP_STORE_LAUNCH_ID, builtinOpensInNewTab } from '@/mixins/app/appLaunchPreference'
import business_LinkApp from '@/mixins/app/Business_LinkApp'
import business_ShowNewAppTag from '@/mixins/app/Business_ShowNewAppTag'
import { linkTitle } from '@/mixins/app/linkAddress'
import { ice_i18n } from '@/mixins/base/common-i18n'
import { assetUrl } from '@/plugins/assetUrl'
import { openPage } from '@/router/pageTabs'
import { refresh as refreshBackupStatus } from '@/service/backupStatus'
import { followRescan, refresh as refreshVulnScan, vulnScan } from '@/service/vulnScan'
import AppCard from './AppCard.vue'
import AppCardSkeleton from './AppCardSkeleton.vue'
import { addGroup, deleteGroup, GROUPS_KEY, groupView, keepUnshown, putInGroup, readGroups, removeFromGroup, renameGroup, setCollapsed, setShownApps } from './appGroups'
import AppPanel from './AppPanel.vue'
import AppSectionTitleTip from './AppSectionTitleTip.vue'
import { savedSort, saveSort, SORT_LABELS, sortApps, SORTS } from './appSort'
import { isHiddenApp, shownApps, withHiddenApps } from './dashboardHidden'
import GroupActionModal from './GroupActionModal.vue'
import { actionPlan, reached, runGroupAction } from './groupActions'
import { groupLegacyApps } from './legacyApps'

// Syncthing in the app store: the old store numbered its apps, the v2 one names
// them, and asking it for 74 is a 404
const SYNCTHING_STORE_ID = 'syncthing'

// meta_data :: build-in app
const builtInApplications = [
	{
		id: '1',
		name: 'App Store',
		title: {
			en_us: 'App Store',
		},
		icon: assetUrl('/img/app/appstore.svg'),
		status: 'running',
		app_type: 'system',
	},
	{
		id: '2',
		name: 'Files',
		title: {
			en_us: 'Files',
		},
		icon: assetUrl('/img/app/files.svg'),
		status: 'running',
		app_type: 'system',
	},
	{
		id: '3',
		name: STATS_APP_NAME,
		title: {
			en_us: 'Statistics',
		},
		icon: assetUrl('/img/app/stats.svg'),
		status: 'running',
		app_type: 'system',
	},
]

const isSystemApp = app => app.app_type === 'system'
// how long a Security card whose module did not answer waits before it is asked again
const SECURITY_RETRY_MS = 60000
// the same wait for the AI access card
const AI_ACCESS_RETRY_MS = 60000

// how often the lists are read again: an account that cannot write has no bus's events, the owner has them as well
const LIST_REFRESH_MS = 10000

// a tile per VM right after the Virtual Machines card, in whichever list has that card
function withVmTiles(apps, vms) {
	const at = apps.findIndex(app => app.name === VM_APP_NAME)
	if (at < 0 || !vms.length) {
		return apps
	}
	const tiles = vms.map(vm => ({ name: `vm-tile:${vm.id}`, vmTile: true, vm }))
	return [...apps.slice(0, at + 1), ...tiles, ...apps.slice(at + 1)]
}

// A tile per module whose card has a link, like the Logs and Security cards: it opens the module's page in a tab. The colon keeps its name
// (and its place in the saved order) apart from a compose app and from the built-ins.
const MODULE_TILE = 'module:'
// by its link, which only the dashboard sets: a link app's name is free text and can begin with the prefix too
const isModuleTile = app => Boolean(app.moduleLink)
function moduleTiles(cards = [], views = {}) {
	return cards.filter(card => views[card.name]?.link).map(card => ({
		id: `${MODULE_TILE}${card.name}`,
		name: `${MODULE_TILE}${card.name}`,
		title: { en_us: views[card.name].title },
		icon: assetUrl('/img/app/module.svg'),
		status: 'running',
		app_type: 'system',
		moduleLink: views[card.name].link.url,
		moduleOwner: card.foreign ? card.owner : '',
	}))
}

// the compact grid's filters; a link app has no state to be running or stopped in
const FILTERS = {
	all: () => true,
	running: app => app.status === 'running' && app.app_type !== 'LinkApp',
	stopped: app => app.status !== 'running' && app.app_type !== 'LinkApp',
	updates: app => Boolean(app.update_available),
}

const orderConfig = 'app_order'
// a read that has not answered after this long no longer holds the next one back
const LIST_READ_STUCK_MS = 30000
// the names pinned in the compact grid, in the order they were pinned
const favoritesConfig = 'app_favorites'

// a group's start, stop or restart: how long each app is waited for, and how often the grid is read meanwhile
const GROUP_ACTION_WAIT_MS = 90000
const GROUP_ACTION_POLL_MS = 2000

// how often the VM tiles read the VMs again, while the tab is shown
const VM_POLL_MS = 5000

// how often the compact cards read the memory of the apps; the daemon is read twice for it
const MEMORY_POLL_MS = 30000
// how long a read of the VMs may take before it counts as failed
const VM_LIST_MS = 15000
// failed reads in a row after which the tiles go
const VM_POLL_FAILURES = 3

export default {
	components: {
		AppCard,
		Draggable: draggable,
		AppSectionTitleTip,
		AppCardSkeleton,
		// loaded with the first VM: a box without the module never downloads it
		VmTile: defineAsyncComponent(() => import('@/components/VirtualMachines/VmTile.vue')),
	},
	mixins: [business_ShowNewAppTag, business_LinkApp, cardsMixin],
	provide() {
		return {
			openAppStore: this.showInstall,
		}
	},
	props: {
		appWidgets: { type: Array, default: () => [] },
		// beta dashboard: Files and the App Store in their own row above the grid
		systemFirst: {
			type: Boolean,
			default: false,
		},
		// beta dashboard: one row per app (icon, name, state) and a filter by state
		compact: {
			type: Boolean,
			default: false,
		},
	},
	data() {
		return {
			user_id: localStorage.getItem('user_id'),
			appList: [],
			showHidden: false,
			oldAppList: [],
			appConfig: {},
			drag: false,
			isLoading: false,
			isShowing: false,
			importHelpText: 'Click icon to import.',
			appHelpText: 'Drag icons to sort.',
			draggable: '.handle',
			retryCount: 0,
			appListErrorMessage: '',
			// the list shown lacks the grid's apps (the grid failed when it was read)
			gridMissing: false,
			// the order last read or saved: what saving keeps for apps not shown
			savedOrder: [],
			// the cards whose probe has not answered yet: a save keeps their place
			cardsProbing: [],
			// the module tiles: this grid draws no ModuleCard, so each reading of the list reads the cards again (cardsMixin)
			cardsReread: true,
			// the cards were read once: until then a saved order with module tiles in it is not saved again
			cardsKnown: false,
			// the list was read once: the tiles of the cards that come after it have an order to take their place in
			gridRead: false,
			skCount: 0,
			ListRefreshTimer: null,
			isCheckingImages: false,
			// the VMs of the tiles, by title
			vms: [],
			// compact grid: 'all' | 'running' | 'stopped' | 'updates'
			filter: 'all',
			// compact grid: one of SORTS, the browser's choice
			sort: savedSort(),
			sorts: SORTS,
			sortLabels: SORT_LABELS,
			favorites: [],
			// CasaOS#327: the account's groups of apps; written only once they were read, or a failed read would wipe them
			groups: [],
			groupsRead: false,
			// the account the groups were read for: nothing is written to another one (a sign-in in another tab)
			groupsOf: '',
			// the saves of the groups, one after another: the box keeps the last write to finish
			groupSaves: null,
			// the last start, stop or restart of each group, by id: { action, apps, skipped, started, finished, lines }
			groupRuns: {},
			// what the box said of a restart it was asked here, by app name: { ended, error } (CasaOS#327)
			restartNews: {},
			groupActions: [{ id: 'start', label: 'Start all' }, { id: 'stop', label: 'Stop all' }, { id: 'restart', label: 'Restart all' }],
			// compact grid: the bytes each app's containers use, by app name
			memory: {},
			// how many containers each app has, from the same reading (compact cards)
			containers: {},
		}
	},
	computed: {
		canWrite() {
			return this.$store.getters.canWrite
		},
		dragOptions() {
			return {
				animation: 300,
				group: 'description',
				// a filtered grid lacks apps: dragging in it would save an order without them;
				// a sorted one is not the order dragged
				disabled: this.filter !== 'all' || this.sortedView,
				ghostClass: 'ghost',
				// on a touch screen a swipe scrolls the grid: only a long press starts a drag; a mouse drags at once
				delay: 300,
				delayOnTouchOnly: true,
				touchStartThreshold: 8,
				// a VM tile starts no drag; its click still goes through
				filter: '.vm-tile-item',
				preventOnFilter: false,
			}
		},
		// The grid as drawn: the apps, and a tile per VM right after the Virtual
		// Machines card. The tiles are not apps: what is dragged comes back here
		// without them, so the saved order never has them, and they go back after
		// their card.
		// With the System row (beta dashboard) the built-ins leave the grid the same
		// way: appList, and so the saved order, keeps them first. The tiles follow
		// their card into that row (systemApps).
		gridList: {
			get() {
				const all = this.systemFirst ? this.appList.filter(app => !isSystemApp(app)) : this.appList
				let apps = shownApps(all, this.showHidden)
				if (this.sortedView) {
					apps = sortApps(apps, this.sort, { title: app => ice_i18n(app.title) || app.name, memory: this.memory })
				}
				if (this.filter !== 'all') {
					return apps.filter(FILTERS[this.filter])
				}
				if (this.groupsShown) {
					apps = apps.filter(app => !this.groupIdOf(app))
				}
				return withVmTiles(apps, this.vms)
			},
			set(list) {
				if (this.filter !== 'all' || this.sortedView) {
					return
				}
				const system = this.systemFirst ? this.appList.filter(isSystemApp) : []
				const dragged = list.filter(item => !item.vmTile)
				if (!this.groupsShown) {
					this.appList = withHiddenApps(concat(system, dragged), this.appList, this.showHidden)
					return
				}
				// the apps of the groups are not in this list: each keeps its place in the order. An app dropped here from a group leaves it.
				const names = dragged.map(app => app.name)
				const fromGroup = dragged.filter(app => this.groupIdOf(app))
				const byName = new Map(this.appList.map(app => [app.name, app]))
				const rest = this.appList.filter(app => !system.includes(app)).map(app => app.name)
				this.appList = concat(system, keepUnshown(names, rest).map(name => byName.get(name)).filter(Boolean))
				if (fromGroup.length > 0) {
					this.saveGroups(fromGroup.reduce((groups, app) => removeFromGroup(groups, app.name), this.groups))
					this.saveSortData()
				}
			},
		},
		// a sort other than the custom order, on the compact grid only (the classic grid has no menu)
		sortedView() {
			return this.compact && this.sort !== 'custom'
		},
		// the System row as drawn: the Virtual Machines card is there, so its tiles are too
		systemApps() {
			return this.systemFirst ? withVmTiles(this.appList.filter(isSystemApp), this.vms) : []
		},
		// a pinned app that is gone (uninstalled) is skipped, and forgotten at the next pin
		favoriteApps() {
			return shownApps(this.favorites.map(name => this.appList.find(app => app.name === name && !isSystemApp(app))).filter(Boolean), this.showHidden)
		},
		// the groups on the compact grid, on the whole list in its own order only: elsewhere the grid stays flat
		groupsShown() {
			return this.compact && this.groupsRead && this.groups.length > 0 && this.filter === 'all' && !this.sortedView
		},
		// what a group can hold: what the grid shows but the System row (no system app is ever in a group)
		groupedView() {
			return groupView(this.groups, shownApps(this.appList.filter(app => !isSystemApp(app)), this.showHidden))
		},
		// what a card's menu offers to put it in; none until the groups were read
		groupChoices() {
			return this.compact && this.groupsRead ? this.groups.map(({ id, name }) => ({ id, name })) : null
		},
		favoriteDragOptions() {
			return { ...this.dragOptions, group: 'favorites', disabled: false }
		},
		// the apps the admin left out of the dashboard; only the admin is offered to see them
		hiddenApps() {
			return this.appList.filter(isHiddenApp)
		},
		filterOptions() {
			const apps = shownApps(this.appList.filter(app => !isSystemApp(app)), this.showHidden)
			const labels = { all: 'All', running: 'Running', stopped: 'Stopped', updates: 'Updates' }
			return Object.keys(FILTERS).map(id => ({
				id,
				label: this.$t(labels[id]),
				count: apps.filter(FILTERS[id]).length,
			}))
		},
		hasVmCard() {
			return this.appList.some(app => app.name === VM_APP_NAME)
		},
		showDragTip() {
			return this.draggable === '.handle'
		},
		exsitingAppsShow() {
			return this.$store.state.existingAppsSwitch
		},
		// The backend already tells these apart -- app_type, compose_project and
		// is_uncontrolled are all on the grid item. This only reads them.
		legacyGroups() {
			const groups = groupLegacyApps(this.oldAppList)
			return [
				{ id: 'rebuild', items: groups.rebuild, label: 'To be rebuilt.', title: 'Legacy app (To be rebuilt).' },
				{ id: 'elsewhere', items: groups.managedElsewhere, label: 'Running, but managed outside CasaOS.', title: 'Managed elsewhere.' },
				{ id: 'loose', items: groups.loose, label: 'Containers nothing here manages.', title: 'Unmanaged containers.' },
			]
		},
	},
	watch: {
		appList(list) {
			if (this.compact) {
				const apps = list.filter(app => app.app_type === 'v2app' && !isHiddenApp(app))
				this.$emit('composeApps', apps.map(app => ({ name: app.name, title: ice_i18n(app.title) || app.name })))
			}
		},
		sort(value) {
			saveSort(value)
		},
		// the tiles come with the card, not at the next read
		hasVmCard() {
			this.pollVms()
		},
	},
	created() {
		if (this.compact) {
			this.loadFavorites()
			this.loadGroups()
		}
		this.getList()
		this.draggable = this.isMobile() ? '' : '.handle'
		this.$EventBus.$on(events.OPEN_APP_STORE_AND_GOTO_SYNCTHING, () => {
			this.showInstall(SYNCTHING_STORE_ID)
		})

		this.$EventBus.$on(events.RELOAD_APP_LIST, this.reloadList)

		this.$EventBus.$on(events.MODULES_CHANGED, this.syncVmCard)
		this.$EventBus.$on(events.MODULES_CHANGED, this.syncSecurityCard)
		this.$EventBus.$on(events.MODULES_CHANGED, this.syncAIAccessCard)
		this.$EventBus.$on(events.FLEET_CHANGED, this.syncFleetCard)

		this.startListTimer()

		// the VM tiles' polling: plain fields, not data, as nothing is drawn from them
		this.vmPollStopped = false
		this.vmPolling = false
		this.vmPollTimer = null
		this.vmFailures = 0
		document.addEventListener('visibilitychange', this.onVisibility)
		this.pollVms()

		if (this.compact) {
			// silent on failure: a card without its memory is a card all the same
			this.memoryPoller = createPoller({
				intervalMs: MEMORY_POLL_MS,
				// the service client brings the router and the store with it: loaded when the poll runs
				run: () => import('@/service/stats').then(({ statsApi }) => statsApi.list('app_management')).then((raw) => {
					this.memory = memoryByApp(raw)
					this.containers = containersByApp(raw)
				}),
			})
			this.memoryPoller.start()
		}
	},
	beforeUnmount() {
		this.$EventBus.$off(events.OPEN_APP_STORE_AND_GOTO_SYNCTHING)
		this.$EventBus.$off(events.RELOAD_APP_LIST, this.reloadList)
		this.$EventBus.$off(events.MODULES_CHANGED, this.syncVmCard)
		this.$EventBus.$off(events.MODULES_CHANGED, this.syncSecurityCard)
		this.$EventBus.$off(events.MODULES_CHANGED, this.syncAIAccessCard)
		this.$EventBus.$off(events.FLEET_CHANGED, this.syncFleetCard)
		window.removeEventListener('resize', this.getSkCount)

		clearInterval(this.ListRefreshTimer)
		this.unmounting = true
		clearTimeout(this.securityRetry)
		clearTimeout(this.aiAccessRetry)

		this.vmPollStopped = true
		clearTimeout(this.vmPollTimer)
		this.memoryPoller?.stop()
		document.removeEventListener('visibilitychange', this.onVisibility)
	},
	mounted() {
		window.addEventListener('resize', this.getSkCount)
		this.getSkCount()
	},
	methods: {
		widgetsForApp(item) {
			return item.app_type === 'v2app' ? this.appWidgets.filter(widget => widget.appName === item.name) : []
		},
		isHiddenApp,
		// a method, not an arrow, so the grid that goes takes its listener with it (Home and DashboardBeta key it by the access)
		reloadList() {
			this.getList()
		},
		// The lists are read every 10 s; the owner's follow the bus as well, an account that cannot write has none. Neither reads
		// while the page is hidden: each reading costs Docker, which kept dockerd and containerd busy for a dashboard nobody was
		// looking at, and every 5 s for one left open (CasaOS#223). Both read at once when it is shown again.
		startListTimer() {
			clearInterval(this.ListRefreshTimer)
			this.ListRefreshTimer = setInterval(() => {
				// a read still on its way is not asked again
				if (document.hidden || Date.now() - this.listReading < LIST_READ_STUCK_MS) {
					return
				}
				this.getList()
				// the tiles' backup badges: the service reads at most once a minute, whoever asks
				if (this.$store.getters.canReadModule('backups')) {
					refreshBackupStatus()
				}
			}, LIST_REFRESH_MS)
		},

		// the built-in cards of the rights of the account: the store and the files are not a user's
		builtInsOf(apps) {
			return apps.filter(app => (app.name === 'App Store' ? this.canWrite : app.name === 'Files' ? this.$store.getters.canReadModule('files') : true))
		},

		// silent on failure: no favorites is a fine state, and the grid shows all the same
		loadFavorites() {
			this.$api.users.getCustomStorage(favoritesConfig)
				.then((res) => {
					this.favorites = res.data.data.data || []
				})
				.catch(() => {})
		},

		// the new order of the pinned apps, as the drag leaves it
		reorderFavorites(apps) {
			this.favorites = apps.map(app => app.name)
			this.$api.users.setCustomStorage(favoritesConfig, { data: this.favorites })
		},

		// CasaOS#327: read once, for the account signed in; a failed read leaves the groups unread, and nothing is
		// written over them
		loadGroups() {
			const account = this.$store?.state?.user?.username
			if (!signedInAs(account)) {
				return Promise.resolve()
			}
			return this.$api.users.getCustomStorage(GROUPS_KEY)
				.then((res) => {
					if (!signedInAs(account)) {
						return
					}
					this.groups = readGroups(res.data.data.data)
					this.groupsOf = account
					this.groupsRead = true
				})
				.catch(() => {})
		},

		saveGroups(groups) {
			if (!this.groupsRead || !signedInAs(this.groupsOf)) {
				return
			}
			this.groups = groups
			// one save after another, in the order of the changes; a failed save is said: the groups on screen are not
			// the ones the box keeps
			this.groupSaves = Promise.resolve(this.groupSaves).then(() => {
				if (!signedInAs(this.groupsOf)) {
					return
				}
				return this.$api.users.setCustomStorage(GROUPS_KEY, { data: groups }).catch((error) => {
					this.messageBusToast(this.$t('The groups could not be saved: {reason}', { reason: error?.response?.data?.message || error?.message || error }), 'is-danger')
				})
			})
			return this.groupSaves
		},

		groupIdOf(app) {
			return this.groups.find(group => group.apps.includes(app.name))?.id || ''
		},

		// what the header says of a group: how many apps it shows, how many run (a link has no state)
		groupFacts(group) {
			const count = group.items.length
			const running = group.items.filter(FILTERS.running).length
			return `${this.$t(count === 1 ? '{count} app' : '{count} apps', { count })} · ${this.$t('{count} running', { count: running })}`
		},

		foldGroup(group) {
			this.saveGroups(setCollapsed(this.groups, group.id, !group.collapsed))
		},

		// a drag left the group with these apps shown, in this order: the ones it took away left it
		dropInGroup(id, items) {
			const before = this.groupedView.groups.find(group => group.id === id)?.items.map(app => app.name) || []
			const shown = items.map(app => app.name)
			this.saveGroups(setShownApps(this.groups, id, shown, before.filter(name => !shown.includes(name))))
		},

		// a VM tile is no app: it goes in no group
		checkGroupMove(evt) {
			return !evt.draggedContext?.element?.vmTile && !evt.relatedContext?.element?.vmTile
		},

		// from a card's menu: a group's id, '' to take it out, 'new' to name a new group for it
		groupApp({ item, id }) {
			if (id === 'new') {
				this.askGroupName('', (name) => {
					const added = addGroup(this.groups, name)
					this.saveGroups(putInGroup(added.groups, item.name, added.id))
				}, () => this.focusIn(`#app-${CSS.escape(item.name)} .app-card`))
				return
			}
			this.saveGroups(id ? putInGroup(this.groups, item.name, id) : removeFromGroup(this.groups, item.name))
		},

		askRenameGroup(group) {
			this.askGroupName(group.name, name => this.saveGroups(renameGroup(this.groups, group.id, name)), () => this.focusIn(`[data-app-group="${CSS.escape(group.id)}"] [data-group-menu]`))
		},

		askDeleteGroup(group) {
			const back = () => this.focusIn(`[data-app-group="${CSS.escape(group.id)}"] [data-group-menu]`, '.apps-title-bar button')
			this.$buefy.dialog.confirm({
				title: this.$t('Delete the group {name}?', { name: group.name }),
				message: this.$t('Its apps stay installed and go back among the apps with no group.'),
				type: 'is-danger',
				confirmText: this.$t('Delete the group'),
				cancelText: this.$t('Cancel'),
				trapFocus: true,
				onConfirm: () => {
					this.saveGroups(deleteGroup(this.groups, group.id))
					back()
				},
				onCancel: back,
			})
		},

		// a group's name: not empty, 60 characters at most; `done` puts the focus back where the dialog was opened from
		askGroupName(value, save, done) {
			this.$buefy.dialog.prompt({
				message: this.$t(value ? 'New name of the group' : 'Name of the new group'),
				inputAttrs: { maxlength: 60, required: true, value },
				confirmText: this.$t(value ? 'Rename' : 'Create'),
				cancelText: this.$t('Cancel'),
				trapFocus: true,
				onConfirm: (name) => {
					if (name.trim()) {
						save(name)
					}
					done()
				},
				onCancel: done,
			})
		},

		// CasaOS#327: a whole group started, stopped or restarted, after a list to confirm. The apps are asked one after
		// another, here, and each waited for (groupActions.js); the window shows each outcome and can be opened again.
		askGroupAction(group, action) {
			const current = this.groupRuns[group.id]
			if (current?.started && !current.finished) {
				return this.showGroupRun(group)
			}
			const items = this.groupedView.groups.find(item => item.id === group.id)?.items || []
			const plan = actionPlan(items, action)
			const title = app => ice_i18n(app.title) || app.name
			this.groupRuns = {
				...this.groupRuns,
				[group.id]: reactive({ action, groupName: group.name, apps: plan.apps.map(app => ({ ...app, title: title(app) })), skipped: plan.skipped.map(title), started: false, finished: false, lines: [] }),
			}
			this.showGroupRun(group)
		},

		showGroupRun(group) {
			const run = this.groupRuns[group.id]
			const modal = this.$buefy.modal.open({
				component: GroupActionModal,
				hasModalCard: true,
				trapFocus: true,
				canCancel: ['escape', 'outside'],
				scroll: 'keep',
				animation: 'zoom-in',
				props: { groupName: run.groupName, action: run.action, apps: run.apps, skipped: run.skipped, run },
				events: {
					confirm: () => this.startGroupRun(run),
				},
				onClose: () => this.focusIn(`[data-app-group="${CSS.escape(group.id)}"] [data-group-menu]`, '.apps-title-bar button'),
			})
			return modal
		},

		async startGroupRun(run) {
			if (run.started) {
				return
			}
			run.started = true
			try {
				await runGroupAction(run.apps, run.action, {
					call: (name, action) => {
						delete this.restartNews[name]
						return this.$openAPI.appManagement.compose.setComposeAppStatus(name, action)
					},
					settled: (name, action) => this.waitForApp(name, action),
					statusOf: name => this.readGrid().then(apps => apps?.find(item => item.name === name)?.status),
					aborted: () => this.unmounting,
				}, run.lines)
			} finally {
				run.finished = true
				this.getList()
			}
		},

		// The route answers before the app has moved: the grid is read again until the app got there, for a while.
		// A restarting app still reads running, so a restart counts as over only once the box said it ended (its
		// app:restart-end event), or the grid saw the app down, or the box was out of reach (the page went through it).
		async waitForApp(name, action) {
			const deadline = Date.now() + GROUP_ACTION_WAIT_MS
			let wentDown = false
			while (Date.now() < deadline && !this.unmounting) {
				await new Promise(resolve => setTimeout(resolve, GROUP_ACTION_POLL_MS))
				const apps = await this.readGrid()
				const news = this.restartNews[name]
				if (action === 'restart' && news?.error) {
					throw new Error(news.error)
				}
				const app = apps?.find(item => item.name === name)
				wentDown ||= !apps || (app && app.status !== 'running')
				if (app && reached(action, app.status) && (action !== 'restart' || news?.ended || wentDown)) {
					return
				}
			}
			throw new Error(this.$t('It did not get there within {seconds} s: its logs may say why.', { seconds: GROUP_ACTION_WAIT_MS / 1000 }))
		},

		// the apps of the grid, or null when the box could not be read
		readGrid() {
			return this.$openAPI.appGrid.getAppGrid().then(res => res.data.data || []).catch(() => null)
		},

		// the window of Update every app, with only the apps of the group ticked
		updateGroup(group) {
			const items = this.groupedView.groups.find(item => item.id === group.id)?.items || []
			this.$buefy.modal.open({
				component: UpdateAllModal,
				hasModalCard: true,
				trapFocus: true,
				canCancel: ['escape'],
				scroll: 'keep',
				animation: 'zoom-in',
				props: { only: items.map(app => app.name) },
				onClose: () => this.focusIn(`[data-app-group="${CSS.escape(group.id)}"] [data-group-menu]`, '.apps-title-bar button'),
			})
		},

		// the focus back on the first of these that is there, once the page has been drawn again
		focusIn(...selectors) {
			this.$nextTick(() => {
				const target = selectors.map(selector => this.$el.querySelector?.(selector)).find(Boolean)
				target?.focus()
			})
		},

		isFavorite(app) {
			return this.favorites.includes(app.name)
		},

		toggleFavorite(app) {
			const names = this.isFavorite(app) ? this.favorites.filter(name => name !== app.name) : [...this.favorites, app.name]
			// the names of apps no longer there go with the change
			const known = new Set(this.appList.map(item => item.name))
			this.favorites = names.filter(name => known.has(name))
			this.$api.users.setCustomStorage(favoritesConfig, { data: this.favorites })
		},

		// the second line of a system card (beta dashboard): what is worth knowing at a glance
		systemSubtitle(app) {
			const updates = this.appList.filter(item => item.update_available).length
			switch (app.name) {
				case 'App Store':
					return updates > 0 ? this.$t('Updates: {count}', { count: updates }) : this.$t('App catalogue')
				case 'Files':
					return this.$t('Your files')
				case STATS_APP_NAME:
					return this.$t('CPU, memory, disks')
				case LOGS_APP_NAME:
					return this.$t('System and app logs')
				case AI_ACCESS_APP_NAME:
					return this.$t('Connect AI assistants')
				case SECURITY_APP_NAME: {
					const flagged = Object.values(vulnScan.apps).filter(item => item.actionable).length
					return flagged > 0 ? this.$t('Apps to update: {count}', { count: flagged }) : this.$t('Vulnerability scan')
				}
				case VM_APP_NAME:
					return this.vms.length > 0 ? this.$t('VMs: {count}', { count: this.vms.length }) : this.$t('Virtual Machines')
				case MULTIPASS_APP_NAME:
					return this.$t('Ubuntu VMs')
				default:
					// a module tile: who made it, for a module that is not ours
					return app.moduleOwner ? this.$t(CARD_TEXT.owner, { owner: app.moduleOwner }) : ''
			}
		},

		/**
		 * @description: Ask every app's registry whether its image has moved, then
		 * reload the grid so the badges reflect the answer. One network round trip
		 * per distinct image, which is why this is a button and not something the
		 * grid does on its own.
		 */
		// Every app at once: the menu item is the first click, the list in the
		// dialog the second, and the run is the box's own once confirmed.
		showUpdateAll() {
			this.$buefy.modal.open({
				component: UpdateAllModal,
				hasModalCard: true,
				trapFocus: true,
				canCancel: ['escape'],
				scroll: 'keep',
				animation: 'zoom-in',
			})
		},

		// An app built from its own repository. Only the dialog's buttons close it:
		// its Cancel deletes an app registered and never deployed, which escape or a
		// click outside would leave behind, holding its name.
		showGitApp() {
			this.$buefy.modal.open({
				component: GitAppModal,
				hasModalCard: true,
				trapFocus: true,
				canCancel: [],
				scroll: 'keep',
				animation: 'zoom-in',
			})
		},

		async checkImageUpdates() {
			if (this.isCheckingImages) {
				return
			}
			this.isCheckingImages = true

			try {
				// The shared instance gives up after a minute; this fans out one round
				// trip per distinct image, so a host with a long app list would be cut
				// off mid-check and the work thrown away with it.
				const result = await this.$openAPI.appManagement.app
					.checkImageUpdates({ timeout: 5 * 60 * 1000 })
					.then(res => res.data.data)

				await this.getList()

				for (const toast of imageUpdateSummary(result)) {
					this.$buefy.toast.open({
						message: escape(this.$t(toast.message, toast.params)),
						type: toast.type,
						// a toast that names apps and reasons needs longer than an acknowledgement
						duration: toast.duration || undefined, // undefined is Buefy's own length
					})
				}
			} catch (error) {
				console.error(error)
				this.$buefy.toast.open({
					message: this.$t('Could not check for image updates.'),
					type: 'is-danger',
				})
			} finally {
				this.isCheckingImages = false
			}
		},

		isMobile() {
			const userAgent = navigator.userAgent
			const mobileRegex
				= /(phone|pad|pod|iPhone|iPod|ios|iPad|Android|Mobile|BlackBerry|IEMobile|MQQBrowser|JUC|Fennec|wOSBrowser|BrowserNG|WebOS|Symbian|Windows Phone)/i
			const isMobile = mobileRegex.exec(userAgent)
			return isMobile !== null
		},

		getSkCount() {
			const windowWidth = window.innerWidth
			if (windowWidth < 1024) {
				this.skCount = 4
			} else if (windowWidth < 1216) {
				this.skCount = 6
			} else if (windowWidth < 1408) {
				this.skCount = 8
			} else {
				this.skCount = 10
			}
		},

		/**
		 * @description: Fetch the list of installed apps
		 * @return {*} void
		 */
		async getList() {
			this.listReading = Date.now()
			try {
				// a failing grid (Docker not up yet: fresh box, no data disk) must not
				// hide the built-in and link apps: show those, read the grid again
				let gridFailed = false
				const orgAppList = await this.$openAPI.appGrid.getAppGrid()
					.then(res => res.data.data || [])
					.catch((error) => {
						console.error(error)
						gridFailed = true
						return []
					})
				// read every 5 s: a passing failure keeps the apps already shown
				if (gridFailed && this.appList.length > 0) {
					this.isLoading = false
					this.retryList()
					return
				}
				const orgOldAppList = []
				const orgNewAppList = []
				orgAppList.forEach((item) => {
					item.hostname = item.hostname || this.$baseIp
					// Container app does not have icon.
					item.icon = item.icon || assetUrl('/img/app/default.svg')
					if (item.app_type === 'v1app' || item.app_type === 'container') {
						orgOldAppList.push(item)
					} else {
						orgNewAppList.push(item)
					}
				})
				this.oldAppList = orgOldAppList

				const listLinkApp = await this.getLinkAppList()
				listLinkApp.forEach((item) => {
					// linkApp does not have title.
					item.title = {
						en_us: linkTitle(item),
					}
				})
				// the virtual machines join Files where the module answers. The grid
				// does not wait for the probe: the card is added when it answers, and a
				// list read again keeps the card it already shows.
				// a card of a module the account may no longer read (the role changed) is dropped here
				const hasVmCard = this.$store.getters.canReadModule('vm') && this.appList.some(app => app.name === VM_APP_NAME)
				const vmApps = hasVmCard ? [vmApplication()] : []
				// the Fleet card the same way, where the core says this box is a master. Its page reads every box through the relay,
				// which is the owner's: the "fleet" module of an account shows the boxes on the dashboard, not this card
				const hasFleetCard = this.canWrite && this.appList.some(app => app.name === FLEET_APP_NAME)
				const fleetApps = hasFleetCard ? [fleetApplication()] : []
				const hasMultipassCard = this.canWrite && this.appList.some(app => app.name === MULTIPASS_APP_NAME)
				const multipassApps = hasMultipassCard ? [multipassApplication()] : []
				// the Logs card the same way, where AppManagement keeps logs
				const hasLogsCard = this.appList.some(app => app.name === LOGS_APP_NAME)
				const logsApps = hasLogsCard ? [logsApplication()] : []
				// the Security card the same way, where the vulnerability scan module answers; its routes are the administrator's
				const hasSecurityCard = this.canWrite && this.appList.some(app => app.name === SECURITY_APP_NAME)
				const securityApps = hasSecurityCard ? [securityApplication()] : []
				// the AI access card the same way, where the MCP module answers; its routes are the administrator's
				const hasAIAccessCard = this.canWrite && this.appList.some(app => app.name === AI_ACCESS_APP_NAME)
				const aiAccessApps = hasAIAccessCard ? [aiAccessApplication()] : []
				// all app list
				const casaAppList = concat(this.builtInsOf(builtInApplications), vmApps, fleetApps, multipassApps, logsApps, securityApps, aiAccessApps, orgNewAppList, listLinkApp)
				// get app sort info.
				const lateSortList = await this.$api.users
					.getCustomStorage(orderConfig)
					.then(res => res.data.data.data || [])

				this.savedOrder = lateSortList
				// the module tiles as the cards were last read, after the last wait: a reading of the cards may have come meanwhile
				this.appList = this.sortApps(concat(casaAppList, moduleTiles(this.moduleCards, this.cardViews)), lateSortList)
				this.gridMissing = gridFailed
				this.gridRead = true
				// a module tile is known once the cards are read (cardsRead), and an account that is not the admin has none. The admin whose
				// role is not confirmed yet waits for the cards too: cardsAllowed is false until then, and would let the order be saved without them
				const hasModuleTiles = this.$store.getters.isAdmin !== true || this.cardsKnown || !lateSortList.some(name => name.startsWith(MODULE_TILE))
				// a saved order that has the card is saved again only once the probe
				// has answered, or the card would lose its place; without the grid's
				// apps, saving would drop them from the order
				if (!gridFailed && (hasVmCard || !lateSortList.includes(VM_APP_NAME)) && (hasFleetCard || !lateSortList.includes(FLEET_APP_NAME)) && (hasMultipassCard || !lateSortList.includes(MULTIPASS_APP_NAME)) && (hasLogsCard || !lateSortList.includes(LOGS_APP_NAME)) && (hasSecurityCard || !lateSortList.includes(SECURITY_APP_NAME)) && (hasAIAccessCard || !lateSortList.includes(AI_ACCESS_APP_NAME)) && hasModuleTiles) {
					this.saveSortIfChanged(lateSortList)
				}
				// the cards of the modules the account may read: the others are neither probed nor shown
				if (!hasVmCard && this.$store.getters.canReadModule('vm')) {
					this.addVmCardWhenThere(lateSortList)
				}
				if (!hasFleetCard && this.canWrite) {
					this.addFleetCardWhenThere(lateSortList)
				}
				if (!hasMultipassCard && this.canWrite) {
					this.addMultipassCardWhenThere(lateSortList)
				}
				if (!hasLogsCard) {
					this.addLogsCardWhenThere(lateSortList)
				}
				if (!hasSecurityCard && this.canWrite) {
					this.addSecurityCardWhenThere(lateSortList)
				}
				if (!hasAIAccessCard && this.canWrite) {
					this.addAIAccessCardWhenThere(lateSortList)
				}

				this.isLoading = false
				if (gridFailed) {
					this.retryList()
				} else {
					this.retryCount = 0
					this.appListErrorMessage = ''
				}
			} catch (error) {
				console.error(error)
				this.isLoading = true
				this.retryList()
			} finally {
				this.listReading = 0
			}
		},

		retryList() {
			if (this.retryCount < 5) {
				setTimeout(() => {
					this.retryCount++
					this.getList()
				}, 2000)
			} else if (!this.appListErrorMessage) {
				// once per failure: the list is still read every 5 s
				this.appListErrorMessage = 'Failed to get app list.'
				this.$buefy.toast.open({
					message: this.$t(`Failed to load apps, please refresh later.`),
					type: 'is-danger',
				})
			}
		},

		/**
		 * @description:
		 * @param {Array} oriList
		 * @param {Array} newList
		 * @return {*}
		 */
		getNewSortList(oriList, newList) {
			const xorList = xor(oriList, newList)
			// xorList.reverse()
			return concat(oriList, xorList)
		},

		// The apps in the saved order, those it does not have yet at the end.
		sortApps(apps, savedOrder) {
			const names = apps.map(app => app.name)
			const order = savedOrder.filter(name => names.includes(name))
				.concat(names.filter(name => !savedOrder.includes(name)))
			return apps.sort((app1, app2) => order.indexOf(app1.name) - order.indexOf(app2.name))
		},

		saveSortIfChanged(savedOrder) {
			// against what a save would write: it keeps the saved apps not shown, such as an uninstalled one
			if (!isEqual(savedOrder, keepUnshown(this.appList.map(app => app.name), savedOrder))) {
				this.saveSortData()
			}
		},

		// Adds the Virtual Machines card at its saved place once the probe says the
		// module is there.
		// A module was installed or removed: ask the gateway again, then add the
		// card or take it away, without the page being reloaded.
		syncVmCard() {
			forgetVirtualMachines()
			return hasVirtualMachines().then((available) => {
				const has = this.appList.some(app => app.name === VM_APP_NAME)
				if (available && !has) {
					this.appList = this.sortApps(concat(this.appList, vmApplication()), [])
				} else if (!available && has) {
					this.appList = this.appList.filter(app => app.name !== VM_APP_NAME)
				}
			})
		},

		// This box became, or stopped being, a master: ask the core again, then add
		// the Fleet card or take it away, without the page being reloaded.
		syncFleetCard() {
			forgetFleet()
			return hasFleet().then((available) => {
				const has = this.appList.some(app => app.name === FLEET_APP_NAME)
				if (available && !has) {
					this.appList = this.sortApps(concat(this.appList, fleetApplication()), [])
				} else if (!available && has) {
					this.appList = this.appList.filter(app => app.name !== FLEET_APP_NAME)
				}
			})
		},

		// The cards of the modules were read (cardsMixin): their tiles come, go or change at their saved place. Nothing is saved here: the
		// next reading of the list saves the order, as it does for the other cards, once it has every app.
		cardsRead() {
			this.cardsKnown = true
			if (!this.gridRead) {
				return
			}
			const tiles = moduleTiles(this.moduleCards, this.cardViews)
			if (!isEqual(tiles, this.appList.filter(isModuleTile))) {
				this.appList = this.sortApps(concat(this.appList.filter(app => !isModuleTile(app)), tiles), this.savedOrder)
			}
		},

		// Runs a card's probe; until it answers, a save keeps the card's saved place.
		probeCard(name, probe) {
			this.cardsProbing.push(name)
			return probe().finally(() => {
				this.cardsProbing.splice(this.cardsProbing.indexOf(name), 1)
			})
		},

		addMultipassCardWhenThere(savedOrder) {
			return this.probeCard(MULTIPASS_APP_NAME, hasMultipass).then((available) => {
				if (available && !this.appList.some(app => app.name === MULTIPASS_APP_NAME)) {
					this.appList = this.sortApps(concat(this.appList, multipassApplication()), savedOrder)
					this.saveSortIfChanged(savedOrder)
				} else if (!available && savedOrder.includes(MULTIPASS_APP_NAME)) {
					this.saveSortIfChanged(savedOrder)
				}
			})
		},

		// Adds the Fleet card at its saved place once the core says master.
		addFleetCardWhenThere(savedOrder) {
			return this.probeCard(FLEET_APP_NAME, hasFleet).then((available) => {
				if (available && !this.appList.some(app => app.name === FLEET_APP_NAME)) {
					this.appList = this.sortApps(concat(this.appList, fleetApplication()), savedOrder)
					this.saveSortIfChanged(savedOrder)
				} else if (!available && savedOrder.includes(FLEET_APP_NAME)) {
					this.saveSortIfChanged(savedOrder)
				}
			})
		},

		// Adds the Logs card at its saved place once AppManagement says it keeps logs.
		addLogsCardWhenThere(savedOrder) {
			return this.probeCard(LOGS_APP_NAME, hasLogs).then((available) => {
				if (available && !this.appList.some(app => app.name === LOGS_APP_NAME)) {
					this.appList = this.sortApps(concat(this.appList, logsApplication()), savedOrder)
					this.saveSortIfChanged(savedOrder)
				} else if (!available && savedOrder.includes(LOGS_APP_NAME)) {
					this.saveSortIfChanged(savedOrder)
				}
			})
		},

		// Adds the Security card at its saved place once the vulnerability scan module answers. A
		// module that did not answer (a scan holding it up) is asked again a minute later: the
		// card used to stay away until the page was reloaded, and its saved place is kept meanwhile.
		addSecurityCardWhenThere(savedOrder) {
			clearTimeout(this.securityRetry)
			return this.probeCard(SECURITY_APP_NAME, hasSecurity).then((available) => {
				if (available && !this.appList.some(app => app.name === SECURITY_APP_NAME)) {
					this.appList = this.sortApps(concat(this.appList, securityApplication()), savedOrder)
					this.saveSortIfChanged(savedOrder)
				} else if (available === null && !this.unmounting) {
					this.securityRetry = setTimeout(() => this.addSecurityCardWhenThere(savedOrder), SECURITY_RETRY_MS)
				} else if (!available && savedOrder.includes(SECURITY_APP_NAME)) {
					this.saveSortIfChanged(savedOrder)
				}
			})
		},

		// A module was installed or removed: the Security card comes or goes without a reload, and
		// the apps' cards read the scans again (the module scans right after its install).
		syncSecurityCard() {
			if (!this.canWrite) {
				return Promise.resolve()
			}
			forgetSecurity()
			return hasSecurity().then((available) => {
				const has = this.appList.some(app => app.name === SECURITY_APP_NAME)
				if (available && !has) {
					this.appList = this.sortApps(concat(this.appList, securityApplication()), [])
				} else if (available === false && has) {
					// a module that did not answer for now keeps its card
					this.appList = this.appList.filter(app => app.name !== SECURITY_APP_NAME)
				}
				return refreshVulnScan({ force: true })
			})
		},

		// Adds the AI access card at its saved place once the MCP module answers. A module that did
		// not answer is asked again a minute later, its saved place kept meanwhile (as the Security card).
		addAIAccessCardWhenThere(savedOrder) {
			clearTimeout(this.aiAccessRetry)
			return this.probeCard(AI_ACCESS_APP_NAME, hasAIAccess).then((available) => {
				if (available && !this.appList.some(app => app.name === AI_ACCESS_APP_NAME)) {
					this.appList = this.sortApps(concat(this.appList, aiAccessApplication()), savedOrder)
					this.saveSortIfChanged(savedOrder)
				} else if (available === null && !this.unmounting) {
					this.aiAccessRetry = setTimeout(() => this.addAIAccessCardWhenThere(savedOrder), AI_ACCESS_RETRY_MS)
				} else if (!available && savedOrder.includes(AI_ACCESS_APP_NAME)) {
					this.saveSortIfChanged(savedOrder)
				}
			})
		},

		// A module was installed or removed: the AI access card comes or goes without a reload.
		syncAIAccessCard() {
			if (!this.canWrite) {
				return Promise.resolve()
			}
			forgetAIAccess()
			return hasAIAccess().then((available) => {
				const has = this.appList.some(app => app.name === AI_ACCESS_APP_NAME)
				if (available && !has) {
					this.appList = this.sortApps(concat(this.appList, aiAccessApplication()), [])
				} else if (available === false && has) {
					// a module that did not answer for now keeps its card
					this.appList = this.appList.filter(app => app.name !== AI_ACCESS_APP_NAME)
				}
			})
		},

		// a save while apps are missing keeps their saved place (saveSortData)
		addVmCardWhenThere(savedOrder) {
			return this.probeCard(VM_APP_NAME, hasVirtualMachines).then((available) => {
				if (available && !this.appList.some(app => app.name === VM_APP_NAME)) {
					this.appList = this.sortApps(concat(this.appList, vmApplication()), savedOrder)
					this.saveSortIfChanged(savedOrder)
				} else if (!available && savedOrder.includes(VM_APP_NAME)) {
					this.saveSortIfChanged(savedOrder)
				}
			})
		},

		// The VMs of the tiles, read again every few seconds while the tab is shown,
		// one read at a time. Only where the Virtual Machines card is, which is where
		// the module answers. A list that cannot be read shows no tile, and says
		// nothing: the card is still there for whoever wants to know why.
		// A read that fails keeps the tiles shown for VM_POLL_FAILURES - 1 more
		// polls: a hiccup of the gateway does not blink them away. A module that is
		// not there (404, or the card gone) takes them away at once. A read that
		// hangs is given up on after VM_LIST_MS and counts as failed.
		async pollVms() {
			clearTimeout(this.vmPollTimer)
			if (this.vmPollStopped || this.vmPolling || document.hidden) {
				return
			}
			if (!this.appList.some(app => app.name === VM_APP_NAME)) {
				this.vms = []
				this.vmFailures = 0
			} else {
				this.vmPolling = true
				try {
					const vms = await withTimeout(listVirtualMachines(), VM_LIST_MS)
					this.vmFailures = 0
					if (!isEqual(vms, this.vms)) {
						this.vms = vms
					}
				} catch (e) {
					this.vmFailures = (this.vmFailures || 0) + 1
					if (e?.response?.status === 404 || this.vmFailures >= VM_POLL_FAILURES) {
						this.vms = []
					}
				} finally {
					this.vmPolling = false
				}
			}
			if (!this.vmPollStopped && !document.hidden) {
				this.vmPollTimer = setTimeout(() => this.pollVms(), VM_POLL_MS)
			}
		},

		// An app is dropped among the apps only: not on a tile, nor between the
		// Virtual Machines card and its tiles, where the tiles would be drawn back
		// over it and it would jump. vuedraggable hands the item under the pointer.
		checkMove(evt) {
			const over = evt.relatedContext?.element
			if (over?.vmTile) {
				return false
			}
			return !(over?.name === VM_APP_NAME && evt.willInsertAfter && this.vms.length > 0)
		},

		onVisibility() {
			this.memoryPoller?.visibilityChanged()
			if (document.hidden) {
				clearTimeout(this.vmPollTimer)
				return
			}
			this.getList()
			return this.pollVms()
		},

		/**
		 * @description: Save Sort Table
		 * @param {*}
		 * @return {*}
		 */
		saveSortData() {
			// the cards listed before the role is known are a plain account's: the saved order is kept
			if (this.$store?.state?.user?.role === '') {
				return
			}
			const shown = this.appList.map((item) => {
				// compose milestone :: name is unique, global index.
				return item.name
			})
			// Every app saved and not shown keeps its saved place, behind the app saved before it.
			// A list can lack apps for a while: the grid failing, a card whose probe has not
			// answered, a grid read right after an update before every app is back. Dropping
			// them there lost their place for good, and they came back at the end (CasaOS#183).
			// shortcut: an uninstalled app's name stays in the order (a few bytes; it goes back
			// to its place if installed again); prune it if the list ever grows in the hundreds.
			const newList = keepUnshown(shown, this.savedOrder || [])
			this.savedOrder = newList
			const data = {
				data: newList,
			}
			this.$api.users.setCustomStorage(orderConfig, data)
		},
		/**
		 * @description: Handle on Sort End
		 * @param {*}
		 * @return {*}
		 */
		onSortEnd() {
			this.drag = false
			this.saveSortData()
		},

		/**
		 * @description: Show Install Panel Programmatic
		 * @return {*} void
		 */
		async showInstall(storeId = 0, mode = '') {
			if (mode === 'custom') {
				this.$messageBus('apps_custominstall')
			} else if (builtinOpensInNewTab(APP_STORE_LAUNCH_ID, this.$store.state)) {
				// the store follows the App launching setting; a custom install is a
				// form, and stays here
				openPage('appstore', { store: storeId })
				return
			}
			this.isShowing = true

			const networks = await this.$api.container.getNetworks()
			const memory = this.$store.state.hardwareInfo.mem
			const configData = {
				networks: networks.data.data,
				memory,
			}
			this.isShowing = false
			this.$buefy.modal.open({
				component: AppPanel,
				hasModalCard: true,
				customClass: 'app-panel',
				trapFocus: true,
				canCancel: [''], // Escape is the panel's own: it asks before a draft is thrown away
				scroll: 'keep',
				animation: 'zoom-in',
				events: {
					updateState: () => {
						this.getList()
					},
				},
				props: {
					id: '0',
					state: 'install',
					configData,
					storeId,
					settingData: mode !== 'custom' ? undefined : {},
				},
			})
		},

		/**
		 * @description: Show Settings Panel Programmatic
		 * @param {object} {id:String,status:String }
		 * @param {boolean} isCasa
		 * @return {*}
		 */
		// `tab`: the tab the panel opens on, when it is not its first ('containers')
		async showConfigPanel(item, isCasa, tab) {
			const name = item.name
			this.$messageBus('appsexsiting_open', name)
			try {
				if (item?.app_type === 'LinkApp') {
					await this.showExternalLinkPanel(item)
					return
				}
				const networks = await this.$api.container.getNetworks()
				const memory = this.$store.state.hardwareInfo.mem
				const configData = {
					networks: networks.data.data,
					memory,
				}
				// A git app no deployment has given a container has no compose app to
				// read: its panel is its Repository tab alone.
				const repositoryOnly = withoutContainer(item)
				const ret = repositoryOnly
					? { data: '' }
					: await this.$openAPI.appManagement.compose.myComposeApp(name, {
							headers: {
								'content-type': 'application/yaml',
								'accept': 'application/yaml',
							},
						})
				this.$buefy.modal.open({
					component: AppPanel,
					hasModalCard: true,
					customClass: 'app-panel',
					trapFocus: true,
					canCancel: [''],
					scroll: 'keep',
					animation: 'zoom-in',
					events: {
						updateState: () => {
							this.getList()
						},
					},
					props: {
						id: name,
						state: 'update',
						isCasa,
						// 区分 terminal
						runningStatus: item.status,
						configData,
						// settingData: ret.data,
						settingComposeData: ret.data,
						repositoryOnly,
						// the newer versions the box found for its pinned images
						newerTags: item.newer_tags || [],
						initialTab: typeof tab === 'string' ? tab : '',
					},
				})
			} catch (e) {
				console.error(e)
			}
		},

		async showContainerPanel(item) {
			this.$messageBus('appsexsiting_open', item.name)
			const id = item.name
			const networks = await this.$api.container.getNetworks()
			const memory = this.$store.state.hardwareInfo.mem
			const configData = {
				networks: networks.data.data,
				memory,
			}
			const ret = await this.$api.container.getInfo(id)
			this.$buefy.modal.open({
				component: AppPanel,
				hasModalCard: true,
				customClass: 'app-panel',
				trapFocus: true,
				canCancel: [''],
				scroll: 'keep',
				animation: 'zoom-in',
				events: {
					updateState: () => {
						this.getList()
					},
				},
				props: {
					id,
					state: 'update',
					isCasa: false,
					runningStatus: item.status,
					configData,
					settingData: ret.data.data,
				},
			})
		},

		async showExternalLinkPanel(item = {}) {
			this.$buefy.modal.open({
				component: ExternalLinkPanel,
				hasModalCard: true,
				customClass: '',
				trapFocus: true,
				canCancel: [''],
				scroll: 'keep',
				animation: 'zoom-in',
				events: {
					updateState: () => {
						this.$messageBus('apps_external')
						this.getList().then(() => {
							this.scrollToNewApp()
						})
					},
				},
				props: {
					linkName: item.name,
					linkLabel: item.label,
					linkHost: item.hostname,
					linkIcon: item.icon,
				},
			})
		},

		scrollToNewApp() {
			// business :: scroll to last position
			const name = last(this.newAppIds)
			const showEl = document.getElementById(`app-${name}`)
			showEl?.scrollIntoView({ behavior: 'smooth', block: 'end' })
		},

		// only the restarts a group run asked for are followed: the run clears the app's news before asking
		noteRestart(res, news) {
			const name = res?.Properties?.['app:name']
			if (name) {
				this.restartNews[name] = { ...this.restartNews[name], ...news }
			}
		},

		messageBusToast(message, type) {
			const duration = 5000
			this.$buefy.toast.open({
				message: escape(message),
				duration,
				type,
			})
		},
	},
	sockets: {
		'app:restart-end': function (res) {
			this.noteRestart(res, { ended: true })
		},
		'app:restart-error': function (res) {
			this.noteRestart(res, { error: res.Properties?.message || 'restart failed' })
		},
		// the scan module scans the images an app just started to run: see vulnScan.followRescan
		'app:install-end': function () {
			followRescan()
			this.getList().then(() => {
				this.scrollToNewApp()
			})
		},
		'app:install-error': function () {
			this.getList().then(() => {
				this.scrollToNewApp()
			})
		},
		'app:uninstall-end': function () {
			followRescan()
			this.getList()
		},
		'app:apply-changes-error': function (res) {
			// toast info
			this.messageBusToast(res.Properties.message, 'is-danger')
		},
		'app:apply-changes-end': function (res) {
			const languages = JSON.parse(res.Properties['app:title'])
			const title = ice_i18n(languages)
			// toast info
			this.messageBusToast(`${title} is OK`, 'is-success')
			followRescan()

			// business :: Tagging of new app / scrollIntoView
			this.addIdToSessionStorage(res.Properties['app:name'])

			this.getList().then(() => {
				this.scrollToNewApp()
			})
		},
		/**
		 * @description: Update App Version
		 * @param {object} data
		 * @return {void}
		 */
		'app:update-end': function (data) {
			// A recreate belongs to the card that started it: it knows which container
			// was asked for, and it already refreshes the grid and reports the outcome.
			// The section only has app:name, which for an imported container is the
			// image -- so this toast named `ubi9/nginx-120` next to the card's own.
			if (data.Properties['recreate:container:id'])
				return

			// app:updated is set only when the update replaced what the app runs, by
			// either update path. It is what a compose update has instead of
			// docker:image:updated, which it never carries -- and which says what a
			// pull found rather than what ended up installed, so a pull that landed
			// on a recreate that then failed used to reload the grid and call it done.
			if (data.Properties['app:updated'] === 'true') {
				followRescan()
				// business :: Tagging of new app / scrollIntoView
				this.addIdToSessionStorage(data.Properties['app:name'])

				this.$buefy.toast.open({
					message: escape(this.$t(`{name} has been updated to the latest version!`, {
						// the publisher sends app:name; there has never been a `name`
						name: data.Properties['app:name'],
					})),
					type: 'is-success',
				})
				this.getList().then(() => {
					this.scrollToNewApp()
				})
			}
		},
		// No app:update-error here: the section has no app to match one against, and the
		// card of the app that failed reports it.
	},
}
</script>

<style lang="scss" scoped>
// an app left out of the dashboard, drawn because the admin asked to see them
.is-dashboard-hidden {
	opacity: 0.5;
}

.hidden-apps-toggle {
	padding: 0;
	border: 0;
	background: none;
	color: inherit;
	font: inherit;
	text-decoration: underline;
	cursor: pointer;
}

.app-list {
	position: relative;
	display: grid;
	gap: 1rem;

	@include touch {
		grid-template-columns: repeat(2, minmax(0, 1fr));
	}

	@include desktop {
		grid-template-columns: repeat(4, minmax(0, 1fr));
	}

	@include fullhd {
		grid-template-columns: repeat(5, minmax(0, 1fr));
	}

	// beta dashboard: as many rows' worth of columns as fit
	&.is-compact {
		grid-template-columns: repeat(auto-fill, minmax(14rem, 1fr));
		gap: 0.75rem;
	}

	// the system and favorite apps of the beta dashboard on a phone: tiles of three, icon over name, as the proposal draws them
	&.is-tiles {
		@include touch {
			grid-template-columns: repeat(3, minmax(0, 1fr));
			gap: 0.625rem;

			:deep(.app-card.is-compact) {
				.img-c {
					flex-direction: column !important;
					justify-content: center !important;
					padding: 0.75rem 0.375rem !important;
					text-align: center;
					gap: 0.5rem;
				}

				.app-text {
					width: 100%;
					text-align: center;

					// the title and its backup badge, centred like the rest of the tile
					.title-row {
						justify-content: center;
					}
				}

				.app-state {
					font-size: 0.625rem;
				}

				// a third of a phone: the chip takes the tile's width
				.update-chip {
					right: 0.25rem;
					max-width: calc(100% - 0.5rem);
				}

				.action-btn {
					top: 0.25rem;
					right: 0.125rem;
					transform: none;
				}
			}
		}
	}
}

// the cards' "update" chip sits at z-index 30; the + menu must open above it
.file-dropdown ::v-deep .dropdown-menu {
	z-index: 40;
}

// CasaOS#327: a group's header, folded to one line; its name gives way before its counts on a phone. A rule under each
// group keeps the last one apart from the apps in no group under it
.app-group {
	padding-bottom: 0.75rem;
	border-bottom: 1px solid var(--casa-divider-soft);
}

.app-group-head {
	display: flex;
	align-items: center;
	gap: 0.25rem;
	margin-bottom: 0.5rem;
}

.app-group-toggle,
.app-group-menu {
	display: inline-flex;
	align-items: center;
	border: 0;
	border-radius: 0.5rem;
	background: none;
	color: inherit;
	cursor: pointer;
	font: inherit;
	padding: 0.25rem 0.375rem;

	&:hover {
		background: var(--casa-hover-tint);
	}

	// the text's own colour: the header is drawn over the wallpaper, in either theme
	&:focus-visible {
		outline: 2px solid currentColor;
		outline-offset: 1px;
	}
}

.app-group-toggle {
	flex: 1 1 auto;
	min-width: 0;
	gap: 0.375rem;
	text-align: left;
}

.app-group-result {
	flex: none;
	font-size: 0.75rem;
	text-decoration: underline;
}

.app-group-name {
	overflow: hidden;
	font-weight: 600;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.app-group-facts {
	flex: none;
	font-size: 0.75rem;
	opacity: 0.75;
	white-space: nowrap;
}

// an open group with nothing shown is still a place to drop a card on
.app-group-list:empty {
	min-height: 3.5rem;
	border: 1px dashed var(--casa-border-faint);
	border-radius: 0.75rem;
}

.filters {
	display: flex;
	flex-wrap: wrap;
	gap: 0.375rem;
}

// a phone: the filters get their own row under the title instead of being squeezed into a column of circles
.apps-title-bar {
	@include mobile {
		flex-wrap: wrap;
		row-gap: 0.5rem;

		.filters {
			order: 1;
			width: 100%;
			margin-right: 0 !important;
		}
	}
}

.filter-chip {
	border: 1px solid rgba(255, 255, 255, 0.25);
	border-radius: 999px;
	background: transparent;
	color: inherit;
	cursor: pointer;
	font: inherit;
	font-size: 0.75rem;
	line-height: 1.25rem;
	padding: 0.125rem 0.625rem;
	white-space: nowrap;

	&.is-active {
		background: rgba(255, 255, 255, 0.9);
		border-color: transparent;
		color: #1a1f24;
	}

	.filter-count {
		opacity: 0.7;
	}
}

// the sort chip: the filters' outline, its icon and label on one line; outlined brighter once
// the order is not the custom one, so a sorted grid says it is
.sort-chip {
	display: inline-flex;
	align-items: center;
	gap: 0.25rem;
	white-space: nowrap;

	&.is-sorted {
		border-color: rgba(255, 255, 255, 0.7);
	}
}

.sort-option {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 1rem;
}
</style>
