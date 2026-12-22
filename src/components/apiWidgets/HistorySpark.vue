<template>
	<span v-if="path" class="history-spark" :aria-label="`${label} · ${range}`" role="img">
		<svg aria-hidden="true" viewBox="0 0 100 28" preserveAspectRatio="none">
			<path :d="path" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke" />
		</svg>
		<small>{{ range }}</small>
	</span>
</template>

<script>
import { primarySeries, sparkPath } from './historyData'
import { capability, chartChanges, configFor, historyFor, historySession, preferencesFor, savedPreference } from './historyPreferences'

export default {
	props: {
		id: { type: String, required: true },
		card: { type: Object, default: null },
		rowLabel: { type: String, default: undefined },
	},
	data: () => ({ path: '', range: '', label: '', serial: 0 }),
	computed: {
		identity() {
			return [this.$store?.state?.user?.username, this.$store?.getters?.isAdmin, this.$store?.state?.roleConfirmed].join(':')
		},
		changes() {
			return chartChanges.value
		},
	},
	watch: {
		id: 'load',
		card: 'load',
		rowLabel: 'load',
		identity: 'load',
		changes: 'load',
	},
	mounted() {
		window.addEventListener('storage', this.load)
		document.addEventListener('visibilitychange', this.load)
		this.load()
	},
	beforeUnmount() {
		window.removeEventListener('storage', this.load)
		document.removeEventListener('visibilitychange', this.load)
		this.serial++
	},
	methods: {
		async load() {
			const serial = ++this.serial
			this.path = ''
			const scope = historySession(this.$store)
			if (!scope || !this.card || document.hidden)
				return
			try {
				await preferencesFor(scope, this.$api.users)
				const choice = savedPreference(`custom:${this.id}`)
				if (!choice.inline || !(await capability(scope))?.data)
					return
				const { data: config } = await configFor(scope, this.id)
				const series = primarySeries(config, choice, this.card, this.rowLabel)
				if (!series)
					return
				const { data } = await historyFor(scope, this.id, config.revision, [series.id], choice.range, 36)
				if (serial !== this.serial || scope !== historySession(this.$store))
					return
				this.path = sparkPath(data, data.series[0])
				this.range = choice.range
				this.label = series.label
			} catch {
				// The existing card must stay readable, including on an older box.
			}
		},
	},
}
</script>

<style scoped>
.history-spark { display: flex; align-items: center; gap: .3rem; width: 100%; max-width: 140px; min-width: 0; min-height: 22px; color: var(--dk-accent, currentColor); margin: 0 auto; }
.history-spark svg { display: block; width: 0; min-width: 32px; height: 22px; flex: 1 1 0; }
.history-spark small { flex: 0 0 auto; font-size: 10px; white-space: nowrap; }
</style>
