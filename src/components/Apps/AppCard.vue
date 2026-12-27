<template>
	<div :class="{ 'is-compact': compact, 'has-readings': apiWidgets.length > 0 }" :role="compact ? 'button' : undefined" :tabindex="compact ? 0 : undefined" class="common-card is-flex is-align-items-center is-justify-content-center  app-card"
		@click="compact && openFromCard($event)" @contextmenu="openMenuFromCard" @touchstart.passive="heldByTouch = false" @touchend="liftAfterMenu" @keydown.enter.self="compact && openFromCard($event)" @mouseleave="hover = true" @mouseover="onOver">
		<!-- compact (beta dashboard): the whole card opens the app, not only its icon -->
		<!-- the icon is beside the name there, so a badge of words on it is drawn over the name (CasaOS#300): the chip says it.
			A git app's state or new commits first, a failed build mattering more than a newer image. Then a critical
			vulnerability the update fixes, which says more than "an update" and takes its place -->
		<span v-if="compact && repoBadge" :class="{ 'is-critical': repoBadge.type === 'is-danger' }" class="update-chip">{{ $t(repoBadge.label) }}</span>
		<span v-else-if="compact && vulnActionable" class="update-chip is-critical">{{ vuln.exploited > 0 ? $t(vuln.exploited === 1 ? '{count} exploited · update (one)' : '{count} exploited · update', { count: vuln.exploited }) : $t(vuln.critical === 1 ? '{count} critical · update (one)' : '{count} critical · update', { count: vuln.critical }) }}</span>
		<span v-else-if="compact && item.update_available" class="update-chip">{{ $t('Available update') }}</span>
		<!-- Action Button Start -->
		<div v-if="item.app_type !== 'system' && !isUninstalling && hasActions" :class="{ 'is-open': dropState }" class="action-btn">
			<!-- the button inside the trigger is the one tab stop: Buefy's own trigger box is taken out of the order -->
			<b-dropdown ref="dro" :mobile-modal="false" :triggers="['contextmenu', 'click']" animation="fade1"
				append-to-body class="app-card-drop is-glass" :position="dropdownPosition" :trigger-tabindex="-1"
				@active-change="setDropState">
				<template #trigger>
					<button :aria-controls="menuId" :aria-expanded="String(dropState)" :aria-label="$t('App menu')" class="app-menu-trigger" type="button" @click="handleDorpdownPosition">
						<b-icon class="is-clickable" icon="dots-vertical-outline" pack="casa" />
					</button>
				</template>

				<!-- CasaOS#273: the entries grouped as in the Settings menu. Each keeps the condition it had in the flat
					list: `menu` holds them all, and a group shows only when one of its entries does. -->
				<b-dropdown-item :focusable="false" aria-role="menu-item" custom :style="menuStyle">
					<div :id="menuId" ref="menu" :aria-label="containerName" class="app-menu" role="group" @keydown="onMenuKey">
						<!-- a phone shows the menu as a sheet: the veil behind it takes the tap that closes it, not the card under it -->
						<div class="app-menu-veil" @click.stop="closeMenu"></div>

						<div class="app-menu-head">
							<b-image :src="item.icon" :src-fallback="$asset('/img/app/default.svg')" class="app-menu-icon" />
							<div class="app-menu-title">
								<p class="app-menu-name">{{ containerName }}</p>
								<p v-if="headFacts" class="app-menu-facts">
									<span v-if="showState" :class="healthWarning ? healthWarning.dot : item.status === 'running' ? 'is-running' : 'is-stopped'" class="state-dot"></span>
									{{ headFacts }}
								</p>
							</div>
							<button v-if="menu.favorite" :aria-pressed="String(favorite)" :title="favorite ? $t('Remove from favorites') : $t('Add to favorites')"
								class="app-menu-icon-btn" data-favorite type="button" @click="toggleFavorite">
								<b-icon :class="{ 'is-on': favorite }" :icon="favorite ? 'star' : 'star-outline'" />
								<span class="is-sr-only">{{ favorite ? $t('Remove from favorites') : $t('Add to favorites') }}</span>
							</button>
							<button v-if="menu.tips" :title="$t('Tips')" class="app-menu-icon-btn" data-tips type="button" @click="openTips(item.name)">
								<b-icon icon="help-circle-outline" />
								<span class="is-sr-only">{{ $t('Tips') }}</span>
							</button>
						</div>

						<!-- what is done most, with words: Open, and for who may write Restart and Start or Stop -->
						<div v-if="menu.open || menu.power" class="app-menu-quick">
							<b-button v-if="menu.open" :disabled="!canOpen" data-open icon-left="open-in-new" tag="button" type="is-text" @click="openApp(item)">
								{{ $t('Open') }}
							</b-button>
							<template v-if="menu.power">
								<b-button :disabled="item.status !== 'running'" :loading="isRestarting" data-restart icon-left="restart" type="is-text" @click="restartApp">
									{{ $t('Restart') }}
								</b-button>
								<b-button :class="item.status === 'running' ? 'is-stop' : 'is-start'" :icon-left="item.status === 'running' ? 'stop' : 'play'" :loading="isStarting" data-power
									type="is-text" @click="toggle(item)">
									{{ item.status === 'running' ? $t('Stop') : $t('Start') }}
								</b-button>
							</template>
						</div>
						<!-- a compose app made again from its files: Restart does not read them again -->
						<b-button v-if="menu.recreateApp" :disabled="item.status !== 'running' || isRestarting" data-recreate-app expanded icon-left="restore" type="is-text" @click="recreateAppConfirm">
							{{ $t('Recreate') }}
						</b-button>

						<template v-if="groups.manage">
							<p class="app-menu-group">{{ $t('Manage') }}</p>
							<div class="app-menu-section">
								<b-button v-if="menu.settings" expanded icon-left="cog-outline" type="is-text" @click="configApp()">
									{{ $t('Setting') }}
								</b-button>
								<template v-if="menu.watch">
									<!-- an address the Settings window watches is changed there, never from a link -->
									<b-button v-if="monitor && !ownMonitor" data-watched-settings expanded icon-left="eye-check-outline" type="is-text" @click="openMonitors">
										{{ $t('Watched in Settings') }}
									</b-button>
									<b-button v-else :icon-left="ownMonitor ? 'eye-off-outline' : 'eye-outline'" :loading="isWatching" data-watch expanded type="is-text" @click="toggleWatch">
										{{ ownMonitor ? $t('Stop watching') : $t('Watch this address') }}
									</b-button>
									<p class="app-menu-hint">{{ $t('The box checks the address, not your browser: behind a VPN or a local DNS, asking for a login (401/403) or on the box itself (localhost), it can read unreachable.') }}</p>
								</template>
								<!-- straight to the Containers tab of its settings: what it runs, and what each container uses -->
								<b-button v-if="menu.containers" data-containers expanded icon-left="cube-outline" type="is-text" @click="configApp('containers')">
									{{ $t('Containers') }}
								</b-button>
								<b-button v-if="menu.logs" expanded icon-left="text-box-outline" type="is-text" @click="showLogs()">
									{{ $t('Logs') }}
								</b-button>
								<b-button v-if="menu.security" expanded icon-left="shield-outline" type="is-text" @click="showSecurity()">
									{{ $t('Security') }}
								</b-button>
								<b-button v-if="menu.details" expanded icon-left="information-outline" type="is-text" @click="showContainerDetail()">
									{{ $t('Details') }}
								</b-button>
								<b-button v-if="menu.exportCompose" expanded icon-left="file-export-outline" type="is-text" @click="exportYAML(item)">
									{{ $t('Export as Compose') }}
								</b-button>
								<b-button v-if="menu.rebuild" :loading="isRebuilding" expanded icon-left="autorenew" type="is-text" @click="rebuild(item)">
									{{ $t('Rebuild') }}
								</b-button>
							</div>
						</template>

						<template v-if="groups.updates">
							<p class="app-menu-group">{{ $t('Updates') }}</p>
							<div class="app-menu-section">
								<!-- one row, the rest under it; an entry alone (a reader's release notes, a container's recreate) is never hidden -->
								<button v-if="menu.checkUpdate" :aria-expanded="String(updatesOpen)" class="button is-text is-fullwidth app-menu-toggle" data-update-toggle type="button" @click="toggleUpdates">
									<b-icon icon="update" />
									<span class="app-menu-grow">{{ $t('Update') }}</span>
									<span v-if="updateBadge" class="app-menu-badge">{{ $t('New version') }}</span>
									<b-icon :icon="updatesOpen ? 'chevron-up' : 'chevron-down'" class="app-menu-chevron" />
								</button>
								<div v-show="updatesOpen || !menu.checkUpdate" :class="{ 'is-nested': menu.checkUpdate }" class="app-menu-more" data-update-more>
									<!-- imported apps too: for those the update is a pull of the tags they already
										name, which is the only kind of update they can have -->
									<b-button v-if="menu.checkUpdate" expanded icon-left="cloud-download-outline" type="is-text" @click="checkAppVersion(item.name)">
										{{ $t('Check then update') }}
										<b-loading :active="isCheckThenUpdate || isUpdating" :is-full-page="false">
											<img :src="$asset('/img/loading/waiting.svg')" alt="pending" class="ml-4 is-24x24">
										</b-loading>
									</b-button>
									<!-- CasaOS#171: no badge, no update by Update all nor the nights; the owner's alone. Not
										for an app built from a repository: its own deployments do not read the list -->
									<b-button v-if="menu.updateChecks" :icon-left="item.update_checks_off ? 'sync' : 'sync-off'" data-update-checks expanded type="is-text" @click="toggleUpdateChecks">
										{{ item.update_checks_off ? $t('Check for updates again') : $t('Do not check for updates') }}
									</b-button>
									<!-- the copy of the app's data taken before its last update: the owner's alone, like the checks -->
									<b-button v-if="menu.goBack" data-go-back expanded icon-left="history" type="is-text" @click="goBackConfirm">
										{{ $t('Go back to the version before') }}
									</b-button>
									<b-button v-if="menu.dropCopy" data-drop-copy expanded icon-left="delete-clock-outline" type="is-text" @click="dropCopyConfirm">
										{{ $t('Delete the copy before the update') }}
									</b-button>
									<b-button v-if="menu.withoutCopy" data-without-copy expanded icon-left="content-copy" type="is-text" @click="toggleUpdateWithoutCopy">
										{{ item.update_without_copy ? $t('Update with a copy again') : $t('Update without a copy') }}
									</b-button>
									<!-- the releases page its image names, opened in a new tab: the backend sends only https://github.com/... -->
									<b-button v-if="menu.releaseNotes" :href="item.release_notes" data-release-notes expanded icon-left="note-text-outline" rel="noopener noreferrer" tag="a" target="_blank" type="is-text">
										{{ $t('Release notes') }}
									</b-button>
									<!-- container only, and only one that belongs to no compose project: see canRecreate -->
									<b-button v-if="menu.recreate" :loading="isRecreating" expanded icon-left="restore" type="is-text" @click="recreateConfirm">
										{{ $t('Pull image and recreate') }}
									</b-button>
									<!-- no registry holds an image built on the box: this is that app's update -->
									<b-button v-if="menu.rebuildImages" :loading="isRebuildingImages" expanded icon-left="hammer-wrench" type="is-text" @click="rebuildImages">
										{{ $t('Rebuild images') }}
									</b-button>
								</div>
							</div>
						</template>

						<!-- CasaOS#327: the account's own groups on the dashboard; one row, the groups under it -->
						<template v-if="menu.group">
							<p class="app-menu-group">{{ $t('Group') }}</p>
							<div class="app-menu-section">
								<button :aria-expanded="String(groupsOpen)" class="button is-text is-fullwidth app-menu-toggle" data-group-toggle type="button" @click="toggleGroups">
									<b-icon icon="folder-outline" />
									<span class="app-menu-grow">{{ $t('Put in a group…') }}</span>
									<b-icon :icon="groupsOpen ? 'chevron-up' : 'chevron-down'" class="app-menu-chevron" />
								</button>
								<div v-show="groupsOpen" class="app-menu-more is-nested" data-group-more>
									<b-button v-for="group in appGroups" :key="group.id" :aria-current="group.id === groupId ? 'true' : undefined" :disabled="group.id === groupId"
										:icon-left="group.id === groupId ? 'check' : 'folder-outline'" data-group-choice expanded type="is-text" @click="chooseGroup(group.id)">
										{{ group.name }}
									</b-button>
									<b-button data-group-new expanded icon-left="folder-plus-outline" type="is-text" @click="chooseGroup('new')">
										{{ $t('New group') }}
									</b-button>
								</div>
								<b-button v-if="groupId" data-group-remove expanded icon-left="folder-remove-outline" type="is-text" @click="chooseGroup('')">
									{{ $t('Remove from the group') }}
								</b-button>
							</div>
						</template>

						<template v-if="groups.data">
							<p class="app-menu-group">{{ $t('Data and access') }}</p>
							<div class="app-menu-section">
								<b-button v-if="menu.backup" expanded icon-left="backup-restore" type="is-text" @click="backupApp()">
									{{ $t('Back up') }}
								</b-button>
								<b-button v-if="menu.share" expanded icon-left="share-variant-outline" type="is-text" @click="shareApp()">
									{{ $t('Share on the Internet') }}
								</b-button>
							</div>
						</template>

						<!-- alone at the bottom, after a rule: each keeps the confirmation it had -->
						<div v-if="menu.deleteLink || menu.deleteGit || menu.uninstall" class="app-menu-danger">
							<b-button v-if="menu.deleteLink" class="has-text-red" expanded icon-left="delete-outline" type="is-text" @click="uninstallApp(true)">
								{{ $t('Delete') }}
								<b-loading v-model="isUninstalling" :is-full-page="false">
									<img :src="$asset('/img/loading/waiting.svg')" alt="pending" class="ml-4 is-24x24">
								</b-loading>
							</b-button>
							<!-- A git app no deployment has given a container: its panel, which holds the Repository tab, and deleting it -->
							<b-button v-else-if="menu.deleteGit" class="has-text-red" expanded icon-left="delete-outline" type="is-text" @click="deleteGitAppConfirm">
								{{ $t('Delete') }}
							</b-button>
							<b-button v-else class="has-text-red" expanded icon-left="delete-outline" type="is-text" @click="uninstallConfirm">
								{{ $t('Uninstall') }}
								<b-loading v-model="isUninstalling" :is-full-page="false">
									<img :src="$asset('/img/loading/waiting.svg')" alt="pending" class="ml-4 is-24x24">
								</b-loading>
							</b-button>
						</div>
					</div>
				</b-dropdown-item>
			</b-dropdown>
		</div>
		<!-- Action Button End -->
		<!-- System apps have no action button: this chip says what they are. The icon is hidden, the chip names it once. -->
		<span v-if="item.app_type === 'system'" :aria-label="$t('System app')" :title="$t('System app')" class="system-marker" role="img">
			<b-icon aria-hidden="true" custom-size="mdi-14px" icon="cog-outline" />
		</span>
		<div class="blur-background"></div>
		<div class="cards-content">
			<!-- Card Content Start -->
			<b-tooltip :always="isActiveTooltip" :animated="true" :label="tooltipLabel" :position="tipSide" :triggers="tooltipTriger"
				animation="fade1" class="in-card" type="is-white">
				<div class="has-text-centered is-flex is-justify-content-center is-flex-direction-column pt-5 pb-3px img-c">
					<div class="is-flex is-justify-content-center">
						<div class="is-relative">
							<b-image :alt="statsBadge ? statsBadge.label : undefined" :class="dotClass(item.status, isLoading)" :src="item.icon"
								:src-fallback="$asset('/img/app/default.svg')" class="is-64x64"
								webp-fallback=".jpg" @click="!compact && openApp(item)" />
							<!-- The number of active resource alerts, on the Statistics card only. Numbers only: the words are the icon's alt. -->
							<span v-if="statsBadge" aria-hidden="true" class="stats-badge">{{ statsBadge.text }}</span>
							<!-- Unstable -->
							<!-- the compact card has no NEW marker, and says an update or a git app's state in its own chip -->
							<CTooltip v-if="!compact && newAppIds.includes(item.name)" class="__position" content="NEW" />
							<!-- Shown from what the last image check found, so an app nobody has
								checked yet carries no badge rather than a claim of being current.
								v-else so it never stacks on top of the NEW marker. -->
							<!-- A git app's state, or its new commits: gitApps.js says which wins. Before
								the image badge, since a failed build matters more than a newer image. -->
							<CTooltip v-else-if="!compact && repoBadge" :content="repoBadge.label" :modal="repoBadge.type" :title="$t(repoBadge.label)"
								class="__position __position-wide" data-git-badge />
							<CTooltip v-else-if="!compact && vulnActionable" :title="vuln.exploited > 0 ? $t('Vulnerabilities that attackers already exploit, and an update of this app is offered. Security, in its menu, says whether it fixes them.') : $t('Critical vulnerabilities, and an update of this app is offered. Security, in its menu, says whether it fixes them.')"
								class="__position __position-wide" :content="vuln.exploited > 0 ? $t('{count} exploited', { count: vuln.exploited }) : $t('{count} critical', { count: vuln.critical })" modal="is-danger" data-vuln-badge />
							<CTooltip v-else-if="!compact && item.update_available" class="__position __position-wide" content="Update available" />
							<!-- a newer version of an image pinned to one: said, chosen in the settings -->
							<CTooltip v-else-if="!compact && newerBadge" :title="$t('{image}: {tag} is out. Choose it in the Tag list of the settings.', { image: newerBadge.image, tag: newerBadge.tag })"
								:aria-label="$t('{image}: {tag} is out. Choose it in the Tag list of the settings.', { image: newerBadge.image, tag: newerBadge.tag })"
								class="__position __position-wide" :content="newerBadge.tag" data-newer-badge />
						</div>

						<!-- Loading Bar Start -->
						<b-loading :active="isLoading" :can-cancel="false" :is-full-page="false"
							class="has-background-gray-800 op80 is-64x64"
							style="top: auto;bottom: auto; right: auto; left: auto; border-radius: 11.5px">
							<img :src="$asset('/img/loading/waiting-white.svg')" alt="loading" class="is-20x20">
						</b-loading>
						<!-- Loading Bar End -->
					</div>

					<div class="app-text">
						<p class="mt-3 title-row">
							<!-- an app whose compose file has no x-casaos has no title: its name is what it is called -->
							<a class="one-line" style="cursor:default">
								{{ i18n(item.title) || item.name }}
							</a>
							<!-- its scheduled backups, by the title; nothing for an app without a schedule or while the box cannot say -->
							<BackupBadge v-if="backupBadge" :kind="backupBadge.kind" :title="backupBadge.title" />
							<!-- the address it answers at on the Internet, as the core sends it -->
							<span v-if="publicUrl" class="public-badge" :title="publicUrl">{{ $t('Public') }}</span>
							<span v-if="item.engine === 'podman'" class="public-badge" data-engine>Podman</span>
						</p>

						<!-- beta dashboard: whether the app is up, under its name -->
						<!-- a link has no state: it says what it is and where it leads -->
						<p v-if="compact && isLinkApp" :title="linkNote" class="one-line app-state" data-link-note>
							{{ linkNote }}
						</p>
						<p v-else-if="compact && item.app_type !== 'system'" class="one-line app-state">
							<span :class="healthWarning ? healthWarning.dot : item.status === 'running' ? 'is-running' : 'is-stopped'" class="state-dot"></span>
							<!-- the state is the way to the containers that make it, for who may open the settings; the rest of the card opens the app -->
							<button v-if="canWrite && isV2App && !isGitAppWithoutContainer && !isUninstalling" :aria-label="`${stateWord}. ${containersHint}`" :title="containersHint" class="app-state-link"
								data-state-link type="button" @click="configApp('containers')">
								{{ stateWord }}
							</button>
							<template v-else>
								{{ stateWord }}
							</template>
							<template v-if="memory > 0 && item.status === 'running'"> · {{ renderSize(memory) }}</template>
						</p>
						<!-- the version it runs, from its image, on its own line: after the state and the memory it was
							cut off on a desktop's narrow tiles (CasaOS#179); a long one is cut here, whole on hover -->
						<p v-if="item.version" :class="compact ? 'app-version' : 'has-text-full-03 _facts'" :title="`${$t('Version')}: ${item.version}`" class="one-line" data-app-version>
							{{ item.version }}
						</p>

						<!-- Docker hands out names like `adoring_antonelli`, and a container
							whose name it never set falls back to its id. For those cards the
							name identifies nothing, and the image does. -->
						<p v-if="compact && subtitle" class="one-line app-state">{{ subtitle }}</p>

						<p v-if="facts.length" class="one-line has-text-full-03 _facts">
							{{ facts.join(' · ') }}
						</p>
						<!-- The compose list could not load this container's stack. Saying so, with
							the loader's words on hover and in the detail panel, turns "why can I not
							edit it" into something to fix. -->
						<!-- It runs, and its health check is not passing: without this line an app
							whose database stopped answering looks like one in good shape. The beta
							card says it in its state line above. -->
						<p v-if="!compact && healthWarning" :class="healthWarning.text" class="one-line _facts">
							{{ $t(healthWarning.label) }}
						</p>
						<p v-if="!compact && stoppedForBackup" class="one-line _facts" data-stopped-for-backup>
							{{ stoppedForBackup }}
						</p>
						<p v-if="item.compose_load_error" class="one-line has-text-warning _facts" :title="item.compose_load_error">
							{{ $t('CasaOS cannot read its compose file.') }}
						</p>
					</div>
				</div>
			</b-tooltip>
			<AppReadings v-if="apiWidgets.length" :app="item.name" :widgets="apiWidgets" />
			<!-- Card Content End -->
		</div>
	</div>
</template>

<script>
import FileSaver from 'file-saver'
import escape from 'lodash/escape'
import isNull from 'lodash/isNull'
import YAML from 'yaml'
import { AI_ACCESS_APP_NAME, openAIAccess } from '@/components/AIAccess/entry'
import { dropCopyConfirm, goBackConfirm } from '@/components/Apps/beforeUpdate'
import { recreateReason } from '@/components/Apps/groupActions'
import { menuPlace, tipSide } from '@/components/Apps/menuSide'
import tipEditorModal from '@/components/Apps/TipEditorModal.vue'
import { copyRoomSentence } from '@/components/Apps/updateAll'
import BackupBadge from '@/components/backup/BackupBadge.vue'
import { badgeOfApp, stoppedWords } from '@/components/backup/backupStatus'
import cTooltip from '@/components/basicComponents/tooltip/tooltip.vue'
import { linkReading } from '@/components/dashboard/healthTiles'
import { FLEET_APP_NAME, openFleet } from '@/components/Fleet/entry'
import { hasLogs, LOGS_APP_NAME, openLogs } from '@/components/Logs/entry'
import ShareAppModal from '@/components/PublicShare/ShareAppModal.vue'
import { appEntry } from '@/components/PublicShare/shareWords'
import { openSecurity, SECURITY_APP_NAME } from '@/components/Security/entry'
import { alertBadge } from '@/components/Stats/alertBadge'
import { openStatistics, STATS_APP_NAME } from '@/components/Stats/entry'
import { openVirtualMachines, VM_APP_NAME } from '@/components/VirtualMachines/entry'
import { sayNotInDemo } from '@/demo.js'
import events from '@/events/events'
import business_LinkApp from '@/mixins/app/Business_LinkApp'
import business_OpenThirdApp from '@/mixins/app/Business_OpenThirdApp'
import business_ShowNewAppTag from '@/mixins/app/Business_ShowNewAppTag'
import { monitorFor, normalizeLinkAddress } from '@/mixins/app/linkAddress'
import commonI18n, { ice_i18n } from '@/mixins/base/common-i18n'
import { renderSize } from '@/mixins/file_utils'
import { backupStatus, refresh as refreshBackupStatus } from '@/service/backupStatus'
import { linkDeleted, ownMonitor, unwatchLink, watchLink } from '@/service/linkMonitors'
import { follow as followMonitors, monitorsStatus, refresh as refreshMonitors } from '@/service/monitorsStatus'
import { publicShare, refresh as refreshPublicShare } from '@/service/publicShare'
import updates from '@/service/updates'
import { refresh as refreshVulnScan, vulnScan } from '@/service/vulnScan'
import AppReadings from './AppReadings.vue'
import { offerUpdate } from './appUpdaters'
import BackupAppModal from './BackupAppModal.vue'
import ContainerDetailPanel from './ContainerDetailPanel.vue'
import { appHealthWarning } from './containerSummary'
import { gitBadge, withoutContainer } from './gitApps'
import { ageKey, containerFacts } from './legacyApps'
import { newerBadgeOf } from './newerTags'
import SecurityModal from './SecurityModal.vue'
import { parseBlockedImages } from './updateBlocked'
import UpdateBlockedModal from './UpdateBlockedModal.vue'

// Query parameter carrying the ID of the container a recreate was asked for. The
// backend copies every query parameter of the request into the properties of the
// events it publishes for it, so this comes back on each app:update-* of that
// recreate and on no other event.
const RECREATE_TAG = 'recreate:container:id'
// A rebuild is an install of a compose app made from a v1 container, and the
// events of that install name the compose app -- which is not the name this
// card knows the container by. So the card sends the container's id along as a
// query parameter, which AppManagement echoes onto every event of the request,
// and matches on that. The same mechanism a recreate uses, under its own name.
// It used to smuggle the id through the boolean `dry_run` parameter as an
// object the client happened to flatten to `dry_run.name`, which worked by
// accident of the serializer.
const REBUILD_TAG = 'rebuild:container:id'
// How long an update this card asked for may take to begin. A begin after that,
// or a second one, is an update started elsewhere (Update every app, the night run).
const ASK_BEGIN_WINDOW_MS = 5 * 60 * 1000

export default {
	name: 'AppCard',
	components: {
		CTooltip: cTooltip,
		BackupBadge,
		AppReadings,
	},
	mixins: [business_ShowNewAppTag, business_OpenThirdApp, business_LinkApp, commonI18n],
	inject: ['homeShowFiles', 'openAppStore'],
	props: {
		apiWidgets: { type: Array, default: () => [] },
		item: {
			type: Object,
		},
		// beta dashboard: the icon beside the name and the state, not above it
		compact: {
			type: Boolean,
			default: false,
		},
		// CasaOS#327: the groups the menu offers to put the app in ([{ id, name }]); null: no group entries
		appGroups: {
			type: Array,
			default: null,
		},
		// the group the app is in, '' for none
		groupId: {
			type: String,
			default: '',
		},
		// beta dashboard: pinned in the favorites; the second line of a system card
		favorite: {
			type: Boolean,
			default: false,
		},
		subtitle: {
			type: String,
			default: '',
		},
		// how many containers the app has; said on hover of the state past one (compact card)
		containers: {
			type: Number,
			default: 0,
		},
		// bytes the app's containers use (compact card)
		memory: {
			type: Number,
			default: 0,
		},
	},
	data() {
		return {
			publicShare,
			hover: false,
			dropState: false,
			// the menu was opened by a finger still on the card
			heldByTouch: false,
			isUninstalling: false,
			isCloning: false,
			isCheckThenUpdate: false,
			isUpdating: false,
			// when this card asked for an update (0: it did not), and whether that
			// update's begin was seen: only its block may open a window here
			askedAt: 0,
			askBegun: false,
			// the last update this card asked for went without a copy of the app's data
			askWithoutCopy: false,
			isRestarting: false,
			// what the spinner says: restart | recreate (CasaOS#398)
			restartKind: 'restart',
			isStarting: false,
			isRebuilding: false,
			isRecreating: false,
			isRebuildingImages: false,
			// isStoping: false,
			// Public. Only changes the state of the card, not the state of the button.
			isSaving: false,
			isActiveTooltip: false,
			// above or below the card, on the side with more room: never beside it, where it hides the next card
			tipSide: 'is-top',
			dropdownPosition: 'is-bottom-right',
			menuMaxHeight: null,
			// the Update row of the menu shows the update entries under it
			updatesOpen: false,
			groupsOpen: false,
			// whether AppManagement keeps logs: an older one gets no Logs entry
			logsAvailable: false,
			isWatching: false,
			// the id this card just wrote (or '' just removed), until the list brings it back
			savedMonitorId: null,
		}
	},

	computed: {
		// the owner's: an account's own session is refused by the server anyway
		isAdmin() {
			return this.$store.getters.isAdmin === true
		},
		// the smallest newer version the box found for the app's pinned images
		newerBadge() {
			return newerBadgeOf(this.item.newer_tags)
		},
		// What the scan module found in this app's images, null when it scanned none of them or
		// is not installed. The administrator's only, and an app's only: the module names an
		// app by its compose project, which a container or a system app of that name is not.
		// the module keeps app-management's offers five minutes; the grid's own answer, read
		// again after an update was answered, is the fresher: no "update" chip without it
		vulnActionable() {
			return Boolean(this.vuln && this.vuln.actionable && this.item.update_available)
		},
		vuln() {
			return this.canWrite && vulnScan.ok && this.item.app_type === 'v2app' ? vulnScan.apps[this.item.name] || null : null
		},
		// set while the app runs and its health check fails or has not passed yet
		healthWarning() {
			return appHealthWarning(this.item)
		},
		// off because an app it is linked to is being copied: it comes back by itself, and a start is refused
		stoppedForBackup() {
			return backupStatus.ok && this.item.status !== 'running' ? stoppedWords(backupStatus.stoppedFor, this.item.name, this.$t) : ''
		},
		// what the compact card says of the app under its name
		stateWord() {
			return this.stoppedForBackup || (this.healthWarning ? this.$t(this.healthWarning.label) : this.item.status === 'running' ? this.$t('Running') : this.$t('Stopped'))
		},
		// what the state says on hover of where it leads. The number is not on the line: beside the memory it does not fit
		// the width of a card.
		containersHint() {
			return this.containers > 1 ? this.$t('See its {count} containers', { count: this.containers }) : this.$t('See its containers')
		},
		// the menu scrolls inside the room it has when it fits neither above nor below the card
		menuStyle() {
			return this.menuMaxHeight ? { maxHeight: `${this.menuMaxHeight}px`, overflowY: 'auto' } : null
		},
		// where this app answers on the Internet, as the core sends it; '' unless shared
		publicUrl() {
			const entry = publicShare.ok ? appEntry(publicShare.status, this.item.name) : null
			return entry?.shared ? entry.url : ''
		},
		// the worst state of this app's scheduled backups, from the box's own answers; null without a schedule
		backupBadge() {
			return backupStatus.ok ? badgeOfApp(backupStatus.states, this.item.name, this.$t) : null
		},
		// The count of active resource alerts, for the Statistics card: its number and the sentence that names it.
		statsBadge() {
			// the system app only: an app a person installed may carry the same name
			const total = this.item.app_type === 'system' && this.item.name === STATS_APP_NAME ? alertBadge.total() : 0
			if (!(total > 0)) {
				return null
			}
			return {
				text: total > 99 ? '99+' : String(total),
				label: this.$t(total === 1 ? 'Statistics, {count} active alert' : 'Statistics, {count} active alerts', { count: total }),
			}
		},
		tooltipLabel() {
			if (this.isRecreating) {
				return this.$t('Recreating')
			} else if (this.isContainerApp) {
				return this.$t('Import to CasaOS')
			} else if (this.item.app_type === 'system') {
				return this.$t('Open')
			} else if (this.isUpdating) {
				return this.$t('Updating')
			} else if (this.isUninstalling) {
				return this.$t('Uninstalling')
			} else if (this.isCloning) {
				return this.$t('Cloning')
			} else if (this.isRestarting) {
				return this.$t(this.restartKind === 'recreate' ? 'Recreating' : 'Restarting')
			} else if (this.isStarting) {
				return this.$t('updateState')
			} else if (this.stoppedForBackup) {
				return this.stoppedForBackup
			} else if (!this.canWrite && this.item.status !== 'running' && !this.isLinkApp) {
				return this.$t('{name} is stopped: only the owner can start it.', { name: this.containerName })
			} else if (this.isRebuilding) {
				return this.$t('Rebuilding')
			} else if (this.isCheckThenUpdate) {
				return this.$t('CheckThenUpdate')
			} else if (this.isGitAppWithoutContainer) {
				// nothing to launch: a click opens its panel
				return this.$t('Setting')
			} else if (this.item.status === 'running') {
				return this.$t('Open')
			} else {
				return this.$t('launch-and-open')
			}
		},
		tooltipTriger() {
			return ['hover']
			// if (this.isContainerApp || this.item.app_type === "system" || this.item.status === 'running') {
			//  eturn ['hover'];
			// } else {
			//  return [];
			// }
		},
		isLoading() {
			const active = this.isUninstalling || this.isUpdating || this.isRestarting || this.isStarting || this.isSaving || this.isRebuilding || this.isRecreating || this.isRebuildingImages // || this.isStoping || this.isSaving
			return active
		},
		isV1App() {
			return this.item.app_type === 'v1app'
		},
		isV2App() {
			return this.item.app_type === 'v2app'
		},
		// Only for the cards whose name says nothing: an app installed from the
		// catalogue has a title, an icon and a place, and repeating its image under
		// it would be noise on every tile of the grid.
		facts() {
			if (this.item.app_type !== 'container' && this.item.app_type !== 'v1app')
				return []

			return containerFacts(this.item, seconds => this.$t(ageKey(seconds)))
		},

		isContainerApp() {
			return this.item.app_type === 'container'
		},
		// from the grid item's `git`, which only a git app carries
		repoBadge() {
			return gitBadge(this.item.git)
		},
		isGitAppWithoutContainer() {
			return withoutContainer(this.item)
		},
		isLinkApp() {
			return this.item.app_type === 'LinkApp'
		},
		// the address a link opens, completed; null when what is saved is not a web address
		linkUrl() {
			return this.isLinkApp ? normalizeLinkAddress(this.item.hostname, window.location) : null
		},
		// this link with the id of the monitor it made
		linkEntry() {
			return { name: this.item.name, hostname: this.item.hostname, monitor_id: this.savedMonitorId ?? this.item.monitor_id }
		},
		ownMonitor() {
			return this.isAdmin && this.isLinkApp ? ownMonitor(monitorsStatus.list, this.linkEntry) : null
		},
		// what the card says of the address: its own monitor, else one of the Settings window; the owner's alone
		monitor() {
			return this.ownMonitor || (this.isAdmin ? monitorFor(monitorsStatus.list, this.linkUrl) : null)
		},
		linkNote() {
			return this.linkUrl ? `${this.linkState} · ${new URL(this.linkUrl).host}` : this.$t('Invalid address, edit it')
		},
		// what the box last read of a watched link; a link it does not watch is only a link
		linkState() {
			return this.monitor ? linkReading(this.monitor, (key, params) => this.$t(key, params)).text : this.$t('Link')
		},
		// The recreate endpoint takes a raw container ID and knows nothing of compose:
		// run on a container of a compose app it would clone that container out of the
		// project and leave the project's own state behind. app_type does not say that
		// much on its own -- the backend calls `container` anything without a casaos
		// label that its compose list did not claim, and that list silently skips a
		// project whose config file it cannot read (a Portainer or Dockge stack whose
		// config_files path this host cannot reach). The project label the container
		// itself carries is what says otherwise.
		canRecreate() {
			return this.isContainerApp && !this.item.compose_project && this.item.engine !== 'podman'
		},
		// Every entry of the menu is for an app CasaOS installed, except the recreate,
		// which is refused for a container a compose project owns -- so that container
		// had a dots button that opened onto nothing at all. No menu says the same thing
		// and does not ask to be clicked first.
		// A container card now always has a menu: even one a compose project owns can
		// be looked at, which is the whole point of the panel -- the old rule left
		// those cards with no way to find out what they were.
		canWrite() {
			return this.$store.getters.canWrite
		},
		hasActions() {
			return true
		},
		// a container card is keyed by container ID, while the grid puts the Docker
		// name of an imported container in its title -- the name to show a human
		containerName() {
			return this.i18n(this.item.title) || this.item.name
		},
		// What the menu offers (CasaOS#273): each entry with the condition it had in the flat list. A git app no
		// deployment has given a container has its settings and its delete, nothing else.
		menu() {
			const w = this.canWrite
			if (this.isGitAppWithoutContainer) {
				return { settings: w, deleteGit: w, group: this.appGroups !== null }
			}
			const app = !this.isContainerApp
			const v2 = this.isV2App
			// the owner's choices on the updates of an app ReCasaOS runs: a git app's deployments do not read them
			const owner = this.isAdmin && v2 && !this.item.git
			return {
				open: app && (this.item.status === 'running' || w),
				favorite: this.compact && app,
				group: this.appGroups !== null && app,
				tips: v2 && w,
				power: w && !this.isLinkApp && app,
				settings: w && (v2 || this.isLinkApp),
				containers: w && v2,
				logs: this.logsAvailable && (v2 || (this.isV1App && w)),
				security: Boolean(this.vuln),
				details: this.isContainerApp,
				exportCompose: this.isV1App && w,
				rebuild: w && this.isV1App && this.item.engine !== 'podman',
				checkUpdate: w && v2,
				updateChecks: owner,
				goBack: owner && Boolean(this.item.before_update),
				dropCopy: owner && Boolean(this.item.before_update),
				// on Podman an update makes no copy yet: nothing to choose
				withoutCopy: owner && this.item.engine !== 'podman',
				releaseNotes: Boolean(this.item.release_notes),
				recreate: w && this.canRecreate,
				recreateApp: w && v2 && app && !this.isLinkApp,
				rebuildImages: w && v2 && Boolean(this.item.built) && !this.item.git,
				backup: w && v2,
				share: w && v2 && publicShare.ok,
				deleteLink: w && this.isLinkApp,
				// not before the list was read: an address already watched would be added twice
				watch: this.isAdmin && Boolean(this.linkUrl) && monitorsStatus.ok,
				uninstall: w && !this.isLinkApp && app,
			}
		},
		// what the menu button names as the panel it opens: a disclosure, its entries native buttons and links
		menuId() {
			return `app-menu-${this.$.uid}`
		},
		// a group shows its title only when it has an entry
		groups() {
			const m = this.menu
			return {
				manage: Boolean(m.settings || m.watch || m.containers || m.logs || m.security || m.details || m.exportCompose || m.rebuild),
				updates: Boolean(m.checkUpdate || m.updateChecks || m.goBack || m.dropCopy || m.withoutCopy || m.releaseNotes || m.recreate || m.rebuildImages),
				data: Boolean(m.backup || m.share),
			}
		},
		// a stopped app is started with Start beside it; a link has no state and always opens
		canOpen() {
			return this.item.status === 'running' || this.isLinkApp
		},
		// what the card's own update chip says, in the menu's Update row
		updateBadge() {
			return Boolean(this.item.update_available && !this.repoBadge)
		},
		// a link has no state, nor has a git app without a container yet
		showState() {
			return !this.isLinkApp && !this.isGitAppWithoutContainer
		},
		// under the name in the head of the menu: its state and the version it runs
		headFacts() {
			return [this.showState ? this.stateWord : '', this.item.version || ''].filter(Boolean).join(' · ')
		},

	},

	watch: {
		// the list's word replaces what this card wrote
		'item.monitor_id': function () {
			this.savedMonitorId = null
		},
		hover(val) {
			if (!val && this.dropState)
				this.$refs.dro.toggle()
		},
		isLoading(active) {
			// design :: The first display is three seconds long
			if (this.isCheckThenUpdate && this.activeTimer === undefined) {
				this.activeTimer = setTimeout(() => {
					this.isActiveTooltip = false
					clearTimeout(this.activeTimer)
					this.activeTimer = undefined
				}, 3000)
				this.isActiveTooltip = true
			} else if (active === false && this.isCheckThenUpdate === false && this.activeTimer) {
				clearInterval(this.activeTimer)
				this.activeTimer = undefined
				this.isActiveTooltip = false
			}
		},
	},

	created() {
		// shared and at most once a minute: every card may ask, an account that may read these modules
		if (this.$store.getters.canReadModule('backups')) {
			refreshBackupStatus()
		}
		if (this.$store.getters.canReadModule('share')) {
			refreshPublicShare()
		}
		// the scan module answers the administrator only; shared, at most once in five minutes
		if (this.$store.getters.canWrite) {
			refreshVulnScan()
		}
		hasLogs().then((available) => {
			this.logsAvailable = available
		})
		if (this.isAdmin && this.isLinkApp) {
			this.unfollowMonitors = followMonitors()
			this.$EventBus?.$on?.(events.MONITORS_CHANGED, this.rereadMonitors)
		}
	},

	mounted() {
		// the Security window updates an app through its card, which follows the update it asked for (appUpdaters)
		if (this.canWrite && this.isV2App) {
			this.withdrawUpdate = offerUpdate(this.item.name, {
				// what "Check then update" in the card's menu does, no more and no less
				run: () => this.checkAppVersion(this.item.name),
				// the grid's own answer, as for the "update" chip (the scan module keeps the offers five minutes);
				// nobody looked when the update checks of the app are off
				available: () => (this.item.update_checks_off ? null : Boolean(this.item.update_available)),
				busy: () => this.isCheckThenUpdate || this.isUpdating,
			})
		}
	},

	beforeUnmount() {
		this.withdrawUpdate?.()
		this.$EventBus?.$off?.(events.MONITORS_CHANGED, this.rereadMonitors)
		this.unfollowMonitors?.()
	},

	methods: {
		rereadMonitors() {
			return refreshMonitors({ force: true })
		},
		async toggleWatch() {
			this.isWatching = true
			const { hostname, monitor_id } = this.item
			// a link edited during the wait: the list's word is newer than this answer
			const unchanged = () => this.item.hostname === hostname && this.item.monitor_id === monitor_id
			if (this.ownMonitor) {
				if (await unwatchLink(this, this.linkEntry) && unchanged())
					this.savedMonitorId = ''
			} else {
				const id = await watchLink(this, this.linkEntry, this.containerName)
				if (id && unchanged())
					this.savedMonitorId = id
			}
			this.isWatching = false
			this.closeMenu()
			// the grid's entry carries the id: another card of this link reads it too
			this.$EventBus.$emit(events.RELOAD_APP_LIST)
		},
		openMonitors() {
			this.closeMenu()
			return import('@/components/settings/MonitorsModal.vue').then(({ default: MonitorsModal }) => {
				this.$buefy.modal.open({ component: MonitorsModal, hasModalCard: true, trapFocus: true, canCancel: ['escape'], scroll: 'keep', animation: 'zoom-in' })
			})
		},
		// the menu may not be there (a card without actions)
		closeMenu() {
			if (this.$refs.dro) {
				this.$refs.dro.isActive = false
			}
		},
		onOver() {
			this.hover = true
			const rect = this.$el.getBoundingClientRect()
			this.tipSide = tipSide(rect.top, window.innerHeight - rect.bottom)
		},
		renderSize,
		// the side the menu opens on, from where its button is: the mouse is not there when Enter opened it
		handleDorpdownPosition(event) {
			const rect = event.currentTarget.getBoundingClientRect()
			this.$nextTick(() => {
				// 18rem: the width of the menu
				const horizontalPos = window.innerWidth - rect.left - 288 > 0 ? 'right' : 'left'
				const verticalPos = window.innerHeight - rect.bottom - 212 > 0 ? 'bottom' : 'top'
				this.dropdownPosition = `is-${verticalPos}-${horizontalPos}`
			})
		},
		toggleFavorite() {
			const fromMenu = this.$refs.menu?.contains(document.activeElement)
			this.closeMenu()
			this.$emit('toggleFavorite', this.item)
			// from the keyboard, the focus goes back to the menu button rather than to the closed menu
			if (fromMenu) {
				this.$nextTick(() => this.$el.querySelector?.('.app-menu-trigger')?.focus())
			}
		},
		// The menu button and the state link have their own click; a card at work is not opened a second time. Their click is
		// left to go up: it is what closes a menu left open on another card.
		openFromCard(event) {
			if (this.isLoading || (event.target.closest && event.target.closest('.action-btn, [data-state-link]'))) {
				return
			}
			this.openApp(this.item)
		},
		// a right-click, or a finger held still, anywhere on the card opens the same menu as its button (CasaOS#327, #420).
		openMenuFromCard(event) {
			const dro = this.$refs.dro
			// no menu on a system app or a card being uninstalled; the button opens it by itself, and twice would close it
			// again
			if (!dro || event.target.closest?.('.action-btn')) {
				return
			}
			event.preventDefault()
			this.heldByTouch = event.pointerType === 'touch'
			if (dro.isActive) {
				return
			}
			// a right-click sends no click, which is what closes a menu left open on another card: the document gets one
			document.dispatchEvent(new MouseEvent('click'))
			dro.toggle()
		},
		// the finger lifting after a long press is not a tap: a click would close the menu or open the app
		liftAfterMenu(event) {
			if (this.heldByTouch && event.cancelable) {
				event.preventDefault()
				this.heldByTouch = false
			}
		},
		/**
		 * @description: Open app in new windows
		 * @param {string} status App status
		 * @param {string} port App access port
		 * @param {string} index App access index
		 * @return {*} void
		 */
		openApp(item) {
			if (this.isContainerApp) {
				// importing a container writes: an account that cannot write is shown what it is
				if (!this.canWrite) {
					this.showContainerDetail()
					return false
				}
				this.$emit('importApp', item, false)
				return false
			}
			if (this.isGitAppWithoutContainer) {
				if (this.canWrite) {
					this.configApp()
				}
				return false
			}
			if (item.app_type === 'system') {
				this.openSystemApps(item)
			} else if (this.isLinkApp) {
				if (this.linkUrl) {
					if (this.$demo) {
						return sayNotInDemo()
					}
					window.open(this.linkUrl, '_blank', 'noreferrer')
					this.removeIdFromSessionStorage(item.name)
				} else {
					this.$buefy.toast.open({ message: escape(this.$t('Invalid address, edit it')), type: 'is-warning', position: 'is-top', duration: 4000 })
				}
			} else {
				// type is one of 'official' or 'community'.
				this.closeMenu()
				if (item.status === 'running') {
					this.openAppToNewWindow(item)
				} else if (!this.canWrite) {
					// starting an app is the owner's: nothing is asked of the box, the card tells it
					this.$buefy.toast.open({
						message: escape(this.$t('{name} is stopped: only the owner can start it.', { name: this.containerName })),
						type: 'is-warning',
						position: 'is-top',
						duration: 4000,
					})
				} else {
					this.toggle(item)
					this.firstOpenThirdApp(item)
				}
			}
		},

		// Where "what is this" and "get rid of it" both live. Docker invented the
		// name on these cards, so there was nowhere to answer either question.
		showContainerDetail() {
			this.closeMenu()
			this.$buefy.modal.open({
				component: ContainerDetailPanel,
				hasModalCard: true,
				customClass: 'container-detail-modal',
				trapFocus: true,
				canCancel: ['escape'],
				animation: 'zoom-in',
				props: { containerId: this.item.name, composeLoadError: this.item.compose_load_error || '' },
				events: { removed: () => this.$emit('updateState') },
			})
		},

		backupApp() {
			this.closeMenu()
			this.$buefy.modal.open({
				component: BackupAppModal,
				hasModalCard: true,
				trapFocus: true,
				canCancel: ['escape'],
				animation: 'zoom-in',
				props: { appId: this.item.name, appName: this.i18n(this.item.title) },
			})
		},

		shareApp() {
			this.closeMenu()
			this.$buefy.modal.open({
				component: ShareAppModal,
				hasModalCard: true,
				trapFocus: true,
				canCancel: ['escape'],
				animation: 'zoom-in',
				props: { appName: this.item.name, appTitle: this.i18n(this.item.title) || this.item.name },
			})
		},

		// The logs keep an app under the name AppManagement gives it: the compose project for a compose app, the
		// container's name for a v1 app, whose card knows only the container's id.
		showSecurity() {
			this.$refs.dro?.toggle?.()
			this.$buefy.modal.open({
				component: SecurityModal,
				hasModalCard: true,
				trapFocus: true,
				customClass: 'security-modal',
				props: { app: this.item.name },
			})
		},

		async showLogs() {
			// on a phone the sheet sits above every window: closed first, as the other windows do
			this.closeMenu()
			let app = this.item.name
			if (this.isV1App) {
				try {
					app = (await this.$api.container.getDetail(this.item.name)).data.data?.name || app
				} catch {}
			}
			openLogs(this.$buefy, this.$store.state, { app })
		},

		openSystemApps(item) {
			switch (item.name) {
				case 'App Store':
					this.openAppStore()
					break
				case 'Files':
					this.homeShowFiles()
					break
				case VM_APP_NAME:
					openVirtualMachines(this.$buefy, this.$store.state)
					break
				case STATS_APP_NAME:
					openStatistics(this.$buefy, this.$store.state)
					break
				case FLEET_APP_NAME:
					openFleet(this.$buefy, this.$store.state)
					break
				case LOGS_APP_NAME:
					openLogs(this.$buefy, this.$store.state)
					break
				case SECURITY_APP_NAME:
					openSecurity(this.$buefy)
					break
				case AI_ACCESS_APP_NAME:
					openAIAccess(this.$buefy)
					break
				default:
					// a module's tile: its page in a tab of its own, never in the app window, which is not kept apart from the dashboard
					if (item.moduleLink && this.$demo) {
						sayNotInDemo()
					} else if (item.moduleLink) {
						window.open(item.moduleLink, '_blank', 'noopener,noreferrer')
					}
					break
			}
		},

		/**
		 * @description: Set drop-down menu status
		 * @param {boolean} e
		 * @return {*} void
		 */
		setDropState(e) {
			this.dropState = e
			if (e) {
				this.updatesOpen = false
				this.groupsOpen = false
				// Buefy shows the menu and places it (from the position prop as it was) after this event:
				// measure once it is shown, then ask Buefy to place it again
				this.$nextTick(() => setTimeout(async () => {
					await this.placeMenu()
					// closed meanwhile (an Escape right after opening): the focus went back to the button, leave it there
					if (!this.$refs.dro?.isActive) {
						return
					}
					// into the menu, so that the arrows move in it at once; the mouse leaves no ring (focus-visible)
					this.menuItems()[0]?.focus({ preventScroll: true })
				}, 0))
			}
		},

		// The menu grew with logs, backup and sharing entries, and grows again when the Update row opens:
		// measured, not guessed. A phone shows it as a sheet at the bottom, placed by its CSS.
		async placeMenu() {
			const dro = this.$refs.dro
			const menu = dro && dro.$refs.dropdownMenu
			const trigger = dro && dro.$refs.trigger
			if (!menu || !trigger || !dro.isActive) {
				return
			}
			// measure the menu at its natural height, not the one capped on an earlier opening
			this.menuMaxHeight = null
			await this.$nextTick()
			if (!menu.offsetHeight || window.matchMedia?.('(max-width: 768px)').matches) {
				return
			}
			const rect = trigger.getBoundingClientRect()
			// measured here too: a right-click opens the menu without the button's click
			const horizontal = rect.left + menu.offsetWidth <= window.innerWidth ? 'right' : 'left'
			const { side, maxHeight } = menuPlace(rect.top, window.innerHeight - rect.bottom, menu.offsetHeight)
			this.dropdownPosition = `is-${side}-${horizontal}`
			// 18px: the padding (0.5rem each side) and the border of the menu around its item
			this.menuMaxHeight = maxHeight ? maxHeight - 18 : null
			await this.$nextTick()
			dro.updateAppendToBody()
		},

		toggleGroups() {
			this.groupsOpen = !this.groupsOpen
			this.placeMenu()
		},

		// the grid moves the card; from the keyboard, the focus goes back to the card, which shows its menu button with it
		// (the button alone is hidden until then, and takes no focus); in a folded group the card is hidden, so the focus
		// goes to that group's header
		chooseGroup(id) {
			const fromMenu = this.$refs.menu?.contains(document.activeElement)
			this.closeMenu()
			this.$emit('groupApp', { item: this.item, id })
			if (fromMenu && id !== 'new') {
				this.$nextTick(() => {
					const card = document.querySelector(`#app-${CSS.escape(this.item.name)} .app-card`)
					const list = card?.closest('.app-group-list')
					const folded = list?.style.display === 'none'
					;(folded ? list.closest('[data-app-group]')?.querySelector('.app-group-toggle') : card)?.focus()
				})
			}
		},

		toggleUpdates() {
			this.updatesOpen = !this.updatesOpen
			this.placeMenu()
		},

		// what the arrows move between: what can be clicked, and shown
		menuItems() {
			const root = this.$refs.menu
			if (!root) {
				return []
			}
			const hidden = this.menu.checkUpdate && !this.updatesOpen
			return [...root.querySelectorAll('button:not([disabled]), a[href]')]
				.filter(el => !(hidden && el.closest('[data-update-more]')) && !(!this.groupsOpen && el.closest('[data-group-more]')))
		},

		// Up and Down move in the menu, Home and End to its ends; Enter is the button's own. Escape closes it, as
		// Buefy does, and gives the focus back to the button that opened it.
		onMenuKey(event) {
			if (event.key === 'Escape') {
				this.closeMenu()
				this.$el.querySelector?.('.app-menu-trigger')?.focus()
				return
			}
			const steps = { ArrowDown: 1, ArrowUp: -1, Home: 0, End: 0 }
			if (!(event.key in steps)) {
				return
			}
			const items = this.menuItems()
			if (!items.length) {
				return
			}
			event.preventDefault()
			const at = items.indexOf(document.activeElement)
			const last = items.length - 1
			let next
			if (event.key === 'Home') {
				next = 0
			} else if (event.key === 'End') {
				next = last
			} else if (at < 0) {
				next = steps[event.key] > 0 ? 0 : last
			} else {
				next = (at + steps[event.key] + items.length) % items.length
			}
			items[next].focus()
		},

		/**
		 * @description: Restart Application
		 * @return {*} void
		 */
		restartApp() {
			this.$messageBus('apps_restart', this.item.name)
			this.restartKind = 'restart'
			this.isRestarting = true
			if (this.isV2App) {
				this.restartAppV2()
			} else if (this.isV1App) {
				this.restartAppV1()
			}
			this.closeMenu()
		},

		restartAppV1() {
			this.$api.container.updateState(this.item.name, 'restart').then((res) => {
				if (res.data.success === 200) {
					this.updateState()
				}
			}).catch((err) => {
				this.$buefy.toast.open({
					message: escape(err.response.data.data || err.response.data.message),
					type: 'is-danger',
					position: 'is-top',
					duration: 5000,
				})
			}).finally(() => {
				this.isRestarting = false
			})
		},

		// CasaOS#398: every container made again from the app's files; Restart keeps them as they are
		recreateAppConfirm() {
			this.closeMenu()
			this.$buefy.dialog.confirm({
				title: this.$t('Attention'),
				message: escape(this.$t('The containers of {name} are removed and created again from its Compose file. Volumes, folders and images are kept. What the containers wrote elsewhere is lost.', { name: this.containerName })),
				type: 'is-dark',
				confirmText: this.$t('Recreate'),
				cancelText: this.$t('Cancel'),
				onConfirm: () => {
					// a second confirm while one runs would send a second request and hide the first one's progress
					if (this.isRestarting)
						return
					this.restartKind = 'recreate'
					this.isRestarting = true
					this.restartAppV2('recreate')
				},
			})
		},

		restartAppV2(status = 'restart') {
			this.$openAPI.appManagement.compose.setComposeAppStatus(this.item.name, status).then(() => {
				this.updateState()
			}).catch((err) => {
				// refused (an app held for a copy): the bus says nothing to stop the spinner
				this.isRestarting = false
				this.$buefy.toast.open({
					message: escape(status === 'recreate' ? recreateReason(err, this.$t) : (err.response?.data?.data || err.response?.data?.message || err.message || '')),
					type: 'is-danger',
					position: 'is-top',
					duration: 5000,
				})
			})
		},

		/**
		 * @description: Confirm before uninstall
		 * @return {*} void
		 */
		uninstallConfirm() {
			this.$messageBus('apps_uninstall', this.item.name)
			this.closeMenu()
			this.$buefy.dialog.confirm({
				title: this.$t('Attention'),
				message: this.$t(`Data cannot be recovered after deletion! <br/>Continue on to uninstall this application?<br/>{divS}Delete userdata ( config folder ){divE}`, {
					divS: `<div class="is-flex is-align-items-center mt-4"><input type="checkbox"  id="checkDelConfig">`,
					divE: `</input></div>`,
				}),
				type: 'is-dark',
				confirmText: this.$t('Uninstall'),
				cancelText: this.$t('Cancel'),
				onConfirm: () => {
					const checkDelConfig = document.getElementById('checkDelConfig') ? document.getElementById('checkDelConfig').checked : false
					this.uninstallApp(checkDelConfig)
				},
			})
		},

		// A git app with no container goes through its own route, which takes what
		// CasaOS cloned, built or left behind for it: the compose route knows no such app.
		deleteGitAppConfirm() {
			this.closeMenu()
			this.$buefy.dialog.confirm({
				title: this.$t('Attention'),
				message: escape(this.$t('Delete {name}? What CasaOS cloned, built or started for it goes with it; the repository itself is not touched.', { name: this.containerName })),
				type: 'is-dark',
				confirmText: this.$t('Delete'),
				cancelText: this.$t('Cancel'),
				onConfirm: () => this.deleteGitApp(),
			})
		},

		async deleteGitApp() {
			this.isUninstalling = true
			try {
				await this.$api.gitApps.remove(this.item.name)
				this.removeIdFromSessionStorage(this.item.name)
				// the section reads the grid again, and this card is gone from it
				this.$emit('updateState')
			} catch (err) {
				this.isUninstalling = false
				this.$buefy.toast.open({
					message: escape(err.response?.data?.message || err.message),
					type: 'is-danger',
					position: 'is-top',
					duration: 5000,
				})
			}
		},

		/**
		 * @description: Uninstall app
		 * @return {*} void
		 */
		uninstallApp(checkDelConfig) {
			this.isUninstalling = true
			this.removeIdFromSessionStorage(this.item.name)
			if (this.isLinkApp) {
				this.deleteLinkAppByName(this.item.name).then(async (res) => {
					if (res.data.success === 200) {
						// the entry as the list had it: another tab may have started watching it
						await linkDeleted(this, res.removed)
						this.$EventBus.$emit(events.RELOAD_APP_LIST)
					}
				})
			} else if (this.isV2App) {
				this.$openAPI.appManagement.compose.uninstallComposeApp(this.item.name, checkDelConfig).then((res) => {
					if (res.status === 200) {
						this.$EventBus.$emit(events.UPDATE_SYNC_STATUS)
					}
				}).catch((err) => {
					this.$buefy.toast.open({
						message: escape(err.response.data.data),
						type: 'is-danger',
						position: 'is-top',
						duration: 5000,
					})
				})
			} else {
				// former app uninstall
				this.$api.container.uninstall(this.item.name, { delete_config_folder: checkDelConfig }).then((res) => {
					if (res.data.success === 200) {
						this.$EventBus.$emit(events.UPDATE_SYNC_STATUS)
					}
				}).catch((err) => {
					this.$buefy.toast.open({
						message: escape(err.response.data.data),
						type: 'is-danger',
						position: 'is-top',
						duration: 5000,
					})
				})
			}
		},

		/**
		 * @description: Confirm before pulling a newer image and recreating an imported container
		 * @return {*} void
		 */
		recreateConfirm() {
			this.closeMenu()
			this.$buefy.dialog.confirm({
				title: this.$t('Attention'),
				message: escape(this.$t('{name} will be stopped and replaced by a new container running the newest image. Its volumes and bind mounts are carried over with the data in them; anything written elsewhere inside the container is lost with it. Its settings are copied from the container as it runs now, and CasaOS keeps no copy of them: this container was imported, not installed by CasaOS. If no newer image is published, nothing is touched.', { name: this.containerName })),
				type: 'is-dark',
				confirmText: this.$t('Recreate container'),
				cancelText: this.$t('Cancel'),
				onConfirm: () => {
					this.recreateContainer()
				},
			})
		},

		// The box answers as the build starts. What follows comes over the socket, under the
		// app's name: update-error with the end of the build log, update-end either way.
		rebuildImages() {
			this.isRebuildingImages = true
			return updates.rebuild(this.item.name).catch((err) => {
				this.isRebuildingImages = false
				this.$buefy.toast.open({
					message: escape(err.response?.data?.message || this.$t('Unable to update at the moment!')),
					type: 'is-danger',
					duration: 5000,
				})
			}).finally(() => this.closeMenu())
		},

		recreateContainer() {
			this.isRecreating = true
			// force stays off: without a newer image there is nothing to gain from
			// destroying a container whose definition exists nowhere else.
			// Every query parameter of this request comes back as a property on the
			// app:update-* events it publishes, which is the only way to tell our own
			// recreate from anything else updating at the same time (see recreateTag).
			const params = { [RECREATE_TAG]: this.item.name }
			this.$openAPI.appManagement.container.recreateContainerByID(this.item.name, true, undefined, { params }).catch((err) => {
				this.isRecreating = false
				this.$buefy.toast.open({
					message: escape(err.response?.data?.message || this.$t('Unable to update at the moment!')),
					type: 'is-danger',
					duration: 5000,
				})
			})
		},

		// The recreate publishes the same app:update-* events as a compose update, so
		// they have to be told apart by a property. Not app:name: the backend fills it
		// from the container's `name` label when there is one, and Config.Labels carries
		// what the IMAGE declared too -- every Red Hat UBI-derived image sets `name`, and
		// the event then names the image, not the container. The tag we sent with the
		// request is ours alone.
		// Not `this.isRecreating &&`: the backend publishes app:update-error from a
		// goroutine and app:update-end from a defer, so which arrives first is a race.
		// Whichever came first cleared the flag, and the second was then dropped -- a
		// recreate that pulled and then failed to clone said nothing at all. The tag is
		// the container id we asked for, which identifies the recreate on its own.
		isRecreateEvent(data) {
			return data.Properties[RECREATE_TAG] === this.item.name
		},

		// What a finished recreate proves, and nothing further. app:updated is set only
		// when the container was really replaced; docker:image:updated only when a pull
		// got as far as an answer. A pull that failed leaves both absent, and silence
		// about a newer image is not evidence that there is none -- claiming there is
		// none is how a host stops hearing about updates. Null: say nothing, because
		// app:update-error is already carrying the reason.
		recreateOutcome(properties) {
			if (properties['app:updated'] === 'true') {
				return {
					message: this.$t('{name} now runs the image that was just pulled.', { name: this.containerName }),
					type: 'is-success',
				}
			}
			if (properties['docker:image:updated'] === 'false') {
				return {
					message: this.$t('{name} already runs the newest image, so it was left as it is.', { name: this.containerName }),
					type: 'is-success',
				}
			}
			if (properties['docker:image:updated'] === 'true')
				return null
			return {
				message: this.$t('Could not check whether a newer image exists for {name}. It keeps the image it has.', { name: this.containerName }),
				type: 'is-warning',
			}
		},

		/**
		 * @description: Emit the event that the app has been updated
		 * @return {*} void
		 */
		updateState() {
			this.closeMenu()
			this.$emit('updateState')
			this.$EventBus.$emit(events.UPDATE_SYNC_STATUS)
		},

		async openTips(name) {
			try {
				const ret = await this.$openAPI.appManagement.compose.myComposeApp(name, {
					headers: {
						'content-type': 'application/yaml',
						'accept': 'application/yaml',
					},
				}).then(res => res.data)
				this.closeMenu()
				this.$buefy.modal.open({
					component: tipEditorModal,
					hasModalCard: true,
					customClass: 'network-storage-modal',
					trapFocus: true,
					canCancel: [],
					// scroll: "keep",
					animation: 'zoom-in',
					props: {
						composeData: YAML.parse(ret),
						name,
					},
				})
			} catch (e) {
				console.error('openTips Error:', e)
			}
		},

		/**
		 * @description: Emit the event that the app has been updated with custom_id
		 * @return {*} void
		 */
		// `tab` opens the settings on another tab than the first: 'containers'
		configApp(tab) {
			this.$messageBus('apps_setting', this.item.name)
			this.closeMenu()
			this.$emit('configApp', ...(tab ? [this.item, this.isV2App, tab] : [this.item, this.isV2App]))
		},

		/**
		 * @description: Start or Stop App
		 * @param {object} item the app info object
		 * @return {*} void
		 */
		toggle(item) {
			// only have 'apps_stop' event
			this.$messageBus('apps_stop', item.name)
			this.isStarting = true
			const status = item.status === 'running' ? 'stop' : 'start'
			if (this.isV2App) {
				this.toggleAppV2(item, status)
			} else if (this.isV1App) {
				this.toggleAppV1(item, status)
			}
			this.closeMenu()
		},

		toggleAppV1(item, status) {
			this.$api.container.updateState(item.name, status).then((res) => {
				if (res.data.success === 200) {
					item.status = res.data.data
					this.updateState()
				} else {
					this.$buefy.dialog.alert({
						title: 'Error',
						message: escape(res.data.data || res.data.message),
						type: 'is-danger',
						ariaRole: 'alertdialog',
						ariaModal: true,
					})
				}
			}).catch((err) => {
				this.$buefy.toast.open({
					message: escape(err.response?.data?.data || err.response?.data?.message || err.message || ''),
					type: 'is-danger',
					position: 'is-top',
					duration: 3000,
				})
			}).finally(() => {
				this.isStarting = false
			})
		},

		toggleAppV2(item, status) {
			this.$openAPI.appManagement.compose.setComposeAppStatus(item.name, status).then(() => {
				this.updateState()
				item.status = status
			}).catch((err) => {
				// the spinner stops whatever the failure: the bus is not there to say it
				this.isStarting = false
				this.$buefy.dialog.alert({
					title: 'Error',
					message: escape(err.response?.data?.data || err.response?.data?.message || err.message || ''),
					type: 'is-danger',
					ariaRole: 'alertdialog',
					ariaModal: true,
				})
			})
		},

		appClone(name) {
			this.isCloning = true
			this.$api.apps.getAppInfo(name).then((resp) => {
				if (resp.data.success === 200) {
					const respData = resp.data.data
					// messageBus :: apps_clone
					this.$messageBus('apps_clone', this.item.name.toString())

					const initData = {}
					initData.protocol = respData.protocol
					initData.host = respData.host
					initData.port_map = respData.port_map
					initData.cpu_shares = 50
					initData.memory = respData.max_memory
					initData.restart = 'always'
					initData.label = respData.title
					initData.position = true
					initData.index = respData.index
					initData.icon = respData.icon
					initData.network_model = respData.network_model
					initData.image = respData.image
					initData.description = respData.description
					initData.origin = respData.origin
					initData.ports = isNull(respData.ports) ? [] : respData.ports
					initData.volumes = isNull(respData.volumes) ? [] : respData.volumes
					initData.envs = isNull(respData.envs) ? [] : respData.envs
					initData.devices = isNull(respData.devices) ? [] : respData.devices
					initData.cap_add = isNull(respData.cap_add) ? [] : respData.cap_add
					initData.cmd = isNull(respData.cmd) ? [] : respData.cmd
					initData.privileged = respData.privileged
					initData.host_name = respData.host_name
					initData.appstore_id = name

					this.$api.container.install(initData).catch((err) => {
						this.$buefy.toast.open({
							message: escape(err.response.data.message),
							type: 'is-warning',
						})
					}).then(() => {
						this.isCloning = false
						this.closeMenu()
					})
				}
			}).catch(() => {
				this.$buefy.toast.open({
					message: this.$t(`There was an error loading the data, please try again!`),
					type: 'is-danger',
				})
			})
		},

		exportYAML(item) {
			this.$api.container.exportAsCompose(item.name).then((res) => {
				const blob = new Blob([res.data], { type: '' })
				FileSaver.saveAs(blob, `${item.image}.yaml`)
			}).catch((err) => {
				this.$buefy.toast.open({
					message: escape(err.response.data.message),
					type: 'is-warning',
				})
			})
		},

		async rebuild(app) {
			this.isRebuilding = true
			try {
				// 1. get yaml
				const file = await this.$api.container.exportAsCompose(app.name).then(res => res.data)
				// 2. archive
				await this.$api.container.archive(app.name)
				// 3.install compose
				await this.$openAPI.appManagement.compose.installComposeApp(file, undefined, undefined, undefined, {
					params: { [REBUILD_TAG]: app.name },
				})
			} catch (e) {
				this.isRebuilding = false
				console.error('rebuild Error:', e)
				this.$buefy.toast.open({
					message: this.$t(`Rebulid error`),
					type: 'is-danger',
				})
			}
			// 4.sockiet :: install-end :: change UI status.
			// this.isRebuilding = false;
			this.closeMenu()
		},

		forgetAsk() {
			this.askedAt = 0
			this.askBegun = false
		},

		// asked recently enough for its begin to still be on its way
		askIsFresh() {
			return this.askedAt > 0 && Date.now() - this.askedAt < ASK_BEGIN_WINDOW_MS
		},

		async toggleUpdateChecks() {
			try {
				await updates.setUpdateChecks(this.item.name, !this.item.update_checks_off)
				// the badges are those of before
				refreshVulnScan({ force: true })
				this.$emit('updateState')
			} catch {
				this.$buefy.toast.open({ message: this.$t('The update checks could not be changed'), type: 'is-danger' })
			} finally {
				this.closeMenu()
			}
		},

		async toggleUpdateWithoutCopy() {
			try {
				await updates.setUpdateWithoutCopy(this.item.name, !this.item.update_without_copy)
				this.$emit('updateState')
			} catch {
				this.$buefy.toast.open({ message: this.$t('How this app is updated could not be changed'), type: 'is-danger' })
			} finally {
				this.closeMenu()
			}
		},

		goBackConfirm() {
			this.closeMenu()
			return goBackConfirm(this, this.item.name, this.containerName, () => this.$emit('updateState'))
		},

		dropCopyConfirm() {
			this.closeMenu()
			return dropCopyConfirm(this, this.item.name, this.containerName, () => this.$emit('updateState'))
		},

		// The owner's update copies the app's data first: when the copy cannot fit, the
		// owner chooses to update without it or not at all.
		async checkAppVersion(name) {
			this.isCheckThenUpdate = true
			// a git app is never copied (AppManagement's beforeUpdatePolicy)
			if (this.isAdmin && !this.item.git && !this.item.update_without_copy) {
				let room
				try {
					room = (await updates.getBeforeUpdate(name, true)).data.data?.room
				} catch {
					// an older box, or no measure: the box decides on its own
				}
				if (room && room.fits === false) {
					this.closeMenu()
					const why = copyRoomSentence(room, room.bytes)
					this.$buefy.dialog.confirm({
						title: this.$t('Attention'),
						message: escape(`${this.$t(why.message, why.params)} ${this.$t('Update without a copy?')}`),
						type: 'is-warning',
						confirmText: this.$t('Update without a copy'),
						cancelText: this.$t('Cancel'),
						onConfirm: () => this.updateApp(name, true),
						onCancel: () => {
							this.isCheckThenUpdate = false
							this.closeMenu()
						},
					})
					return
				}
			}
			this.updateApp(name, false)
		},

		updateApp(name, withoutCopy) {
			this.isCheckThenUpdate = true
			// set before the request: its events may come back before its answer
			this.askedAt = Date.now()
			this.askBegun = false
			this.askWithoutCopy = withoutCopy
			const compose = this.$openAPI.appManagement.compose
			const request = withoutCopy ? compose.updateComposeApp(name, undefined, { params: { without_copy: true } }) : compose.updateComposeApp(name)
			request.then((resp) => {
				// 200:
				if (resp.status === 200) {
					// messageBus :: apps_checkThenUpdate
					this.$messageBus('apps_checkupdate', this.item.name.toString())
					this.$buefy.toast.open({
						// value is `In the process of asynchronous updating.` or `compose app `app Name` is up to date`
						message: escape(resp.data.message),
						type: 'is-success',
					})
				} else {
					this.$buefy.toast.open({
						message: this.$t(`No updates are currently available for the application.`),
						type: 'is-success',
					})
				}
				// the server checked the app again before answering: the badges are those of before
				refreshVulnScan({ force: true })
				this.$emit('updateState')
			}).catch(() => {
				// no update was started, so no event will end it
				this.forgetAsk()
				this.$buefy.toast.open({
					message: this.$t(`Unable to update at the moment!`),
					type: 'is-danger',
				})
			}).finally(() => {
				this.closeMenu()
				this.isCheckThenUpdate = false
			})
		},
		/**
		 * @description: Format Dot Class
		 * @param {string} status
		 * @return {string}
		 */
		dotClass(status, loadState) {
			// For updating
			if (loadState) {
				if (status === '0' || status === 'running') {
					return 'disabled start'
				}
				return 'disabled stop'
			}
			if (status === '0') {
				return 'start'
			} else {
				return status === 'running' ? 'start' : 'stop'
			}
		},

	},

	sockets: {
		'app:start-error': function (res) {
			// toast info.
			this.$buefy.toast.open({
				message: escape(res.Properties.message),
				duration: 5000,
				type: 'is-danger',
			})
		},
		'app:start-end': function (res) {
			if (res.Properties['app:name'] === this.item.name) {
				this.isRestarting = false
				this.isStarting = false
			}
		},
		'app:stop-error': function (res) {
			// toast info.
			this.$buefy.toast.open({
				message: escape(res.Properties.message),
				duration: 5000,
				type: 'is-danger',
			})
		},
		'app:stop-end': function (res) {
			if (res.Properties['app:name'] === this.item.name) {
				this.isRestarting = false
				this.isStarting = false
			}
		},
		'app:restart-error': function (res) {
			// toast info.
			this.$buefy.toast.open({
				message: escape(res.Properties.message),
				duration: 5000,
				type: 'is-danger',
			})
		},
		'app:restart-end': function (res) {
			if (res.Properties['app:name'] === this.item.name) {
				this.isRestarting = false
				this.isStarting = false
			}
		},
		'app:apply-changes-begin': function (res) {
			if (res.Properties['app:name'] === this.item.name) {
				this.isSaving = true
			}
		},
		'app:apply-changes-error': function (res) {
			// toast info.
			this.$buefy.toast.open({
				message: escape(res.Properties.message),
				duration: 5000,
				type: 'is-danger',
			})
		},
		'app:apply-changes-end': function (res) {
			if (res.Properties['app:name'] === this.item.name) {
				this.isRestarting = false
				this.isStarting = false
				this.isSaving = false
			}
		},
		// The first begin of this app after this card asked, within the window, is the
		// update it asked for; any other begin is an update started elsewhere.
		'app:update-begin': function (data) {
			if (data.Properties['app:name'] !== this.item.name)
				return
			if (this.askIsFresh() && !this.askBegun)
				this.askBegun = true
			else
				this.forgetAsk()
		},

		'docker:image:pull-end': function (data) {
			if (data.Properties['app:name'] === this.item.name) {
				if (data.Properties['docker:image:updated'] === 'true') {
					this.isUpdating = true
				}
				this.isCheckThenUpdate = false
			}
		},

		'docker:image:pull-error': function (data) {
			if (data.Properties['app:name'] === this.item.name) {
				this.isCheckThenUpdate = false
			}
		},

		/**
		 * @description: Update App Version
		 * @param {object} data
		 * @return {void}
		 */
		'app:update-end': function (data) {
			if (this.isRecreateEvent(data)) {
				this.isRecreating = false
				// a recreated container is a new container with a new ID, and the card
				// still holds the old one
				this.updateState()
				const outcome = this.recreateOutcome(data.Properties)
				if (outcome)
					this.$buefy.toast.open({ message: escape(outcome.message), type: outcome.type, duration: 5000 })
				return
			}
			if (data.Properties['app:name'] !== this.item.name)
				return
			this.isRebuildingImages = false
			if (data.Properties['app:updated'] === 'true') {
				this.forgetAsk()
				// the section reloads the grid on this one, and this card with it
				return
			}
			this.isUpdating = false
			// the ask stays: a blocked update ends here too, and its own event may
			// still be on its way (it is published from a goroutine)
			// An App Store update publishes update-end whether it worked or failed:
			// app:updated is the only thing that tells the two apart, and a failure
			// also arrives on its own event, app:update-error. docker:image:updated
			// comes from the v1 recreate path alone.
			if (data.Properties['docker:image:updated'] === 'false') {
				this.$buefy.toast.open({
					message: escape(this.$t(`{appName} is the latest version!`, { appName: this.item.name })),
					type: 'is-success',
					duration: 5000,
				})
			}
		},
		'app:install-end': function (res) {
			if (res.Properties[REBUILD_TAG] === this.item.name) {
				// 4.sockiet :: install-end :: change UI status.
				this.isRebuilding = false
				// 5.message toast
				this.$buefy.toast.open({
					message: escape(this.$t(`{title} rebulid completed`, { title: ice_i18n(this.item.title) })),
					type: 'is-success',
				})
			}
		},
		'app:install-error': function (res) {
			if (res.Properties[REBUILD_TAG] === this.item.name) {
				// 4.sockiet :: install-end :: change UI status.
				this.isRebuilding = false
				// 5.message toast
				this.$buefy.toast.open({
					message: escape(res.Properties.message),
					type: 'is-warning',
				})
			}
		},
		// The only word a failed update gets: the update-end that follows carries no
		// outcome, so if this event is dropped the failure is never shown at all. It is
		// published by both update paths -- the compose one names the app, the recreate
		// one names the container.
		'app:update-error': function (data) {
			if (!this.isRecreateEvent(data) && data.Properties['app:name'] !== this.item.name)
				return
			this.isRecreating = false
			this.isUpdating = false
			this.isRebuildingImages = false
			this.forgetAsk()
			this.$buefy.toast.open({
				message: escape(this.$t('Updating {name} failed: {reason}', {
					name: this.containerName,
					reason: data.Properties.message,
				})),
				type: 'is-danger',
				duration: 5000,
			})
		},
		// The box put the installed version back: the new one carries more critical
		// vulnerabilities. Every card of the app stops waiting; the window opens only on
		// the card whose update it was, and once.
		'app:update-blocked': function (data) {
			if (data.Properties['app:name'] !== this.item.name)
				return
			this.isUpdating = false
			// its begin seen, or lost or still to come while the ask is fresh
			const ours = this.askBegun || this.askIsFresh()
			this.forgetAsk()
			if (!ours)
				return
			this.$buefy.modal.open({
				component: UpdateBlockedModal,
				hasModalCard: true,
				trapFocus: true,
				canCancel: ['escape'],
				props: {
					name: this.item.name,
					title: this.containerName,
					images: parseBlockedImages(data.Properties['app:update-blocked-images']),
					canOverride: this.$store.getters.isAdmin === true,
					withoutCopy: this.askWithoutCopy,
				},
			})
		},
		// `id` is not a property any event carries, so a failed uninstall never
		// reset the spinner. The event names its app the way every event does.
		'app:uninstall-error': function (res) {
			if (res.Properties['app:name'] === this.item.name) {
				this.isUninstalling = false
			}
		},
	},

}
</script>

<style lang="scss">
.public-badge {
  flex: none;
  margin-left: 0.35rem;
  padding: 0 0.45rem;
  border-radius: 999px;
  background: #1f6fe5;
  color: #fff;
  font-size: 0.65rem;
  font-weight: 600;
  line-height: 1.25rem;
  vertical-align: middle;
}
.pb-3px {
  padding-bottom: 3px;
}

// The menu of an app card (CasaOS#273), in the language of the Settings menu: a head, three buttons with words,
// groups of rows under a small title, Uninstall alone at the bottom. It is appended to the body: nothing of the
// card reaches it, so it is styled from its own .app-menu.
.dropdown-menu:has(.app-menu) {
  min-width: 18rem;
  max-width: calc(100vw - 1rem);

  .dropdown-content {
    padding: 0.5rem !important;
    background: var(--casa-surface);
    border: 1px solid var(--casa-divider-soft);
    border-radius: 14px;
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.18);
  }

  .dropdown-item {
    padding: 0;
    white-space: normal;
  }
}

