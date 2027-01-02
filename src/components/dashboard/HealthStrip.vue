<template>
	<div class="health-strip-beta">
		<!-- The API widgets that were made small: chips in the top bar of the home that holds this strip (`chipsTo`), each read by its own
			card as a panel is. Past the first ones, the others are behind a "+N". -->
		<Teleport :disabled="!chipsTo" :to="chipsTo || 'body'" defer>
			<div v-if="chipCards.length > 0" class="beta-chips">
				<ModuleCard v-for="item in chipCards.slice(0, chipsShown)" :key="item.name" :module="item" :source="item.source" variant="panel"
					@gone="apiWidgetGone($event)" @loaded="cardLoaded">
					<template #default="{ card }">
						<component :is="card && card.link ? 'a' : 'span'" :href="card && card.link ? card.link.url : undefined"
							:rel="card && card.link ? 'noopener noreferrer' : undefined" :target="card && card.link ? '_blank' : undefined"
							:title="chipTitle(card, item)" class="beta-chip">
							<b-icon :icon="card ? card.icon : cardFallbackIcon" pack="casa" size="is-small" />
							<!-- a bare figure says nothing: the name of the widget comes with it -->
							<span class="chip-name">{{ (card && card.title) || item.title || item.id }}</span>
							<span :class="`is-${chipLevel(card)}`" class="chip-value">{{ chipValue(card) }}</span>
						</component>
					</template>
				</ModuleCard>
				<b-dropdown v-if="chipCards.length > chipsShown" :mobile-modal="false" :trigger-tabindex="-1" aria-role="list" class="beta-chips-more"
					position="is-bottom-left">
					<template #trigger>
						<button :aria-label="$t('{n} more', { n: chipCards.length - chipsShown })" class="beta-chip" type="button">
							+{{ chipCards.length - chipsShown }}
						</button>
					</template>
					<b-dropdown-item :focusable="false" custom>
						<ModuleCard v-for="item in chipCards.slice(chipsShown)" :key="item.name" :module="item" :source="item.source" variant="panel"
							@gone="apiWidgetGone($event)" @loaded="cardLoaded">
							<template #default="{ card }">
								<component :is="card && card.link ? 'a' : 'div'" :href="card && card.link ? card.link.url : undefined"
									:rel="card && card.link ? 'noopener noreferrer' : undefined" :target="card && card.link ? '_blank' : undefined"
									class="chip-row">
									<b-icon :icon="card ? card.icon : cardFallbackIcon" pack="casa" size="is-small" />
									<span class="chip-name">{{ (card && card.title) || item.title || item.id }}</span>
									<span :class="`is-${chipLevel(card)}`" class="chip-value">{{ chipValue(card) }}</span>
								</component>
							</template>
						</ModuleCard>
					</b-dropdown-item>
				</b-dropdown>
			</div>
		</Teleport>
		<!-- the five cards of the box and its backups; the compact tiles are the owner's option (SnapRAID stays a tile) -->
		<!-- which of them, and in which order, is the account's choice (the layout) -->
		<MetricCards v-if="!compact" :only="topKeys" v-bind="metricProps" @open="openCard" @pick="pickInterface" />
		<div v-if="tiles.length > 0" :class="{ 'is-beside-cards': !compact }" class="tiles">
			<!-- a div that acts as a button: a real <button> is not stretched to the row by every browser, and the clickable tiles sat lower -->
			<div v-for="tile in tiles"
				:key="tile.key"
				:class="{ 'is-clickable': tile.onClick }"
				:role="tile.onClick ? 'button' : undefined"
				:tabindex="tile.onClick ? 0 : undefined"
				:title="tile.title"
				class="widget has-text-grey-100 tile"
				@click="tile.onClick && tile.onClick()"
				@keydown.enter.self.prevent="tile.onClick && tile.onClick()"
				@keydown.space.self.prevent="tile.onClick && tile.onClick()">
				<div class="blur-background"></div>
				<div class="widget-content">
					<div class="tile-label">
						{{ tile.label }}
						<!-- this tile is no button, so a menu may sit in it; one card leaves nothing to choose -->
						<b-dropdown v-if="tile.key === 'net' && net.length > 1" :mobile-modal="false" :model-value="netChosen" :trigger-tabindex="-1"
							aria-role="list" class="iface-picker" position="is-bottom-left" @keydown.enter="pickByKey" @keydown.space="pickByKey" @update:model-value="pickInterface">
							<template #trigger>
								<button :aria-label="`${$t('Network interface')}: ${iface}`" class="iface-trigger" type="button">
									<span class="iface-name">{{ iface }}</span><b-icon icon="chevron-down" size="is-small" />
								</button>
							</template>
							<b-dropdown-item aria-role="listitem" value="">{{ $t('Automatic') }}</b-dropdown-item>
							<b-dropdown-item v-for="item in net" :key="item.name" :value="item.name" aria-role="listitem">{{ item.name }}</b-dropdown-item>
						</b-dropdown>
					</div>
					<div class="tile-value">{{ tile.value }}</div>
					<div v-if="tile.bar !== null" class="tile-bar">
						<div :class="tile.level" :style="{ width: `${tile.bar}%` }"></div>
					</div>
					<div :class="{ [`is-${tile.level}`]: tile.status }" class="tile-detail">
						{{ tile.status || tile.detail }}
					</div>
				</div>
			</div>
		</div>

		<!-- The left column, the apps, and the row under the apps. The two zones draw the same cards, each where the account put it:
			they are written once, in the loop, and the apps come between the two. A zone without a card is not drawn. -->
		<div :class="{ 'has-side': zoneBlocks.side.length > 0, 'has-below': zoneBlocks.below.length > 0 }" class="beta-body">
			<template v-for="zone in ['side', 'below']" :key="zone">
				<div v-if="zone === 'below'" class="beta-main">
					<slot v-bind="{ appWidgets }"></slot>
				</div>
				<component :is="zone === 'side' ? 'aside' : 'div'" v-if="zoneBlocks[zone].length > 0" :class="zone === 'side' ? 'beta-aside' : 'beta-below'">
					<template v-for="block in zoneBlocks[zone]" :key="block.name">
						<!-- the four cards share one anatomy: a head with an icon tile, the title and a chip that says the essential; rows; a foot with the action -->
						<section v-if="block.kind === 'attention'" :class="`is-${attentionChip.level}`" class="widget has-text-grey-100 panel attention" tabindex="-1">
							<div class="blur-background"></div>
							<div class="widget-content">
								<div class="panel-head">
									<span class="panel-tile"><b-icon icon="bell-outline" /></span>
									<span class="panel-title">{{ $t('Needs attention') }}</span>
									<span :class="`is-${attentionChip.level}`" class="panel-chip">{{ attentionChip.text }}</span>
								</div>
								<ul v-if="attention.length > 0" class="panel-body">
									<li v-for="item in attention" :key="item.key" :class="`is-${item.level}`">
										<button class="attention-item panel-row" type="button" @click="openAttention(item)">
											<span :class="`is-${item.level}`" class="panel-dot"></span>
											<span class="panel-grow">{{ item.text }}</span>
											<b-icon icon="chevron-right" size="is-small" />
										</button>
									</li>
								</ul>
							</div>
						</section>

						<!-- a measure that was moved here is drawn as its card, alone in its row -->
						<MetricCards v-if="block.kind === 'measure'" :only="[block.key]" v-bind="metricProps" @open="openCard" @pick="pickInterface" />

						<!-- with the rich cards, the Storage and Backups cards say what these two did (one click away from the rest):
					these two stand beside a top card that does not say it all, and the Storage one is a reader's view of the drives (`zoneBlocks`) -->
						<section v-if="block.kind === 'storage'" class="widget has-text-grey-100 panel storage">
							<div class="blur-background"></div>
							<div class="widget-content">
								<div class="panel-head">
									<span class="panel-tile"><b-icon icon="harddisk" /></span>
									<span class="panel-title">{{ $t('Storage') }}</span>
									<span :class="`is-${storageChip.level}`" class="panel-chip">{{ storageChip.text }}</span>
								</div>
								<div class="panel-body">
									<div v-for="drive in listedDrives" :key="drive.key" class="drive">
										<div class="panel-row">
											<span :class="`is-${drive.health || 'none'}`" class="panel-dot"></span>
											<span class="panel-grow">{{ drive.name }}</span>
											<!-- the colour of the dot, in words, read out always and shown when it is bad news -->
											<span v-if="drive.health" :class="[`is-${drive.health}`, { 'is-sr-only': drive.health !== 'failed' }]" class="drive-health">{{ drive.healthText || driveHealthLabel(drive.health) }}</span>
											<span v-if="roleLabel(drive.role)" class="panel-role">{{ roleLabel(drive.role) }}</span>
											<span class="panel-value">{{ drive.percent }} %</span>
										</div>
										<div class="tile-bar">
											<div :class="drive.level" :style="{ width: `${drive.percent}%` }"></div>
										</div>
										<div class="tile-detail">{{ driveDetail(drive) }}</div>
									</div>
								</div>
								<div v-if="canWrite" class="panel-foot">
									<button class="panel-action" type="button" @click="openStorage">
										<span class="panel-grow">{{ $t('Manage storage') }}</span>
										<b-icon icon="chevron-right" size="is-small" />
									</button>
								</div>
							</div>
						</section>

						<section v-if="block.kind === 'backups'" class="widget has-text-grey-100 panel backups">
							<div class="blur-background"></div>
							<div class="widget-content">
								<div class="panel-head">
									<span class="panel-tile"><b-icon icon="backup-restore" /></span>
									<span class="panel-title">{{ $t('Backups') }}</span>
									<span v-if="backupChip" :class="`is-${backupChip.level}`" class="panel-chip">{{ backupChip.text }}</span>
								</div>
								<!-- a thread, in the order of time: the last backup that went well, the attempt that failed since, the one that runs, the next one. The dots are decoration: the chip and the words say the state -->
								<ul class="panel-body" role="list">
									<li v-if="backup.good" class="thread-node">
										<span class="panel-dot is-ok"></span>
										<div class="thread-text">{{ $t('Last: {when}', { when: whenOf(new Date(backup.at)) }) }}</div>
										<div class="tile-detail">{{ lastBackupDetail }}</div>
									</li>
									<!-- the attempt that failed or was stopped has its own date: the figures above are those of the last good copy -->
									<li v-if="backup.tried" class="thread-node">
										<span :class="backup.status === 'failed' ? 'is-danger' : 'is-none'" class="panel-dot"></span>
										<div v-if="backup.partial" class="thread-text">{{ $t('Failed for {apps}: {when}', { apps: backup.failedApps, when: whenOf(new Date(backup.tried)) }) }}</div>
										<div v-else class="thread-text">{{ $t(backup.status === 'failed' ? 'Failed: {when}' : 'Stopped: {when}', { when: whenOf(new Date(backup.tried)) }) }}</div>
										<!-- with no good copy to tell, the figures are its own -->
										<div v-if="!backup.good && lastBackupDetail" class="tile-detail">{{ lastBackupDetail }}</div>
										<p v-if="backup.status === 'failed' && canWrite" class="panel-error" :title="backup.error">{{ backup.error }}</p>
									</li>
									<!-- a first backup that runs has no last one to tell, and it is not "none yet" either; a restore or a sync that runs is no backup -->
									<li v-if="backup.status === 'none' && !backupSeen && !waitingBackup" class="thread-node">
										<span class="panel-dot is-next"></span>
										<div class="thread-text panel-empty">{{ $t('No backup yet') }}</div>
									</li>
									<li v-if="liveBackup" class="thread-node">
										<span class="panel-dot is-info"></span>
										<div class="thread-text live-title">
											{{ liveBackupTitle }} → {{ liveBackup.destination }} · {{ liveFigures.percent !== null ? `${liveFigures.percent} %` : $t('Taking stock') }}
										</div>
										<progress v-if="liveFigures.percent !== null" :aria-label="liveBackupTitle" class="progress is-small is-primary" :value="liveFigures.percent" max="100"></progress>
										<progress v-else :aria-label="liveBackupTitle" class="progress is-small is-primary" max="100"></progress>
										<div class="tile-detail">{{ liveBackupDetail }}</div>
										<button v-if="canWrite" class="live-details tile-detail is-underlined" type="button" @click="openBackups('running')">{{ $t('See details') }}</button>
									</li>
									<li v-if="announced" class="thread-node">
										<span class="panel-dot is-info"></span>
										<div class="thread-text">
											{{ $t(announced.restore ? 'Restoring {title}' : 'Backing up {title}', { title: announced.title }) }} · {{ $t('{percent}% done', { percent: announced.percent }) }}
										</div>
									</li>
									<!-- the chip already says "Running": the thread says of what, until the figures or the socket come -->
									<li v-if="waitingBackup" class="thread-node">
										<span class="panel-dot is-info"></span>
										<div class="thread-text">{{ waitingBackup }}</div>
									</li>
									<li v-if="nextBackup.text || rebuildOpen" class="thread-node">
										<span :class="nextBackup.late ? 'is-warning' : 'is-next'" class="panel-dot"></span>
										<div v-if="nextBackup.text" class="thread-text">{{ $t('Next: {when}', { when: nextBackup.text }) }}</div>
										<!-- scheduled tasks wait until its report is closed: said where they are -->
										<template v-if="rebuildOpen">
											<!-- alone in its node, it is the line the dot sits at -->
											<div :class="nextBackup.text ? 'tile-detail' : 'thread-text'">{{ rebuildMode === 'clone' ? $t('A clone of a box is open.') : $t('A rebuild of this box is open.') }}</div>
											<button v-if="canWrite" class="tile-detail is-underlined live-details" type="button" @click="openRebuild">{{ $t('See the rebuild') }}</button>
										</template>
									</li>
								</ul>
								<div v-if="canWrite" class="panel-foot">
									<button v-if="backupDestination" class="panel-action is-primary" type="button" @click="backupNow">{{ $t('Back up') }}</button>
									<!-- a short word, so that both actions hold on one line of the column; its name, read out and on hover, is whole and begins with that word -->
									<button :aria-label="$t('Manage backups and restore')" :title="$t('Manage backups and restore')" class="panel-action" type="button" @click="openBackups">
										<span class="panel-grow">{{ $t('Manage') }}</span>
										<b-icon icon="chevron-right" size="is-small" />
									</button>
								</div>
							</div>
						</section>

						<section v-if="block.kind === 'fleet'" class="widget has-text-grey-100 panel fleet">
							<div class="blur-background"></div>
							<div class="widget-content">
								<div class="panel-head">
									<span class="panel-tile"><b-icon icon="server-network" /></span>
									<span class="panel-title">{{ $t('Fleet') }}</span>
									<span class="panel-chip">{{ $t('{online} of {total} boxes online', { online: fleet.online, total: fleet.total }) }}</span>
								</div>
								<ul class="panel-body">
									<li v-for="box in fleet.boxes" :key="box.key" :class="`is-${box.state}`" class="panel-row">
										<span :class="`is-${box.state}`" class="panel-dot"></span>
										<span class="panel-grow">{{ box.name }}</span>
										<span class="fleet-state">{{ fleetStateLabel(box.state) }}</span>
									</li>
								</ul>
								<!-- the Fleet page reads the boxes through the relay: the owner's -->
								<div v-if="canWrite" class="panel-foot">
									<button class="fleet-open panel-action" type="button" @click="openFleetPage">
										<span class="tag is-dark is-rounded">{{ $t('Beta') }}</span>
										<span class="panel-grow">{{ $t('Open the Fleet page') }}</span>
										<b-icon icon="chevron-right" size="is-small" />
									</button>
								</div>
							</div>
						</section>
						<!-- the addresses the box watches (the owner's): each with what its last read said -->
						<section v-if="block.kind === 'monitors'" class="widget has-text-grey-100 panel monitors">
							<div class="blur-background"></div>
							<div class="widget-content">
								<div class="panel-head">
									<span class="panel-tile"><b-icon icon="web-check" /></span>
									<span class="panel-title">{{ $t('Addresses') }}</span>
									<span :class="monitors.up === monitors.total ? 'is-ok' : 'is-warning'" class="panel-chip">{{ $t('{up} of {total} answer', { up: monitors.up, total: monitors.total }) }}</span>
								</div>
								<ul class="panel-body">
									<li v-for="row in monitors.rows" :key="row.key" class="panel-row">
										<span :class="`is-${row.level}`" class="panel-dot"></span>
										<span class="panel-grow">{{ row.name }}</span>
										<span :class="`is-${row.level}`" class="monitor-reading">{{ row.text }}</span>
									</li>
								</ul>
								<div class="panel-foot">
									<button class="monitors-open panel-action" type="button" @click="openMonitors">
										<span class="panel-grow">{{ $t('Manage') }}</span>
										<b-icon icon="chevron-right" size="is-small" />
									</button>
								</div>
							</div>
						</section>
						<!-- the cards of the modules, in the same anatomy: the module describes its card, and this strip draws it -->
						<!-- an API widget is one of them, read by its own source: it has no owner and no button -->
						<ModuleCard v-if="block.kind === 'module'" :module="block.item" :source="block.item.source" variant="panel"
							@gone="block.item.source ? apiWidgetGone($event) : cardGone($event)" @loaded="cardLoaded">
							<template #default="{ card, state, busy, run, texts }">
								<section :class="{ 'api-panel': block.item.source }" class="widget has-text-grey-100 panel module-panel">
									<div class="blur-background"></div>
									<div class="widget-content">
										<div class="panel-head">
											<span class="panel-tile"><b-icon :icon="card ? card.icon : cardFallbackIcon" pack="casa" /></span>
											<span class="panel-title">
												{{ (card && card.title) || block.item.title }}
												<span v-if="block.item.foreign && block.item.owner" class="module-owner">{{ $t(texts.owner, { owner: block.item.owner }) }}</span>
											</span>
											<span v-if="card && card.status" :class="`is-${card.status.level}`" class="panel-chip">{{ card.status.text }}</span>
										</div>
										<p v-if="state === 'unavailable'" class="panel-empty module-unavailable" role="status">{{ $t(texts.unavailable) }}</p>
										<ul v-else-if="card.rows.length > 0" :class="{ 'is-figures': card.layout === 'figures' }" class="panel-body">
											<li v-for="(row, index) in card.rows" :key="`row${index}`" :class="{ 'has-bar': typeof row.bar === 'number' }" class="panel-row">
												<span :class="`is-${row.level || 'none'}`" class="panel-dot"></span>
												<span class="panel-grow">{{ row.label }}</span>
												<span v-if="row.value" class="module-value">{{ row.value }}</span>
												<button v-if="row.action" :disabled="busy" class="module-row-action" type="button" @click="run(row.action)">{{ row.action.label }}</button>
												<span v-if="typeof row.bar === 'number'" :aria-label="row.label" :aria-valuenow="row.bar" :class="`is-${row.level || 'none'}`"
													aria-valuemax="100" aria-valuemin="0" class="module-bar" role="progressbar">
													<span :style="{ width: `${row.bar}%` }"></span>
												</span>
											</li>
										</ul>
										<p v-if="state !== 'unavailable' && card.more > 0" class="module-more">+{{ card.more }}</p>
										<div v-if="state !== 'unavailable' && (card.actions.length > 0 || card.link)" class="panel-foot">
											<button v-for="(action, index) in card.actions" :key="`action${index}`" :disabled="busy" class="panel-action"
												type="button" @click="run(action)">
												<span class="panel-grow">{{ action.label }}</span>
											</button>
											<!-- the public demo has no module page to open -->
											<a v-if="card.link && !$demo" :href="card.link.url" class="panel-action" rel="noopener noreferrer" target="_blank">
												<span class="panel-grow">{{ card.link.label }}</span>
												<b-icon icon="chevron-right" size="is-small" />
											</a>
										</div>
									</div>
								</section>
							</template>
						</ModuleCard>
					</template>
				</component>
			</template>
		</div>
	</div>
</template>

<script>
import escape from 'lodash/escape'
import { defineAsyncComponent, markRaw } from 'vue'
import { apiWidgetsMixin } from '@/components/apiWidgets/apiWidgetsMixin'
import { chipLevel, chipTitle, chipValue } from '@/components/apiWidgets/chip'
import { installedApps, removedApp } from '@/components/backup/backupStatus.js'
import { liveFigures, liveTitle } from '@/components/backup/liveBackup.js'
import { attentionItems, backupTarget, backupTile, cpuFrequency, cpuWatts, createRates, diskRows, fleetPanel, followedInterface, monitorsPanel, netSpeed, percent, snapraidTile, usbPercent, zfsPoolRows } from '@/components/dashboard/healthTiles'
import { browserTargets, browserView, cardRules, forgetBrowserChoice, homeLayout, oneViewPerApp, savedLayout } from '@/components/dashboard/homeLayout'
import { createHostHistory } from '@/components/dashboard/hostHistory'
import { backupDays, hostCurves } from '@/components/dashboard/metricCards'
import MetricCards from '@/components/dashboard/MetricCards.vue'
import { migrateNetPick, pickByKey, pickNetInterface } from '@/components/dashboard/netInterface'
import { choicesRead, driveIds, driveKey, driveLabel, duplicateSerials, isSystemDrive, saveDriveChoices, shownDrives } from '@/components/dashboard/shownDevices'
import { openFleet } from '@/components/Fleet/entry'
import { cardsMixin } from '@/components/moduleCards/cardsMixin'
import ModuleCard from '@/components/moduleCards/ModuleCard.vue'
import { CARD_ICON_FALLBACK, isTileOnly } from '@/components/moduleCards/moduleCards'
import { backupRunning, backupSubject, DUE_GRACE, durationText, longestRun, nextOfAll, whenOf } from '@/components/settings/backupScheduleGroups.js'
import { openStatistics } from '@/components/Stats/entry'
import { snapraidHeld } from '@/components/Storage/snapraidPool'
import { zfsTag } from '@/components/Storage/zfs'
import { APP_VIEWS, isCompact, withAbsent } from '@/components/widgets/widgetOrder'
import events from '@/events/events'
import breakpoint from '@/mixins/breakpoint'
import { mixin } from '@/mixins/mixin'
import { monitorsStatus, refresh as refreshMonitors } from '@/service/monitorsStatus'
import { refreshGuard, shareGuard } from '@/service/shareGuard'

// The classic widgets read these once and then follow the socket; the backup runs and
// SnapRAID have no event, so they are read again now and then.
const SLOW_REFRESH = 60 * 1000
// how often a backup that runs is read again for its figures
const LIVE_REFRESH = 5 * 1000

// the graphics cards as the box sends them: absent on a box without one and on an older core
const gpuList = value => (Array.isArray(value) ? value : [])

export default {
	name: 'HealthStrip',
	components: { MetricCards, ModuleCard },
	mixins: [mixin, cardsMixin, apiWidgetsMixin, breakpoint],
	// the card of an app (AppReadings, in the slot) says here how it shows the widgets placed on it
	provide() {
		return { setAppView: this.setAppView }
	},
	props: {
		composeApps: { type: Array, default: () => [] },
		// where the chips go: a selector of the home that holds the strip; without one they stay at the top of the strip
		chipsTo: { type: String, default: '' },
		// the compact tiles of before rather than the cards (a setting of the dashboard)
		compactTiles: { type: Boolean, default: false },
	},
	emits: ['attention', 'searchBarChange'],
	data() {
		const info = this.$store.state.hardwareInfo || {}
		migrateNetPick(this.$store, info.net)
		return {
			// where an API widget goes on a Compose app as an earlier build kept it, in this browser only: read until the account has its own
			browserTargets: browserTargets(this.$store.state.user?.id),
			// how the card of an app shows its widgets, as just chosen there and not saved yet: { [app]: 'detail' | 'compact' | 'off' }
			viewsChosen: {},
			cpu: info.cpu || {},
			mem: info.mem || {},
			disk: info.sys_disk || {},
			net: info.net || [],
			// the interface the figures and the curves follow, kept while it exists: the one shown from the first read (#270)
			followed: (info.net || [])[followedInterface(info.net, this.$store.state.networkInterface)]?.name || '',
			gpu: gpuList(info.gpu),
			// the apps that were given the graphics card; null while unknown (not the owner, an older AM, no card)
			gpuApps: null,
			usb: info.sys_usb || [],
			// the disks with their volumes (GET /v1/storage) and the drives (GET /v1/disks); empty on a box that does not answer
			storageList: [],
			driveList: [],
			// the ZFS pools (GET /v1/disks/zfs); none on a box without ZFS or a LocalStorage without the route
			zfsPools: [],
			// the mounts df cannot read (GET /v1/disks/unreadable); none on an older LocalStorage
			unreadableMounts: [],
			// the RAID arrays, mdadm and Btrfs (GET /v1/disks/raid); none on a box without
			raidArrays: [],
			speed: null,
			watts: null,
			runs: [],
			// the names of the installed apps; null while not read
			installed: null,
			// the backups and restores going on now, by kind and app, from the socket:
			// the run log only has the ones that finished
			running: {},
			// what runs on the apps now (GET /operations), which knows of a backup begun before this page opened
			operations: [],
			// 'clone' when the open rebuild is a clone: the operations only say it is a rebuild
			rebuildMode: '',
			// GET /backup/running: the backups that run, with their engine's figures; empty on an older AM
			live: { backups: [], passes: [] },
			liveTimer: 0,
			// the schedules, for the next run to come; none on an older box
			schedules: [],
			// the names of the backup destinations; none on a box that has not set one up
			destinations: [],
			snapraidState: null,
			fleetState: null,
			timer: 0,
			// the choice of the widgets (hidden, order) that was saved: the cards of the modules follow it
			// null until it is read, and false when it could not be: no card is shown, nor asked for, before the strip knows which are hidden
			savedWidgets: null,
			cardFallbackIcon: CARD_ICON_FALLBACK,
			// the modules the core lists, and the icon each card said it has once it was read: for the settings of the widgets
			cardsListed: [],
			cardIcons: {},
			// shortcut: the first chips are shown whatever the width, upgrade to a measured count if a bar of three proves too long
			chipsShown: 3,
			// the saves of the settings go one after the other, each written and each refusal said
			widgetsSave: Promise.resolve(),
			// the readings of the saved choice are counted: only the answer to the newest one is kept, and none that comes after a save
			savedSerial: 0,
			// the box's history for the cards: a copy of what the host history holds, for the template
			curves: hostCurves(null),
			historyAvailable: false,
		}
	},
	computed: {
		// a phone has the compact tiles whatever the setting: the rich cards would push the apps a screen down
		compact() {
			return this.compactTiles || this.isMobile
		},
		// the top cards drawn: those say what the left column's Storage and Backups would say again.
		// A reader keeps the Storage section: the card does not open for them, the section is their view of the drives.
		richCards() {
			return { storage: !this.compact && this.mayRead('system') && this.canWrite, backup: !this.compact && this.mayRead('backups') }
		},
		// an API widget that was made small is a chip in the top bar, and no panel
		compactNames() {
			return Array.isArray(this.savedWidgets) ? this.savedWidgets.filter(isCompact).map(item => item.name) : []
		},
		chipCards() {
			return this.standaloneCards.filter(item => item.source && this.compactNames.includes(item.name))
		},
		panelCards() {
			return this.standaloneCards.filter(item => !this.chipCards.includes(item))
		},
		// What the settings can order and hide here: the cards and the API widgets. A hidden card is never read, so it is not in
		// `moduleCards`: it is known by the choice that was saved for it, as long as the core still lists its module. So is one that
		// has just been shown again, while it is read or when that reading fails: it can still be hidden from here.
		orderable() {
			const saved = Array.isArray(this.savedWidgets) ? this.savedWidgets : []
			const unread = this.cardsListed.filter(card => !this.moduleCards.some(read => read.name === card.name)
				&& saved.some(entry => entry?.name === `module:${card.name}`))
			return [
				...[...this.moduleCards.filter(card => !isTileOnly(this.cardViews[card.name])), ...unread]
					.map(card => ({ name: `module:${card.name}`, title: card.title, icon: this.cardIcons[card.name] })),
				...this.apiWidgets.map(widget => ({ name: widget.name, title: widget.title || widget.id, icon: this.cardIcons[widget.name] })),
			]
		},
		// The cards of this home that the account may read, under the names the layout knows them by, in the order they have while
		// nothing was chosen: the measures, what needs attention, the fleet, then the cards of the modules and the API widgets.
		available() {
			const system = this.mayRead('system')
			return [
				...(system ? ['home:cpu', 'home:mem'] : []),
				// the top card is the box's reading, the panel of the drives is the storage's: either is enough to place it
				...(system || this.mayRead('storage') ? ['home:storage'] : []),
				...(system ? ['home:net'] : []),
				...(system && this.gpu.length ? ['home:gpu'] : []),
				...(this.mayRead('backups') ? ['home:backup'] : []),
				'home:attention',
				...(this.mayRead('fleet') && this.fleet?.total ? ['home:fleet'] : []),
				...(this.monitors ? ['home:monitors'] : []),
				...this.orderable.map(item => item.name),
			]
		},
		// where each of them is, and in which order: the saved choice, or the home as it always was
		layout() {
			return homeLayout(this.savedWidgets, this.available)
		},
		// the measures of the top row, in their order
		topKeys() {
			return this.layout
				.filter(card => card.show && card.zone === 'top')
				.map(card => card.name.slice('home:'.length))
				.filter(key => this.mayRead(key === 'backup' ? 'backups' : 'system'))
		},
		// What the left column and the row under the apps draw, in order.
		zoneBlocks() {
			const blocks = { side: [], below: [] }
			// an API widget (it has a source) is saved under its own name, `custom:<id>`
			const named = name => this.panelCards.find(item => (item.source ? item.name : `module:${item.name}`) === name)
			for (const card of this.layout) {
				const zone = blocks[card.zone]
				if (!card.show || !zone)
					continue
				const key = card.name.slice('home:'.length)
				if (card.name === 'home:attention' || card.name === 'home:fleet' || card.name === 'home:monitors')
					zone.push({ name: card.name, kind: key })
				// Beside or under the apps, the home's five are the cards they are on top. A reader keeps the panel of the drives:
				// the Storage card does not open for them, the panel is their view of the drives (as it is beside the cards on top).
				else if (card.name === 'home:storage' && this.mayRead('storage') && !(this.mayRead('system') && this.canWrite))
					zone.push({ name: card.name, kind: 'storage' })
				else if (card.name.startsWith('home:'))
					zone.push({ name: card.name, kind: 'measure', key })
				// a card that is not read yet, or is a chip, has no panel
				else if (named(card.name))
					zone.push({ name: card.name, kind: 'module', item: named(card.name) })
			}
			// With the compact tiles, or for a reader, the Storage and Backups cards on top do not say what their panels do: the panels
			// stay in the left column, after what needs attention, as before the layout could be chosen.
			const onTop = name => this.layout.some(card => card.name === name && card.show && card.zone === 'top')
			const beside = [
				...(onTop('home:storage') && this.mayRead('storage') && !this.richCards.storage ? [{ name: 'beside:storage', kind: 'storage' }] : []),
				...(onTop('home:backup') && this.mayRead('backups') && !this.richCards.backup ? [{ name: 'beside:backup', kind: 'backups' }] : []),
			]
			blocks.side.splice(blocks.side.findIndex(block => block.kind === 'attention') + 1, 0, ...beside)
			return blocks
		},
		// a card with curves is drawn: one of the box's on top (the backups card has none), or a measure that was moved beside or under the apps
		cardsDrawn() {
			return (!this.compact && this.topKeys.some(key => key !== 'backup')) || [...this.zoneBlocks.side, ...this.zoneBlocks.below].some(block => block.kind === 'measure' && block.key !== 'backup')
		},
		metricProps() {
			return {
				backup: this.mayRead('backups') ? this.backup : null,
				backupChip: this.backupChip,
				canWrite: this.canWrite,
				cpu: this.mayRead('system') ? this.cpu : null,
				curves: this.curves,
				days: this.backupDays,
				disk: this.disk,
				drives: this.drives,
				hiddenDrives: this.$store.state.hiddenDrives,
				gpu: this.mayRead('system') && this.gpu.length ? this.gpu : null,
				gpuApps: this.gpuApps,
				historyAvailable: this.historyAvailable,
				iface: this.iface,
				interfaces: this.net.map(item => item.name),
				pick: this.netChosen,
				mem: this.mem,
				nextBackup: this.nextBackup.text,
				rebuildOpen: this.rebuildOpen,
				cloneOpen: this.rebuildMode === 'clone',
				running: this.backupInProgress,
				speed: this.speed,
				watts: this.watts,
			}
		},
		// the layout as its window lists it: each card with its name in words, its icon, and where it may go
		layoutCards() {
			const own = {
				'home:cpu': { title: 'CPU', icon: 'cpu-64-bit' },
				'home:mem': { title: this.$t('Memory'), icon: 'expansion-card-variant' },
				'home:storage': { title: this.$t('Storage'), icon: 'harddisk' },
				'home:net': { title: this.$t('Network'), icon: 'swap-vertical' },
				'home:gpu': { title: this.$t('Graphics card'), icon: 'expansion-card' },
				'home:backup': { title: this.$t('Backups'), icon: 'backup-restore' },
				'home:attention': { title: this.$t('Needs attention'), icon: 'bell-outline' },
				'home:fleet': { title: this.$t('Fleet'), icon: 'server-network' },
				'home:monitors': { title: this.$t('Addresses'), icon: 'web-check' },
			}
			const modules = Object.fromEntries(this.orderable.map(item => [item.name, { title: item.title, icon: item.icon || CARD_ICON_FALLBACK, pack: 'casa' }]))
			return this.layout.map(card => ({ ...card, ...(own[card.name] ?? modules[card.name]), zones: cardRules(card.name).zones, pinned: Boolean(cardRules(card.name).pinned) }))
		},
		// the cards and the API widgets that are not hidden in the widgets settings, in the order that was saved there (one not named there
		// goes last, the cards before the API widgets). A hidden one is not drawn, so its card is never asked for.
		appWidgets() {
			return this.shownCards.filter(widget => this.targets[widget.name])
				.map(widget => ({ ...widget, appName: this.targets[widget.name], view: this.appViews[this.targets[widget.name]] }))
		},
		// the Compose app each API widget is placed on ('' for none), as the account keeps it (`app` in widgets_config); a widget the
		// account says nothing of keeps what an earlier build left in this browser
		configuredTargets() {
			const saved = Array.isArray(this.savedWidgets) ? this.savedWidgets : []
			return Object.fromEntries(this.apiWidgets.map((widget) => {
				const app = saved.find(item => item?.name === widget.name)?.app
				return [widget.name, typeof app === 'string' ? app : (this.browserTargets[widget.name] ?? '')]
			}))
		},
		// how the card of each app shows the widgets placed on it: as just chosen, or as the account keeps it (`view` of one of them, detail
		// when none says). Only an app the account itself has no widget on takes what an earlier build left in this browser.
		appViews() {
			const saved = Array.isArray(this.savedWidgets) ? this.savedWidgets : []
			// only a widget the box still lists: the entry of one deleted elsewhere is kept, and must not pin the app's view
			const placed = saved.filter(item => item?.app && this.configuredTargets[item.name] === item.app)
			const views = {}
			for (const app of new Set(Object.values(this.configuredTargets).filter(Boolean))) {
				const ofApp = placed.filter(item => item.app === app)
				const kept = ofApp.length ? (ofApp.find(item => APP_VIEWS.includes(item.view))?.view ?? 'detail') : browserView(this.$store.state.user?.id, app)
				// an own key only: an app named like a property of every object (`constructor`) has no choice of its own
				views[app] = (Object.hasOwn(this.viewsChosen, app) ? this.viewsChosen[app]?.view : undefined) ?? kept ?? 'detail'
			}
			return views
		},
		targets() {
			const available = new Set(this.composeApps.map(app => app.name))
			return Object.fromEntries(this.apiWidgets.map((widget) => {
				const name = this.configuredTargets[widget.name]
				return [widget.name, available.has(name) ? name : '']
			}))
		},
		standaloneCards() {
			return this.shownCards.filter(widget => !this.targets[widget.name])
		},
		shownCards() {
			if (!Array.isArray(this.savedWidgets))
				return []
			const saved = this.savedWidgets.filter(item => item && typeof item.name === 'string')
			// an API widget (it has a source) is saved under its own name, `custom:<id>`
			const key = item => (item.source ? item.name : `module:${item.name}`)
			const rank = (item) => {
				const index = saved.findIndex(entry => entry.name === key(item))
				return index < 0 ? saved.length : index
			}
			// a card that is only a button is the module's tile in the app grid, not a panel; an API widget is always a panel
			return [...this.moduleCards.filter(card => !isTileOnly(this.cardViews[card.name])), ...this.apiWidgets]
				.filter(item => saved.find(entry => entry.name === key(item))?.show !== false)
				.sort((a, b) => rank(a) - rank(b))
		},
		// the health of the system disk comes with the load of the box: without the "system" module there is no reading, not a failure
		health() {
			return this.mayRead('system') ? this.smartHealth(this.disk) : ''
		},
		rebuildOpen() {
			return this.operations.some(o => o.kind === 'rebuild')
		},

		backup() {
			// the 7-day row and the history keep the failure of an app since removed; the card and the alert do not
			const tile = backupTile(this.runs.filter(run => !run.error || !removedApp(run.app, this.installed)))
			// the apps that failed the go, by the names the thread gives them
			return { ...tile, failedApps: [...new Set((tile.failed || []).map(run => backupSubject({ 'app:name': run.app }, this.translate)))].join(', ') }
		},
		backupDays() {
			return backupDays(this.runs)
		},
		// the interface the network speed follows
		iface() {
			return this.followed
		},
		// the card picked while it is listed, else '' (Automatic): what the menu shows as chosen
		netChosen() {
			const pick = this.$store.state.networkInterface
			return this.net.some(item => item?.name === pick) ? pick : ''
		},
		// the helpers take t as a function: $t unbound would lose its instance
		translate() {
			return (...args) => this.$t(...args)
		},
		raid() {
			return snapraidTile(this.snapraidState, this.translate)
		},
		// where Back up now sends it: where the last backup went, else the first destination
		backupDestination() {
			return backupTarget(this.destinations, this.backup.destination)
		},
		attention() {
			return attentionItems({ health: this.health, snapraid: this.snapraidState, backup: this.backup, fleet: this.fleetState, mounts: this.unreadableMounts, raid: this.raidArrays, monitors: this.monitorsList, guard: shareGuard.view, rebuild: this.canWrite && this.rebuildOpen, clone: this.rebuildMode === 'clone' }, this.translate)
		},
		// the chips of the heads: what each card says before it is read. The attention list is worst first.
		attentionChip() {
			const items = this.attention

			return items.length ? { level: items[0].level, text: String(items.length) } : { level: 'ok', text: this.$t('All good') }
		},
		storageChip() {
			const failed = this.drives.filter(drive => drive.health === 'failed').length
			if (failed) {
				return { level: 'danger', text: this.$t('{count} failing', { count: failed }) }
			}
			const count = this.drives.length
			if (count && this.drives.every(drive => drive.health === 'passed')) {
				return { level: 'ok', text: count === 1 ? this.$t('Healthy') : this.$t('{count} healthy', { count }) }
			}

			// no SMART word for them all: the count alone
			return { level: 'none', text: String(count) }
		},
		// one line for what the box lists: a backup rather than a sync, so that a backup that runs is always told
		liveBackup() {
			return this.live.backups.find(one => one.kind !== 'sync') || this.live.backups[0] || null
		},
		liveFigures() {
			return liveFigures(this.liveBackup)
		},
		// the title the socket gave, else the app's name
		liveBackupTitle() {
			const app = this.liveBackup.app
			const heard = this.running[`backup:${app}`]
			if (this.liveBackup.kind === 'sync') {
				return this.$t('Sync: {name}', { name: app })
			}

			return liveTitle(app, name => (heard ? heard.title : name), this.$t)
		},
		liveBackupDetail() {
			const f = this.liveFigures
			const parts = [f.totalBytes ? this.$t('{done} of {total}', { done: this.renderSize(f.bytes), total: this.renderSize(f.totalBytes) }) : this.renderSize(f.bytes)]
			if (f.speed) {
				parts.push(`${this.renderSize(f.speed)}/s`)
			}
			if (f.eta !== null) {
				parts.push(this.$t('about {duration} left', { duration: durationText(f.eta * 1000) }))
			}

			return parts.join(' · ')
		},
		// what the top Backups card says runs: the box's figures, else what the socket announced, else what only the operations know of
		backupInProgress() {
			if (this.liveBackup) {
				const percent = this.liveFigures.percent
				return {
					title: this.liveBackupTitle,
					detail: [this.liveBackup.destination ? this.$t('to {destination}', { destination: this.liveBackup.destination }) : '', percent !== null ? `${percent} %` : this.$t('Taking stock')].filter(Boolean).join(' · '),
					percent,
				}
			}
			const announced = this.announced
			if (announced) {
				return {
					title: announced.restore ? this.$t('Restoring {title}', { title: announced.title }) : announced.title,
					detail: `${announced.percent} %`,
					percent: announced.percent,
				}
			}
			const app = backupRunning(this.operations)
			return app ? { title: backupSubject({ 'app:name': app }, this.translate), detail: '', percent: null } : null
		},
		// one line for what the socket announced: a backup rather than a restore, for the same reason
		runningBackup() {
			const all = Object.values(this.running)

			return all.find(one => !one.restore) || all[0] || null
		},
		// the box gives the figures of a backup: the socket's announcement of it would say it twice (beside a sync, it is said)
		liveIsBackup() {
			return Boolean(this.liveBackup && this.liveBackup.kind !== 'sync')
		},
		// the line of what the socket announced. Beside the figures of a backup, the announcement of that backup would say it
		// twice: a restore announced then is still told
		announced() {
			return this.liveIsBackup ? (Object.values(this.running).find(one => one.restore) || null) : this.runningBackup
		},
		// a backup has its node in the thread, with its figures or as the socket announced it
		backupSeen() {
			return this.liveIsBackup || Boolean(this.runningBackup && !this.runningBackup.restore)
		},
		// a backup that only the list of operations knows of yet, named by its app. The list is read once a minute and when a
		// backup ends: it may still name one for a while (the box marks it while it prunes old copies)
		waitingBackup() {
			const app = backupRunning(this.operations)

			return app && !this.backupSeen ? this.$t('Backing up {title}', { title: backupSubject({ 'app:name': app }, this.translate) }) : ''
		},
		backupChip() {
			if (this.liveBackup || this.runningBackup || backupRunning(this.operations)) {
				return { level: 'info', text: this.$t('Running') }
			}
			if (this.backup.status === 'none') {
				return null
			}

			if (this.backup.status === 'stopped') {
				return { level: 'none', text: this.$t('Stopped from the interface') }
			}

			if (this.backup.status === 'failed') {
				// one app that failed among good ones: the chip counts them, as the red block of the day says it
				return { level: 'danger', text: this.backup.partial ? this.$t('{n} failed', { n: this.backup.failed.length }) : this.$t('Failed') }
			}

			return { level: 'ok', text: this.$t('Succeeded') }
		},
		// how long the last go took, how much it read, where it went; a record too old for a figure says nothing of it
		lastBackupDetail() {
			const batch = this.backup.batch || []
			const parts = []
			if (batch.length) {
				const longest = longestRun(batch)
				if (longest !== null) {
					parts.push(durationText(longest))
				}
				const bytes = batch.reduce((sum, run) => sum + (run.bytes || 0), 0)
				if (bytes) {
					parts.push(this.renderSize(bytes))
				}
			}
			if (this.backup.destination) {
				parts.push(this.$t('to {destination}', { destination: this.backup.destination }))
			}

			return parts.join(' · ')
		},
		// what the next slot reads, and whether it is overdue: the words and the amber dot come from one place
		nextBackup() {
			const next = nextOfAll(this.schedules)
			if (!next) {
				return { text: '', late: false }
			}

			if (!next.due) {
				return { text: this.whenOf(next.at), late: false }
			}

			if (next.late < DUE_GRACE) {
				return { text: this.$t('within a minute'), late: false }
			}

			// a slot due for hours is not about to go off: it waits behind a backup, or the scheduler is stopped or held back
			return backupRunning(this.operations)
				? { text: this.$t('after the backup running now'), late: false }
				: { text: this.$t('Overdue since {when}', { when: this.whenOf(next.at) }), late: true }
		},
		// null unless this box is a master
		fleet() {
			return fleetPanel(this.fleetState)
		},
		// the watched addresses are the owner's; the link cards read the same store
		monitorsList() {
			return this.$store.getters.isAdmin === true ? monitorsStatus.list : []
		},
		// null while no address is watched
		monitors() {
			return monitorsPanel(this.monitorsList, this.translate)
		},
		// one row per disk where the box lists them, else the system drive and the USB disks of the utilization
		drives() {
			const rows = diskRows(this.storageList, this.driveList, snapraidHeld(this.snapraidState && this.snapraidState.config), this.$store.state.driveNames)
			const list = rows.length > 0
				? rows.map(row => ({
						key: row.key,
						id: row.id,
						ids: row.ids,
						name: row.name,
						role: row.role,
						// the system disk may not be among the drives: its SMART is the utilization's
						health: row.drive ? this.smartHealth(row.drive) : (row.role === 'system' ? this.health : ''),
						// 0 is no reading
						temperature: row.drive && row.drive.temperature > 0 ? row.drive.temperature : 0,
						percent: percent(row.used, row.size),
						detail: `${this.renderSize(row.used)} / ${this.renderSize(row.size)}`,
					}))
				// the utilization is the "system" module's: without it there is no reading to stand in
				: (this.mayRead('system') ? this.utilizationDrives() : [])
			const pools = zfsPoolRows(this.zfsPools).map(pool => ({
				key: pool.key,
				name: pool.name,
				role: pool.role,
				health: pool.health,
				// "Degraded" says more than the "Damage" of a disk
				healthText: pool.health === 'failed' ? zfsTag(pool, this.$t).text : '',
				temperature: 0,
				percent: percent(pool.used, pool.size),
				detail: pool.size > 0 ? `${this.renderSize(pool.used)} / ${this.renderSize(pool.size)}` : '',
			}))
			return [...list, ...pools].map(drive => ({
				...drive,
				level: drive.health === 'failed' ? 'danger' : this.barLevel(drive.percent),
			}))
		},
		// what the panel lists: the totals, the chip and the alerts keep every drive
		listedDrives() {
			return shownDrives(this.drives, this.$store.state.hiddenDrives, { id: drive => drive.ids || drive.id, keep: drive => drive.health === 'failed' || drive.role === 'system' })
		},
		// what the window of the layout offers to hide: the drives GET /v1/disks lists (the Storage panel keeps the system disk shown whatever is ticked)
		driveChoices() {
			const shared = duplicateSerials(this.driveList)
			const names = this.$store.state.driveNames
			return this.driveList.map(drive => ({
				id: driveKey(drive, shared),
				ids: driveIds(drive, shared),
				system: isSystemDrive(drive),
				// what shows now, and what would show without the name the account typed
				label: driveLabel(drive, names, shared),
				automatic: driveLabel(drive, {}, shared),
			}))
		},
		tiles() {
			const cpuPercent = Math.round(Number(this.cpu.percent) || 0)
			const memPercent = Math.round(Number(this.mem.usedPercent) || 0)
			const diskPercent = percent(this.disk.used, this.disk.size)
			const temperature = Number(this.cpu.temperature) || 0
			// the load, the memory, the system disk and the network are the "system" module's
			const system = [
				{
					key: 'cpu',
					label: 'CPU',
					value: `${cpuPercent} %`,
					bar: cpuPercent,
					level: this.barLevel(cpuPercent),
					// a VM has no thermal zone, and only some boxes have a power counter or a
					// frequency: what is missing is left out, not shown as 0
					detail: [
						Number(this.cpu.num) > 0 ? this.$t('{count} cores', { count: this.cpu.num }) : '',
						cpuFrequency(this.cpu.freq),
						this.watts === null ? '' : `${this.watts.toFixed(1)} W`,
						temperature ? `${temperature}°C` : '',
					].filter(Boolean).join(' · '),
				},
				{
					key: 'mem',
					label: this.$t('Memory'),
					value: `${memPercent} %`,
					bar: memPercent,
					level: this.barLevel(memPercent),
					detail: this.mem.total ? `${this.renderSize(this.mem.used || 0)} / ${this.renderSize(this.mem.total)}` : '',
				},
				{
					key: 'storage',
					label: this.$t('Storage'),
					value: `${diskPercent} %`,
					bar: diskPercent,
					level: this.health === 'failed' ? 'danger' : this.barLevel(diskPercent),
					detail: `${this.renderSize(this.disk.used || 0)} / ${this.renderSize(this.disk.size || 0)}`,
					status: this.health === 'failed' ? this.$t('Damage') : '',
					onClick: this.openStorage,
				},
				{
					key: 'net',
					label: this.$t('Network'),
					value: this.speed ? `↓ ${this.renderSize(this.speed.down)}/s` : '—',
					bar: null,
					level: 'ok',
					detail: this.speed ? `↑ ${this.renderSize(this.speed.up)}/s` : '',
				},
				this.gpuTileData(),
			].filter(Boolean)
			// the cards say all but SnapRAID; the tiles are the measures of the top row, in the order of the layout
			const tiles = this.compact ? this.topKeys.map(key => (key === 'backup' ? this.backupTileData() : system.find(tile => tile.key === key))).filter(Boolean) : []
			if (this.raid) {
				tiles.push({
					key: 'snapraid',
					label: 'SnapRAID',
					value: this.raid.text,
					bar: null,
					level: this.raid.level,
					detail: this.raid.at,
					onClick: this.openStorage,
				})
			}
			// what a click opens is the owner's to change
			return this.canWrite ? tiles : tiles.map(tile => ({ ...tile, onClick: null }))
		},
		canWrite() {
			return this.$store.getters.canWrite
		},
	},
	watch: {
		// a choice made in a picker, or the account's, read late
		'$store.state.networkInterface': function () {
			this.followed = ''
			this.showInterface()
		},
		// a session without the message bus has the box's load read again into the store (Home.vue)
		'$store.state.hardwareInfo': function (info) {
			this.watts = cpuWatts(this.cpu.power, info.cpu?.power)
			this.cpu = info.cpu || {}
			this.mem = info.mem || {}
			this.disk = info.sys_disk || {}
			this.usb = info.sys_usb || []
			this.gpu = gpuList(info.gpu)
			this.follow(info.net || [])
		},
		// the cards read the history, the compact tiles do not
		cardsDrawn() {
			this.followHistory()
		},
		// the bell of the beta bar counts them
		// on the count: the list is rebuilt on each refresh
		'attention.length': {
			immediate: true,
			handler(count) {
				this.$emit('attention', count)
			},
		},
	},
	created() {
		// not in data(): nothing draws them
		this.rateWindow = createRates()
		this.rates = this.rateWindow(this.net)
	},
	mounted() {
		this.refreshSlow()
		this.timer = setInterval(this.refreshSlow, SLOW_REFRESH)
		this.$EventBus?.$on?.(events.MONITORS_CHANGED, this.monitorsChanged)
		this.followHistory()
		// The saved choice is read with the list of the modules' cards, which is the administrator's alone: another account has a
		// layout too, and nothing else would read it.
		if (!this.cardsAllowed)
			this.cardsBefore()
	},
	beforeUnmount() {
		this.history?.stop()
		clearInterval(this.timer)
		this.$EventBus?.$off?.(events.MONITORS_CHANGED, this.monitorsChanged)
		clearTimeout(this.liveTimer)
		// a read still on its way must not arm the timer again: -1 says the strip is gone
		this.liveTimer = -1
	},
	methods: {
		pickByKey,
		// a list of the cards has been read: the saved choice of the widgets says which are hidden, and their order
		async cardsBefore() {
			const serial = ++this.savedSerial
			try {
				const res = await this.$api.users.getCustomStorage('widgets_config')
				const saved = res?.data?.data
				// an answer that comes after a newer reading, or after a save, would put an older choice back on the page
				if (serial === this.savedSerial)
					this.savedWidgets = Array.isArray(saved) ? saved : []
			} catch {
				// not knowing which are hidden, none is shown
				if (serial === this.savedSerial)
					this.savedWidgets = false
			}
		},
		// the widgets changed: what is hidden, and the order, may have been written by the window that changed them
		apiWidgetsBefore(changed) {
			return changed ? this.cardsBefore() : undefined
		},
		// what a chip says (apiWidgets/chip.js, shared with the desktop)
		chipValue,
		chipLevel,
		chipTitle,
		cardLoaded({ name, icon }) {
			if (this.cardIcons[name] !== icon)
				this.cardIcons = { ...this.cardIcons, [name]: icon }
		},
		// The order and what is hidden, as the settings of this page have them now. They go over the choice as the box has it at this
		// moment, where the widgets of the classic home keep their places. Nothing is written when that choice cannot be read.
		// `listed` is the list, or what makes it when its turn comes (after the saves before it are written; null when the page cannot say
		// it then). `chosen` names the apps whose view this change sets (oneViewPerApp). Resolves to the list once written.
		widgetsChanged(listed, chosen = []) {
			if (!Array.isArray(listed) && typeof listed !== 'function')
				return
			// every change is written, in turn, and says when it is refused: a later one (a view chosen on a card) does not always hold
			// this one (a placement)
			this.widgetsSave = this.widgetsSave.then(async () => {
				try {
					const res = await this.$api.users.getCustomStorage('widgets_config')
					// a choice that was never saved is an empty one
					const empty = res?.data === '' || (res?.data?.success === 200 && res.data.data === '')
					const saved = res?.status === 200 && empty ? [] : res?.data?.data
					if (!Array.isArray(saved))
						throw new Error('not a list')
					const list = typeof listed === 'function' ? listed() : listed
					if (!Array.isArray(list))
						throw new Error('the page cannot say its layout')
					const stored = saved.filter(item => typeof item?.name === 'string')
					const full = oneViewPerApp(withAbsent(list, stored, list.map(item => item.name)), stored, list, chosen)
					if ((await this.$api.users.setCustomStorage('widgets_config', full))?.data?.success !== 200)
						throw new Error('not saved')
					// written: the page holds what the account holds, even when a later change is on its way (it may be refused)
					this.savedSerial++
					this.savedWidgets = full
					// a card that was hidden until now has never been read
					this.loadCards()
					return list
				} catch {
					// the settings go back to what is saved
					this.savedWidgets = Array.isArray(this.savedWidgets) ? [...this.savedWidgets] : this.savedWidgets
					this.$buefy.toast.open({ message: this.$t('The dashboard\'s settings could not be saved.'), type: 'is-danger', duration: 5000 })
				}
			})
			return this.widgetsSave
		},
		// How the card of `app` shows its widgets: drawn at once, then kept with the account's layout. While that layout cannot be read
		// nothing is written over it: the choice lasts as long as the page.
		async setAppView(app, view) {
			// this call's own choice: a later one for the app, even of the same view, is another (raw: a proxy would not be the same object)
			const choice = markRaw({ view })
			this.viewsChosen = { ...this.viewsChosen, [app]: choice }
			if (!Array.isArray(this.savedWidgets))
				return
			// made when its turn comes: a placement saved just before is in it; nothing when the layout could not be read again meanwhile
			await this.saveLayout(() => Array.isArray(this.savedWidgets) ? savedLayout(this.layoutCards, this.configuredTargets, this.appViews) : null, [app])
			// saved, the layout has it; refused, the card shows what the account keeps (a choice saved meanwhile included). A later
			// choice for the app, still on its way, is left alone.
			if (this.viewsChosen[app] === choice)
				this.viewsChosen = { ...this.viewsChosen, [app]: undefined }
		},
		// The layout written with the widgets placed on apps and how their cards show them. Once the account has it, what an earlier
		// build kept in this browser for those widgets and apps is removed: only for them, not for one this layout does not name.
		async saveLayout(make, chosen) {
			const list = await this.widgetsChanged(make, chosen)
			if (list) {
				forgetBrowserChoice(this.$store.state.user?.id, list)
				this.browserTargets = browserTargets(this.$store.state.user?.id)
			}
			return list
		},
		// a hidden card is not asked for
		cardsToProbe(list) {
			this.cardsListed = list
			return Array.isArray(this.savedWidgets) ? list.filter(card => this.savedWidgets.find(item => item?.name === `module:${card.name}`)?.show !== false) : []
		},
		barLevel(value) {
			if (value >= 90) {
				return 'danger'
			}
			return value >= 80 ? 'warning' : 'ok'
		},

		// the event Home.vue already listens for to open the Storage manager
		openStorage() {
			this.$EventBus.$emit('casaUI:openStorageManager')
		},

		// the box itself, as the Backups dialog does it: said first, since the services holding its files are stopped for the copy
		backupNow() {
			const name = this.backupDestination
			this.$buefy.dialog.confirm({
				title: this.$t('Back up this box to {name}?', { name }),
				message: this.$t('The services holding its files are stopped for the length of the copy, so the dashboard is unreachable for a few seconds. The backup shows in History as "This box".'),
				confirmText: this.$t('Back up'),
				cancelText: this.$t('Cancel'),
				onConfirm: async () => {
					try {
						await this.$api.backup.backupSystem(name, true)
						this.$buefy.toast.open({ message: this.$t('Backup of this box started.'), type: 'is-success', duration: 5000 })
					} catch (error) {
						const data = error.response && error.response.data
						this.$buefy.toast.open({ message: escape((data && data.message) || error.message), type: 'is-danger', duration: 6000 })
					}
				},
			})
		},

		// the same dialog as the settings menu's Backups entry
		// `tab` opens the dialog on that tab; a click hands its event here, which opens it as usual
		openBackups(tab) {
			this.$buefy.modal.open({
				component: defineAsyncComponent(() => import('@/components/settings/BackupDestinations.vue')),
				props: typeof tab === 'string' ? { initialTab: tab } : {},
				hasModalCard: true,
				customClass: 'backup-modal',
				trapFocus: true,
				canCancel: ['escape'],
				scroll: 'keep',
				animation: 'zoom-in',
			})
		},

		openRebuild() {
			this.$buefy.modal.open({
				component: defineAsyncComponent(() => import('@/components/settings/RebuildModal.vue')),
				hasModalCard: true,
				customClass: 'backup-modal',
				trapFocus: true,
				canCancel: ['escape'],
				scroll: 'keep',
				animation: 'zoom-in',
			})
		},

		// a failure opens what it is about: the disks, the backups, the fleet
		openAttention(item) {
			if (!this.canWrite) {
				return
			}
			if (item.key === 'backup') {
				this.openBackups()
			} else if (item.key === 'rebuild') {
				this.openRebuild()
			} else if (item.key.startsWith('fleet_')) {
				this.openFleetPage()
			} else if (item.key.startsWith('share-')) {
				this.openRemoteAccess()
			} else if (item.key.startsWith('monitor_')) {
				this.openMonitors()
			} else {
				this.openStorage()
			}
		},

		// the bell of the beta bar: brings the list into view, whatever the width (on a phone it is under the apps)
		// The list is in the zone the account chose, and it is always somewhere: it is looked for where it is drawn now. A ref would
		// be the one of the zone it has just left for the time of a render.
		showAttention() {
			const panel = this.$el.querySelector('.panel.attention')
			panel.scrollIntoView({ behavior: 'smooth', block: 'center' })
			panel.focus({ preventScroll: true })
		},

		// The window where an account says which cards it wants, in which zone and in which order. Nothing is written before Save.
		// It is given the layout as it is when it opens: a choice that is not read yet is read first, so that the window does not
		// call "unreadable" what is only on its way.
		async openLayout() {
			if (!Array.isArray(this.savedWidgets))
				await this.cardsBefore()
			// the window starts from what the account kept, not from the defaults of a read that has not ended
			await choicesRead(this.$api, this.$store)
			return import('@/components/dashboard/HomeLayoutModal.vue').then(({ default: HomeLayoutModal }) => {
				this.$buefy.modal.open({
					component: HomeLayoutModal,
					hasModalCard: true,
					trapFocus: true,
					canCancel: ['escape'],
					scroll: 'keep',
					animation: 'zoom-in',
					props: { apps: this.composeApps, drives: this.driveChoices, hiddenDrives: this.$store.state.hiddenDrives, driveNames: this.$store.state.driveNames, targets: this.configuredTargets, cards: this.layoutCards, order: this.available, searchBar: Boolean(this.$store.state.searchEngineSwitch), unread: !Array.isArray(this.savedWidgets) },
					events: {
						save: async ({ layout, searchBar, targets, hiddenDrives, driveNames }) => {
							if (hiddenDrives || driveNames)
								saveDriveChoices(this.$api, this.$store, { hidden: hiddenDrives, names: driveNames })
							if (searchBar !== Boolean(this.$store.state.searchEngineSwitch))
								this.$emit('searchBarChange', searchBar)
							await this.saveLayout(() => savedLayout(layout, targets ?? this.configuredTargets, this.appViews))
						},
					},
				})
			})
		},

		// the window where the shared apps are protected, as the app's sharing window opens it
		openMonitors() {
			return import('@/components/settings/MonitorsModal.vue').then(({ default: MonitorsModal }) => {
				this.$buefy.modal.open({
					component: MonitorsModal,
					hasModalCard: true,
					trapFocus: true,
					canCancel: ['escape'],
					scroll: 'keep',
					animation: 'zoom-in',
				})
			})
		},

		openRemoteAccess() {
			return import('@/components/settings/RemoteAccessModal.vue').then(({ default: RemoteAccessModal }) => {
				this.$buefy.modal.open({
					component: RemoteAccessModal,
					hasModalCard: true,
					trapFocus: true,
					canCancel: ['escape'],
					scroll: 'keep',
					animation: 'zoom-in',
				})
			})
		},

		openFleetPage() {
			openFleet(this.$buefy, this.$store.state)
		},

		whenOf(date) {
			return whenOf(date, this.translate)
		},

		roleLabel(role) {
			return { system: this.$t('System'), data: this.$t('Data disk'), parity: this.$t('Parity disk'), zfs: 'ZFS' }[role] || ''
		},

		fleetStateLabel(state) {
			return { online: this.$t('Online'), offline: this.$t('Offline'), never: this.$t('Never connected') }[state]
		},

		utilizationDrives() {
			const system = {
				key: 'system',
				name: this.$t('System drive'),
				role: 'system',
				health: this.health,
				temperature: 0,
				percent: percent(this.disk.used, this.disk.size),
				detail: `${this.renderSize(this.disk.used || 0)} / ${this.renderSize(this.disk.size || 0)}`,
			}
			const shared = duplicateSerials(this.usb)
			const usb = this.usb.map(disk => ({
				key: `usb_${disk.name}`,
				id: driveKey(disk, shared),
				ids: driveIds(disk, shared),
				name: driveLabel(disk, this.$store.state.driveNames, shared),
				role: '',
				health: '',
				temperature: 0,
				percent: usbPercent(disk),
				detail: this.renderSize(disk.size || 0),
			}))
			return [system, ...usb]
		},

		// the figures, and the temperature when the drive reads one
		driveDetail(drive) {
			return [drive.detail, drive.temperature ? `${drive.temperature}°C` : ''].filter(Boolean).join(' · ')
		},

		driveHealthLabel(health) {
			if (health === 'passed') {
				return this.$t('Healthy')
			}
			return health === 'failed' ? this.$t('Damage') : this.$t('No SMART data')
		},

		// the graphics card as a tile (phones, compact tiles): the first card, as the big card leads with it
		gpuTileData() {
			const card = this.gpu[0]
			if (!card)
				return null
			const reads = card.state === 'ok' && Number.isFinite(card.load)
			const load = reads ? Math.round(card.load) : null
			const memory = reads && Number.isFinite(card.memory_used) && Number.isFinite(card.memory_total)
				? `${this.renderSize(card.memory_used)} / ${this.renderSize(card.memory_total)}`
				: ''
			const name = (card.name || '').replace(/^(NVIDIA|AMD|Intel(\(R\))?)\s+/i, '')
			return {
				key: 'gpu',
				label: this.$t('Graphics card'),
				value: reads ? `${load} %` : ({ reserved: this.$t('Reserved for virtual machines'), asleep: this.$t('Asleep') }[card.state] || this.$t('No measure available')),
				bar: load,
				level: reads ? this.barLevel(load) : 'ok',
				detail: [name, memory].filter(Boolean).join(' · '),
			}
		},

		backupTileData() {
			const { status, at, error, partial, failedApps } = this.backup
			// the strip is narrow: the day here, the full date and time in the Backups panel
			const when = new Date(at)
			return {
				key: 'backup',
				label: this.$t('Backups'),
				value: status === 'none' ? this.$t('No backup yet') : when.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }),
				bar: null,
				level: status === 'failed' ? 'danger' : 'ok',
				detail: status === 'none' ? '' : when.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }),
				status: status === 'failed' ? (partial ? this.$t('Backup failed for {apps}', { apps: failedApps }) : this.$t('The last backup failed')) : '',
				title: error,
				onClick: this.openBackups,
			}
		},

		follow(sample) {
			migrateNetPick(this.$store, sample)
			this.rates = this.rateWindow(sample)
			this.previousNet = this.net
			this.net = sample
			const card = this.showInterface()
			// the box's clock, in seconds like the series, not the browser's
			// a read without a curve for the interface gets none made up from the samples
			this.history?.push({ t: Number(card?.time) || Math.floor(Date.now() / 1000), cpu: Number(this.cpu.percent), mem: Number(this.mem.usedPercent), rx: this.curves.rx.length ? this.speed?.down : undefined, tx: this.curves.tx.length ? this.speed?.up : undefined, gpu: [0, 1].map(i => this.gpu.find(card => card.index === i && card.state === 'ok')?.load) })
		},

		// the card followed and its figures, out of the last two reads: after a new read, and after a new choice (CasaOS#291)
		showInterface() {
			const card = this.net[followedInterface(this.net, this.$store.state.networkInterface, this.followed, this.rates)]
			this.followed = card?.name || ''
			// the previous read of the same card, by name: another one may have taken its place
			this.speed = netSpeed(this.previousNet?.find(item => item?.name === card?.name), card)
			// an interface named only now, or another one: its curve is another series of the same read of the history
			if (this.history && this.iface !== this.historyIface) {
				this.historyIface = this.iface
				this.history.follow(this.iface)
			}
			return card
		},

		pickInterface(name) {
			pickNetInterface(this.$api, this.$store, name)
		},

		// The cards read the box's history while they are shown; the compact tiles need none.
		followHistory() {
			this.history?.stop()
			this.history = null
			this.historyAvailable = false
			if (!this.cardsDrawn || !this.mayRead('system')) {
				return
			}
			this.historyIface = this.iface
			const history = createHostHistory({
				iface: this.iface,
				onChange: () => {
					this.curves = history.curves()
					this.historyAvailable = history.available()
				},
			})
			this.history = history
			history.start()
		},

		openCard(key) {
			if (key === 'storage') {
				this.openStorage()
			} else if (key === 'backup') {
				// on what runs, as the panel's See details did
				this.openBackups(this.liveBackup ? 'running' : undefined)
			} else {
				openStatistics(this.$buefy, this.$store.state, { item: 'core|host' })
			}
		},

		followBackup(properties, percent) {
			const kind = properties['backup:kind'] || 'backup'
			this.running[`${kind}:${properties['app:name']}`] = { title: backupSubject(properties, this.translate), percent, restore: kind === 'restore' }
		},

		// the finished run is in the log now: read it rather than wait a minute
		endBackup(properties) {
			delete this.running[`${properties['backup:kind'] || 'backup'}:${properties['app:name']}`]
			if (!this.runningBackup) {
				this.refreshSlow()
			}
		},

		// Reads what runs; says whether a backup that ran has just ended. While one runs it is read
		// again every few seconds, on a timer of its own that stops when nothing runs.
		async readLive() {
			const had = this.live.backups.length > 0
			try {
				// no envelope: the body is {backups, passes}
				const data = (await this.$api.backup.getRunning()).data || {}
				this.live = { backups: data.backups || [], passes: data.passes || [] }
			} catch {
				// an older AM (404): the card is as it was
				this.live = { backups: [], passes: [] }
			}
			if (this.liveTimer === -1) {
				return false
			}
			clearTimeout(this.liveTimer)
			if (this.live.backups.length) {
				this.liveTimer = setTimeout(this.liveTick, LIVE_REFRESH)
			}

			return had && !this.live.backups.length
		},

		// a backup that ended is in the log now: read it rather than wait a minute
		async liveTick() {
			if (await this.readLive()) {
				this.refreshSlow()
			}
		},

		// a module the account may read: the others are neither read nor shown
		mayRead(module) {
			return this.$store.getters.canReadModule(module)
		},

		async refreshSlow() {
			if (this.mayRead('backups')) {
				await this.readBackups()
			}
			if (this.mayRead('storage')) {
				await this.readStorage()
			}
			// 404 on a core without a fleet, nothing to show on a box that is not a master
			if (this.mayRead('fleet')) {
				try {
					this.fleetState = (await this.$api.fleet.status()).data.data
				} catch {
					this.fleetState = null
				}
			}
			// a core without the route leaves the store empty: no item. The sharing is the owner's.
			if (this.canWrite) {
				await refreshGuard()
			}
			await this.readMonitors()
			await this.readGpuApps()
		},

		// Which apps were given the graphics card: AppManagement's answer, the owner's alone. Read with the slow
		// refresh, never with the 5 s figures: it asks Docker. A tab nobody looks at keeps what it has.
		async readGpuApps() {
			if (!this.gpu.length || !this.canWrite) {
				this.gpuApps = null
				return
			}
			if (document.hidden) {
				return
			}
			try {
				const apps = (await this.$api.gpu.get()).data.data.apps
				this.gpuApps = Array.isArray(apps) ? apps : null
			} catch {
				// an AM that predates the list, or one that does not answer: no line
				this.gpuApps = null
			}
		},

		// The watched addresses are the owner's. A core without them answers 400, and a box that watches none an empty list: no card.
		async readMonitors(options) {
			if (this.$store.getters.isAdmin === true)
				await refreshMonitors(options)
		},
		monitorsChanged() {
			return this.readMonitors({ force: true })
		},

		async readBackups() {
			// an older box answers 404 to either: its tile is then left out
			try {
				this.runs = (await this.$api.backup.getRuns()).data.data || []
			} catch {
				this.runs = []
			}
			try {
				this.destinations = (await this.$api.backup.getDestinations()).data.data || []
			} catch {
				this.destinations = []
			}
			try {
				this.schedules = (await this.$api.backup.getSchedules()).data.data || []
			} catch {
				this.schedules = []
			}
			// not awaited: a slow app list holds back nothing else
			this.readInstalled()
			await this.readLive()
			try {
				// no envelope: the body is {operations, os_upgrade_open}
				this.operations = (await this.$api.backup.getOperations()).data.operations || []
			} catch {
				this.operations = []
			}
			this.rebuildMode = ''
			if (this.rebuildOpen) {
				try {
					this.rebuildMode = (await this.$api.backup.getRebuild()).data.data.mode || ''
				} catch {
					// the line stays the plain one
				}
			}
		},

		// The apps the box has, asked only while the runs would say the last backup failed. Only the admin's list holds them all:
		// another account's is cut to what it may see.
		async readInstalled() {
			if (this.$store.getters.isAdmin !== true || backupTile(this.runs).status !== 'failed') {
				this.installed = null
				return
			}
			try {
				this.installed = installedApps((await this.$openAPI.appGrid.getAppGrid()).data.data)
			} catch {
				this.installed = null
			}
		},

		async readStorage() {
			try {
				this.snapraidState = (await this.$api.disks.snapraid()).data.data
			} catch {
				this.snapraidState = null
			}
			// an older box answers 404 to either: the panel then has the utilization's drives
			try {
				this.storageList = (await this.$api.storage.list({ system: 'show' })).data.data || []
				this.driveList = (await this.$api.disks.getDiskList()).data.data.disks || []
			} catch {
				this.storageList = []
				this.driveList = []
			}
			try {
				this.zfsPools = (await this.$api.disks.zfs()).data.data.pools || []
			} catch {
				this.zfsPools = []
			}
			try {
				this.raidArrays = (await this.$api.disks.raid()).data.data || []
			} catch {
				this.raidArrays = []
			}
			// df runs on every ask of this one: the owner's only
			if (!this.canWrite) {
				return
			}
			try {
				this.unreadableMounts = (await this.$api.disks.unreadable()).data.data || []
			} catch {
				this.unreadableMounts = []
			}
		},
	},
	sockets: {
		'backup:begin': function (res) {
			this.followBackup(res.Properties, 0)
			this.readLive()
		},
		'backup:progress': function (res) {
			this.followBackup(res.Properties, Math.max(0, Number(res.Properties['app:progress']) || 0))
		},
		'backup:end': function (res) {
			this.endBackup(res.Properties)
		},
		'backup:error': function (res) {
			this.endBackup(res.Properties)
		},
		'casaos:system:utilization': function (res) {
			const data = res.Properties
			const cpu = JSON.parse(data.sys_cpu)
			this.watts = cpuWatts(this.cpu.power, cpu.power)
			this.cpu = cpu
			this.mem = JSON.parse(data.sys_mem)
			// before the disks: a box whose storage service is down still shows its card
			this.gpu = gpuList(JSON.parse(data.sys_gpu || '[]'))
			this.disk = JSON.parse(data.sys_disk)
			this.usb = JSON.parse(data.sys_usb || '[]')
			this.follow(JSON.parse(data.sys_net))
		},
	},
}
</script>

