<template>
	<div class="modal-card">

		<template v-if="!isCreating">

			<header class="modal-card-head">
				<div class="is-flex-grow-1">
					<h3 class="title is-header">{{ title }}</h3>
				</div>
				<DocsButton class="mr-2" page="storage/storage-manager" />
				<b-icon class="close-button" icon="close-outline" pack="casa" @click="$emit('close');" />
			</header>

			<!-- Modal-Card Body Start -->
			<section class="modal-card-body" style="overflow-y:hidden">
				<!-- Storage and Disk List Start -->
				<div v-if="!creatIsShow" class="is-flex-grow-1 is-flex-shrink-1 is-relative">
					<div v-if="activeTab == 0" class="create-container">
						<b-tooltip :active="unDiskData.length == 0"
							:label="$t('Please insert a Drive to Create Storage')" append-to-body
							content-class="create-storage-tip" position="is-bottom" type="is-dark">
							<div>
								<b-button :disabled="unDiskData.length == 0" :type="state_createstorage_operability"
									class="o" rounded size="is-small" @click="showCreate">{{ $t('Create Storage') }}
								</b-button>
							</div>
						</b-tooltip>
						<b-tooltip :active="unDiskData.length < 2"
							:label="$t('Plug at least two blank drives to make a RAID.')" append-to-body
							content-class="create-storage-tip" position="is-bottom" type="is-dark">
							<div class="ml-2">
								<b-button :disabled="unDiskData.length < 2" class="o" rounded size="is-small"
									type="is-link is-light" @click="showCreateRaid">{{ $t('Create RAID') }}
								</b-button>
							</div>
						</b-tooltip>

					</div>
					<b-tabs v-model="activeTab" :animated="false">
						<b-tab-item :label="$t('Storage')" class="scrollbars-light-auto tab-item">
							<!-- the way to a merged storage that survives a drive failing: nobody looks for it under Merged Storage -->
							<div v-if="canCreateSnapRaid" class="settings-card _hint mb-4 is-flex is-align-items-center is-flex-wrap-wrap is-gap-2">
								<span class="_tile"><b-icon icon="shield-outline" /></span>
								<p class="is-flex-grow-1 is-size-7 _has-text-gray">{{ $t('Several drives? SnapRAID merges them into one storage and keeps a drive that can rebuild any one of them if it fails.') }}</p>
								<b-button rounded size="is-small" type="is-link" @click="showCreateSnapRaid">{{ $t('Create SnapRAID') }}</b-button>
							</div>
							<!-- an array with no storage mounted on it (stopped, or never formatted) is still shown -->
							<div v-for="array in unmountedArrays" :key="array.path" class="settings-card mb-4">
								<p class="is-size-7 _has-text-gray mb-2">{{ $t('No storage is mounted on this array.') }}</p>
								<raid-status :array="array" @changed="getDiskList"></raid-status>
							</div>
							<template v-if="storageData.length">
								<storage-item v-for="item in storageData" :key="`${item.path}:${item.mount_point}`" :item="item"
									@getDiskList="getDiskList"></storage-item>
							</template>
							<div v-else-if="!unmountedArrays.length" class="has-text-centered has-text-grey-light mt-6">
								{{ $t('No standalone storage is available.') }}
							</div>
						</b-tab-item>
						<b-tab-item :label="$t('Merged Storage')" class="scrollbars-light-auto tab-item">
							<storage-combination v-if="mergeConbinationsStorageData.length"
								:storage-data="mergeConbinationsStorageData"
								:mount-point="mergeMountPoint"
								:type="state_mainstorage_operability"
								@merge-success="showMergedStorage"
								@reload="getDiskList"></storage-combination>
							<div v-else class="has-text-centered has-text-grey-light mt-6">
								<p>{{ $t('No merged storage has been configured.') }}</p>
								<div class="is-flex is-justify-content-center mt-4">
									<b-button v-if="canCreateSnapRaid" class="mr-2" rounded type="is-link" @click="showCreateSnapRaid">{{ $t('Create SnapRAID') }}
									</b-button>
									<b-button :type="state_mainstorage_operability" rounded
										@click="showStorageSettingsModal">{{ $t('Merge Storages') }}
									</b-button>
									<cToolTip is-block></cToolTip>
								</div>
							</div>
							<snap-raid-panel v-if="mergeConbinationsStorageData.length" ref="snapraid" :candidates="parityCandidates" :pool="mergeMountPoint"></snap-raid-panel>
							<merge-settings-panel v-for="pool in (activeTab === 1 ? mergePools : [])" :key="pool.id" :pool="pool" />
						</b-tab-item>
						<b-tab-item :label="$t('Drive')" class="scrollbars-light-auto tab-item">
							<p class="settings-intro mb-3">{{ $t('The physical drives of this box, their SMART health and temperature, and what they carry.') }}</p>
							<!-- the head of the drives table; each drive-item is a row of the same columns -->
							<div class="settings-card p-0 _drives">
								<div class="_drives-head is-size-7" aria-hidden="true">
									<span></span>
									<span>{{ $t('Drive') }}</span>
									<span class="_carries">{{ $t('Carries') }}</span>
									<span>{{ $t('Health') }}</span>
									<span>{{ $t('Temp') }}</span>
								</div>
								<drive-item v-for="(item, index) in diskData" :key="`disk${index}`" :free="unDiskData.some(drive => drive.path === item.path)" :item="item"
									:storage-mounts="storageData.filter(storage => storage.disk === item.path).map(storage => storage.mount_point).filter(Boolean)"></drive-item>
							</div>
							<spindown-panel></spindown-panel>
						</b-tab-item>
						<!-- last, so that the places of the others do not move; only on a box that has a ZFS pool -->
						<b-tab-item v-if="hasZfs" :label="$t('ZFS')" class="scrollbars-light-auto tab-item">
							<zfs-panel :active="activeTab === 3"></zfs-panel>
						</b-tab-item>
					</b-tabs>

				</div>
				<!-- Storage and Disk List End -->

				<!-- Create Storage Start -->
				<div v-if="creatIsShow" class="is-flex-grow-1 is-relative">
					<VeeForm ref="ob1" as="span">
						<VeeField v-slot="{ errors, meta }" :model-value="createStorageName" name="StorageName" rules="required">
							<b-field :label="$t('Storage Name')" :message="errors"
								:type="{ 'is-danger': errors[0], 'is-success': meta.valid }">
								<b-input ref="inputs" v-model="createStorageName"
									@keyup="createStorageName = createStorageName.replace(/[^\w]/g, '')"
									@paste="createStorageName = createStorageName.replace(/[^\w]/g, '')"></b-input>
							</b-field>
						</VeeField>

						<b-field :label="$t('Choose Drive')">
							<b-select v-model="activeDisk" expanded @update:model-value="onDiskChoose">
								<option v-for="(option, index) in unDiskData" :key="option.path" :value="index">
									{{ option.name }} ({{ option.model }} - {{ renderSize(option.size) }})
								</option>
							</b-select>
						</b-field>

					</VeeForm>

					<div v-if="createStorageType == 'mountable'" class="mt-5">
						<b-radio v-model="keepFiles" :native-value="true">
							{{ $t('Keep the files on the drive') }}
						</b-radio>
						<p class="is-size-7 has-text-grey mt-1 mb-3">{{ $t('Nothing is erased: the drive becomes a storage as it is.') }}</p>
						<b-radio v-model="keepFiles" :native-value="false">
							{{ $t('Erase the drive') }}
						</b-radio>
					</div>

					<article v-if="erases" class="message is-danger mt-5">
						<section class="message-body">
							<div class="media">
								<div class="media-left">
									<span class="icon is-large is-danger"><i
										class="mdi mdi-alert-circle mdi-48px"></i></span>
								</div>
								<div class="media-content">
									<h3 class="is-size-5">{{ $t('Warning') }}</h3>
									<p class="is-size-14px">
										{{ $t("The selected drive will be emptied.") }}<br>
										{{ $t('Please make sure again that there is no important data on the selected drive that needs to be backed up.') }}
									</p>
								</div>
							</div>
						</section>
					</article>

				</div>
				<!-- Create Storage End -->
				<b-loading v-model="isLoading" :can-cancel="false" :is-full-page="false"></b-loading>
			</section>
		</template>
		<section v-if="isCreating" class="modal-card-body ">
			<div class="installing-warpper mt-6 mb-6">
				<div class="is-flex is-align-items-center is-justify-content-center mb-5">
					<lottie-animation :animation-data="creatingAnimation" :auto-play="true" :loop="true"
						class="creating-animation"></lottie-animation>
				</div>
				<h3 class="title is-4 has-text-centered has-text-weight-light">{{ $t('Creation in progress') }}...</h3>
			</div>
		</section>

		<!-- Modal-Card Body End -->
		<!-- Modal-Card Footer Start -->
		<footer v-if="!isCreating && activeTab == 0 && creatIsShow" class="modal-card-foot is-flex-shrink-0 is-flex is-align-items-center">
			<div class="is-flex-grow-1"></div>
			<div>
				<b-button :label="$t('Cancel')" rounded @click="showDefault" />
				<b-button :label="erases ? $t('Erase and create') : $t('Create')" :loading="isValiding"
					:type="erases ? 'is-danger' : 'is-primary'" rounded @click="createStorge(erases)" />
			</div>
		</footer>
		<!-- Modal-Card Footer End -->

	</div>