// the frosted surface itself is `.is-glass` (_dropdown.scss); dark only needs a deeper shadow under it
@media (min-width: 769px) {
  html[data-theme='dark'] .dropdown-menu:has(.app-menu) .dropdown-content {
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45);
  }
}

.app-menu {
  width: 17rem;
  max-width: 100%;
  font-size: 0.875rem;
  color: var(--casa-text);

  .app-menu-veil {
    display: none;
  }

  .app-menu-head {
    display: flex;
    align-items: center;
    gap: 0.625rem;
    padding: 0.25rem 0.25rem 0.625rem;
  }

  .app-menu-icon {
    flex: none;
    width: 2.25rem;
    height: 2.25rem;

    img {
      border-radius: 8px;
    }
  }

  .app-menu-title {
    flex: 1;
    min-width: 0;
  }

  .app-menu-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .app-menu-name {
    font-weight: 600;
    line-height: 1.25rem;
  }

  .app-menu-facts {
    // a long version has no space to break at
    overflow-wrap: anywhere;
    font-size: 0.75rem;
    line-height: 1rem;
    color: var(--casa-text-hint);
  }

  .state-dot {
    display: inline-block;
    width: 0.5rem;
    height: 0.5rem;
    margin-right: 0.125rem;
    border-radius: 50%;

    &.is-running {
      background: #8fd16a;
    }

    &.is-stopped {
      background: #9aa4ad;
    }

    &.is-unhealthy {
      background: #ff5c5c;
    }

    &.is-starting {
      background: #ffb648;
    }
  }

  .app-menu-icon-btn {
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 2rem;
    height: 2rem;
    padding: 0;
    border: 0;
    border-radius: 8px;
    background: none;
    color: var(--casa-text-hint);
    cursor: pointer;

    &:hover {
      background: var(--casa-hover-tint);
      color: var(--casa-text);
    }

    .is-on {
      color: #f5b301;
    }
  }

  .app-menu-quick {
    display: grid;
    grid-auto-columns: 1fr;
    grid-auto-flow: column;
    gap: 0.375rem;
    margin-bottom: 0.25rem;

    // after the rows' .button.is-text below, which would make them rows again
    .button.is-text {
      flex-direction: column;
      gap: 0.125rem;
      height: auto;
      min-height: 3.25rem;
      padding: 0.375rem 0.25rem;
      justify-content: center;
      background: var(--casa-surface-card);
      border: 1px solid var(--casa-divider-soft) !important;
      border-radius: 10px;
      font-size: 0.75rem;

      .icon {
        margin: 0 !important;
      }

      &.is-stop .icon {
        color: var(--casa-text-danger);
      }

      &.is-start .icon {
        color: #48a34a;
      }
    }
  }

  // the small muted title of a group, as in the Settings menu
  .app-menu-group {
    margin: 0.75rem 0.25rem 0.25rem;
    font-size: 0.75rem;
    font-weight: 600;
    line-height: 1rem;
    color: var(--casa-text-hint);
  }

  .app-menu-section {
    overflow: hidden;
    background: var(--casa-surface-card);
    border: 1px solid var(--casa-divider-soft);
    border-radius: 10px;

    > .button + .button,
    > .button + .app-menu-more > .button:first-child,
    .app-menu-more > .button + .button {
      border-top: 1px solid var(--casa-divider-soft) !important;
    }
  }

  .app-menu-hint {
    padding: 0 0.625rem 0.5rem 2.25rem;
    font-size: 0.75rem;
    line-height: 1rem;
    color: var(--casa-text-hint);
    white-space: normal;
  }

  // the entries under the Update row, a step in
  .app-menu-more.is-nested .button {
    padding-left: 2.25rem;
  }

  // a long word in another language goes to a second line rather than being cut
  .button.is-text {
    justify-content: flex-start;
    gap: 0.5rem;
    width: 100%;
    height: auto;
    min-height: 2.5rem;
    padding: 0.5rem 0.625rem;
    white-space: normal;
    text-align: left;
    line-height: 1.25rem;
    border: none;
    border-radius: 0;
    color: var(--casa-text);
    font-size: 0.875rem;
    text-decoration: none;
    transition: background-color 0.15s;

    .icon {
      margin: 0 !important;
      color: var(--casa-text-hint);
    }

    &:hover {
      background-color: var(--casa-hover-tint);
    }

    &:active {
      background-color: var(--casa-active);
    }

    &:focus:not(:focus-visible) {
      box-shadow: none;
    }

    &[disabled] {
      opacity: 0.45;
    }

    &.is-loading::after {
      border-color: transparent transparent var(--casa-text-hint) var(--casa-text-hint) !important;
    }
  }

  .app-menu-grow {
    flex: 1;
    text-align: left;
  }

  .app-menu-chevron {
    margin-left: auto !important;
  }

  .app-menu-badge {
    flex: none;
    white-space: nowrap;
    padding: 0 0.5rem;
    border-radius: 999px;
    background: #1f6fe5;
    color: #fff;
    font-size: 0.6875rem;
    font-weight: 600;
    line-height: 1.25rem;
  }

  // keyboard focus, seen on every kind of entry
  button:focus-visible,
  a:focus-visible {
    outline: 2px solid var(--casa-focus-ring);
    outline-offset: -2px;
    box-shadow: none;
  }

  // Uninstall alone at the bottom, after a rule, in red
  .app-menu-danger {
    margin-top: 0.625rem;
    padding-top: 0.5rem;
    border-top: 1px solid var(--casa-divider);

    .button.has-text-red,
    .button.has-text-red .icon {
      color: var(--casa-text-danger) !important;
    }

    .button.has-text-red {
      border-radius: 10px;

      &:hover {
        background: var(--casa-danger-tint);
      }

      &:active {
        background: var(--casa-danger-tint-strong);
      }
    }
  }

  .loading-overlay {
    &.is-active {
      background: var(--casa-hover) !important;
      justify-content: flex-start;
    }

    .loading-background {
      background: none;
    }
  }

  .is-24x24 {
    width: 1.5rem;
    height: 1.5rem;
  }
}

