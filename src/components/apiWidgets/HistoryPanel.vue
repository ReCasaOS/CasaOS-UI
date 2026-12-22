<template>
	<div class="history-panel">
		<p v-if="error" role="alert">{{ error }}</p>
		<template v-if="config">
			<div class="history-controls">
				<button v-for="period in ranges" :key="period" :aria-pressed="String(choice.range === period)" type="button" :disabled="saving" @click="save({ range: period })">{{ period }}</button>
			</div>
			<div class="history-controls">
				<button v-for="series in choices" :key="series.id" :aria-pressed="String(choice.series.includes(series.id))" type="button" :disabled="saving" @click="toggle(series.id)">{{ series.label }}</button>
			</div>
			<div v-if="choices.length" class="history-controls">
				<label><input :checked="choice.inline" :disabled="saving || !choice.series.length" type="checkbox" @change="save({ inline: $event.target.checked })"> {{ $t('Show trend on card') }}</label>
				<label v-if="choice.inline">{{ $t('Primary series') }}
					<select :value="choice.primary" :disabled="saving" @change="save({ primary: $event.target.value })">
						<option v-for="series in choices.filter(s => choice.series.includes(s.id))" :key="series.id" :value="series.id">{{ series.label }}</option>
					</select>
				</label>
			</div>
			<p v-if="config.state === 'paused'" role="status">{{ $t('Recording paused') }}</p>
			<p v-if="data?.retentionLimited">{{ $t('Only part of this period is retained.') }}</p>
			<p v-if="data && !data.series?.some(s => s.summary?.n > 0)" role="status">{{ $t('No data for this period') }}</p>
			<p v-if="!choices.length">{{ $t('No recorded series') }}</p>
			<HistoryChart v-for="group in groups" :key="group.unit" :data="data" :items="group.items" :unit="group.unit" />
		</template>
	</div>
</template>

<script>
import HistoryChart from './HistoryChart.vue'
import { seriesChoices } from './historyData'
import { chartChanges, configFor, historyFor, historySession, preferencesFor, ranges, savedPreference, savePreference } from './historyPreferences'

export default {
	components: { HistoryChart },
	props: {
		id: { type: String, required: true },
		card: { type: Object, default: null },
	},
	data: () => ({ config: null, data: null, choice: { range: '24h', series: [], primary: '', inline: false }, serial: 0, error: '', saving: false, ranges }),
	computed: {
		identity() { return [this.$store?.state?.user?.username, this.$store?.getters?.isAdmin, this.$store?.state?.roleConfirmed].join(':') },
		changes() { return chartChanges.value },
		choices() { return seriesChoices(this.config) },
		groups() {
			const groups = new Map()
			for (const s of this.data?.series || []) {
				const label = this.choices.find(c => c.id === s.id)?.label || s.id
				const items = groups.get(s.unit || '') || []
				items.push({ ...s, label })
				groups.set(s.unit || '', items)
			}
			return [...groups].map(([unit, items]) => ({ unit, items }))
		},
	},
	watch: {
		id: 'load',
		card: 'load',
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
			const scope = historySession(this.$store)
			if (!scope) {
				this.config = this.data = null
				return
			}
			if (document.hidden)
				return
			try {
				const [{ data: config }] = await Promise.all([configFor(scope, this.id), preferencesFor(scope, this.$api.users)])
				if (serial !== this.serial || scope !== historySession(this.$store))
					return
				this.config = config
				const choice = savedPreference(`custom:${this.id}`)
				const ids = this.choices.map(s => s.id)
				choice.series = choice.series.filter(id => ids.includes(id))
				if (!choice.series.length && !choice.primary)
					choice.series = ids.slice(0, 4)
				choice.primary = choice.series.includes(choice.primary) ? choice.primary : choice.series[0] || ''
				this.choice = choice
				const { data } = choice.series.length ? await historyFor(scope, this.id, config.revision, choice.series, choice.range, 144) : { data: null }
				if (serial !== this.serial || scope !== historySession(this.$store))
					return
				this.data = data
				this.error = ''
			} catch {
				if (serial === this.serial) {
					this.data = null
					this.error = this.$t('Historical readings could not be loaded.')
				}
			}
		},
		toggle(id) {
			const series = this.choice.series.includes(id) ? this.choice.series.filter(s => s !== id) : [...this.choice.series, id]
			if (!series.length || series.length > 4)
				return
			this.save({ series, primary: series.includes(this.choice.primary) ? this.choice.primary : series[0] })
		},
		async save(change) {
			this.saving = true
			try {
				await savePreference(historySession(this.$store), this.$api.users, `custom:${this.id}`, { ...this.choice, ...change })
				await this.load()
			} catch {
				this.error = this.$t('Chart preferences could not be saved.')
			} finally {
				this.saving = false
			}
		},
	},
}
</script>

<style scoped>
.history-panel { min-width: 0; padding-block: .5rem; }
.history-controls { display: flex; flex-wrap: wrap; align-items: center; gap: .3rem; margin-block: .2rem; }
.history-controls :is(button, label, select) { color: inherit; background: transparent; padding: 6px; min-height: 44px; border: 1px solid currentColor; border-radius: 6px; }
.history-controls button { min-width: 44px; }
.history-controls button[aria-pressed=true] { outline: 2px solid currentColor; outline-offset: -3px; font-weight: 600; }
.history-controls select { color: var(--dk-text, #222); background: rgb(var(--dk-panel, 255 255 255)); max-width: 100%; }
</style>