<style lang="scss" scoped>
.tiles {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(9.5rem, 1fr));
	gap: 0.75rem;
	margin-bottom: 1rem;
	align-items: stretch;

	// beside the cards SnapRAID is alone: a tile's width, not the whole row
	&.is-beside-cards {
		grid-template-columns: repeat(auto-fill, minmax(9.5rem, 1fr));
	}

	.widget {
		margin-bottom: 0;
	}

	// a phone's two columns: an odd last tile (the network one) takes the row, so its rate stays on one line
	@include mobile {
		.tile:last-child:nth-child(odd) {
			grid-column: 1 / -1;
		}
	}
}

.tile {
	min-width: 0;

	.widget-content {
		padding: 0.75rem 1rem;
	}

	&.is-clickable {
		cursor: pointer;

		&:focus-visible {
			outline: 2px solid #fff;
			outline-offset: 2px;
		}
	}
}

.tile-label {
	font-size: 0.75rem;
	text-transform: uppercase;
	letter-spacing: 0.04em;
	opacity: 0.8;

	// at the end of the line, so that its menu opens inwards from either column of a phone
	.iface-picker {
		float: right;
	}
}

.tile-value {
	font-size: 1.375rem;
	font-weight: 600;
	line-height: 1.75rem;
	// a word such as "No backup yet" wraps rather than ending in an ellipsis
	overflow-wrap: anywhere;
}