// the button that opens it: a real button, so that Tab reaches it and Enter opens it
.app-menu-trigger {
  display: block;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  cursor: pointer;

  &:focus-visible {
    outline: 2px solid var(--casa-focus-ring);
    outline-offset: 2px;
    border-radius: 6px;
  }
}

// The compact card takes the focus: its menu button shows with it, as it does on hover,
// and while its menu is open: the focus is then in the menu, on the body, and Escape gives it back to the button.
// The keyboard's focus only: a click focuses the card too, and the button would stay once the mouse has left.
.app-card:focus-visible .action-btn,
.app-card:has(:focus-visible) .action-btn,
.app-card .action-btn.is-open {
  visibility: visible;
  opacity: 1;
  // shown at once: a visibility still fading in is skipped by Tab
  transition: opacity 0.2s;
}

// A phone: a sheet at the bottom, larger rows, room between the everyday buttons and Uninstall
@media (max-width: 768px) {
  .dropdown-menu:has(.app-menu) {
    position: fixed !important;
    inset: auto 0 0 0 !important;
    top: auto !important;
    left: 0 !important;
    width: 100% !important;
    max-width: none;
    min-width: 0;
    padding: 0;
    z-index: 100 !important;

    .dropdown-content {
      max-height: 85vh;
      overflow-y: auto !important;
      padding: 0.75rem 0.75rem calc(0.75rem + env(safe-area-inset-bottom)) !important;
      border-radius: 18px 18px 0 0;
      border-bottom: 0;
    }

    .dropdown-item {
      max-height: none !important;
      overflow: visible !important;
    }
  }

  .app-menu {
    width: 100%;

    // behind the sheet: dims the page and takes the tap that closes the menu
    .app-menu-veil {
      display: block;
      position: fixed;
      inset: 0;
      z-index: -1;
      background: rgba(0, 0, 0, 0.45);
    }

    .app-menu-quick .button {
      min-height: 4rem;
      font-size: 0.8125rem;
    }

    .button.is-text {
      min-height: 3rem;
      font-size: 0.9375rem;
    }

    .app-menu-icon-btn {
      width: 2.75rem;
      height: 2.75rem;
    }

    .app-menu-danger {
      margin-top: 1.5rem;
    }
  }
}

