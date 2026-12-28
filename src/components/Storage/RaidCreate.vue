<template>
	<div class="modal-card raid-create">
		<header class="modal-card-head has-tile">
			<span class="_tile" aria-hidden="true"><b-icon icon="database-outline" /></span>
			<div class="_text">
				<h3 class="title is-header">{{ $t('Create a RAID storage') }}</h3>
			</div>
			<b-icon class="close-button" icon="close-outline" pack="casa" @click="$emit('close')" />
		</header>
		<section class="modal-card-body">
			<b-loading v-model="isLoading" :is-full-page="false"></b-loading>
			<section v-if="!isLoading && candidates.length < 2" class="settings-card has-anatomy">
				<div class="_head">
					<span class="_tile is-plain" aria-hidden="true"><b-icon icon="harddisk" /></span>
					<p class="_text _hint">{{ $t('Plug at least two blank drives to make a RAID.') }}</p>
				</div>
			</section>
			<template v-else-if="!isLoading">
				<section class="settings-card has-anatomy">
					<div class="_body pt-3">
						<b-field :label="$t('Name of the storage')" :message="$t('Letters, digits and underscores, 16 at most')" :type="name && !validName ? 'is-danger' : ''" class="mb-0">
							<b-input v-model="name" autocomplete="off"></b-input>
						</b-field>
						<b-field :label="$t('RAID level')" :message="isBtrfs ? $t('Btrfs checks every file and repairs it from the other copy; a drive of another size can join it later.') : ''" class="mb-0">
							<b-select v-model="level" expanded>
								<option v-for="option in levels" :key="option" :value="option">{{ levelLabel(option) }}</option>
							</b-select>
						</b-field>
					</div>
				</section>
				<section class="settings-card has-anatomy">
					<div class="_head pb-0">
						<p class="_text _name">{{ $t('Drives to use') }}</p>
					</div>
					<div class="_body _lines pt-2">
						<div v-for="disk in candidates" :key="disk.path">
							<b-checkbox v-model="selected" :native-value="disk.path">{{ choice(disk) }}</b-checkbox>
						</div>
						<p v-if="selected.length < least" class="help">{{ $t('This level needs at least {count} drives.', { count: least }) }}</p>
					</div>
				</section>
				<!-- what the RAID will hold: green when a failed drive loses nothing, yellow when it loses everything -->
				<section v-if="estimate" class="settings-card has-anatomy">
					<div class="_head">
						<span :class="estimate.survives ? 'is-ok' : 'is-warn'" class="_tile" aria-hidden="true"><b-icon :icon="estimate.survives ? 'shield-check-outline' : 'alert-outline'" /></span>
						<p class="_text _name">{{ estimateText }}</p>
					</div>
				</section>
				<p class="has-text-danger mb-3">{{ erasedText }}</p>
				<b-checkbox v-if="noProtection" v-model="acceptLoss" class="mb-3" type="is-danger">
					{{ $t('I understand that if one drive fails, everything on {name} is lost.', { name: name || '…' }) }}
				</b-checkbox>
				<section class="settings-card has-anatomy">
					<div class="_body pt-3">
						<b-field :label="$t('Type {name} to confirm', { name: name || '…' })" class="mb-0">
							<b-input v-model="typed" autocomplete="off"></b-input>
						</b-field>
					</div>
				</section>
			</template>
		</section>
		<footer class="modal-card-foot is-justify-content-flex-end">
			<b-button rounded @click="$emit('close')">{{ $t('Cancel') }}</b-button>
			<b-button :disabled="!ready" :loading="isCreating" rounded type="is-danger" @click="create">{{ $t('Erase and create') }}</b-button>
		</footer>
	</div>
</template>

<script>
import escape from 'lodash/escape'
import { driveChoice } from '@/components/dashboard/shownDevices'
import { renderSize } from '@/mixins/file_utils'
import { BTRFS_MIRROR, RAID_LEVELS, raidEstimate, raidLevel } from './raid'