</template>

<script>
import delay from 'lodash/delay'
import escape from 'lodash/escape'
import max from 'lodash/max'
import orderBy from 'lodash/orderBy'
import LottieAnimation from 'lottie-web-vue'
import { Field as VeeField, Form as VeeForm } from 'vee-validate'
import { defineAsyncComponent, markRaw } from 'vue'
import creatingAnimation from '@/assets/ani/creating.json'
import DocsButton from '@/components/basicComponents/DocsButton.vue'
import cToolTip from '@/components/basicComponents/tooltip/tooltip.vue'
import events from '@/events/events'
import { mixin } from '@/mixins/mixin'
import smoothReflow from '@/mixins/smoothReflow'
import DriveItem from './DriveItem.vue'
import MergeSettingsPanel from './MergeSettingsPanel.vue'
import { raidOfStorage } from './raid'
import RaidCreate from './RaidCreate.vue'
import RaidStatus from './RaidStatus.vue'
import SnapRaidCreate from './SnapRaidCreate.vue'
import SnapRaidPanel from './SnapRaidPanel.vue'
import { POOL, poolDisks, snapraidHeld } from './snapraidPool'
import SpindownPanel from './SpindownPanel.vue'
import StorageCombination from './StorageCombination.vue'
import StorageItem from './StorageItem.vue'
import ZfsPanel from './ZfsPanel.vue'