.in-card.b-tooltip {
  &.is-top .tooltip-content {
    bottom: auto;
    top: -15%;
  }

  .tooltip-content {
    box-shadow: none;
    padding: 0.375rem 0.75rem;
    border-radius: 0.5rem;
    font-family: var(--casa-font);
    font-style: normal;
    line-height: 1.25rem;
    font-feature-settings: 'pnum' on, 'lnum' on;

    color: hsla(208, 20%, 20%, 1);

  }

}

.__position {
  position: absolute !important;
  top: -0.75rem !important;
  left: 3rem !important;
  z-index: 30;
}

// the menu button over the icon's badge: on a narrow tile a long one reaches under it, and would take its clicks
.app-card .action-btn {
  z-index: 31;
}

// `NEW` is three characters and sits beside the icon; words are centred on it, where they have the tile's width.
.__position-wide {
  left: 50% !important;
  transform: translateX(-50%);
  // the icon's box leaves a badge no room for a second word: it went to a line below the badge's colour, over the
  // icon (CasaOS#300). The cap fits the narrowest tile (144px, on a 320px phone)
  white-space: nowrap;
  max-width: 8.5rem;
  overflow: hidden;
  text-overflow: ellipsis;
}

// 0.4.4
.dropdown.is-right .dropdown-menu {
  top: 0;
  left: calc(100% + 6px);
}

