<template>
	<div :class="{ '_max-width-320': currentStep === 1 || currentStep === 3 || currentStep === 4 }" class="modal-card merge-storages">
		<header class="modal-card-head has-tile">
			<!-- one tile per step: the merge, a warning, the typed confirmation, the apps to restart -->
			<span :class="stepTile.tone" class="_tile" aria-hidden="true"><b-icon :icon="stepTile.icon" /></span>
			<div class="_text">
				<h3 class="title is-header">{{ $t(title) }}</h3>
				<p v-if="currentStep === 0" class="is-size-7 _has-text-gray">
					{{ isPool ? $t('Selected external storage will be merged into CasaOS HD.') : $t('Selected storage will be merged in {folder}.', { folder: mountPoint }) }}
					<template v-if="isPool">{{ $t('System AppData remains available at /DATA/AppData.') }}</template>
				</p>
			</div>
			<span v-if="currentStep === 0" class="_chip is-ok">{{ $t('Beta') }}</span>
			<button class="delete" type="button" @click="cancel"></button>
		</header>

		<section class="modal-card-body">
			<template v-if="currentStep === 0">
				<section v-if="systemStorage" class="settings-card has-anatomy">
					<div class="_head">
						<span class="_tile is-plain" aria-hidden="true"><b-icon icon="storage-other" pack="casa" /></span>
						<div class="_text">
							<p class="_name is-uppercase">{{ $t('System Storage') }}</p>
							<p class="_hint">{{ $t('Excluded from merged storage') }} · <span class="_mono">{{ systemStorage.displayPath }}</span></p>
						</div>
						<span class="_hint">{{ renderSize(systemStorage.usedSize) }}/{{ renderSize(systemStorage.size) }}</span>
						<b-checkbox v-model="systemStorageSelected" class="mr-0" disabled></b-checkbox>
					</div>
				</section>

				<section v-if="storageData.length || storageMissData.length" class="settings-card has-anatomy">
					<div class="_head pb-0">
						<p class="_text _name">{{ $t('Storages') }}</p>
					</div>
					<div class="_body _list pt-1">
						<div v-for="(item, index) in storageData" :key="item.path + index" class="_row">
							<span class="_tile is-plain _small" aria-hidden="true"><b-icon icon="storage-other" pack="casa" size="is-small" /></span>
							<span class="_grow _name">{{ item.name || item.path || $t('undefined') }}</span>
							<span class="_hint">{{ renderSize(item.usedSize) }}/{{ renderSize(item.size) }}</span>
							<b-checkbox v-model="checkBoxGroup" :disabled="item.persistedIn !== 'casaos' || item.isSystem"
								:native-value="item.uuid" class="mr-0"></b-checkbox>
						</div>
						<!-- a storage of the merge that is unplugged: it stays ticked, and says so -->
						<div v-for="(item, index) in storageMissData" :key="item.path + index" class="_row">
							<span class="_tile is-bad _small" aria-hidden="true"><b-icon icon="alert-circle-outline" size="is-small" /></span>
							<span class="_grow _name _mono">{{ item.name || item.path || $t('undefined') }}</span>
							<span class="_chip is-bad">{{ $t('Missing') }}</span>
							<b-checkbox v-model="checkBoxMissGroup" :native-value="item.path" class="mr-0"></b-checkbox>
						</div>
					</div>
				</section>

				<b-message v-if="externalStorageCount < 1" size="is-small" type="is-warning">
					{{ $t('At least one extra hard drive is needed for this feature.') }}
				</b-message>
				<b-message v-if="storageMissData.length > 0" size="is-small" type="is-warning">
					{{ $t('Missing storage will be excluded while disconnected and rejoined when available.') }}
				</b-message>
				<b-message v-if="isRemovingMerge" size="is-small" type="is-warning">
					{{ isPool ? $t('Removing merged storage hides external files from /DATA but does not delete them. System AppData will be restored.') : $t('Removing the merged storage empties {folder}. The files stay on their drives.', { folder: mountPoint }) }}
				</b-message>
				<b-message v-if="checkBoxGroup.length > 0" size="is-small" type="is-warning">
					{{ $t('If the chosen storage is not empty, format better first.') }}
				</b-message>
				<b-message v-if="isSplit" size="is-small" type="is-danger">
					{{ $t('Please back up your data in storage, otherwise the data may be lost.') }}
				</b-message>
				<b-message v-if="isPool" size="is-small" type="is-danger">
					{{ $t('Existing data outside AppData may be hidden while merged storage is active. Back up important files before continuing.') }}
				</b-message>
			</template>

			<template v-else>
				<p v-if="currentStep === 1">
					{{ isRemovingMerge ? $t('The merged view will be removed. External disk data will not be deleted.')
						: $t('Existing data outside AppData may be hidden while merged storage is active. AppData remains on system storage.') }}
				</p>
				<section v-if="currentStep === 2" class="settings-card has-anatomy">
					<div class="_body pt-3">
						<p>{{ $t('Enter "I AM SURE" to proceed with the operation.') }}</p>
						<b-input ref="inputPassword" v-model="password" password-reveal
							@keyup.enter="verifyOperate(password)"></b-input>
					</div>
				</section>
				<p v-if="currentStep === 3">
					{{ `${$t('APPs is running')} , ${$t('restart APPs to continue.')}` }}
				</p>
				<p v-if="currentStep === 4">
					{{ runName + $t(' is running, restart ') + runName + $t(' to continue.') }}
				</p>
			</template>
		</section>

		<footer class="modal-card-foot is-flex is-align-items-center is-justify-content-flex-end">
			<b-button v-if="currentStep === 0 && mergeStorageList.length > 0" :label="$t('Remove Merged Storage')" :loading="isConnecting"
				rounded type="is-danger" @click="removeMergedStorage" />
			<b-button v-show="currentStep > 2 || currentStep === 1" :label="$t('Cancel')" rounded @click="currentStep = 0" />
			<b-button v-show="currentStep === 0" :label="$t(affirm)" :loading="isConnecting" rounded
				type="is-primary" @click="test" />
			<b-button v-show="currentStep === 1" :label="$t(affirm)" :loading="isConnecting" rounded
				type="is-danger" @click="currentStep = 2" />
			<b-button v-show="currentStep === 2" :label="$t(affirm)" :loading="isConnecting" rounded
				type="is-primary" @click="verifyOperate(password)" />
			<b-button v-show="currentStep === 3" :label="$t(affirm)" :loading="isConnecting" rounded
				type="is-primary" @click="restart" />
			<b-button v-show="currentStep === 4" :label="$t(affirm)" :loading="isConnecting" rounded
				type="is-primary" @click="restart" />
		</footer>
	</div>
