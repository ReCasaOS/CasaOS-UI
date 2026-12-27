<template>
	<!-- the sleep of idle hard disks (CasaOS#213); silent on a box whose LocalStorage is older -->
	<b-message v-if="!state && loadError" class="mt-4 mb-0" size="is-small" type="is-danger">{{ $t('Hard disk sleep') }}: {{ loadError }}</b-message>
	<div v-if="state" class="spindown settings-card p-0 mt-4">
		<div class="_head">
			<span :class="enabled ? 'is-info' : ''" class="_tile"><b-icon icon="power-sleep" /></span>
			<div class="_text">
				<p class="_name">{{ $t('Hard disk sleep') }}</p>
				<p class="is-size-7 _has-text-gray">{{ $t('A hard disk that was not read or written for its time stops spinning, and starts again when it is needed. SSDs do not need it.') }}</p>
			</div>
			<b-switch v-model="enabled" :disabled="!disks.length" size="is-small" @update:modelValue="changed = true">{{ enabled ? $t('On') : $t('Off') }}</b-switch>
		</div>

		<div class="_body">
			<p v-if="!disks.length" class="_has-text-gray is-size-7">{{ $t('There is no hard disk on this box.') }}</p>
			<template v-else>
				<b-field :label="$t('Sleep after')" class="mb-0" horizontal>
					<b-select v-model="minutes" size="is-small" @update:modelValue="changed = true">
						<option v-for="choice in choices" :key="choice" :value="choice">{{ $t('{minutes} min', { minutes: choice }) }}</option>
					</b-select>
				</b-field>

				<div class="_disks is-size-7">
					<div v-for="disk in disks" :key="disk.id" class="_disk">
						<div class="_what">
							<span class="_model">{{ diskName(disk) }}</span>
							<span class="_has-text-gray">{{ disk.device }} · {{ size(disk.size) }}</span>
							<span v-if="disk.error" class="has-text-danger">{{ $t('It did not go to sleep: {error}', { error: disk.error }) }}</span>
							<span v-else-if="disk.slept_at" class="_has-text-gray">{{ $t('Last went to sleep: {when}', { when: when(disk.slept_at) }) }}</span>
						</div>
						<b-tag :type="disk.state === 'standby' ? 'is-info' : disk.state === 'active' ? 'is-success' : ''" rounded>{{ stateText(disk.state) }}</b-tag>
						<b-select v-model="own[disk.id]" :aria-label="$t('Sleep after')" size="is-small" @update:modelValue="changed = true">
							<option :value="null">{{ $t('As the others ({minutes} min)', { minutes }) }}</option>
							<option :value="0">{{ $t('Never') }}</option>
							<option v-for="choice in choices" :key="choice" :value="choice">{{ $t('{minutes} min', { minutes: choice }) }}</option>
						</b-select>
					</div>
				</div>

				<b-message v-if="state.conflicts && state.conflicts.length" class="mb-0" size="is-small" type="is-warning">
					{{ $t('This box also puts disks to sleep with {tools}: turn that off, or two timers will decide.', { tools: state.conflicts.join(', ') }) }}
				</b-message>
				<p class="_has-text-gray is-size-7">{{ $t('Every spin-up wears a disk a little: a short time is no saving if the disk is read every few minutes. No disk sleeps while SnapRAID works.') }}</p>
				<b-button :disabled="!changed" :loading="isSaving" class="_save" rounded size="is-small" type="is-link" @click="save">{{ $t('Save') }}</b-button>
			</template>
		</div>
	</div>
</template>

<script>
import escape from 'lodash/escape'
import { driveLabel, duplicateSerials } from '@/components/dashboard/shownDevices'
import { renderSize } from '@/mixins/file_utils'

export default {
	name: 'spindown-panel',
	data() {
		return { drives: [], state: null, loadError: '', enabled: false, minutes: 60, own: {}, changed: false, isSaving: false, timer: null }
	},
	computed: {
		disks() {
			return this.state.disks || []
		},
		choices() {
			return this.state.choices || [15, 30, 60, 120, 180]
		},
	},
	mounted() {
		this.refresh()
		// how each disk is now, again every 30 seconds while the card is open: a disk that went to sleep showed "Spinning" until the window was opened
		// again (CasaOS#213). hdparm -C does not wake a disk.
		this.timer = setInterval(() => this.readState(), 30000)
	},
	beforeUnmount() {
		clearInterval(this.timer)
	},
	methods: {
		// the drive of GET /v1/disks that the sleep list's device is: its serial and label say what it is called
		diskName(disk) {
			const drive = this.drives.find(one => one.name === disk.device) || { model: disk.model, name: disk.device }
			return driveLabel(drive, this.$store?.state?.driveNames, duplicateSerials(this.drives)) || disk.device
		},
		size(bytes) {
			return renderSize(bytes)
		},
		when(at) {
			return new Date(at).toLocaleString()
		},
		stateText(state) {
			return state === 'standby' ? this.$t('Asleep') : state === 'active' ? this.$t('Spinning') : this.$t('Unknown')
		},
		take(state) {
			this.state = state
			this.enabled = !!state.config.enabled
			this.minutes = state.config.minutes || 60
			// the disks set apart that are not plugged now keep their time when this is saved
			const own = { ...(state.config.disks || {}) }
			for (const disk of state.disks || []) {
				own[disk.id] = disk.own ? disk.minutes : null
			}
			this.own = own
			this.changed = false
		},
		async refresh() {
			// only for the names: a box that does not answer leaves the model
			this.$api.disks.getDiskList?.().then((res) => {
				this.drives = res?.data?.data?.disks || []
			}).catch(() => {})
			try {
				const res = await this.$api.disks.spindown()
				this.take(res.data.data)
			} catch (e) {
				// an older LocalStorage answers 400 (or 404) to a route it lacks: the card stays away; any other failure is said
				const status = e?.response?.status
				this.state = null
				this.loadError = status === 400 || status === 404 ? '' : e?.response?.data?.message || String(e)
			}
		},
		// the disks as they are now, and nothing of what is being set: settings not saved yet stay as they are
		async readState() {
			if (!this.state || document.hidden || this.isSaving) {
				return
			}
			try {
				const res = await this.$api.disks.spindown()
				if (this.changed) {
					this.state = { ...this.state, disks: res.data.data.disks }
				} else {
					this.take(res.data.data)
				}
			} catch {
				// a missed reading: the next one comes in 30 seconds
			}
		},
		async save() {
			const disks = {}
			for (const [id, minutes] of Object.entries(this.own)) {
				if (minutes !== null) {
					disks[id] = minutes
				}
			}
			this.isSaving = true
			try {
				const res = await this.$api.disks.setSpindown({ enabled: this.enabled, minutes: this.minutes, disks })
				this.take(res.data.data)
			} catch (e) {
				this.$buefy.toast.open({ message: escape(e?.response?.data?.message || String(e)), type: 'is-danger', duration: 6000 })
			} finally {
				this.isSaving = false
			}
		},
	},
}
</script>

<style lang="scss" scoped>
.spindown {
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

	._tile.is-info {
		background: rgba($info, 0.16);
		color: $info;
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

	// one row per hard disk: what it is, how it is now, its own time
	._disk {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem 0.75rem;
		padding: 0.5rem 0;
		border-top: 1px solid var(--casa-border, rgba(0, 0, 0, 0.08));
	}

	._what {
		display: flex;
		flex: 1 1 14rem;
		flex-direction: column;
		min-width: 0;
	}

	._model {
		font-weight: 600;
		overflow-wrap: anywhere;
	}

	._save {
		align-self: flex-start;
	}
}
</style>