.system-marker {
  position: absolute;
  top: 0.5rem;
  right: 0.5rem;
  z-index: 20;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 1.375rem;
  height: 1.375rem;
  border-radius: 50%;
  background: var(--casa-surface);
  color: var(--casa-text);
  opacity: 0.9;
}

.stats-badge {
  position: absolute;
  top: -0.375rem;
  right: -0.5rem;
  min-width: 1.25rem;
  height: 1.25rem;
  padding: 0 0.3rem;
  border-radius: 0.625rem;
  background: #d80000;
  color: #fff;
  font-size: 0.75rem;
  font-weight: 700;
  line-height: 1.25rem;
  text-align: center;
  pointer-events: none;
}

.dropdown.is-left .dropdown-menu {
  top: 0;
  left: calc(-100% - 14px);
}

// the title and, when the app has a backup schedule, its badge
.app-card .title-row {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 0.375rem;

	> a {
		min-width: 0;
	}
}

// beta dashboard: a row, not a square
.app-card.is-compact {
  &.has-readings .action-btn {
    top: 2rem;
  }

  // the proposal's chip: the accent of the beta dashboard, over the card's top right corner
  .update-chip.is-critical {
    background: #dc2626;
  }

  .update-chip {
    position: absolute;
    top: -0.5rem;
    right: 0.75rem;
    z-index: 30;
    padding: 0.1875rem 0.5rem;
    border-radius: 0.5rem;
    background: #3b82f6;
    color: #fff;
    font-size: 0.6875rem;
    font-weight: 600;
    line-height: 1rem;
    pointer-events: none;
    // one line, cut at the card: a second line covers the icon of a pinned tile
    white-space: nowrap;
    max-width: calc(100% - 1.5rem);
    overflow: hidden;
    text-overflow: ellipsis;
  }

  aspect-ratio: auto;
  cursor: pointer;
  justify-content: flex-start;
  min-height: 4.5rem;

  .cards-content,
  .in-card.b-tooltip,
  .in-card .tooltip-trigger {
    display: block;
    width: 100%;
  }

  .img-c {
    flex-direction: row !important;
    align-items: center;
    justify-content: flex-start !important;
    padding: 0.75rem 2rem 0.75rem 0.875rem !important;
    text-align: left;
    gap: 0.75rem;

    > .is-flex {
      flex-shrink: 0;
    }
  }

  .image.is-64x64,
  .is-64x64 {
    width: 2.75rem;
    height: 2.75rem;
  }

  .app-text {
    min-width: 0;
    // here and not on .img-c, whose has-text-centered is !important: a short second line stays under the start of the name
    text-align: left;

    p {
      margin: 0 !important;
    }

    // the compact card's text is left-aligned, and so is the title with its badge
    .title-row {
      justify-content: flex-start;
    }
  }

  .action-btn {
    top: 50%;
    transform: translateY(-50%);
  }

  .system-marker {
    top: 50%;
    transform: translateY(-50%);
  }

  // the state of the compact card, as a link to the containers: a button that looks like the text it replaces
  .app-state-link {
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    cursor: pointer;
    // room for the focus ring, taken back so that the word stays where it was
    padding: 0 0.1875rem;
    margin: 0 -0.1875rem;
    // a button is one box: wider than the line, it would leave it whole and the state would read "…".
    // The line less the dot (0.75rem), plus what the margins give back (0.375rem): with 0.75rem alone,
    // a line as wide as its own text (a short name above it) cut "Running" to "Runn…".
    max-width: calc(100% - 0.375rem);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    vertical-align: bottom;

    &:hover,
    &:focus-visible {
      text-decoration: underline;
    }

    // inside the box: the line it stands on cuts what goes past it
    &:focus-visible {
      outline: 2px solid currentColor;
      outline-offset: -2px;
      border-radius: 2px;
    }
  }

  .app-state {
    font-size: 0.75rem;
    opacity: 0.85;
  }

  // a phone: one more app on the screen; the version is in the app's settings
  @include mobile {
    min-height: 3.5rem;

    .img-c {
      padding-top: 0.5rem !important;
      padding-bottom: 0.5rem !important;
    }

    .app-version {
      display: none;
    }
  }

  .app-version {
    font-size: 0.6875rem;
    line-height: 1rem;
    opacity: 0.6;
  }

  .state-dot {
    display: inline-block;
    width: 0.5rem;
    height: 0.5rem;
    margin-right: 0.25rem;
    border-radius: 50%;

    &.is-running {
      background: #8fd16a;
    }

    &.is-stopped {
      background: #9aa4ad;
    }

    &.is-unhealthy {
      background: #ff5c5c;
    }

    &.is-starting {
      background: #ffb648;
    }
  }
}
</style>

<style lang="scss">
.dialog {
  .modal-card-head {
    padding-left: 1.5rem;
    padding-top: 1.5rem;
    padding-bottom: 0.75rem;
    border: 1px solid var(--casa-border-faint);
  }

  .modal-card-body {
    padding: 1rem 1.5rem 1.5rem;

    #checkDelConfig {
      margin-right: 0.5rem;
      height: 1.25rem;
      width: 1.25rem;
    }

    border: 1px solid var(--casa-border-faint);
  }

  .modal-card-foot {
    padding-top: 0.75rem;
    padding-bottom: 1.5rem;
    padding-right: 1.5rem;

    font-size: 14px;
    font-weight: 400;
    line-height: 20px;
    letter-spacing: 0;
    text-align: left;

    .button {
      margin-right: 0;
    }

    .is-dark {
      margin-left: 1rem;
      background: hsla(208, 100%, 45%, 1);
    }
  }
}
</style>
