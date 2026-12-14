<template>
	<Swiper v-if="!noticesOnly || noticeLength !== 0" v-bind="swiperOptions" @swiper="setSwiper" @slide-change-transition-start="$messageBus('youshouldknow_slide')">
		<SwiperSlide v-for="(noticeCard, key) in noticesData" :key="key" :class="{ _singleWidth: showFullCard }">
			<NoticeBlock :notice-data="noticeCard" :notice-type="key" @delete-notice="refreshNotice" />
		</SwiperSlide>
		<SwiperSlide v-if="recommendShow">
			<SyncBlock />
		</SwiperSlide>
		<SwiperSlide v-if="recommendShow">
			<SmartBlock />
		</SwiperSlide>
		<template #container-end>
			<div v-show="recommendShow || noticeLength !== 0" class="swiper-pagination"></div>
			<img :src="$asset('/img/widgets/swiper-left.svg')" alt="prev"
				class="swiper-button-prev">
			<img :src="$asset('/img/widgets/swiper-right.svg')" alt="next"
				class="swiper-button-next">
		</template>
	</Swiper>
</template>

<script>
import escape from 'lodash/escape'
import sortBy from 'lodash/sortBy'
import { Navigation, Pagination } from 'swiper/modules'
import { Swiper, SwiperSlide } from 'swiper/vue'
import { h } from 'vue'
import noticeBlock from '@/components/noticBlock/noticeBlock'
import { failuresToAnnounce, rememberBackupFailures, seenBackupFailures } from '@/components/settings/backupFailures'
import { backupSubject } from '@/components/settings/backupScheduleGroups'
import TelemetryPreviewModal from '@/components/settings/TelemetryPreviewModal.vue'
import SmartBlock from '@/components/smartHome/SmartBlock.vue'
import { alertBadge } from '@/components/Stats/alertBadge'
import { openStatistics } from '@/components/Stats/entry'
import { alertMessage, createAlertFeed } from '@/components/Stats/resourceAlerts'
import { localeTag } from '@/components/Stats/statsFormat'
import DiskLearnMore from '@/components/Storage/DiskLearnMore.vue'
import SyncBlock from '@/components/syncthing/SyncBlock.vue'
import events from '@/events/events'
import Business_ShowNewAppTag from '@/mixins/app/Business_ShowNewAppTag'
import { ice_i18n } from '@/mixins/base/common-i18n'
import { mixin } from '@/mixins/mixin'

// The last automatic update this browser was told about: its version.
const AUTO_UPDATE_SEEN = 'casaos-autoupdate-announced'