.tile-bar {
	height: 4px;
	border-radius: 2px;
	background: rgba(255, 255, 255, 0.2);
	margin: 0.375rem 0;
	overflow: hidden;

	div {
		height: 100%;
		background: #fff;

		&.warning {
			background: #ffc107;
		}

		&.danger {
			background: #ff6b6b;
		}
	}
}

.tile-detail {
	font-size: 0.75rem;
	min-height: 1rem;
	opacity: 0.85;

	&.is-danger {
		color: #ff9d9d;
		opacity: 1;
	}
}

// side panels on the left, the apps on the right; one column on a narrow screen
// The chips are drawn in the top bar of the home (a Teleport): styled here, where their markup is.
.beta-chips {
	display: flex;
	// narrower than its chips on a phone: they go on a second line, the bar does not scroll
	min-width: 0;
	flex-wrap: wrap;
	align-items: center;
	gap: 0.25rem;
	// without a place in a bar, they are a line above the tiles
	margin-bottom: 0.5rem;
}

.beta-chip {
	display: inline-flex;
	align-items: center;
	gap: 0.375rem;
	max-width: 14rem;
	height: 2rem;
	padding: 0 0.625rem;
	border: 0;
	border-radius: 1rem;
	background: transparent;
	color: #f1f5f9;
	font-size: 0.875rem;
	white-space: nowrap;

	&:is(a, button) {
		cursor: pointer;

		&:hover {
			background: rgba(255, 255, 255, 0.1);
		}
	}

	&:focus-visible {
		outline: 2px solid #fff;
	}
}

