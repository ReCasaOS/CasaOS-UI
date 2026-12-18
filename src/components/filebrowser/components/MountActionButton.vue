<!--
 * @Author: Jerryk jerry@icewhale.org
 * @Date: 2022-08-03 14:10:43
 * @LastEditors: Jerryk jerry@icewhale.org
 * @LastEditTime: 2023-03-17 16:47:56
 * @FilePath: /CasaOS-UI/src/components/filebrowser/components/MountActionButton.vue
 * @Description:
 *
 * Copyright (c) 2022 by IceWhale, All Rights Reserved.
-->
<template>
	<div class="action-btn">
		<b-dropdown id="location-drop" animation="fade1" append-to-body aria-role="list"
			class="file-dropdown"
			close-on-click position="is-bottom-left" @active-change="getDrivesWithoutSharedView">
			<template #trigger>
				<p class=" is-clickable" role="button">
					<b-icon custom-size="mdi-18px" icon="plus"></b-icon>
				</p>
			</template>
			<b-dropdown-item aria-role="menuitem" @click="showDiskManagement">
				<div class="is-flex is-align-items-center">
					<div class="img-container mr-1"></div>
					{{ $t('New Local Storage') }}
				</div>

			</b-dropdown-item>
			<hr v-if="platforms.length > 0" class="dropdown-divider">
			<b-dropdown-item v-for="(driver, index) in platforms" :key="`${index}platform`" aria-role="menuitem"
				@click="auth(driver)">
				<div class="is-flex is-align-items-center">
					<div class="img-container mr-1">
						<b-image :src="driver.icon" class="is-16x16"></b-image>
					</div>
					{{ $t(`Connect ${driver.name}`) }}
				</div>
			</b-dropdown-item>
			<!-- a Google Drive's "Shared with me", read only (CasaOS#372) -->
			<b-dropdown-item v-for="drive in drivesWithoutShared" :key="`${drive.mount_point}shared`" aria-role="menuitem"
				@click="showShared(drive)">
				<div class="is-flex is-align-items-center">
					<div class="img-container mr-1">
						<b-image :src="drive.icon" class="is-16x16"></b-image>
					</div>
					{{ $t('Show Shared with me of {account}', { account: drive.name }) }}
				</div>
			</b-dropdown-item>
			<hr v-if="platforms.length > 0" class="dropdown-divider">
			<b-dropdown-item aria-role="menuitem" @click="showNewNetworkStorage">
				<div class="is-flex is-align-items-center">
					<div class="img-container mr-1"></div>
					{{ $t('Connect Network Storage') }}
				</div>

			</b-dropdown-item>
		</b-dropdown>
	</div>
</template>

<script>
import ConnectCloudDrive from '@/components/filebrowser/modals/ConnectCloudDrive.vue'
import NewNetworkStorage from '@/components/filebrowser/modals/NewNetworkStorage.vue'
import { drivesWithoutSharedView } from '@/components/filebrowser/sidebar/sharedView.js'
import StorageManagerPanel from '@/components/Storage/StorageManagerPanel.vue'
import events from '@/events/events'

export default {
	data() {
		return {
			platforms: [],
			drivesWithoutShared: [],
		}
	},

	created() {
		this.getPlatformList()
	},

	methods: {
		// get platforms list
		async getPlatformList() {
			try {
				const res = await this.$api.driver.getDriverList()
				this.platforms = res.data.data
			} catch (error) {
				console.error(error)
			}
		},

		// the box signs in with rclone authorize, as for the backup destinations: the old sign-in needed apps of the original CasaOS (CasaOS#176)
		auth(driver) {
			const backends = { 'Dropbox': 'dropbox', 'Google Drive': 'drive', 'OneDrive': 'onedrive' }
			if (backends[driver.name]) {
				this.$buefy.modal.open({
					component: ConnectCloudDrive,
					props: { backend: backends[driver.name], name: driver.name, icon: driver.icon },
					hasModalCard: true,
					trapFocus: true,
					canCancel: [],
					scroll: 'keep',
					animation: 'zoom-in',
				})
				if (driver.name === 'Dropbox') {
					this.$messageBus('files_addlocation_dropbox')
				} else if (driver.name === 'Google Drive') {
					this.$messageBus('files_addlocation_googledrive')
				} else if (driver.name === 'OneDrive') {
					this.$messageBus('files_addlocation_onedrive')
				}
			} else {
				console.log('open config modal')
			}
		},

		async getDrivesWithoutSharedView(open) {
			if (!open) {
				return
			}
			try {
				const res = await this.$api.cloud.list()
				this.drivesWithoutShared = drivesWithoutSharedView(res.data.data)
			} catch {
				this.drivesWithoutShared = []
			}
		},

		async showShared(drive) {
			try {
				await this.$api.cloud.shared({ mount_point: drive.mount_point, shown: true })
				this.$EventBus.$emit(events.RELOAD_MOUNT_LIST)
			} catch {
				this.$buefy.toast.open({ message: this.$t('"Shared with me" could not be shown'), type: 'is-danger' })
			}
		},

		// Show Disk Management Panel
		showDiskManagement() {
			this.$buefy.modal.open({
				component: StorageManagerPanel,
				hasModalCard: true,
				customClass: 'storage-modal',
				trapFocus: true,
				canCancel: [],
				scroll: 'keep',
				animation: 'zoom-in',
			})
		},

		// Show New Network Storage Panel
		showNewNetworkStorage() {
			this.$buefy.modal.open({
				component: NewNetworkStorage,
				hasModalCard: true,
				customClass: 'network-storage-modal',
				trapFocus: true,
				canCancel: [],
				scroll: 'keep',
				animation: 'zoom-in',
			})
		},
	},
}
</script>

<style lang="scss">
.img-container {
	width: 16px;
	height: 16px;
}
</style>