</template>

<script>
import escape from 'lodash/escape'
import filter from 'lodash/filter'
import events from '@/events/events'
import { ice_i18n } from '@/mixins/base/common-i18n'
import { mixin } from '@/mixins/mixin'

// What the box says is used. Size minus free counts the space ext4 keeps for root as used:
// 13.68 GB shown for 1.83 GB on a 234 GB system drive (ReCasaOS/CasaOS#155).
export function usedOf(storage) {
	const used = Number(storage.used)
	return storage.used !== '' && storage.used != null && Number.isFinite(used) ? used : storage.size - storage.avail
}

export default {
	name: 'MergeStorages',
	mixins: [mixin],
	props: {
		mergeStorageList: {
			type: Array,
			required: true,
			default: () => [],
		},
		// where the merged storage appears: /DATA is the apps' own folder, any other is left to itself
		mountPoint: {
			type: String,
			default: '/DATA',
		},
	},
	mounted() {
		this.checkBoxGroup.push(...this.mergeStorageList)
		this.getDiskList()
	},
	watch: {
		// 0 default :mainstorage settings
		// 1 test whether the storage is empty :: 1 is empty
		// 2 Data Protected :: input password  :: 2 is not empty
		// 3 APPs Restart
		// 4 APP Restart
		currentStep(val) {
			switch (val) {
				case 0:
					this.title = 'Merge Storages'
					this.affirm = 'Submit'
					break
				case 2:
					this.title = 'Data Protected'
					this.affirm = 'Submit'
					this.$nextTick(() => {
						this.$refs.inputPassword.focus()
					})
					break
				case 3:
					this.title = 'APPs Restart'
					this.affirm = 'Restart'
					break
				case 4:
					this.title = 'APP Restart'
					this.affirm = 'Restart'
					break
				default:
					break
			}
		},
	},
	computed: {
		isPool() {
			return this.mountPoint === '/DATA'
		},
		extended() {
			return this.checkBoxGroup.join(':')
		},
		externalStorageCount() {
			return this.storageData.filter(item => !item.isSystem && item.persistedIn === 'casaos').length
		},
		isRemovingMerge() {
			const hasExternalSelection = this.checkBoxGroup.some((uuid) => {
				const storage = this.storageData.find(item => item.uuid === uuid)
				return storage ? !storage.isSystem : this.checkBoxMissGroup.includes(uuid)
			}) || this.checkBoxMissGroup.length > 0
			return this.mergeStorageList.length > 0 && !hasExternalSelection
		},
		// the tile of the head, by step: the merge, a warning, the typed confirmation, the apps to restart
		stepTile() {
			return [
				{ icon: 'call-merge', tone: '' },
				{ icon: 'alert-outline', tone: 'is-bad' },
				{ icon: 'lock-outline', tone: 'is-warn' },
				{ icon: 'restart', tone: 'is-warn' },
				{ icon: 'restart', tone: 'is-warn' },
			][this.currentStep]
		},
		isSplit() {
			return !this.mergeStorageList.every(item => this.checkBoxGroup.includes(item) || this.checkBoxMissGroup.includes(item))
		},
	},
	data() {
		return {
			systemStorage: null,
			systemStorageSelected: false,
			storageData: [],
			storageMissData: [],
			diskData: {},
			unDiskData: {},
			checkBoxGroup: [],
			checkBoxMissGroup: [],
			isConnecting: false,
			currentStep: 0,
			title: 'Merge Storages',
			affirm: 'Submit',
			password: '',
			runName: '',
			notEmpty: false,
		}
	},
	methods: {
		/**
		 * @description: Get disk list
		 * src/components/Storage/StorageManagerPanel.vue:234
		 */
		async getDiskList() {
			// get storage list
			// TODO: the part is repetition
			//  with APPs Installation Location requirement document
			// const storageRes = await this.$api.storage.list({system: "show"})
			let sourceBasePath = '/var/lib/casaos/files'
			try {
				const mergeInfo = await this.$api.local_storage.getMergerfsInfo().then((res) => {
					const data = res.data.data
					return Array.isArray(data) ? data[0] : data
				})
				if (mergeInfo && mergeInfo.source_base_path) {
					sourceBasePath = mergeInfo.source_base_path
				}
			} catch (e) {
				console.log(e)
			}

			const storageRes = await this.$api.storage.list({ system: 'show' })
			const allStorage = []
			const storageMissArray = []
			let testMergeMiss = [...this.mergeStorageList]
			storageRes.data.data.forEach((item) => {
				item.children.forEach((part) => {
					part.disk = item.path
					part.diskName = item.disk_name
					allStorage.push(part)
					testMergeMiss = testMergeMiss.filter(v => v !== part.uuid)
				})
			})

			const systemStorage = allStorage
				.filter((storage) => {
					const mountPoint = storage.mount_point
					return storage.diskName === 'System' || (mountPoint && (mountPoint === '/'
						|| sourceBasePath === mountPoint
						|| sourceBasePath.startsWith(`${mountPoint.replace(/\/$/, '')}/`)))
				})
				.sort((a, b) => {
					if (a.diskName === 'System' && b.diskName !== 'System')
						return -1
					if (a.diskName !== 'System' && b.diskName === 'System')
						return 1
					return (b.mount_point || '').length - (a.mount_point || '').length
				})[0]
			const storageArray = allStorage.filter(storage => storage.diskName !== 'System' && storage !== systemStorage)
			this.systemStorage = systemStorage
				? {
						uuid: systemStorage.uuid,
						size: systemStorage.size,
						availSize: systemStorage.avail,
						usedSize: usedOf(systemStorage),
						displayPath: '/var/lib/casaos/files',
					}
				: null
			this.checkBoxMissGroup = []
			this.checkBoxMissGroup.push(...testMergeMiss)
			testMergeMiss.forEach((item) => {
				storageMissArray.push({
					uuid: '',
					mount_point: '',
					size: '',
					avail: '',
					type: '',
					path: item,
					drive_name: '',
					label: '',
					persisted_in: '',
					disk: '',
					diskName: '',
				})
			})

			this.storageData = storageArray.map((storage) => {
				return {
					uuid: storage.uuid,
					name: storage.label,
					isSystem: storage.diskName === 'System',
					fsType: storage.type,
					size: storage.size,
					availSize: storage.avail,
					usedSize: usedOf(storage),
					usePercent: 100 - Math.floor(storage.avail * 100 / storage.size),
					diskName: storage.drive_name,
					path: storage.path,
					mount_point: storage.mount_point,
					disk: storage.disk,
					persistedIn: storage.persisted_in,
				}
			})

			this.storageMissData = storageMissArray.map((storage) => {
				return {
					uuid: storage.uuid,
					name: storage.label,
					isSystem: storage.diskName === 'System',
					fsType: storage.type,
					size: storage.size,
					availSize: storage.avail,
					usedSize: usedOf(storage),
					usePercent: 100 - Math.floor(storage.avail * 100 / storage.size),
					diskName: storage.drive_name,
					path: storage.path,
					mount_point: storage.mount_point,
					disk: storage.disk,
					persistedIn: storage.persisted_in,
				}
			})
		},

		/**
		 * @description: update merge info
		 * sync function
		 */
		async updateMerge(dockerInfo) {
			const sourceVolumeUuids = [...new Set([
				...this.checkBoxGroup,
				...this.checkBoxMissGroup,
			])].filter(uuid => uuid && (!this.systemStorage || uuid !== this.systemStorage.uuid))

			try {
				await this.$api.local_storage.updateMergerfsInfo({
					fstype: 'fuse.mergerfs',
					mount_point: this.mountPoint,
					source_base_path: '',
					source_volume_uuids: sourceVolumeUuids,
				})

				await Promise.all(dockerInfo.map(async (item) => {
					if (item.app_type === 'v2app') {
						await this.$openAPI.appCompose.setComposeAppStatus(item.name, 'start')
					} else {
						await this.$api.container.updateState(item.name, 'start')
					}
				}))

				this.$buefy.toast.open({
					message: this.$t('Merge Storages Success'),
					type: 'is-success',
					position: 'is-top',
					duration: 5000,
					queue: true,
					indefinite: false,
				})
				this.$EventBus.$emit(events.RELOAD_APP_LIST)
				this.$EventBus.$emit(events.RELOAD_MOUNT_LIST)
				this.$emit('merge-success')
				this.$emit('close')
			} catch (e) {
				this.$buefy.toast.open({
					message: escape(e.response?.data?.data || e.response?.data?.message || e.message),
					type: 'is-danger',
					position: 'is-top',
					duration: 5000,
				})
				console.error(e)
			} finally {
				this.isConnecting = false
			}
		},

		cancel() {
			this.$emit('close')
		},
		removeMergedStorage() {
			this.checkBoxGroup = []
			this.checkBoxMissGroup = []
			this.test()
		},
		async test() {
			if (!this.isRemovingMerge && this.mergeStorageList.length === 0
				&& this.checkBoxGroup.length === 0 && this.checkBoxMissGroup.length === 0) {
				this.$buefy.toast.open({
					message: this.$t('Select at least one external storage source.'),
					type: 'is-danger',
					position: 'is-top',
					duration: 5000,
				})
				return
			}
			this.isConnecting = true
			// submit
			this.$messageBus('storagemanager_mergestorage')
			const folderSize = this.isPool ? this.$api.folder.getFolderSize('/DATA') : Promise.resolve({ data: { data: false } })
			this.notEmpty = await folderSize.then((res) => {
				return res.data.data
			}).catch((e) => {
				this.$buefy.toast.open({
					message: escape(e.response?.data?.data || e.response?.data?.message || e.message),
					type: 'is-danger',
					position: 'is-top',
					duration: 5000,
				})
				console.error(e)
				// the size could not be read: ask, as for a folder that holds files
				return true
			}).finally(() => {
				// finally, not then: a then here answered undefined, and the question below was never asked
				this.isConnecting = false
			})
			// business :: If storage is empty, no reminder
			if (this.notEmpty) {
				this.title = this.isRemovingMerge ? 'Remove Merged Storage' : 'Reset Warning'
				this.affirm = this.isRemovingMerge ? 'Remove' : 'Reset'
				this.currentStep = 1
			} else {
				this.submit()
			}
		},
		//
		async submit(e, nextStep = false) {
			// operation : split the mergerfs
			const notSplit = this.mergeStorageList.every(item => this.checkBoxGroup.includes(item) || this.checkBoxMissGroup.includes(item))
			if (this.isRemovingMerge || notSplit || nextStep) {
				if (!this.isPool) {
					this.restart()
					return
				}
				// get docker info
				let dockerInfo = await this.$openAPI.appGrid.getAppGrid().then(res => res.data.data || [])
				dockerInfo = filter(dockerInfo, { status: 'running' })
				if (this.notEmpty) {
					this.restart()
					return
				} else if (dockerInfo.length === 1) {
					this.currentStep = 4
					this.runName = ice_i18n(dockerInfo[0].title)
					return
				} else if (dockerInfo.length > 1) {
					this.currentStep = 3
					this.runName = dockerInfo.map(item => ice_i18n(item.title)).join(',')
					return
				} else {
					this.restart()
					return
				}
			}
			this.currentStep = 2
		},

		async restart() {
			this.isConnecting = true
			try {
				if (!this.isPool) {
					await this.updateMerge([])
					return
				}
				// 将所有应用重启。
				// 1、 获取应用信息，主要是运行中的应用. 2、关闭应用 3、合并磁盘 4、启动应用
				let dockerInfo = await this.$openAPI.appGrid.getAppGrid().then(res => res.data.data || [])
				dockerInfo = filter(dockerInfo, { status: 'running' })
				const container = this.$api.container
				const compose = this.$openAPI.appCompose
				await Promise.all(dockerInfo.map(async (item) => {
					if (item.app_type === 'v2app') {
						await compose.setComposeAppStatus(item.name, 'stop')
					} else {
						await container.updateState(item.name, 'stop')
					}
				}))

				const initStatus = await this.$api.local_storage.getInitMergerfsStatus()
				if (initStatus.data.data !== 'initialized') {
					if (this.isRemovingMerge) {
						this.$buefy.toast.open({
							message: this.$t('No merged storage is currently configured.'),
							type: 'is-danger',
							position: 'is-top',
							duration: 5000,
						})
						return
					}
					await this.$api.local_storage.initMergerfs({ mount_point: '/DATA' })
				}
				await this.updateMerge(dockerInfo)
			} catch (e) {
				this.isConnecting = false
				this.$buefy.toast.open({
					message: escape(e.response?.data?.data || e.response?.data?.message || e.message),
					position: 'is-top',
					type: 'is-danger',
					duration: 5000,
				})
				console.error(e)
			}
		},

		verifyOperate(content) {
			if (content === 'I AM SURE') {
				this.submit(null, true)
				return
			}
			this.$buefy.toast.open({
				duration: 5000,
				message: this.$t('Incorrect input.'),
				type: 'is-danger',
			})
		},

	},
}
</script>

<style lang="scss" scoped>
// a warning, or apps to restart: one sentence in a narrow window
._max-width-320 {
	max-width: 20rem;
}

.merge-storages {
	// one storage per line, the card's rule between them
	._list {
		gap: 0;
		padding-bottom: 0.25rem;
	}

	// the tile of a line is smaller than a card's
	._list ._tile._small {
		width: 2rem;
		height: 2rem;
		border-radius: 0.625rem;
	}

	.message {
		margin-bottom: 0.75rem;
	}
}
</style>

<style lang="scss">
.pri-mtr-3px .control-label {
	display: none;
}
</style>
