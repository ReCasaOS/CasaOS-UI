<template>
	<!-- power savings turned on one by one, and taken back (CasaOS#221) -->
	<div class="modal-card power-tuning-modal touch-targets">
		<header class="modal-card-head has-tile">
			<span class="_tile is-plain" aria-hidden="true"><b-icon icon="leaf" /></span>
			<div class="_text">
				<h3 class="title is-header">{{ $t('Power saving') }}</h3>
				<p v-if="watts" class="is-size-7 _has-text-gray">{{ $t('Processor package now: {watts} W', { watts }) }}</p>
			</div>
			<button :aria-label="$t('Close')" class="close-button" type="button" @click="$emit('close')">
				<b-icon icon="close-outline" pack="casa" />
			</button>
		</header>

		<section class="modal-card-body">
			<b-message v-if="error" class="mb-3" size="is-small" type="is-danger">{{ error }}</b-message>

			<template v-if="status">
				<b-message v-if="status.held" class="mb-3" size="is-small" type="is-warning">
					{{ $t('These settings were not turned on again at the last start: the box had stopped shortly after one of them was tried, and it may be why. Turn off the one you suspect, or put everything back; turning one on tries it again.') }}
				</b-message>
				<b-message v-if="status.conflicts && status.conflicts.length" class="mb-3" size="is-small" type="is-warning">
					{{ $t('This box also runs {tools} at each start, which writes these settings itself: a switch turned off here would come back on. Turn that off first (systemctl disable).', { tools: status.conflicts.join(', ') }) }}
				</b-message>
				<p class="_has-text-gray is-size-7 mb-3">
					{{ $t('Each switch lets one part of this machine sleep when it is idle. Nothing is turned on by itself: try one, see that everything still works, then the next. A switch turned off puts the part back as it was.') }}
				</p>

				<section v-if="status.items.length" class="settings-card has-anatomy mb-3">
					<div class="_body pt-2">
						<div class="_rows">
							<div v-for="item in status.items" :key="`${item.id}:${drawn}`" class="_row">
								<span :class="item.saving ? 'is-ok' : 'is-plain'" class="_tile _small" aria-hidden="true"><b-icon :icon="icon(item.kind)" size="is-small" /></span>
								<div class="_grow">
									<p class="has-text-weight-medium">{{ name(item) }}</p>
									<p class="_hint">{{ hint(item) }}</p>
									<p v-if="item.saving && warning(item.kind)" class="_hint">{{ warning(item.kind) }}</p>
								</div>
								<!-- one at a time; and what the system turned on by itself is not ours to turn off -->
								<b-switch :disabled="Boolean(busy) || (item.saving && !item.chosen)" :model-value="item.saving" size="is-small" @update:model-value="set(item, $event)" />
							</div>
						</div>
					</div>
				</section>
				<p v-else class="_has-text-gray is-size-7 mb-3">{{ $t('This machine offers no part that can be put to sleep from here.') }}</p>

				<section v-if="status.cpu" class="settings-card has-anatomy mb-3">
					<div class="_body pt-3">
						<template v-if="status.cpu.available && status.cpu.available.length">
							<b-field :label="$t('Processor: energy or performance')" class="mb-1">
								<b-select :key="drawn" :disabled="Boolean(busy)" :model-value="status.cpu.preference" size="is-small" @update:model-value="prefer">
									<option v-for="name in status.cpu.available" :key="name" :value="name">{{ $t(preferenceLabel(name)) }}</option>
								</b-select>
							</b-field>
							<p class="_hint mb-3">{{ $t('How the processor weighs speed against power. The gain is small on most machines.') }}</p>
						</template>
						<template v-if="status.cpu.governors && status.cpu.governors.length">
							<b-field :label="$t('Processor: governor')" class="mb-1">
								<b-select :key="`g${drawn}`" :disabled="Boolean(busy)" :model-value="status.cpu.governor" size="is-small" @update:model-value="govern">
									<option v-for="name in status.cpu.governors" :key="name" :value="name">{{ name }}</option>
								</b-select>
							</b-field>
							<p class="_hint mb-3">{{ $t('Who picks the frequency of the processor. "performance" keeps it high and refuses the preference above; "powersave" follows the load.') }}</p>
						</template>
						<div v-if="status.cpu.turbo !== undefined && status.cpu.turbo !== null" class="_row">
							<div class="_grow">
								<p class="has-text-weight-medium">{{ $t('Turbo') }}</p>
								<p class="_hint">{{ $t('Lets the processor go past its base frequency for short bursts. Off, it stays cooler and slower under load; idle power hardly changes.') }}</p>
							</div>
							<b-switch :key="`t${drawn}`" :disabled="Boolean(busy)" :model-value="status.cpu.turbo" size="is-small" @update:model-value="turbo" />
						</div>
					</div>
				</section>

				<!-- what the machine really does with it: a reading a minute, kept for a day by the box -->
				<section v-if="monitor" class="settings-card has-anatomy mb-3" data-monitor>
					<div class="_body pt-3">
						<p class="has-text-weight-medium mb-1">{{ $t('What the machine does') }}</p>
						<p v-if="monitor.allowed" class="_hint mb-2">{{ $t('{asleep} of the {allowed} parts allowed to sleep are asleep now.', { asleep: monitor.asleep, allowed: monitor.allowed }) }}</p>
						<template v-if="power.points">
							<p class="_hint">{{ $t('Processor package over {span}: {low} to {high} W, {mean} W on average', power) }}</p>
							<svg :aria-label="$t('Processor package power')" class="_spark" preserveAspectRatio="none" role="img" viewBox="0 0 100 24">
								<polyline :points="power.points" fill="none" stroke="currentColor" stroke-width="1" vector-effect="non-scaling-stroke" />
							</svg>
						</template>
						<template v-for="group in residency" :key="group.title">
							<p class="_hint mt-2">{{ $t(group.title) }}</p>
							<div v-for="state in group.states" :key="state.name" class="_share">
								<span class="_state">{{ state.name }}</span>
								<progress :value="state.share" class="progress is-small is-primary" max="1"></progress>
								<span class="_percent">{{ Math.round(state.share * 100) }} %</span>
							</div>
						</template>
						<p v-if="!power.points && !residency.length" class="_hint">{{ $t('The first figures come a minute after the box starts.') }}</p>
					</div>
				</section>

				<p class="_has-text-gray is-size-7">
					{{ $t('Network cards, disk controllers and the USB devices themselves are left alone: putting them to sleep is what drops links and loses keystrokes. A USB controller only sleeps once everything plugged into it does.') }}
				</p>
			</template>
			<p v-else-if="!error" class="_has-text-gray is-size-7">{{ $t('Loading…') }}</p>
		</section>

		<footer class="modal-card-foot is-flex is-align-items-center">
			<b-button v-if="anyChosen" :disabled="Boolean(busy)" :loading="busy === 'restore'" rounded size="is-small" @click="restore">{{ $t('Put everything back') }}</b-button>
			<b-button v-if="anyOff" :disabled="Boolean(busy)" :loading="busy === 'all'" rounded size="is-small" @click="confirmAll">{{ $t('Turn everything on') }}</b-button>
			<div class="is-flex-grow-1"></div>
			<b-button rounded @click="$emit('close')">{{ $t('Close') }}</b-button>
		</footer>
	</div>
</template>

<script>
export default {
	name: 'PowerTuningModal',
	emits: ['close'],
	data() {
		// drawn: counted up after a refusal, so that a switch or a list that showed the change goes back to what the box says
		return { status: null, error: '', busy: '', drawn: 0 }
	},
	computed: {
		watts() {
			const w = this.status && this.status.package_watts
			return typeof w === 'number' ? w.toFixed(2) : ''
		},
		monitor() {
			return this.status && this.status.monitor
		},
		// the package power of the day as a line, with its lowest, highest and mean
		power() {
			const readings = ((this.monitor && this.monitor.history) || []).filter(reading => typeof reading.watts === 'number')
			const watts = readings.map(reading => reading.watts)
			// placed by their time: a minute without a figure leaves its gap in the line
			const times = readings.map(reading => Date.parse(reading.at))
			const length = times[times.length - 1] - times[0]
			if (watts.length < 2 || !(length > 0)) {
				return {}
			}
			const low = Math.min(...watts)
			const high = Math.max(...watts)
			const span = high - low || 1
			const points = watts.map((w, i) => `${((times[i] - times[0]) / length * 100).toFixed(2)},${(22 - (w - low) / span * 20).toFixed(2)}`).join(' ')
			const minutes = Math.round(length / 60000) + 1
			return {
				points,
				low: low.toFixed(2),
				high: high.toFixed(2),
				mean: (watts.reduce((sum, w) => sum + w, 0) / watts.length).toFixed(2),
				span: minutes >= 120 ? this.$t('{n} h', { n: Math.round(minutes / 60) }) : this.$t('{n} min', { n: minutes }),
			}
		},
		// where the last minute went: the package's own states when the machine tells them, and the cores'
		residency() {
			const groups = []
			if (this.monitor && this.monitor.package && this.monitor.package.length) {
				groups.push({ title: 'Idle states of the whole processor, last minute', states: this.monitor.package })
			}
			if (this.monitor && this.monitor.cores && this.monitor.cores.length) {
				groups.push({ title: 'Idle states of the cores, last minute', states: this.monitor.cores })
			}
			return groups
		},
		anyOff() {
			return Boolean(this.status && this.status.items.some(item => !item.saving))
		},
		anyChosen() {
			const cpu = (this.status && this.status.cpu) || {}
			return Boolean(this.status && (this.status.items.some(item => item.chosen) || cpu.chosen || cpu.governor_chosen || cpu.turbo_chosen))
		},
	},
	mounted() {
		this.call('', () => this.$api.sys.getPowerTuning())
	},
	methods: {
		icon(kind) {
			return kind === 'usb-controller' ? 'usb' : kind === 'sata-port' ? 'harddisk' : kind === 'system' ? 'cog-outline' : 'chip'
		},
		// the kernel's two settings have a name of ours; a device has the kernel's
		name(item) {
			return item.kind === 'system' ? this.$t(item.name) : item.name
		},
		hint(item) {
			if (item.id === 'sys:nmi_watchdog') {
				return this.$t('The kernel stops waking a processor core every few seconds to check for a lock-up. A hard lock-up is then no longer reported.')
			}
			if (item.id === 'sys:writeback') {
				return this.$t('Changed data waits up to 15 seconds instead of 5 before it goes to the disk: fewer wake-ups, and up to 15 seconds of work lost in a power cut.')
			}
			if (!item.saving) {
				return this.$t('Always on')
			}
			if (!item.chosen) {
				return this.$t('Already set by the system')
			}
			return item.status === 'suspended' ? this.$t('Asleep now') : this.$t('Sleeps when idle; awake now')
		},
		// what plugging something in takes, once the part sleeps
		warning(kind) {
			if (kind === 'sata-port') {
				return this.$t('A disk plugged into this port may not be seen: turn this off before plugging one in.')
			}
			return kind === 'usb-controller' ? this.$t('On some machines a device plugged in while it sleeps is not seen: turn this off if that happens.') : ''
		},
		preferenceLabel(name) {
			return { performance: 'Performance', balance_performance: 'Balanced, towards performance', balance_power: 'Balanced, towards saving', power: 'Power saving' }[name] || name
		},
		// every answer is the whole state again
		async call(busy, request) {
			this.busy = busy
			this.error = ''
			try {
				this.status = (await request()).data.data
			} catch (e) {
				const status = e?.response?.status
				// a core older than the feature answers 400 or 404 to the route
				this.error = !this.status && (status === 400 || status === 404)
					? this.$t('This needs a newer version of the system: update this box first.')
					: e?.response?.data?.message || String(e)
				// what the box really holds now, shown again: part of a change may have gone through
				if (this.status) {
					try {
						this.status = (await this.$api.sys.getPowerTuning()).data.data
					} catch {
						// the error above says enough
					}
					this.drawn++
				}
			} finally {
				this.busy = ''
			}
		},
		set(item, on) {
			return this.call(item.id, () => this.$api.sys.setPowerTuning({ id: item.id, on }))
		},
		prefer(preference) {
			return this.call('cpu', () => this.$api.sys.setPowerTuning({ preference }))
		},
		// every part offered at once: the same as each switch, so the same care is asked for
		confirmAll() {
			this.$buefy.dialog.confirm({
				title: this.$t('Turn everything on'),
				message: this.$t('Every part listed here will be allowed to sleep at once. If something stops working afterwards you will not know which one it was: put everything back, then try them one by one.'),
				confirmText: this.$t('Turn everything on'),
				cancelText: this.$t('Cancel'),
				type: 'is-warning',
				onConfirm: () => this.call('all', () => this.$api.sys.setPowerTuning({ all: true })),
			})
		},
		govern(governor) {
			return this.call('cpu', () => this.$api.sys.setPowerTuning({ governor }))
		},
		turbo(on) {
			return this.call('cpu', () => this.$api.sys.setPowerTuning({ turbo: on ? 'on' : 'off' }))
		},
		restore() {
			return this.call('restore', () => this.$api.sys.restorePowerTuning())
		},
	},
}
</script>

<style lang="scss" scoped>
.power-tuning-modal {
	// the day's power as one thin line
	._spark {
		display: block;
		width: 100%;
		height: 2.5rem;
		color: var(--casa-text-secondary);
	}

	// one idle state: its name, a bar, its share
	._share {
		display: grid;
		grid-template-columns: 3.5rem 1fr 3rem;
		align-items: center;
		gap: 0.5rem;
		font-size: 0.75rem;

		.progress {
			margin: 0;
		}

		._percent {
			text-align: right;
		}
	}
}
</style>