.chip-value {
	overflow: hidden;
	font-weight: 600;
	text-overflow: ellipsis;

	&.is-warning {
		color: #fbbf24;
	}

	&.is-danger {
		color: #f87171;
	}
}

.beta-chip .chip-name {
	overflow: hidden;
	max-width: 6rem;
	opacity: 0.7;
	text-overflow: ellipsis;
}

// above the app cards' badges (z-index 20 and 30), and the dashboard's glass in both themes, as the weather's menu
.beta-chips-more :deep(.dropdown-menu) {
	z-index: 40;
}

.beta-chips-more :deep(.dropdown-content) {
	border: 1px solid rgba(255, 255, 255, 0.08);
	border-radius: 1rem;
	background: rgba(11, 18, 32, 0.85);
	backdrop-filter: blur(18px);
	color: #f1f5f9;
}

.beta-chips-more :deep(.dropdown-item) {
	min-width: 14rem;
	padding: 0.5rem 1rem;
	color: #f1f5f9;
}

.chip-row {
	display: flex;
	align-items: center;
	gap: 0.5rem;
	padding: 0.375rem 0;
	color: inherit;
	white-space: nowrap;

	.chip-name {
		flex: 1;
		overflow: hidden;
		text-overflow: ellipsis;
	}
}

.beta-body {
	display: grid;
	grid-template-columns: minmax(0, 1fr);
	gap: 1rem;
	align-items: start;

	// without a card in the left column there is no column: the apps take the width
	@include desktop {
		&.has-side {
			grid-template-columns: minmax(16rem, 20rem) minmax(0, 1fr);
		}
	}
}