export default {
	name: 'storage-manager-panel',
	components: {
		DocsButton,
		LottieAnimation,
		VeeField,
		VeeForm,
		DriveItem,
		StorageItem,
		StorageCombination,
		MergeSettingsPanel,
		RaidStatus,
		SnapRaidPanel,
		SpindownPanel,
		ZfsPanel,
		CToolTip: cToolTip,
	},
	mixins: [smoothReflow, mixin],
	data() {
		return {
			// markRaw: lottie writes into the data it is given
			creatingAnimation: markRaw(creatingAnimation),
			isLoading: true,
			creatIsShow: false,
			isCreating: false,
			isValiding: false,
			activeTab: 0,
			activeDisk: '',
			createStorageName: '',
			createStoragePath: '',
			createStorageSeiral: '',
			createStorageType: '',
			keepFiles: true, // the choice for a drive that holds files the box can read
			diskData: [],
			unDiskData: [],
			storageData: [],
			raidArrays: [],
			hasZfs: false,
			mergeConbinationsStorageData: [],
			mergePools: [],
			// the folder the merged storage appears in, read with the merge
			mergeMountPoint: POOL,
			hasMergeState: false,
		}
	},

	computed: {
		erases() {
			return this.createStorageType === 'format' || !this.keepFiles
		},
		unmountedArrays() {
			return this.raidArrays.filter(array => !this.storageData.some(storage => storage.raid === array))
		},
		// a SnapRAID storage is made of at least two drives, and only while nothing is merged yet
		canCreateSnapRaid() {
			return poolDisks(this.storageData, this.unDiskData).length >= 2 && !this.mergeConbinationsStorageData.length
		},
		// the storages of their own that could hold a SnapRAID parity: mounted, not the system's, not a disk of the merge
		parityCandidates() {
			return this.storageData.filter(storage => !storage.isSystem && !storage.isMergeSource && storage.mount_point)
		},
		title() {
			return this.creatIsShow ? this.$t('Create Storage') : this.$t('Storage Manager')
		},
		state_createstorage_operability() {
			if (this.unDiskData.length == 0) {
				return 'is-link is-light'
			}
			return 'is-link'
		},
		state_mainstorage_operability() {
			if (this.unDiskData.length == 0) {
				return 'is-link'
			}
			return ''
		},
	},

	watch: {
		activeTab: {
			handler(val, oldVal) {
				if (val === oldVal) {
					return
				}
				switch (val) {
					case 0:
						this.$messageBus('storagemanager_storage')
						break
					case 2:
						this.$messageBus('storagemanager_drive')
						break
				}
			},
		},
		creatIsShow(val) {
			if (val) {
				this.$nextTick(() => {
					this.$refs.inputs.getElement().select()
				})
			}
		},
	},
	mounted() {
		// Smooth
		this.$smoothReflow({
			el: '.modal-card',
			property: ['height', 'width'],
			transition: 'height .25s ease, width .75s ease-out',
		})

		// Get disk list
		const _this = this
		delay(() => {
			_this.getDiskList()
		}, 150)

		this.$EventBus.$on(events.REFRESH_DISKLIST, () => {
			this.getDiskList()
		})
	},

	beforeUnmount() {
		this.$EventBus.$off(events.REFRESH_DISKLIST)
	},

	methods: {
		async showMergedStorage() {
			await this.getDiskList()
			this.activeTab = 1
		},

		showCreateSnapRaid() {
			this.$buefy.modal.open({
				component: SnapRaidCreate,
				hasModalCard: true,
				trapFocus: true,
				canCancel: ['escape'],
				props: { storages: this.storageData, drives: this.unDiskData },
				events: { changed: () => this.showMergedStorage() },
			})
		},

		showCreateRaid() {
			this.$buefy.modal.open({
				component: RaidCreate,
				hasModalCard: true,
				trapFocus: true,
				events: { changed: () => this.getDiskList() },
			})
		},

		/**
		 * @description: Get disk list
		 * @param {}
		 * @return {void}
		 */
		async getDiskList(showDefault = false) {
			// get disk list
			try {
				const diskRes = await this.$api.disks.getDiskList()
				this.diskData = diskRes.data.data.disks
				this.unDiskData = diskRes.data.data.avail
			} catch (error) {
				console.log(error.response.message)
			}

			// the storages SnapRAID holds: not offered for format or removal (not set up, or not answering: none)
			const held = snapraidHeld(await this.$api.disks.snapraid().then(res => res.data.data?.config, () => undefined))
			// a disk merged or taken out changes what SnapRAID covers: the panel reads it again (CasaOS#329)
			this.$refs.snapraid?.refresh()

			// get storage list
			// TODO: the part is repetition
			//  with APPs Installation Location requirement document
			// 获取merge信息
			let mergeInfo = null
			let mergeStorageList
			try {
				mergeInfo = await this.$api.local_storage.getMergerfsInfo().then((res) => {
					const data = res.data.data
					this.mergePools = (Array.isArray(data) ? data : [data]).filter(pool => pool?.id && pool.mount_point)
					return Array.isArray(data) ? data[0] : data
				})
				mergeStorageList = mergeInfo && Array.isArray(mergeInfo.source_volume_uuids)
					? mergeInfo.source_volume_uuids
					: []
			} catch (e) {
				this.mergePools = []
				mergeStorageList = []
				console.log(e)
			}

			this.mergeMountPoint = mergeInfo?.mount_point || POOL

			// silent on failure: an older LocalStorage has no such route, and the storages show anyway
			const raidByPath = {}
			const raidByMount = {}
			try {
				this.raidArrays = (await this.$api.disks.raid()).data.data || []
				this.raidArrays.forEach((array) => {
					// a Btrfs mirror's path is where it is mounted
					if (array.engine === 'btrfs') {
						raidByMount[array.path] = array
					} else {
						raidByPath[array.path] = array
					}
				})
			} catch {
				this.raidArrays = []
			}

			// the room an LVM volume group has left for a storage; silent when LocalStorage is older (it answers 400) or the box has no LVM
			const lvmByPath = {}
			try {
				((await this.$api.disks.lvm()).data.data?.volumes || []).forEach((volume) => {
					lvmByPath[volume.path] = volume
				})
			} catch {}

			// the ZFS tab only shows on a box that has ZFS with a pool; silent when LocalStorage is older or ZFS is not there. A reading that is not ready keeps what we had
			try {
				const zfs = (await this.$api.disks.zfs()).data.data
				if (!zfs?.busy) {
					this.hasZfs = !!(zfs?.available && zfs.pools?.length)
				}
			} catch {
				this.hasZfs = false
			}
			if (!this.hasZfs && this.activeTab === 3) {
				this.activeTab = 0
			}

			try {
				// get storage list info
				const storageRes = await this.$api.storage.list({ system: 'show' }).then(v => v.data.data)
				const storageArray = []
				storageRes.forEach((item) => {
					item.children.forEach((part) => {
						part.disk = item.path
						part.diskName = item.disk_name
						part.diskModel = item.disk_model
						storageArray.push(part)
					})
				})

				const mergeStorageSet = new Set(mergeStorageList)
				const mergeConbinations = []
				const missingMergeSources = new Set(mergeStorageList)
				storageArray.forEach((part) => {
					if (!mergeStorageSet.has(part.uuid)) {
						return
					}
					missingMergeSources.delete(part.uuid)
					// The system volume is never a mergerfs source. Older configurations
					// may still contain its UUID, so filter it from the UI as well.
					if (part.diskName !== 'System') {
						mergeConbinations.push(part)
					}
				})
				missingMergeSources.forEach((uuid) => {
					mergeConbinations.push({
						uuid: '',
						mount_point: '',
						size: '',
						avail: '',
						type: '',
						path: uuid,
						drive_name: '',
						label: '',
						persisted_in: '',
						disk: '',
						diskName: '',
						diskModel: '',
					})
				})
				// sort
				const storageArraySort = orderBy(storageArray, ['diskName', 'label'], ['desc', 'asc'])
				const mergeConbinationsSort = orderBy(mergeConbinations, ['diskName', 'label'], ['desc', 'asc'])

				const remapStorage = (storage) => {
					const size = Number(storage.size)
					// `used` can be missing or empty (Number('') is 0): fall back to size - avail
					const hasUsed = storage.used !== undefined && storage.used !== null && storage.used !== '' && Number.isFinite(Number(storage.used))
					const avail = Number(storage.avail)
					const used = hasUsed ? Number(storage.used) : (Number.isFinite(avail) ? Math.max(0, size - avail) : Number.NaN)
					const usePercent = size > 0 && Number.isFinite(used)
						? Math.min(100, Math.floor(used * 100 / size))
						: 0
					return {
						uuid: storage.uuid,
						name: storage.label,
						isSystem: storage.diskName == 'System',
						fsType: storage.type,
						size: storage.size,
						availSize: storage.avail,
						usedSize: storage.used,
						usePercent,
						diskName: storage.drive_name,
						path: storage.path,
						mount_point: storage.mount_point,
						diskPath: storage.disk,
						diskModel: storage.diskModel,
						disk: storage.disk,
						persistedIn: storage.persisted_in,
						reservedSettable: !!storage.reserved_settable,
						raid: raidOfStorage(raidByPath, raidByMount, storage),
						lvm: lvmByPath[storage.path],
						isMergeSource: storage.diskName !== 'System' && mergeConbinations.some(item => item.uuid === storage.uuid),
						snapraid: held[storage.mount_point],
					}
				}
				this.storageData = storageArraySort.map(remapStorage)
				this.mergeConbinationsStorageData = mergeConbinationsSort.map(remapStorage)

				const diskNumArray = this.storageData.map((storage) => {
					if (storage.name.includes('Storage')) {
						const diskNum = storage.name.replace('Storage', '')
						return (/^\d+$/.test(diskNum)) ? Number(diskNum) : 0
					} else {
						return 0
					}
				})
				const nextMaxNum = max(diskNumArray) + 1
				if (this.unDiskData.length > 0) {
					this.createStoragePath = this.unDiskData[0].path
					this.createStorageSeiral = this.unDiskData[0].serial
					this.createStorageType = this.getDiskType(this.unDiskData[0])
					this.keepFiles = true
					this.createStorageName = `Storage${nextMaxNum}`
					this.activeDisk = 0
				}
				if (showDefault) {
					this.showDefault()
					this.isCreating = false
					this.createStorageName = ''
				}
			} catch (error) {
				console.log(error)
			}

			if (this.isLoading && this.mergeConbinationsStorageData.length) {
				this.activeTab = 1
			}
			this.isLoading = false
		},

		disksSort(array) {
			array.sort((a, b) => {
				if (a.diskName == 'System') {
					return -1
				} else if (b.diskName == 'System') {
					return 1
				} else if (a.label > b.label) {
					return 1
				} else if (a.label < b.label) {
					return -1
				} else {
					return 0
				}
			})
		},

		/**
		 * @description: Disk choose handle
		 * @param {int} evt index of select
		 * @return {void}
		 */
		onDiskChoose(index) {
			this.createStoragePath = this.unDiskData[index].path
			this.createStorageSeiral = this.unDiskData[index].serial
			this.createStorageType = this.getDiskType(this.unDiskData[index])
			this.keepFiles = true
		},
		showDefault() {
			this.creatIsShow = false
		},
		showCreate() {
			this.$messageBus('storagemanager_createstorage')
			this.creatIsShow = true
			this.keepFiles = true
			const diskNumArray = this.storageData.map((disk) => {
				if (disk.name.includes('Storage')) {
					const diskNum = disk.name.replace('Storage', '')
					return (/^\d+$/.test(diskNum)) ? Number(diskNum) : 0
				} else {
					return 0
				}
			})
			const nextMaxNum = max(diskNumArray) + 1
			this.createStorageName = `Storage${nextMaxNum}`
		},

		// show storage settings modal
		async showStorageSettingsModal() {
			this.$messageBus('storagemanager_mergestorage')
			// TODO: the part is repetition
			//  with APPs Installation Location requirement document
			// 获取merge信息
			let mergeStorageList
			try {
				mergeStorageList = await this.$api.local_storage.getMergerfsInfo().then((res) => {
					const data = res.data.data
					const mergeInfo = Array.isArray(data) ? data[0] : data
					return mergeInfo && Array.isArray(mergeInfo.source_volume_uuids)
						? mergeInfo.source_volume_uuids
						: []
				})
			} catch (e) {
				mergeStorageList = []
				console.log(e)
			}

			this.$buefy.modal.open({
				component: defineAsyncComponent(() => import('@/components/Storage/MergeStorages.vue')),
				hasModalCard: true,
				trapFocus: true,
				ariaModal: true,
				canCancel: ['escape'],
				onCancel: () => {
					this.$EventBus.$emit(events.REFRESH_DISKLIST)
				},
				events: {
					'merge-success': () => {
						this.showMergedStorage()
					},
					'close': () => {
						this.$EventBus.$emit(events.REFRESH_DISKLIST)
					},
				},
				props: {
					mergeStorageList,
				},
			})
		},

		/**
		 * @description: Validate form async
		 * @param {object} ref ref of component
		 * @return {boolean}
		 */
		async checkStep(ref) {
			// vee-validate 3 resolves to a Boolean, v4 to { valid, ... } — and an
			// object is always truthy, so read `.valid` whenever it is there.
			const result = await ref.validate()
			return result?.valid ?? result
		},
		/**
		 * @description: Create a new storage
		 * @param {}
		 * @return {void}
		 */
		createStorge(needFormat) {
			this.isValiding = true
			this.checkStep(this.$refs.ob1).then((val) => {
				this.isValiding = false
				if (val && needFormat) {
					this.confirmErase()
				} else if (val) {
					this.submitCreate(false)
				}
			}).catch((err) => {
				this.isValiding = false
				this.$buefy.toast.open({
					duration: 3000,
					message: escape(err.response.data.message),
					type: 'is-danger',
				})
				console.error(err)
			})
		},
		confirmErase() {
			// what the person is asked about is what is done, even if the list changes meanwhile
			const drive = this.unDiskData[this.activeDisk]
			const name = this.createStorageName
			this.$buefy.dialog.confirm({
				title: this.$t('Erase the drive'),
				message: escape(this.$t('Everything on {disk} is erased.', { disk: `${drive.name} (${drive.model} - ${this.renderSize(drive.size)})` })),
				confirmText: this.$t('Erase and create'),
				cancelText: this.$t('Cancel'),
				type: 'is-danger',
				trapFocus: true,
				onConfirm: () => this.submitCreate(true, drive.path, name),
			})
		},
		submitCreate(format, path = this.createStoragePath, name = this.createStorageName) {
			this.isCreating = true
			const data = {
				path,
				name,
				format,
			}
			this.$api.storage.create(data).then((res) => {
				if (res.status === 200) {
					switch (res.data.success) {
						case 200:
							this.$buefy.toast.open({
								duration: 3000,
								message: this.$t('All Storage successed to be created.'),
								type: 'is-success',
							})
							break
						case 500:
							this.$buefy.toast.open({
								duration: 3000,
								message: this.$t('Some Storage failed to be created.'),
								type: 'is-danger',
							})
							break
					}
					this.getDiskList(true)
				} else {
					this.$buefy.toast.open({
						duration: 3000,
						message: this.$t('All Storage failed to be created.'),
						type: 'is-danger',
					})
				}
			}).catch((err) => {
				this.$buefy.toast.open({
					duration: 3000,
					message: escape(err.response.data.message),
					type: 'is-danger',
				})
				console.error(err)
			}).finally(() => {
				this.isCreating = false
			})
		},

		getDiskType(item) {
			return item.need_format ? 'format' : 'mountable'
		},
	},
}
</script>

