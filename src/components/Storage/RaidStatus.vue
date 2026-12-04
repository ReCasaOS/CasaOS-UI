<template>
	<div class="raid-status">
		<p class="is-flex is-align-items-center is-flex-wrap-wrap is-gap-1">
			<b-tag :type="tag.type" rounded>{{ tag.text }}</b-tag>
			<b-tag v-if="array.level === 'raid0'" rounded type="is-warning">{{ $t('No protection') }}</b-tag>
			<span class="has-text-weight-medium">{{ title }}</span>
			<span v-if="remaining" class="_has-text-gray is-size-7">{{ remaining }}</span>
		</p>
		<!-- one chip per disk, its state as a dot and in words when it is not simply in -->
		<p class="mt-2 is-flex is-flex-wrap-wrap is-align-items-center is-gap-1 is-size-7">
			<span class="_has-text-gray mr-1">{{ $t('Members') }}</span>
			<span v-for="member in array.members" :key="member.name" :class="`is-${member.state}`" class="member _chip">
				<span class="_dot"></span>
				{{ member.disk }}<span v-if="member.state !== 'active'" :class="['faulty', 'missing'].includes(member.state) ? 'has-text-danger' : '_has-text-gray'"> ({{ memberState(member.state) }})</span>
				<span v-if="member.errors > 0" class="has-text-danger">· {{ $t('{count} errors', { count: member.errors }) }}</span>
				<a v-if="canTakeOut(member)" class="ml-1 is-underlined has-text-danger" @click="confirmTakeOut(member)">{{ $t('Take out') }}</a>
			</span>
			<span v-if="array.missing > 0 && !isBtrfs" class="member _chip is-missing has-text-danger">{{ $t('Missing: {count}', { count: array.missing }) }}</span>
			<span class="is-flex is-flex-wrap-wrap is-gap-1 ml-auto">
				<b-button v-if="canAdd" rounded size="is-small" @click="openAddDisk">{{ isBtrfs && array.missing > 0 ? $t('Replace the disk') : $t('Add a disk') }}</b-button>
				<b-button v-if="canChange" rounded size="is-small" @click="openChange">{{ $t('Change to RAID 5') }}</b-button>
				<b-button v-if="roomLeft" :loading="isGrowing" rounded size="is-small" type="is-link" @click="growFilesystem">{{ $t('Use the new space') }}</b-button>
				<b-button v-if="canResync" :loading="isBusy" rounded size="is-small" type="is-link" @click="run('raidResync', $t('{name} is resyncing in the background.', { name: array.name }))">{{ $t('Resync') }}</b-button>
				<b-button v-if="isChecking" :loading="isBusy" rounded size="is-small" @click="run('raidStopCheck', $t('The check of {name} is stopped.', { name: array.name }))">{{ $t('Stop the check') }}</b-button>
				<b-button v-else-if="canCheck" :loading="isBusy" rounded size="is-small" @click="run('raidCheck', $t('{name} is being checked in the background.', { name: array.name }))">{{ $t('Check now') }}</b-button>
			</span>
		</p>
		<p v-if="isBtrfs && !array.managed" class="mt-2 is-size-7 _has-text-gray">{{ $t('Made outside ReCasaOS: manage it by hand.') }}</p>
		<p v-if="array.reason && array.state !== 'ok'" class="mt-2 is-size-7 has-text-danger">{{ array.reason }}</p>
		<!-- the monthly scrub of a Btrfs mirror ReCasaOS made, at an hour that can be changed -->
		<p v-if="isBtrfs && array.managed && array.scrub_hour !== undefined" class="mt-2 is-flex is-align-items-center is-flex-wrap-wrap is-gap-1 is-size-7">
			<span class="_has-text-gray">{{ $t('Monthly check at') }}</span>
			<b-select :model-value="array.scrub_hour" size="is-small" @update:model-value="setHour">
				<option v-for="hour in 24" :key="hour" :value="hour - 1">{{ String(hour - 1).padStart(2, '0') }}:00</option>
			</b-select>
			<span v-if="array.last_scrub" class="_has-text-gray">· {{ $t('last on {date}', { date: new Date(array.last_scrub).toLocaleDateString() }) }}</span>
		</p>
	</div>
</template>

<script>
import escape from 'lodash/escape'
import { raidCanBecomeRaid5, raidLevel, raidRemaining, raidRoomLeft, raidTag } from './raid'
import RaidAddDisk from './RaidAddDisk.vue'
import RaidToRaid5 from './RaidToRaid5.vue'

