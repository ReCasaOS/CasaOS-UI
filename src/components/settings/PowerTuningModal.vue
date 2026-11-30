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
				<p class="_has-text-gray is-size-7 mb-3">
					{{ $t('Each switch lets one part of this machine sleep when it is idle. Nothing is turned on by itself: try one, see that everything still works, then the next. A switch turned off puts the part back as it was.') }}
				</p>

				<section v-if="status.items.length" class="settings-card has-anatomy mb-3">
					<div class="_body pt-2">
						<div class="_rows">
							<div v-for="item in status.items" :key="item.id" class="_row">
								<span :class="item.saving ? 'is-ok' : 'is-plain'" class="_tile _small" aria-hidden="true"><b-icon :icon="icon(item.kind)" size="is-small" /></span>
								<div class="_grow">
									<p class="has-text-weight-medium">{{ item.name }}</p>
									<p class="_hint">{{ hint(item) }}</p>
								</div>
								<b-switch :disabled="busy === item.id" :model-value="item.saving" size="is-small" @update:model-value="set(item, $event)" />
							</div>
						</div>
					</div>
				</section>
				<p v-else class="_has-text-gray is-size-7 mb-3">{{ $t('This machine offers no part that can be put to sleep from here.') }}</p>

				<section v-if="status.cpu" class="settings-card has-anatomy mb-3">
					<div class="_body pt-3">
						<b-field :label="$t('Processor: energy or performance')" class="mb-1">
							<b-select :disabled="busy === 'cpu'" :model-value="status.cpu.preference" size="is-small" @update:model-value="prefer">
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
			<b-button v-if="anyChosen" :loading="busy === 'restore'" rounded size="is-small" @click="restore">{{ $t('Put everything back') }}</b-button>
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
		return { status: null, error: '', busy: '' }
	},
	computed: {
		watts() {
			const w = this.status && this.status.package_watts
			return typeof w === 'number' ? w.toFixed(2) : ''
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
			return kind === 'usb-controller' ? 'usb' : kind === 'sata-port' ? 'harddisk' : 'chip'
		},
		hint(item) {
			if (!item.saving) {
				return this.$t('Always on')
			}
			return item.status === 'suspended' ? this.$t('Asleep now') : this.$t('Sleeps when idle; awake now')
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
		restore() {
			return this.call('restore', () => this.$api.sys.restorePowerTuning())
		},
	},
}
</script>