<style lang="scss">
// Not scoped: `storage-modal` is the class Home.vue gives the modal, and Buefy's
// default card is ~640px. The ZFS datasets are a table of six columns, and a
// storage with its drives and its RAID is a row of its own: both want the width
// the backups window already has.
@media screen and (min-width: 769px) {
  .storage-modal {
    .animation-content {
      max-width: 94% !important;
    }

    .modal-card {
      width: min(94vw, 60rem) !important;
    }
  }
}
</style>

<style lang="scss" scoped>
.modal-card .b-tabs {
	display: flex;
	flex-direction: column;
	overflow: hidden;
	max-height: 100%;

	::v-deep .tab-content {
		overflow-y: overlay;
		max-height: 100%;
	}
}

.create-container {
	height: 2.25rem;
	position: absolute;
	right: 0;
	display: flex;
	align-items: center;

	// on a phone the tabs take the whole row: the buttons go above them instead of over them
	@media (max-width: 768px) {
		position: static;
		justify-content: flex-end;
		margin-bottom: 0.5rem;
	}
}

.storage-modal {
	.modal-card-body {
		.tab-item {
			max-height: calc(100vh - 15rem);
			overflow-y: overlay;
		}
	}

	.close-container {
		position: absolute;
		right: 1.25rem;
		top: 1rem;
	}

	.tab-content {
		padding: 0;
	}

	.status {
		min-width: 7.75rem;
	}
}
</style>