.beta-aside {
	display: grid;
	// the track stays the column's width: a long label is cut short, it does not widen the cards
	grid-template-columns: minmax(0, 1fr);
	gap: 0.75rem;

	// beside the apps and the row under them, when there is one: without it a second row would only add its gap under the page
	@include desktop {
		.has-below > & {
			grid-row: 1 / span 2;
		}
	}

	.widget,
	:deep(.metric-cards) {
		margin-bottom: 0;
	}
}

// the cards an account put under the apps: as many columns as the width gives, each card its own height
.beta-below {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(min(100%, 17rem), 1fr));
	gap: 0.75rem;
	align-items: start;
	min-width: 0;

	.widget,
	:deep(.metric-cards) {
		margin-bottom: 0;
	}
}

.beta-main {
	min-width: 0;
	// one column: the apps before the panels
	order: -1;

	@include desktop {
		order: 0;
	}
}

// the side panels: one anatomy, head / rows / foot, the foot's line edge to edge
.panel .widget-content {
	padding: 0;
}

.panel-head {
	display: flex;
	align-items: center;
	gap: 0.625rem;
	padding: 0.75rem 0.875rem;
}

.panel-tile {
	display: flex;
	align-items: center;
	justify-content: center;
	flex-shrink: 0;
	width: 2rem;
	height: 2rem;
	border-radius: 0.625rem;
	background: rgba(255, 255, 255, 0.1);
}

