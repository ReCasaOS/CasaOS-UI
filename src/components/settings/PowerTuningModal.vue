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
						<b-field :label="$t('Processor: energy or performance')" class="mb-1">
							<b-select :key="drawn" :disabled="Boolean(busy)" :model-value="status.cpu.preference" size="is-small" @update:model-value="prefer">
								<option v-for="name in status.cpu.available" :key="name" :value="name">{{ $t(preferenceLabel(name)) }}</option>
							</b-select>
						</b-field>
						<p class="_hint">{{ $t('How the processor weighs speed against power. The gain is small on most machines.') }}</p>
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
		anyOff() {
			return Boolean(this.status && this.status.items.some(item => !item.saving))
		},
		anyChosen() {
			return Boolean(this.status && (this.status.items.some(item => item.chosen) || (this.status.cpu && this.status.cpu.chosen)))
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
		restore() {
			return this.call('restore', () => this.$api.sys.restorePowerTuning())
		},
	},
}
</script>