<style lang="scss">
// Same bubble the popper drew: #505459 is a shade lighter than Buefy's `is-dark`,
// and the shadow is dropped globally by common/_others.scss.
.b-tooltip.is-dark .tooltip-content.create-storage-tip {
	background: #505459;
	box-shadow: 0px 1px 2px 1px rgba(0, 1, 0, 0.2);
	border-radius: 6px;

	&::before {
		border-bottom-color: #505459 !important;
	}
}
</style>

<style lang="scss" scoped>
// the cards of the Storage tab that are not a component of their own
._hint ._tile {
	display: flex;
	flex-shrink: 0;
	align-items: center;
	justify-content: center;
	width: 2.5rem;
	height: 2.5rem;
	border-radius: 0.75rem;
	background: var(--casa-hover-tint);
	color: var(--casa-text-hint);
}

._drives-head {
	display: grid;
	grid-template-columns: 2.5rem minmax(0, 1.6fr) minmax(0, 1.2fr) 8rem 7rem;
	gap: 0.875rem;
	padding: 0.625rem 1rem 0.25rem;
	color: var(--casa-text-hint);
	font-weight: 600;

	@media (max-width: 768px) {
		grid-template-columns: 2.5rem minmax(0, 1fr) auto;

		._carries,
		> :nth-child(4) {
			display: none;
		}
	}
}
</style>