.panel-title {
	flex: 1;
	min-width: 0;
	font-weight: 600;
}

.panel-chip {
	flex-shrink: 0;
	height: 1.375rem;
	padding: 0 0.5625rem;
	border-radius: 0.6875rem;
	background: rgba(255, 255, 255, 0.1);
	font-size: 0.75rem;
	font-weight: 600;
	line-height: 1.375rem;
	white-space: nowrap;

	&.is-ok {
		background: rgba(34, 197, 94, 0.16);
		color: #4ade80;
	}

	&.is-warning {
		background: rgba(245, 158, 11, 0.18);
		color: #fbbf24;
	}

	&.is-danger {
		background: rgba(239, 68, 68, 0.18);
		color: #fca5a5;
	}

	&.is-info {
		background: rgba(59, 130, 246, 0.18);
		color: #93c5fd;
	}
}

.panel-body {
	display: flex;
	flex-direction: column;
	gap: 0.625rem;
	margin: 0;
	padding: 0 0.875rem 0.75rem;
	list-style: none;
}

.panel-row {
	display: flex;
	align-items: center;
	gap: 0.625rem;
	width: 100%;
	min-height: 1.75rem;
	padding: 0;
	border: 0;
	background: none;
	color: inherit;
	font: inherit;
	text-align: left;
}