export default {
	name: 'CoreService',
	components: { SmartBlock, SyncBlock, NoticeBlock: noticeBlock, Swiper, SwiperSlide },
	mixins: [mixin, Business_ShowNewAppTag],
	inject: ['homeShowFiles'],
	props: {
		// Desktop mode: only the box's notices (installs, failures), none of the suggestions, and
		// nothing at all while there are none
		noticesOnly: { type: Boolean, default: false },
	},
	data() {
		return {
			notice: 'local-storage',
			isLoading: false,
			swiperOptions: {
				modules: [Navigation, Pagination],
				watchOverflow: true,
				breakpoints: {
					450: {
						slidesPerView: 1,
					},
					960: {
						slidesPerView: 2,
					},
				},
				spaceBetween: 16,
				pagination: {
					el: '.swiper-pagination',
					bulletClass: 'swiper-pagination-bullet',
					clickable: true,
				},
				navigation: {
					nextEl: '.swiper-button-next',
					prevEl: '.swiper-button-prev',
					disabledClass: 'swiper-button-disabled',
				},
				observer: true,
			},
			noticesData: {},
			dockerProgress: {},
			totalPercentage: 0,
		}
	},
	computed: {
		recommendShow() {
			return !this.noticesOnly && this.$store.state.recommendSwitch
		},
		noticeLength() {
			return Object.keys(this.noticesData).length
		},
		// full width to show with single notice card
		showFullCard() {
			return this.noticeLength === 1 && !this.recommendShow
		},
	},
	watch: {
		noticeLength: {
			handler(val, oldValue) {
				if (val === oldValue) {
					return
				}
				if (val === 0) {
					this.$messageBus('youshouldknow_show', 'false')
				} else if (oldValue === 0) {
					this.$messageBus('youshouldknow_show', 'true')
				}
				// skip new notice card
				this.$nextTick(() => {
					this.swiper.slideTo(val - 1, 1000, true)
				})
			},
		},
	},
	created() {
		this.getMessageFromLetter()
		this.initUIEventBus()
		this.alertFeed = createAlertFeed()
	},
	mounted() {
		this.announceBackupFailures()
		this.announceTelemetry()
		this.announceAutoUpdate()
		alertBadge.load()
	},
	beforeUnmount() {
		// a settlement still waiting for the box finds its round gone, and leaves the cards and toasts alone
		this.settleRound = (this.settleRound || 0) + 1
		alertBadge.stop()
		this.destroyUIEventBus()
		this.dropTelemetryNotice?.()
	},
	methods: {
		// Kept off data(): a Swiper instance behind a reactive proxy is not one
		// Swiper recognises as its own.
		setSwiper(swiper) {
			this.swiper = swiper
		},

		// A scheduled backup that failed in the night was in the run log and
		// nowhere else. Said once per failure, here, where the dashboard opens.
		async announceBackupFailures() {
			let runs = []
			try {
				const res = await this.$api.backup.getRuns()
				runs = res.data.data || []
			} catch {
				return
			}

			const seen = seenBackupFailures()
			for (const run of failuresToAnnounce(runs, seen)) {
				this.$buefy.notification.open({
					type: 'is-danger',
					position: 'is-top',
					indefinite: true,
					queue: false,
					message: escape(this.$t('Scheduled backup of {app} to {destination} failed: {error}', {
						app: run.app,
						destination: run.destination,
						error: run.error,
					})),
				})
				seen.push(run.stamp)
			}
			rememberBackupFailures(seen)
		},

		// Statistics are on unless the owner turned them off, so the owner is told,
		// once per box, here where the dashboard opens. Closing the notice and both
		// of its actions mark it seen, in one request that also carries Turn off.
		// A request that fails leaves the notice unseen: it comes back next time.
		// If that request carried Turn off, statistics are still on, so the owner is told.
		async announceTelemetry() {
			let state
			try {
				const res = await this.$api.sys.getTelemetry()
				state = res.data.data
			} catch {
				return
			}
			if (!state?.enabled || state.notice_seen)
				return

			const change = { notice_seen: true }
			let dropped = false
			const notice = this.$buefy.notification.open({
				position: 'is-bottom-right',
				indefinite: true,
				queue: false,
				ariaCloseLabel: this.$t('Close'),
				message: [
					h('p', this.$t('ReCasaOS sends anonymous statistics (versions, hardware, country).')),
					h('div', { class: 'buttons mt-3' }, [
						h('button', {
							type: 'button',
							class: 'button is-small is-rounded is-light',
							onClick: () => {
								this.showTelemetryPreview()
								notice.close()
							},
						}, this.$t('See what is sent')),
						h('button', {
							type: 'button',
							class: 'button is-small is-rounded is-light is-outlined',
							onClick: () => {
								change.enabled = false
								notice.close()
							},
						}, this.$t('Turn off')),
					]),
				],
				// The Settings switch in TopBar then shows what the core now has.
				onClose: () => {
					if (dropped)
						return
					this.$api.sys.setTelemetry(change)
						.then(res => this.$EventBus.$emit(events.TELEMETRY_CHANGED, res.data.data.enabled))
						.catch(() => {
							if (change.enabled === false)
								this.$buefy.toast.open({ message: this.$t('The setting could not be saved.'), type: 'is-danger' })
						})
				},
			})
			// Logging out unmounts the dashboard: the notice goes with it, unseen, and
			// comes back at the next login instead of stacking on a leftover copy.
			this.dropTelemetryNotice = () => {
				dropped = true
				notice.close()
			}
		},

		// An update the box installed by itself happened at night, with nobody
		// watching. Said once per browser, here where the dashboard opens, and
		// remembered by version so the next one is said too. A browser with storage
		// off hears it every time, which is no worse than never.
		async announceAutoUpdate() {
			let last
			try {
				const res = await this.$api.sys.getAutoUpdate()
				last = res.data.data.last
			} catch {
				return // a core older than the feature
			}
			if (last?.result !== 'succeeded')
				return
			try {
				if (localStorage.getItem(AUTO_UPDATE_SEEN) === last.version)
					return
				localStorage.setItem(AUTO_UPDATE_SEEN, last.version)
			} catch {
				// said anyway
			}
			// "last night" only when it was: a browser that first opens the dashboard
			// days later is not told about an old update as if it were news
			if (!(Date.now() - Date.parse(last.started_at) < 36 * 60 * 60 * 1000))
				return

			this.$buefy.notification.open({
				position: 'is-bottom-right',
				indefinite: true,
				queue: false,
				ariaCloseLabel: this.$t('Close'),
				message: [
					h('p', this.$t('ReCasaOS updated itself to {version} last night', { version: last.version })),
					h('a', {
						href: `https://github.com/ReCasaOS/CasaOS-Install/releases/tag/${encodeURIComponent(last.version)}`,
						target: '_blank',
						rel: 'noopener noreferrer',
					}, this.$t('Release notes')),
				],
			})
		},

		// A resource alert from the message bus, as a text-only notification: the sentence and a button, as VNodes with a text
		// child, so that nothing a service sent is ever read as HTML. The feed drops what is unknown, repeated or a flood.
		showResourceAlert(state, res) {
			// the count on the icon follows every event, also one the feed drops as a flood
			alertBadge.refreshSoon()
			const note = this.alertFeed.accept(state, res?.Properties)
			if (!note) {
				return
			}
			this.$buefy.notification.open({
				position: 'is-top-right',
				type: note.kind === 'firing' ? 'is-warning' : 'is-success',
				duration: 15000,
				queue: false,
				hasIcon: false,
				ariaCloseLabel: this.$t('Close'),
				message: [
					h('p', alertMessage(note.text, this.$t, localeTag(this.$i18n?.locale))),
					h('button', {
						type: 'button',
						class: 'button is-small is-rounded is-light',
						onClick: () => openStatistics(this.$buefy, this.$store.state, { item: note.open.item }),
					}, this.$t('Open statistics')),
				],
			})
		},

		showTelemetryPreview() {
			this.$buefy.modal.open({
				component: TelemetryPreviewModal,
				hasModalCard: true,
				trapFocus: true,
				canCancel: ['escape', 'outside'],
				scroll: 'keep',
				animation: 'zoom-in',
			})
		},
		_isValidDiskEvent(evt) {
			let p = {}
			if (typeof evt?.properties === 'string') {
				try {
					p = JSON.parse(evt.properties)
				} catch {
					p = {}
				}
			} else if (typeof evt?.properties === 'object' && evt.properties !== null) {
				p = evt.properties
			}

			const asNum = (v) => {
				const n = typeof v === 'number' ? v : Number.parseFloat(v)
				return Number.isFinite(n) ? n : Number.NaN
			}

			const size = asNum(p.size)
			if (!size || !Number.isFinite(size) || size <= 0)
				return false

			const path = p['local-storage:path'] || p.path || ''
			const mnt = p.mount_point || ''
			if (typeof path === 'string' && path.startsWith('/dev/loop') && !mnt)
				return false

			return true
		},
		formatDiskUsage(properties) {
			const size = Number(properties.size)
			const available = Number(properties.avail)
			const mountPoint = properties.mount_point
			const isMounted = Array.isArray(mountPoint)
				? mountPoint.length > 0
				: typeof mountPoint === 'string' && mountPoint.trim().length > 0

			if (Number.isFinite(size) && size > 0 && isMounted
				&& Number.isFinite(available) && available >= 0 && available <= size) {
				const reportedUsed = Number(properties.used)
				const used = Number.isFinite(reportedUsed) && reportedUsed >= 0 && reportedUsed <= size
					? reportedUsed
					: size - available
				return `${this.renderSize(used)} / ${this.renderSize(size)}`
			}

			return `— / ${this.renderSize(size)}`
		},
		initUIEventBus() {
			this.$EventBus.$on('casaUI:openInFiles', (path) => {
				this.homeShowFiles(path)
			})

			this.$EventBus.$on('casaUI:openDiskLearnMore', () => {
				this.$buefy.modal.open({
					component: DiskLearnMore,
					hasModalCard: true,
					customClass: 'storage-modal',
					trapFocus: true,
					canCancel: [],
					scroll: 'keep',
					animation: 'zoom-in',
				})
			})

			// this.$EventBus.$on('casaUI:openStorageManager', () => {
			//  this.showStorageSettingsModal();
			// });
		},
		destroyUIEventBus() {
			this.$EventBus.$off('casaUI:openInFiles')
			this.$EventBus.$off('casaUI:openDiskLearnMore')
			// this.$EventBus.$off('casaUI:openStorageManager');
		},
		triggerUIEventBus(event) {
			const eventJson = JSON.parse(event)
			this.$emit(eventJson.name, eventJson.propertyTypeList)
		},
		getMessageFromLetter() {
			this.$api.users.getLetter().then((res) => {
				const sortedData = sortBy(res.data, ['timestamp'])
				sortedData.forEach((item) => {
					const json = {
						...item,
						properties: JSON.parse(item.properties),
					}
					if (json.properties.tran !== 'usb') {
						this.patchTransform(json)
					}
				})
			})
		},
		refreshNotice(data, type) {
			// this.noticesData[type] = data
			delete this.noticesData[type]
		},
		patchTransform(eventJson) {
			// only show which is disk from local-storage
			const notShow = eventJson.name.split(':')[1] !== 'disk'
			if (notShow) {
				// delete letter which is partition!
				this.$api.users.delLetter(eventJson.uuid)
				return
			}
			// Business : whether formatting is required
			let eventType
			if (eventJson.properties['children:num'] > 0) {
				eventType = eventJson.properties.tran
			} else {
				eventType = ''
			}

			const operateType = eventJson.name.split(':')[2]
			if (eventJson.name === 'local-storage:disk:added' && !this._isValidDiskEvent(eventJson)) {
				// delete letter which is invalid disk event!
				this.$api.users.delLetter(eventJson.uuid)
				return
			}
			const entityUUID = eventJson.properties.serial || eventJson.properties['local-storage:uuid']
			switch (eventType) {
				case 'usb':
					this.transformUSB(eventJson, operateType, entityUUID)
					break
				case 'newDisk':
					this.transformNewDisk(eventJson, operateType, entityUUID)
					break
				default:
					this.transformLocalStorage(eventJson, operateType, entityUUID)
					break
			}
		},
		transformUSB(eventJson) {
			const eventType = eventJson.properties.tran
			const operateType = eventJson.name.split(':')[2]
			const entityUUID = eventJson.properties.serial || eventJson.properties['local-storage:uuid']
			if (!this.noticesData[eventType]) {
				this.noticesData[eventType] = {
					prelude: {
						title: 'Found a new drive',
						icon: '',
					},
					content: {},
					contentType: 'list',
					operate: {
						type: 'casaUI:eventBus',
						title: 'Open in Files',
						event: 'casaUI:openInFiles',
						path: '/Storage',
						icon: 'mdi-arrow-right',
					},
				}
			}
			if (operateType === 'added') {
				const percent = this.formatDiskUsage(eventJson.properties)
				this.noticesData[eventType].content[entityUUID] = {
					title: eventJson.properties.model || 'Found a new drive',
					icon: '/storage/USB.png',
					color: 'is-primary',
					path: eventJson.properties['local-storage:path'],
					uuid: entityUUID,
					value: percent,
					messageUUID: eventJson.uuid,
				}
				this.noticesData[eventType].operate.path = eventJson.properties.mount_point
			} else if (operateType === 'removed') {
				// Delete according to the uuid with this.noticesData[eventType]['content'] from BackEnd-DB
				if (this.noticesData[eventType] && this.noticesData[eventType].content[entityUUID]) {
					this.$api.users.delLetter(this.noticesData[eventType].content[entityUUID].messageUUID)
					delete this.noticesData[eventType].content[entityUUID]
				}
				this.$api.users.delLetter(eventJson.uuid)
				if (Object.keys(this.noticesData[eventType].content).length === 0) {
					delete this.noticesData[eventType]
				}
			}
		},
		transformLocalStorage(eventJson /* operateType */) {
			// let eventType = eventJson.properties['tran']
			const operateType = eventJson.name.split(':')[2]
			const driveType = eventJson.name.split(':')[1]
			const entityUUID = eventJson.properties.serial || eventJson.properties['local-storage:uuid']
			if (!this.noticesData[driveType]) {
				this.noticesData[driveType] = {
					prelude: {
						title: 'Found a new drive',
						icon: '',
					},
					content: {},
					contentType: 'list',
					operate: {
						type: 'casaUI:eventBus',
						title: 'Storage Manager',
						event: 'casaUI:openStorageManager',
						path: '/Storage',
						icon: 'mdi-arrow-right',
					},
				}
			}
			if (operateType === 'added') {
				const percent = this.formatDiskUsage(eventJson.properties)
				// let percent = eventType.toUpperCase();
				this.noticesData[driveType].content[entityUUID] = {
					title: eventJson.properties.model || 'Found a new drive',
					icon: '/storage/storage.png',
					color: 'is-primary',
					path: eventJson.properties['local-storage:path'],
					uuid: entityUUID,
					value: percent,
					messageUUID: eventJson.uuid,
				}
				this.noticesData[driveType].operate.path = eventJson.properties.mount_point
			} else if (operateType === 'removed') {
				// Delete according to the uuid with this.noticesData[driveType]['content'] from BackEnd-DB
				if (this.noticesData[driveType] && this.noticesData[driveType].content[entityUUID]) {
					this.$api.users.delLetter(this.noticesData[driveType].content[entityUUID].messageUUID)
					delete this.noticesData[driveType].content[entityUUID]
				}
				this.$api.users.delLetter(eventJson.uuid)
				if (Object.keys(this.noticesData[driveType].content).length === 0) {
					delete this.noticesData[driveType]
				}
			}
		},
		transformNewDisk(eventJson, operateType) {
			const eventType = eventJson.properties.tran
			const entityUUID = eventJson.properties.serial || eventJson.properties['local-storage:uuid']
			if (!this.noticesData[eventType]) {
				this.noticesData[eventType] = {
					prelude: {
						title: 'Need to add a new disk',
						icon: '',
					},
					content: {},
					contentType: 'list',
					operate: {
						type: 'casaUI:eventBus',
						title: 'Learn more',
						event: 'casaUI:openDiskLearnMore',
						path: '/Storage',
						icon: 'mdi-arrow-right',
					},
				}
			}
			if (operateType === 'added') {
				const percent = this.formatDiskUsage(eventJson.properties)
				this.noticesData[eventType].content[entityUUID] = {
					title: eventJson.properties.model || 'Found a new drive',
					icon: '/storage/disk.png',
					color: 'is-primary',
					path: eventJson.properties['local-storage:path'],
					uuid: entityUUID,
					value: percent,
					messageUUID: eventJson.uuid,
				}
				this.noticesData[eventType].operate.path = eventJson.properties.mount_point
			} else if (operateType === 'removed') {
				// Delete according to the uuid with this.noticesData[eventType]['content'] from BackEnd-DB
				if (this.noticesData[eventType] && this.noticesData[eventType].content[entityUUID]) {
					this.$api.users.delLetter(this.noticesData[eventType].content[entityUUID].messageUUID)
					delete this.noticesData[eventType].content[entityUUID]
				}

				this.$api.users.delLetter(eventJson.uuid)
				if (Object.keys(this.noticesData[eventType].content).length === 0) {
					delete this.noticesData[eventType]
				}
			}
		},
		addNotice(Json, rootName) {
			this.noticesData[rootName] = {
				prelude: {
					title: Json.title,
					icon: Json.icon,
				},
				content: Json.content,
				contentType: Json.contentType,
				operate: Json.operate,
			}
		},
		removeNotice(rootName) {
			delete this.noticesData[rootName]
		},

		// The title is JSON and it is optional: it comes from the app's store entry,
		// and an app whose compose file has no `x-casaos` has none. Parsing it
		// unguarded threw inside the socket handler, which is a card that never
		// appears rather than a card with a poor name.
		appTitle(res) {
			const raw = res.Properties['app:title']
			if (raw) {
				try {
					return ice_i18n(JSON.parse(raw))
				} catch {
					// fall through to the name
				}
			}

			return res.Properties['app:name']
		},

		backupCardName(res) {
			return `${res.Properties['backup:kind'] || 'backup'}:${res.Properties['app:name']}`
		},

		// the box's own backup goes under a name nobody reads as the box
		// (capitalised where it starts the sentence)
		backupTitle(res, box = 'this box') {
			return backupSubject(res.Properties, (...args) => this.$t(...args), box)
		},

		backupCardTitle(res) {
			return res.Properties['backup:kind'] === 'restore'
				? this.$t('Restoring {title}', { title: this.backupTitle(res) })
				: this.$t('Backing up {title}', { title: this.backupTitle(res) })
		},

		// What the install is busy with, in words. The app service names the step; one
		// that does not yet is answered with nothing, and the percentage is worded alone.
		installStepText(res) {
			const several = Number(res.imageCount) > 1
				? [this.$t('image {index} of {count}', { index: res.imageIndex, count: res.imageCount })]
				: []
			const downloaded = Number(res.downloaded)
			const size = Number(res.size)

			switch (res.step) {
				case 'pull':
					return [
						this.$t('Downloading'),
						// a layer says its size only when its download starts: until all
						// have, there is no total to give
						...(size > 0
							? [this.$t('{done} of {total}', { done: this.renderSize(downloaded), total: this.renderSize(size) })]
							: downloaded > 0 ? [this.renderSize(downloaded)] : []),
						// last: it is what a narrow card can lose
						...several,
					].join(' · ')
				// an app built on the box (Rebuild images): the step itself is the detail line
				case 'build':
					return this.$t('Building the images')
				case 'extract':
					return [this.$t('Unpacking the image'), ...several].join(' · ')
				case 'check':
					return this.$t('Checking the new version for vulnerabilities')
				// the app is stopped and its data copied, before an update
				case 'copy':
					return this.$t('Copying the app\'s data before the update')
				case 'create':
					return this.$t('Creating the containers')
				case 'start':
					return this.$t('Starting, waiting for the app to answer')
				default:
					return ''
			}
		},

		transformAppInstallationProgress(res) {
			if (res.finished) {
				if (this.noticesData[res.name]) {
					this.removeNotice(res.name)
				}
				this.$EventBus.$emit(events.RELOAD_APP_LIST)
				if (res.isNewTag) {
					this.addIdToSessionStorage(res.name)
				}
				return
			}

			const afterTheImages = step => step === 'check' || step === 'copy' || step === 'create' || step === 'start'
			// a backup's title comes already worded: "Installing" before it said the wrong thing
			const isBackup = String(res.name).startsWith('backup:') || String(res.name).startsWith('restore:')

			let opened = false
			if (!this.noticesData[res.name]) {
				// A step alone opens nothing. A restore that installs the app goes through
				// the same steps with no install around them, so nothing would ever take
				// the card away; and a step that lands after the end of its install would
				// open it again for good.
				if (afterTheImages(res.step)) {
					return
				}

				const data = {
					title: isBackup ? res.title : this.$t('Installing {title}', { title: res.title }),
					icon: res.icon,
					content: {
						text: res?.message,
						value: 0,
					},
					contentType: 'progress',
					operate: false,
				}
				this.addNotice(data, res.name)
				opened = true
			}

			const card = this.noticesData[res.name]
			// The app whose operation this card follows (see settleProgressCards), new card or one left up.
			// An error follows none, also one that lands on the card of an app named "<app>error"; nor does
			// a recreate the dashboard asked for, which no operation holds.
			card.follows = res.success === false || res.recreate
				? undefined
				: isBackup ? String(res.name).replace(/^[^:]*:/, '') : res.name

			// The page can load half way through an install, and the first thing it
			// hears is then a frame of the download: a figure, which went up as the
			// bare number. It is worded below like any other frame.
			if (opened && res.type !== 'pull') {
				return
			}
			if (res.message === '') {
				return
			}

			// Words, not a figure: something is beginning on a card that was left up.
			// It starts over, rather than reading "Installing NaN%".
			const progress = Math.max(0, Number(res.message))
			if (Number.isNaN(progress)) {
				card.content = { text: res.message, value: 0 }
				return
			}

			// Events are published without waiting for one another, so the last frame of
			// the download can land after the step that follows it.
			if (afterTheImages(card.content.step) && !afterTheImages(res.step)) {
				return
			}

			let text = this.installStepText(res)
			if (text === '') {
				if (String(res.name).startsWith('backup:') || String(res.name).startsWith('restore:')) {
					text = this.$t('{percent}% done', { percent: progress })
				} else if (progress === 0) {
					text = this.$t('Starting installation')
				} else if (progress === 100) {
					text = this.$t('Installation completed')
				} else {
					// shown as written rather than through $t at the other end,
					// so it has to arrive translated
					text = this.$t('Installing {progress}%', { progress })
				}
			}

			card.content = {
				text,
				// nobody knows how long creating and starting take: no value is a bar
				// that moves without a figure
				value: afterTheImages(res.step) ? undefined : progress,
				...(res.step ? { step: res.step, detail: afterTheImages(res.step) ? '' : res.image } : {}),
			}
		},

		// The bus keeps nothing for a page that is away: what it said while the socket was down
		// is lost. A dashboard opened through a proxy that an update stops (CasaOS#307: Nginx
		// Proxy Manager, updated with a copy of its data) hears neither the start nor the end
		// of that update, and its card stayed on the last frame it heard until a reload. Once
		// the socket is back, a card whose app nothing runs on any more is over.
		// shortcut: a container's recreate (PATCH /container/{id}) holds no operation. The one AppCard
		// asks for carries its tag and its card is left alone; one another client asks for is closed
		// by a reconnect in the middle of it. List it in /operations, under the visibility of its
		// container, if that matters.
		async settleProgressCards() {
			// only the last reconnect's answer counts: an older one can land after it
			const round = this.settleRound = (this.settleRound || 0) + 1
			// The answer is for the moment the box was asked: a card opened, replaced or moved on
			// while it answered heard its operation since, and stays.
			const asked = Object.entries(this.noticesData).map(([name, card]) => ({ name, card, content: card.content }))
			// no envelope: the body is {operations, os_upgrade_open}
			const ask = async () => (await this.$api.backup.getOperations()).data.operations
			let operations
			try {
				// A proxy that has just come back can answer 502 once: one more try, a little later, unless
				// the page has gone or reconnected since (the request would go out under another session).
				operations = await ask().catch(() => new Promise(resolve => setTimeout(resolve, 3000))
					.then(() => (round === this.settleRound ? ask() : undefined)))
			} catch {
				return // no answer: the cards wait for their events, as before
			}
			if (round !== this.settleRound || !Array.isArray(operations)) {
				return
			}

			const running = new Set(operations.map(operation => operation.app))
			const over = asked
				.filter(({ name, card, content }) => this.noticesData[name] === card && card.content === content
					&& card.follows !== undefined && !running.has(card.follows))
			over.forEach(({ name, card }) => {
				this.removeNotice(name)
				// Its end, and any error, went out while the socket was down: how it ended is not known
				// here. No "new" mark either, which a failed update would not have earned.
				this.$buefy.toast.open({
					message: escape(this.$t('"{title}" ended while the dashboard was disconnected: check that it went through.', { title: card.prelude.title })),
					type: 'is-warning',
					duration: 8000,
				})
			})
			if (over.length > 0) {
				this.$EventBus.$emit(events.RELOAD_APP_LIST)
			}
		},

	},
	sockets: {
		// not `connect`: it also fires for the first connection, which mounted() already covers
		reconnect() {
			alertBadge.load()
			this.settleProgressCards()
		},
		'resource:alert-firing': function (res) {
			this.showResourceAlert('firing', res)
		},
		'resource:alert-resolved': function (res) {
			this.showResourceAlert('resolved', res)
		},
		'app:apply-changes-begin': function (res) {
			const title = this.appTitle(res)
			this.transformAppInstallationProgress({
				finished: false,
				name: res.Properties['app:name'],
				title,
				id: res.Properties['app:name'],
				success: true,
				message: 'Starting pulling image info',
				icon: res.Properties['app:icon'],
			})
		},
		'app:apply-changes-end': function (res) {
			this.$buefy.toast.open({
				message: escape(`The setting of ${res.Properties['app:name']} is complete`),
				duration: 5000,
				type: 'is-success',
			})
			this.transformAppInstallationProgress({
				finished: true,
				// First name. Second app:name.The name from CheckThenUpdate.The app:name from install.
				name: res.Properties['app:name'],
				message: res.Properties.message,
				icon: res.Properties['app:icon'],
			})
		},
		'app:apply-changes-error': function (res) {
			this.$buefy.toast.open({
				message: escape(res.Properties.message),
				duration: 5000,
				type: 'is-danger',
			})
			this.transformAppInstallationProgress({
				// Display error messages
				finished: false,
				// First name. Second app:name.The name from CheckThenUpdate.The app:name from install.
				name: `${res.Properties['app:name']}error`,
				success: false,
				title: `${res.Properties['app:name']}Error Info`,
				message: res.Properties.message,
				icon: res.Properties['app:icon'],
			})
		},
		'app:install-begin': function (res) {
			const title = this.appTitle(res)
			this.transformAppInstallationProgress({
				finished: false,
				name: res.Properties['app:name'],
				title,
				id: res.Properties['app:name'],
				success: true,
				type: 'install-begin',
				message: this.$t('Starting installation'),
				icon: res.Properties['app:icon'],
			})
		},
		'app:install-end': function (res) {
			this.transformAppInstallationProgress({
				finished: true,
				// First name. Second app:name.The name from CheckThenUpdate.The app:name from install.
				name: res.Properties['app:name'],
				id: res.Properties['app:name'],
				icon: res.Properties['app:icon'],
				isNewTag: true,
			})
		},
		'app:install-error': function (res) {
			this.transformAppInstallationProgress({
				// Display error messages
				finished: false,
				// First name. Second app:name.The name from CheckThenUpdate.The app:name from install.
				name: `${res.Properties['app:name']}error`,
				success: false,
				title: `${res.Properties['app:name']} Error Info`,
				message: res.Properties.message,
				icon: res.Properties['app:icon'],
				isNewTag: true,
			})
		},

		// These two read `name` and `cid`, which no event has ever carried: the
		// properties are `app:name`, `app:title` and `app:icon`, as everywhere else.
		// So an update opened a second card with no name under the key `undefined`,
		// and removed that one at the end, while the real card -- opened by
		// app:install-progress under the app's name -- stayed on screen at whatever
		// percentage it had reached, for ever.
		'app:update-begin': function (res) {
			this.transformAppInstallationProgress({
				finished: false,
				name: res.Properties['app:name'],
				// AppCard's recreate tag (RECREATE_TAG), on every event of the recreate it asked for
				recreate: Boolean(res.Properties['recreate:container:id']),
				title: this.appTitle(res),
				id: res.Properties['app:name'],
				icon: res.Properties['app:icon'] || '',
				message: this.$t('Starting update'),
			})
		},
		'app:update-end': function (res) {
			this.transformAppInstallationProgress({
				finished: true,
				name: res.Properties['app:name'],
				id: res.Properties['app:name'],
				icon: res.Properties['app:icon'] || '',
				// `app:updated` is set only when the app really was replaced.
				// `docker:image:updated`, which this read before, says a newer image was
				// pulled -- which is also true of a pull that then failed to start.
				isNewTag: res.Properties['app:updated'] === 'true',
			})
		},
		// Without this an update that failed left its card on screen at the percentage
		// it died on, saying nothing, until the page was reloaded.
		'app:update-error': function (res) {
			this.$buefy.toast.open({
				message: escape(res.Properties.message),
				duration: 5000,
				type: 'is-danger',
			})
			this.transformAppInstallationProgress({
				finished: true,
				name: res.Properties['app:name'],
			})
			this.transformAppInstallationProgress({
				finished: false,
				name: `${res.Properties['app:name']}error`,
				success: false,
				title: `${this.appTitle(res)} Error Info`,
				message: res.Properties.message,
				icon: res.Properties['app:icon'],
			})
		},
		// A backup or a restore, on the card an install uses. Keyed on the kind and
		// the app rather than the app alone, so a backup running while the same app
		// updates does not fight it for one card.
		'backup:begin': function (res) {
			this.transformAppInstallationProgress({
				finished: false,
				name: this.backupCardName(res),
				title: this.backupCardTitle(res),
				id: this.backupCardName(res),
				icon: res.Properties['app:icon'] || '',
				message: this.$t('Starting'),
			})
		},
		'backup:progress': function (res) {
			this.transformAppInstallationProgress({
				finished: false,
				name: this.backupCardName(res),
				title: this.backupCardTitle(res),
				id: this.backupCardName(res),
				icon: res.Properties['app:icon'] || '',
				message: res.Properties['app:progress'],
			})
		},
		'backup:end': function (res) {
			this.transformAppInstallationProgress({ finished: true, name: this.backupCardName(res) })
			this.$buefy.toast.open({
				message: escape(res.Properties['backup:kind'] === 'restore'
					? this.$t('{title} restored from {destination}.', { title: this.backupTitle(res, 'This box'), destination: res.Properties['backup:destination'] })
					: this.$t('{title} backed up to {destination}.', { title: this.backupTitle(res, 'This box'), destination: res.Properties['backup:destination'] })),
				type: 'is-success',
				duration: 5000,
			})
		},
		'backup:error': function (res) {
			this.transformAppInstallationProgress({ finished: true, name: this.backupCardName(res) })
			this.$buefy.toast.open({
				message: escape(res.Properties['backup:kind'] === 'restore'
					? this.$t('Restoring {title} failed: {reason}', { title: this.backupTitle(res), reason: res.Properties.message })
					: this.$t('Backing up {title} failed: {reason}', { title: this.backupTitle(res), reason: res.Properties.message })),
				type: 'is-danger',
				duration: 8000,
			})
		},
		'app:install-progress': function (res) {
			const title = this.appTitle(res)
			this.transformAppInstallationProgress({
				finished: false,
				name: res.Properties['app:name'],
				title,
				id: res.Properties['app:name'],
				success: true,
				type: 'pull',
				recreate: Boolean(res.Properties['recreate:container:id']),
				message: res.Properties['app:progress'],
				icon: res.Properties['app:icon'],
				step: res.Properties['app:install:step'],
				image: res.Properties['docker:image:name'],
				imageIndex: res.Properties['docker:image:index'],
				imageCount: res.Properties['docker:image:count'],
				downloaded: res.Properties['docker:image:downloaded'],
				size: res.Properties['docker:image:size'],
			})
		},
	},
}
</script>

<style lang="scss" scoped>
// full width to show with single notice
._singleWidth {
	width: 100% !important;
}

.swiper {

	&:hover>.swiper-button-next:not(.swiper-button-disabled),
	&:hover>.swiper-button-prev:not(.swiper-button-disabled) {
		opacity: 1;
	}

	&>.swiper-button-disabled {
		opacity: 0;
	}
}

.swiper-button-prev,
.swiper-button-next {
	width: 2rem;
	height: 2rem;
	margin: 0 0.5rem;
	top: calc(50% - 2rem);
	z-index: 1;
	opacity: 0;
}

.swiper-pagination {
	position: relative;

	::v-deep span {
		margin-left: 0.5rem;
		margin-right: 0.5rem;
		width: 2rem;
		height: 0.25rem;
		background: rgba(255, 255, 255, 0.4);
		border-radius: 0.125rem;
		display: inline-block;
		position: relative;

		&:after {
			display: block;
			width: 2rem;
			height: 2rem;
			position: absolute;
			content: '';
			background: rgba(255, 255, 255, 0);
			border-radius: 0.125rem;
			top: -0.875rem;
			left: 0;
		}
	}

	::v-deep .swiper-pagination-bullet-active {
		background: #FFFFFF;
	}
}
</style>