export default {
	name: 'raid-status',
	props: {
		array: {
			type: Object,
			required: true,
		},
		// the size of the filesystem mounted on the array, when there is one: more room in the array than in it is room to use
		fsSize: {
			type: Number,
			default: 0,
		},
	},
	// changed: a disk was added or taken out, the level changed; the list is to be read again
	emits: ['changed'],
	data() {
		return { isGrowing: false, isBusy: false }
	},
	computed: {
		isBtrfs() {
			return this.array.engine === 'btrfs'
		},
		// a Btrfs made outside ReCasaOS is only read and checked
		writable() {
			return !this.isBtrfs || this.array.managed
		},
		canChange() {
			return !this.isBtrfs && raidCanBecomeRaid5(this.array)
		},
		roomLeft() {
			return !this.isBtrfs && raidRoomLeft(this.array, this.fsSize)
		},
		// md: where a disk is missing, or a failed one is still in the array (the new one waits as a spare); a Btrfs mirror: whenever it is idle, to grow it or
		// to put a disk in the place of the missing one
		canAdd() {
			if (this.isBtrfs) {
				return this.writable && this.array.state !== 'inactive' && this.array.action === 'idle'
			}
			return this.array.state !== 'inactive' && (this.array.missing > 0 || this.array.members.some(m => m.state === 'faulty'))
		},
		// a Btrfs mirror whose disks are all there but that still has data with one copy, or a disk that came back
		canResync() {
			return this.isBtrfs && this.writable && this.array.state === 'degraded' && this.array.missing === 0 && this.array.action === 'idle'
		},
		isChecking() {
			return ['scrub', 'check', 'repair'].includes(this.array.action)
		},
		canCheck() {
			return this.array.state !== 'inactive' && this.array.action === 'idle'
		},
		present() {
			return this.array.members.filter(m => m.state !== 'missing').length
		},
		tag() {
			return raidTag(this.array, this.$t)
		},
		title() {
			return `${this.isBtrfs ? this.$t('Btrfs mirror') : raidLevel(this.array.level)} · ${this.array.name}`
		},
		remaining() {
			return this.array.action === 'idle' ? '' : raidRemaining(this.array.remaining, this.$t)
		},
	},
	methods: {
		openAddDisk() {
			this.$buefy.modal.open({
				component: RaidAddDisk,
				props: { array: this.array },
				hasModalCard: true,
				trapFocus: true,
				events: { added: () => this.$emit('changed') },
			})
		},
		openChange() {
			this.$buefy.modal.open({
				component: RaidToRaid5,
				props: { array: this.array },
				hasModalCard: true,
				trapFocus: true,
				events: { changed: () => this.$emit('changed') },
			})
		},
		async growFilesystem() {
			this.isGrowing = true
			try {
				await this.$api.disks.growRaidFilesystem(this.array.name)
				this.$buefy.toast.open({ message: escape(this.$t('The filesystem now uses the room of {name}.', { name: this.array.name })), type: 'is-success' })
				this.$emit('changed')
			} catch (e) {
				this.$buefy.toast.open({ message: escape(e?.response?.data?.message || String(e)), type: 'is-danger' })
			} finally {
				this.isGrowing = false
			}
		},
		// md: a failed disk. Btrfs: any disk while two others stay, the missing one while two are there
		canTakeOut(member) {
			if (!this.isBtrfs) {
				return member.state === 'faulty'
			}
			if (!this.writable || this.array.action !== 'idle') {
				return false
			}
			return member.state === 'missing' ? this.present >= 2 && this.array.disks > 2 : this.present - 1 >= 2
		},
		async run(call, done) {
			this.isBusy = true
			try {
				await this.$api.disks[call](this.array.name)
				this.$buefy.toast.open({ message: escape(done), type: 'is-success' })
				this.$emit('changed')
			} catch (e) {
				this.$buefy.toast.open({ message: escape(e?.response?.data?.message || String(e)), type: 'is-danger' })
			} finally {
				this.isBusy = false
			}
		},
		async setHour(hour) {
			try {
				await this.$api.disks.raidSchedule(this.array.name, Number(hour))
				this.$emit('changed')
			} catch (e) {
				this.$buefy.toast.open({ message: escape(e?.response?.data?.message || String(e)), type: 'is-danger' })
			}
		},
		confirmTakeOut(member) {
			this.$buefy.dialog.confirm({
				title: escape(this.$t('Take {disk} out of {name}?', { disk: member.disk, name: this.array.name })),
				message: escape(this.isBtrfs
					? this.$t('Its data moves to the other disks first, which takes a while. Unplug it only once it is no longer listed here.')
					: this.$t('It has failed: the array goes on with its other disks. You can then unplug it.')),
				confirmText: this.$t('Take out'),
				type: 'is-danger',
				hasIcon: true,
				onConfirm: () => this.takeOut(member),
			})
		},
		async takeOut(member) {
			try {
				await this.$api.disks.removeFromRaid(this.array.name, member.name)
				const done = this.isBtrfs
					? this.$t('{disk} is being taken out of {name}: its data moves to the other disks.', { disk: member.disk, name: this.array.name })
					: this.$t('{disk} is taken out of {name}.', { disk: member.disk, name: this.array.name })
				this.$buefy.toast.open({ message: escape(done), type: 'is-success' })
				this.$emit('changed')
			} catch (e) {
				this.$buefy.toast.open({ message: escape(e?.response?.data?.message || String(e)), type: 'is-danger' })
			}
		},
		memberState(state) {
			return { rebuilding: this.$t('Rebuilding'), spare: this.$t('Spare'), faulty: this.$t('Faulty'), missing: this.$t('Missing') }[state] || state
		},
	},
}
</script>

<style lang="scss" scoped>
.raid-status {
	._chip {
		display: inline-flex;
		align-items: center;
		gap: 0.375rem;
		height: 1.375rem;
		padding: 0 0.5625rem;
		border-radius: 0.6875rem;
		background: var(--casa-hover-tint);
		font-weight: 500;
		white-space: nowrap;
	}

	._dot {
		flex-shrink: 0;
		width: 0.5rem;
		height: 0.5rem;
		border-radius: 50%;
		background: rgba(128, 128, 128, 0.5);
	}

	.member {
		white-space: nowrap;

		&.is-active ._dot {
			background: $success;
		}

		&.is-rebuilding ._dot,
		&.is-spare ._dot {
			background: $info;
		}

		&.is-faulty ._dot {
			background: $danger;
		}

		&.is-missing {
			background: rgba($danger, 0.12);
		}
	}
}
</style>