.panel-grow {
	flex: 1;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.panel-dot {
	flex-shrink: 0;
	width: 0.5rem;
	height: 0.5rem;
	border-radius: 50%;
	background: rgba(255, 255, 255, 0.35);

	&.is-ok,
	&.is-passed,
	&.is-online {
		background: #4ade80;
	}

	&.is-warning {
		background: #fbbf24;
	}

	&.is-danger,
	&.is-failed,
	&.is-offline {
		background: #f87171;
	}
}

.panel-value {
	flex-shrink: 0;
	width: 2.25rem;
	font-size: 0.75rem;
	text-align: right;
	opacity: 0.85;
}

.panel-role {
	flex-shrink: 0;
	height: 1.125rem;
	padding: 0 0.375rem;
	border-radius: 0.5625rem;
	background: rgba(255, 255, 255, 0.1);
	font-size: 0.6875rem;
	font-weight: 600;
	line-height: 1.125rem;
}

.panel-foot {
	display: flex;
	align-items: center;
	// two actions that do not fit side by side go one under the other, whole
	flex-wrap: wrap;
	gap: 0.5rem;
	padding: 0.625rem 0.875rem;
	border-top: 1px solid rgba(255, 255, 255, 0.1);
}

.panel-action {
	display: flex;
	align-items: center;
	flex: 1 1 14rem;
	gap: 0.5rem;
	min-width: 0;
	height: 2.25rem;
	padding: 0 0.75rem;
	border: 0;
	border-radius: 0.625rem;
	background: rgba(255, 255, 255, 0.08);
	color: inherit;
	font: inherit;
	font-weight: 500;
	text-align: left;
	cursor: pointer;

	&:hover {
		background: rgba(255, 255, 255, 0.16);
	}

	&:focus-visible {
		outline: 2px solid #fff;
		outline-offset: 2px;
	}

	&.is-primary {
		flex: 0 0 auto;
		justify-content: center;
		background: #3b82f6;
		color: #fff;
		font-weight: 600;

		&:hover {
			background: #2563eb;
		}
	}
}

// the backups card: a thread in the order of time, and its two actions on one line (the column is 20rem wide)
.backups {
	// the second action asks for little, so both hold on one line of the column; they still wrap, whole, when they cannot (huge text)
	.panel-action:not(.is-primary) {
		flex-basis: 6rem;
	}

	.progress {
		height: 0.375rem;
		margin: 0.1875rem 0;
	}

	.panel-error {
		font-size: 0.75rem;
	}
}

.thread-node {
	position: relative;
	display: flex;
	flex-direction: column;
	gap: 0.1875rem;
	padding-left: 1.25rem;

	// the line to the next node: from under this dot to above the next one, across the gap of the body
	&:not(:last-child)::after {
		content: '';
		position: absolute;
		top: 1.1875rem;
		bottom: -0.8125rem;
		left: 0.21875rem;
		width: 1px;
		background: rgba(255, 255, 255, 0.2);
	}

	.panel-dot {
		position: absolute;
		top: 0.4375rem;
		left: 0;

		&.is-info {
			background: #60a5fa;
			box-shadow: 0 0 0 3px rgba(96, 165, 250, 0.28);
		}

		// what has not happened yet
		&.is-next {
			border: 1.5px solid rgba(255, 255, 255, 0.55);
			background: none;
		}
	}

	// a node is a column: left to it, a link would stretch and centre its words
	.live-details {
		align-self: flex-start;
	}
}

.thread-text {
	font-size: 0.875rem;
	font-weight: 500;
}

// the cards of the modules: the module's words, drawn as the other panels draw theirs
.module-owner {
	display: block;
	font-size: 0.6875rem;
	font-weight: 400;
	opacity: 0.7;
}

.module-value {
	flex-shrink: 0;
	font-size: 0.75rem;
	opacity: 0.85;
}

.module-unavailable {
	padding: 0 0.875rem 0.75rem;
	font-size: 0.8125rem;
	opacity: 0.8;
}

// an API widget: a bar under a row (a share of 100, in the colour of the row's level), the figures, and the rows left out
.panel-row.has-bar {
	flex-wrap: wrap;
	row-gap: 0.25rem;
}

.module-bar {
	display: block;
	flex: 0 0 100%;
	height: 0.25rem;
	border-radius: 0.125rem;
	background: rgba(255, 255, 255, 0.14);
	overflow: hidden;

	span {
		display: block;
		height: 100%;
		border-radius: inherit;
		background: rgba(255, 255, 255, 0.7);
	}

	&.is-ok span {
		background: #4ade80;
	}

	&.is-info span {
		background: #93c5fd;
	}

	&.is-warning span {
		background: #fbbf24;
	}

	&.is-danger span {
		background: #f87171;
	}
}

// The sidebar shows two figures per row. Wide cards can fit more.
.panel-body.is-figures {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	// a figure keeps its own height beside a taller one
	align-items: start;
	gap: 0.75rem 0.625rem;

	.panel-row {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: 0.125rem 0.375rem;
	}

	.module-value {
		grid-row: 1;
		grid-column: 1 / -1;
		font-size: 1.375rem;
		font-weight: 600;
		line-height: 1.2;
		opacity: 1;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.panel-grow {
		font-size: 0.75rem;
		opacity: 0.75;
	}

	.module-bar {
		grid-column: 1 / -1;
	}
}

// Under the apps, give lists the full row and let their entries flow across it.
.beta-below {
	.monitors,
	.api-panel {
		grid-column: 1 / -1;
	}

	.monitors .panel-body,
	.api-panel .panel-body {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 15rem), 1fr));
		gap: 0.375rem 1rem;
	}

	.api-panel .panel-body.is-figures {
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 7.5rem), 1fr));
		gap: 0.75rem 0.625rem;
	}
}