export default {
	name: 'raid-create',
	emits: ['close', 'changed'],
	data() {
		return {
			candidates: [],
			name: '',
			level: 'raid1',
			selected: [],
			typed: '',
			acceptLoss: false,
			isLoading: true,
			isCreating: false,
		}
	},
	computed: {
		// the levels the blank drives are enough for, the Btrfs mirror first
		levels() {
			const md = Object.keys(RAID_LEVELS).filter(level => RAID_LEVELS[level] <= this.candidates.length)
			return this.candidates.length >= 2 ? [BTRFS_MIRROR, ...md] : md
		},
		least() {
			return this.level === BTRFS_MIRROR ? 2 : RAID_LEVELS[this.level]
		},
		isBtrfs() {
			return this.level === BTRFS_MIRROR
		},
		// a RAID 0 survives nothing: it is made only for whoever says they know
		noProtection() {
			return this.level === 'raid0'
		},
		validName() {
			return /^\w{1,16}$/.test(this.name)
		},
		estimate() {
			return raidEstimate(this.level, this.candidates.filter(disk => this.selected.includes(disk.path)).map(disk => disk.size))
		},
		estimateText() {
			const holds = renderSize(this.estimate.capacity)
			if (this.estimate.survives === 0) {
				return this.$t('Holds {size}. One failed drive loses everything.', { size: holds })
			}
			return this.estimate.survives === 1
				? this.$t('Holds {size}. One failed drive loses nothing.', { size: holds })
				: this.$t('Holds {size}. Up to {count} failed drives lose nothing.', { size: holds, count: this.estimate.survives })
		},
		erasedText() {
			const name = this.name || '…'
			return this.noProtection
				? this.$t('Everything on the chosen drives is erased. {name} is usable at once.', { name })
				: this.$t('Everything on the chosen drives is erased. {name} is usable at once, while the RAID synchronizes in the background.', { name })
		},
		ready() {
			return this.validName && this.typed === this.name && this.estimate !== null && (!this.noProtection || this.acceptLoss) && !this.isCreating
		},
	},
	watch: {
		// the consent is for the RAID 0 that was on the screen when it was given
		level() {
			this.acceptLoss = false
		},
	},
	mounted() {
		this.load()
	},
	methods: {
		renderSize,
		choice(disk) {
			return driveChoice(disk, this.$store?.state?.driveNames, `${disk.model} - ${renderSize(disk.size)}`)
		},
		levelLabel(level) {
			return {
				btrfs: this.$t('Btrfs mirror - checks every file, from 2 drives'),
				raid1: this.$t('RAID 1 - a mirror, from 2 drives'),
				raid5: this.$t('RAID 5 - one drive may fail, from 3 drives'),
				raid6: this.$t('RAID 6 - two drives may fail, from 4 drives'),
				raid10: this.$t('RAID 10 - mirrored pairs, from 4 drives'),
				raid0: this.$t('RAID 0 - no protection, from 2 drives'),
			}[level] || raidLevel(level)
		},
		// the blank drives LocalStorage offers for a new storage
		async load() {
			try {
				this.candidates = (await this.$api.disks.getDiskList()).data.data.avail || []
				// two blank drives make a mirror: Btrfs, which checks its files, is the one offered; with more, the RAID 1 of mdadm as before
				this.level = this.candidates.length === 2 ? BTRFS_MIRROR : this.levels.find(level => level !== BTRFS_MIRROR) || 'raid1'
			} catch {
				this.candidates = []
			} finally {
				this.isLoading = false
			}
		},
		async create() {
			this.isCreating = true
			try {
				if (this.isBtrfs) {
					await this.$api.disks.createRaid(this.name, 'raid1', this.selected, this.typed, false, 'btrfs')
				} else {
					await this.$api.disks.createRaid(this.name, this.level, this.selected, this.typed, this.noProtection && this.acceptLoss)
				}
				const made = this.noProtection
					? this.$t('{name} is created.', { name: this.name })
					: this.$t('{name} is created: it synchronizes in the background.', { name: this.name })
				this.$buefy.toast.open({ message: escape(made), type: 'is-success' })
				this.$emit('changed')
				this.$emit('close')
			} catch (e) {
				this.$buefy.toast.open({ message: escape(e?.response?.data?.message || String(e)), type: 'is-danger' })
				// the drives may be erased and the array made though the call failed: show what is there now
				this.$emit('changed')
			} finally {
				this.isCreating = false
			}
		},
	},
}
</script>

<style lang="scss" scoped>
// one drive per line, close together
.raid-create ._lines {
	gap: 0.25rem;
}
</style>
