<template>
	<div class="storage settings-card p-0 mb-4">
		<div class="_head">
			<span :class="{ 'is-warn': item.usePercent >= 80 }" class="_tile"><b-icon :icon="item.isSystem ? 'home-outline' : 'harddisk'" /></span>
			<div class="_text">
				<p class="is-flex is-align-items-center is-flex-wrap-wrap is-gap-1">
					<span class="_name">{{ item.name }}</span>
					<b-tag v-if="item.isSystem" rounded>OS</b-tag>
					<b-tag v-if="item.isMergeSource && !item.isSystem" rounded>{{ $t('Merged') }}</b-tag>
					<b-tag v-if="item.snapraid && !(item.snapraid === 'data' && item.isMergeSource)" rounded>{{ item.snapraid === 'parity' ? $t('SnapRAID parity') : $t('SnapRAID') }}</b-tag>
					<b-tag v-if="item.usePercent >= 80" :type="getProgressType(item.usePercent)" rounded>{{ $t('{percent} % full', { percent: Math.round(item.usePercent) }) }}</b-tag>
				</p>
				<p class="is-size-7 _has-text-gray">
					{{ item.raid ? raidLevel(item.raid.level) : $t('Single Drive Storage') }} · <span class="is-uppercase">{{ item.fsType }}</span>
					<b-tooltip :label="$t('CasaOS reserves 1% of file space when creating storage in EXT4 format.')" append-to-body>
						<b-icon class="_hint" icon="question-outline" pack="casa" size="is-small" />
					</b-tooltip>
					<template v-if="item.diskModel || item.diskPath">
						· {{ item.diskModel || item.diskPath }}<template v-if="item.diskModel && item.diskPath"> ({{ item.diskPath }})</template>
					</template>
					<template v-if="item.mount_point"> · {{ item.mount_point }}</template>
				</p>
			</div>

			<div v-if="!item.isSystem && !item.isMergeSource && !item.snapraid" class="is-flex is-flex-wrap-wrap is-gap-1">
				<!-- one disk of a Btrfs mirror is never formatted alone: the mirror is deleted whole -->
				<b-button v-if="item.raid?.engine !== 'btrfs'" :disabled="isRemoving || isRenaming || isExtending || isReserving" :loading="isFormating" :type="isFormating ? 'is-primary' : ''"
					rounded size="is-small" @click="formatStorage(item.path, item.mount_point)">
					{{ $t('Format') }}
				</b-button>
				<b-button :disabled="isFormating || isRemoving || isExtending || isReserving" :loading="isRenaming" :type="isRenaming ? 'is-primary' : ''"
					rounded size="is-small" @click="renameStorage(item.path, item.name)">
					{{ $t('Rename') }}
				</b-button>
				<!-- an array made outside ReCasaOS is not deleted from here: its storage is unmounted, its files stay -->
				<b-button :disabled="isFormating || isRenaming || isExtending || isReserving" :loading="isRemoving" :type="isRemoving ? 'is-primary' : ''"
					rounded size="is-small" @click="item.raid && item.raid.managed !== false ? deleteRaid(item.raid.name) : removeStorage(item.path, item.mount_point)">
					{{ $t('Remove') }}
				</b-button>
			</div>
			<p v-else-if="item.snapraid && !item.isMergeSource" class="_has-text-gray is-size-7 _note">
				{{ $t('Remove the SnapRAID protection first to format or remove it.') }}
			</p>
			<p v-else-if="item.isSystem && item.usePercent >= 80" class="is-size-7">{{ $t('Free up storage') }}</p>
		</div>

		<div class="_body">
			<b-progress :type="getProgressType(item.usePercent)" :value="item.usePercent || 0" class="mb-0" size="is-small" />
			<p class="is-size-7">
				<b>{{ renderSize(item.availSize) }}</b> <span class="_has-text-gray">{{ $t('free of {total}', { total: renderSize(item.size) }) }}</span>
			</p>
			<!-- ext4 keeps part of the blocks for root: said from size - used - free, no disk read -->
			<div v-if="reserved && (reserved.bytes > 0 || item.reservedSettable)" class="_reserved is-size-7 _has-text-gray is-flex is-align-items-center is-flex-wrap-wrap is-gap-1">
				{{ !reserved.bytes && !reserved.atLeast ? $t('Reserved for the system: nothing') : reserved.atLeast ? $t('Reserved for the system: at least {size} ({percent} %)', { size: renderSize(reserved.bytes), percent: reserved.percent }) : $t('Reserved for the system: {size} ({percent} %)', { size: renderSize(reserved.bytes), percent: reserved.percent }) }}
				<b-tooltip :label="$t('Space ext4 keeps for root. Useful on the system disk, often not needed on a data disk.')" append-to-body>
					<b-icon class="_hint" icon="question-outline" pack="casa" size="is-small" />
				</b-tooltip>
				<!-- only where the box says it can be changed: an older LocalStorage does not say it, nor does it for the system disk -->
				<b-dropdown v-if="item.reservedSettable" :disabled="isReserving || isFormating || isRemoving || isRenaming || isExtending" append-to-body aria-role="list">
					<template #trigger>
						<b-button :loading="isReserving" rounded size="is-small">{{ $t('Change') }}</b-button>
					</template>
					<b-dropdown-item v-for="percent in reservedChoices" :key="percent" aria-role="listitem" @click="confirmReserved(percent)">
						{{ percent }} %<template v-if="isReservedNow(percent)"> · {{ $t('current') }}</template>
					</b-dropdown-item>
				</b-dropdown>
			</div>
			<!-- room left in the LVM volume group of this storage: said even where the box will not take it, then with the reason -->
			<p v-if="lvmRoom" class="_lvm is-size-7 mt-2 is-flex is-align-items-center is-flex-wrap-wrap is-gap-1">
				<!-- with nothing left in the group, the room is in the volume itself: an extension that stopped before the filesystem grew -->
				<span><b>{{ renderSize(item.lvm.room) }}</b> <span class="_has-text-gray">{{ item.lvm.group_free > 0 ? $t('unused in the volume group {group}', { group: item.lvm.group }) : $t('of its volume not used by the filesystem yet') }}</span></span>
				<b-button v-if="item.lvm.extendable" :disabled="isFormating || isRemoving || isRenaming || isReserving" :loading="isExtending" class="ml-auto" rounded size="is-small" type="is-link" @click="confirmExtend">{{ $t('Use this space') }}</b-button>
				<span v-else-if="lvmRefusal(item.lvm.refusal)" class="_has-text-gray">· {{ lvmRefusal(item.lvm.refusal) }}</span>
			</p>
			<!-- a logical volume on an array: the array is larger than this filesystem because of the volume group, not after a reshape, and its "use the new space" has nothing to grow -->
			<raid-status v-if="item.raid" :array="item.raid" :fs-size="item.lvm ? 0 : Number(item.size) || 0" @changed="$emit('getDiskList')" />
		</div>
	</div>