.module-more {
	padding: 0 0.875rem 0.75rem;
	font-size: 0.75rem;
	opacity: 0.7;
}

.module-row-action {
	flex-shrink: 0;
	height: 1.5rem;
	padding: 0 0.625rem;
	border: 0;
	border-radius: 0.5rem;
	background: rgba(255, 255, 255, 0.1);
	color: inherit;
	font: inherit;
	font-size: 0.75rem;
	cursor: pointer;

	&:hover {
		background: rgba(255, 255, 255, 0.18);
	}

}

.module-row-action:disabled,
.module-panel .panel-action:disabled {
	opacity: 0.5;
	cursor: default;
}

// the worst alert colours the edge of the card; the ring, not a border, so nothing moves
.attention {
	&.is-warning {
		box-shadow: inset 0 0 0 1px rgba(245, 158, 11, 0.45);
	}

	&.is-danger {
		box-shadow: inset 0 0 0 1px rgba(239, 68, 68, 0.5);
	}

	&:focus {
		outline: none;
	}
}

.attention-item {
	cursor: pointer;

	&:hover .panel-grow {
		text-decoration: underline;
	}
}

.drive {
	display: flex;
	flex-direction: column;
	gap: 0.375rem;

	.tile-bar {
		margin: 0;
	}
}

.drive-health.is-failed {
	flex-shrink: 0;
	color: #ff9d9d;
	font-size: 0.75rem;
}

.panel-empty,
.panel-error {
	margin: 0;
}

.panel-empty {
	opacity: 0.85;
}

// restic and rclone errors are one unbroken line of URLs: wrap them and keep four
// lines, the whole text stays in the tooltip
.panel-error {
	color: #ff9d9d;
	overflow: hidden;
	overflow-wrap: anywhere;
	display: -webkit-box;
	-webkit-line-clamp: 4;
	-webkit-box-orient: vertical;
}

.monitor-reading {
	flex-shrink: 0;
	font-size: 0.75rem;
	opacity: 0.85;

	&.is-danger,
	&.is-warning {
		color: #ff9d9d;
	}
}

.fleet-state {
	flex-shrink: 0;
	font-size: 0.75rem;
	opacity: 0.85;

	.is-offline & {
		color: #ff9d9d;
		opacity: 1;
	}
}
</style>