</template>

<script>
import delay from 'lodash/delay'
import escape from 'lodash/escape'
import { mixin } from '@/mixins/mixin'
import { ext4Reserved } from './ext4Reserved'
import { raidLevel } from './raid'
import RaidStatus from './RaidStatus.vue'

export default {
	name: 'storage-item',
	components: { RaidStatus },
	mixins: [mixin],
	props: {
		item: {
			type: Object,
			default: null,
		},
	},
	data() {
		return {
			isFormating: false,
			isRemoving: false,
			isRenaming: false,
			isExtending: false,
			isReserving: false,
			reservedChoices: [0, 1, 2, 5],
		}
	},
	computed: {
		reserved() {
			return ext4Reserved(this.item)
		},
		// under 1 GiB it is what allocation rounds away, not room someone forgot
		lvmRoom() {
			return this.item.lvm?.room >= 2 ** 30
		},
	},
	methods: {
		raidLevel,
		renameStorage(path, currentName) {
			this.isRenaming = true

			this.$buefy.dialog.prompt({
				title: this.$t('Rename'),
				message: this.$t('Storage Name'),
				inputAttrs: {
					type: 'text',
					value: currentName,
					required: true,
					maxlength: 16,
					pattern: '[A-Za-z0-9_]+',
					autocomplete: 'off',
				},
				trapFocus: true,
				confirmText: this.$t('OK'),
				cancelText: this.$t('Cancel'),
				onCancel: () => {
					this.isRenaming = false
				},
				onConfirm: (value) => {
					this.$api.storage.rename({
						path,
						name: value,
					}).then((res) => {
						if (res.data.success != 200) {
							this.isRenaming = false
							this.$buefy.toast.open({
								duration: 3000,
								message: escape(res.data.message),
								type: 'is-danger',
							})
							return
						}

						delay(() => {
							this.isRenaming = false
							this.$emit('getDiskList')
						}, 500)
					}).catch((e) => {
						this.isRenaming = false
						this.$buefy.toast.open({
							duration: 3000,
							message: escape(e.response?.data?.message || e.message),
							type: 'is-danger',
						})
						console.error(e)
					})
				},
			})
		},

		// this storage only: the other storages of its disk stay mounted and shared
		removeStorage(path, volume) {
			this.isRemoving = true

			this.$buefy.dialog.prompt({
				title: this.$t('Remove'),
				message: this.$t('Enter the password to continue:'),
				inputAttrs: {
					type: 'password',
				},
				trapFocus: true,
				confirmText: this.$t('OK'),
				cancelText: this.$t('Cancel'),
				onCancel: () => {
					this.isRemoving = false
				},
				onConfirm: (value) => {
					const data = {
						path,
						volume,
						password: value,
					}

					this.$api.storage.delete(data).then((res) => {
						if (res.data.success != 200) {
							this.isRemoving = false
							this.$buefy.toast.open({
								duration: 3000,
								message: escape(res.data.message),
								type: 'is-danger',
							})
							console.error(res)
						} else {
							this.isRemoving = false
							const _this = this
							delay(() => {
								_this.isRemoving = false
								_this.$emit('getDiskList')
							}, 1000)
						}
					}).catch((e) => {
						this.isRemoving = false
						this.$buefy.toast.open({
							duration: 3000,
							message: escape(e?.response?.data?.message || String(e)),
							type: 'is-danger',
						})
						console.error(e)
					})
				},
			})
		},

		// an array is not a disk to unmount: deleting it stops it and leaves its disks blank, which the person confirms by typing its name
		deleteRaid(name) {
			this.isRemoving = true
			this.$buefy.dialog.prompt({
				title: escape(this.$t('Delete {name}?', { name })),
				message: escape(this.$t('Everything on {name} is erased and its disks are left blank. This cannot be undone. Type {name} to delete it.', { name })),
				inputAttrs: {
					type: 'text',
					placeholder: name,
					required: true,
					pattern: `^${name}$`,
					autocomplete: 'off',
				},
				type: 'is-danger',
				hasIcon: true,
				trapFocus: true,
				confirmText: this.$t('Delete'),
				cancelText: this.$t('Cancel'),
				onCancel: () => {
					this.isRemoving = false
				},
				onConfirm: async (value) => {
					try {
						await this.$api.disks.deleteRaid(name, value)
						this.$buefy.toast.open({ message: escape(this.$t('{name} is deleted. Its disks are blank.', { name })), type: 'is-success' })
						this.$emit('getDiskList')
					} catch (e) {
						this.$buefy.toast.open({ duration: 5000, message: escape(e?.response?.data?.message || String(e)), type: 'is-danger' })
					} finally {
						this.isRemoving = false
					}
				},
			})
		},

		// why the box does not extend a volume (LocalStorage's words), '' for one it gives no reason for
		lvmRefusal(reason) {
			return {
				not_plain: this.$t('This kind of LVM volume is not extended from here.'),
				group_not_ready: this.$t('The volume group is not ready (incomplete, exported or read-only).'),
				filesystem: this.$t('Only ext2, ext3 and ext4 storages are extended from here.'),
				unreadable: this.$t('Its filesystem could not be read.'),
				nothing_to_use: this.$t('There is nothing left to take.'),
				busy: this.$t('An extension is already running.'),
			}[reason] || ''
		},

		confirmExtend() {
			const { room, group } = this.item.lvm
			this.$buefy.dialog.confirm({
				title: escape(this.$t('Extend {name}?', { name: this.item.name })),
				message: escape(this.$t('{name} gains {size}, taken from the volume group {group}. The data stays in place and the storage stays usable meanwhile. This cannot be undone: the space will no longer be there for other volumes or for LVM snapshots.', { name: this.item.name, size: this.renderSize(room), group })),
				confirmText: this.$t('Extend'),
				cancelText: this.$t('Cancel'),
				trapFocus: true,
				onConfirm: () => this.extendLvm(),
			})
		},

		async extendLvm() {
			this.isExtending = true
			try {
				await this.$api.disks.extendLvm(this.item.path)
				this.$buefy.toast.open({ message: escape(this.$t('{name} now uses the space of its volume group.', { name: this.item.name })), type: 'is-success' })
			} catch (e) {
				// a refusal is one of the box's words as data; anything else is said as the box said it
				const data = e?.response?.data
				this.$buefy.toast.open({ duration: 5000, message: escape(this.lvmRefusal(data?.data) || data?.message || String(e)), type: 'is-danger' })
			} finally {
				this.isExtending = false
				// read again either way: an extension that stopped halfway still has room to show
				this.$emit('getDiskList')
			}
		},

		// a hint only, worked out from rounded figures: every choice stays open. A full filesystem shows less than it keeps: nothing is marked then
		isReservedNow(percent) {
			return !this.reserved.atLeast && this.reserved.percent === percent && (percent > 0 || this.reserved.bytes === 0)
		},

		confirmReserved(percent) {
			// kept from here on: the list can be read again under the open dialog, and what is confirmed is the disk it names
			const { uuid, name } = this.item
			const { bytes, atLeast } = this.reserved
			const change = bytes - Number(this.item.size) * percent / 100
			const size = this.renderSize(Math.abs(change))
			const lines = [
				atLeast
					? this.$t('This storage is full, so the space it gains or loses cannot be worked out.')
					: change > 0 ? this.$t('About {size} more will be free for your files.', { size }) : this.$t('About {size} less will be free for your files.', { size }),
				this.$t('Nothing is erased and the storage stays usable meanwhile.'),
			]
			if (percent === 0)
				lines.push(this.$t('With 0 %, nothing is kept back when the disk fills up. That suits a SnapRAID parity disk; 1 % is safer for a data disk.'))
			this.$buefy.dialog.confirm({
				title: this.$t('Reserve {percent} % on {name}?', { percent, name }), // shown as text, unlike the message
				message: escape(lines.join(' ')),
				confirmText: this.$t('Change'),
				cancelText: this.$t('Cancel'),
				trapFocus: true,
				onConfirm: () => this.setReserved(percent, uuid, name),
			})
		},

		// why the box leaves the reserve of a filesystem alone (LocalStorage's words), '' for one it gives no reason for
		reservedRefusal(reason) {
			return {
				system: this.$t('The system uses this storage: its reserved space is not changed from here.'),
				read_only: this.$t('This storage is read-only. Check the disk first.'),
				ambiguous: this.$t('Two disks have the same identifier (a cloned disk). Unplug one of them first.'),
				snapraid_job: this.$t('SnapRAID is working on this disk. Try again when it is done.'),
				busy: this.$t('Another operation is running on this disk.'),
				not_ext: this.$t('This storage has changed since it was shown. Look at the list again.'),
				not_data: this.$t('This storage has changed since it was shown. Look at the list again.'),
				unreadable: this.$t('This storage has changed since it was shown. Look at the list again.'),
			}[reason] || ''
		},

		async setReserved(percent, uuid, name) {
			this.isReserving = true
			try {
				await this.$api.storage.setReserved(uuid, percent)
				this.$buefy.toast.open({ message: escape(this.$t('{name} now reserves {percent} %.', { name, percent })), type: 'is-success' })
			} catch (e) {
				const data = e?.response?.data
				this.$buefy.toast.open({ duration: 5000, message: escape(this.reservedRefusal(e?.response?.status === 400 ? 'unreadable' : data?.data) || data?.message || String(e)), type: 'is-danger' })
			} finally {
				this.isReserving = false
				this.$emit('getDiskList')
			}
		},

		formatStorage(path, mount_point) {
			this.isFormating = true

			this.$buefy.dialog.prompt({
				title: this.$t('Format'),
				message: this.$t('Enter the password to continue:'),
				inputAttrs: {
					type: 'password',
				},
				trapFocus: true,
				confirmText: this.$t('OK'),
				cancelText: this.$t('Cancel'),
				onCancel: () => {
					this.isFormating = false
				},
				onConfirm: (value) => {
					const data = {
						path,
						volume: mount_point,
						password: value,
					}

					this.$api.storage.format(data).then((res) => {
						if (res.data.success != 200) {
							this.isFormating = false
							this.$buefy.toast.open({
								duration: 3000,
								message: escape(res.data.message),
								type: 'is-danger',
							})
							console.error(res)
						} else {
							const _this = this
							delay(() => {
								_this.isFormating = false
								_this.$emit('getDiskList')
							}, 1000)
						}
					}).catch((e) => {
						this.isFormating = false
						this.$buefy.toast.open({
							duration: 3000,
							message: escape(e.response.data.message),
							type: 'is-danger',
						})
						console.error(e)
					})
				},
			})
		},

	},
}
</script>

<style lang="scss" scoped>
.storage {
	._head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.75rem;
		padding: 0.875rem 1rem;
	}

	._tile {
		display: flex;
		flex-shrink: 0;
		align-items: center;
		justify-content: center;
		width: 2.5rem;
		height: 2.5rem;
		border-radius: 0.75rem;
		background: rgb(var(--casa-accent-rgb) / 0.12);
		color: var(--casa-accent);
	}

	._text {
		flex: 1 1 14rem;
		min-width: 0;
	}

	._name {
		font-size: 1rem;
		font-weight: 600;
		color: var(--casa-text-strong);
	}

	._body {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		padding: 0 1rem 0.875rem;
	}

	._tile.is-warn {
		background: rgba($warning, 0.18);
		color: $warning;
	}

	._hint {
		vertical-align: middle;
	}

	// the reason there is no button, where the buttons would be
	._note {
		flex: 0 1 16rem;
		text-align: right;
	}
}
</style>
