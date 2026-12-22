<template>
	<section class="history-chart">
		<p class="has-text-weight-semibold">{{ unit || $t('Number') }}</p>
		<ul class="history-legend">
			<li v-for="(series, index) in items" :key="series.id"><span aria-hidden="true">{{ index % 2 ? '┄' : '━' }}</span> {{ series.label }}</li>
		</ul>
		<figure :aria-label="$t('Historical readings')" tabindex="0" role="img">
			<ApexChart :options="options" :series="plot" height="160" type="line" />
		</figure>
		<div v-for="series in items" :key="series.id" class="history-summary">
			<strong>{{ series.label }}</strong>
			<p>{{ $t('Last observation') }} {{ number(series.last?.value) }} <small v-if="series.last">{{ time(series.last.at) }}</small></p>
			<p v-if="series.lastAttempt && series.lastAttempt !== 'ok'" role="status">{{ $t('Source unavailable') }}</p>
			<p v-if="series.kind === 'gauge'">{{ $t('Min') }} {{ number(series.summary?.min) }} · {{ $t('Sample average') }} {{ number(series.summary?.mean) }} · {{ $t('Max') }} {{ number(series.summary?.max) }}</p>
		</div>
		<details>
			<summary>{{ $t('Show as a table') }}</summary>
			<div class="history-table">
				<table>
					<thead><tr><th scope="col">{{ $t('Time') }}</th><th v-for="series in items" :key="series.id" scope="col">{{ series.label }}</th></tr></thead>
					<tbody><tr v-for="row in rows" :key="row.x"><th scope="row">{{ time(row.x) }}</th><td v-for="(value, index) in row.values" :key="index">{{ number(value) }}</td></tr></tbody>
				</table>
			</div>
		</details>
	</section>
</template>

<script>
import { defineAsyncComponent } from 'vue'
import { chartPoints } from './historyData'

export default {
	components: { ApexChart: defineAsyncComponent(() => import('vue3-apexcharts')) },
	props: {
		data: { type: Object, required: true },
		items: { type: Array, required: true },
		unit: { type: String, required: true },
	},
	computed: {
		plot() {
			return this.items.map((s, i) => ({ name: String(i + 1), data: chartPoints(this.data, s) }))
		},
		options() {
			return {
				chart: { toolbar: { show: false }, animations: { enabled: false }, zoom: { enabled: false }, foreColor: 'currentColor' },
				stroke: { curve: this.items.map(s => s.kind === 'counter' ? 'stepline' : 'straight'), width: 2, dashArray: this.items.map((_, i) => i * 4) },
				legend: { show: false },
				tooltip: { enabled: false },
				dataLabels: { enabled: false },
				markers: { size: 1, strokeWidth: 0 },
				colors: ['#269d99', '#8179d4', '#d49138', '#a762b8'],
				xaxis: { type: 'datetime', min: this.data.from, max: this.data.to, labels: { datetimeUTC: false } },
				yaxis: { labels: { formatter: this.number }, ...(this.unit === '%' ? { min: Math.min(0, ...this.plot.flatMap(s => s.data.map(p => p.y ?? 0))), max: Math.max(100, ...this.plot.flatMap(s => s.data.map(p => p.y ?? 0))) } : {}) },
			}
		},
		rows() {
			const byIndex = new Map()
			for (const [j, series] of this.items.entries()) {
				for (const p of series.points || []) {
					const row = byIndex.get(p.i) || { x: this.data.from + (p.i + 0.5) * this.data.stepMs, values: Array.from({ length: this.items.length }).fill(null) }
					row.values[j] = p.v
					byIndex.set(p.i, row)
				}
			}
			return [...byIndex.values()].sort((a, b) => a.x - b.x)
		},
	},
	methods: {
		number(value) {
			return Number.isFinite(value) ? new Intl.NumberFormat((this.$i18n?.locale || 'en').replace('_', '-'), { maximumFractionDigits: 2 }).format(value) : '—'
		},
		time(ms) {
			return new Intl.DateTimeFormat((this.$i18n?.locale || 'en').replace('_', '-'), { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZoneName: 'shortOffset' }).format(ms)
		},
	},
}
</script>

<style scoped>
.history-chart { min-width: 0; margin-top: .75rem; }
.history-legend { display: flex; gap: .6rem; flex-wrap: wrap; list-style: none; }
.history-summary { margin: .4rem 0; font-size: 12px; }
.history-table { overflow: auto; max-height: 18rem; }
.history-table table { width: 100%; font-size: 12px; }
.history-table :is(th, td) { padding: .25rem; text-align: start; white-space: nowrap; }
.history-chart :deep(.apexcharts-text) { fill: currentColor; }
.history-chart :deep(.apexcharts-gridline) { stroke: currentColor; opacity: .25; }
.history-chart :deep(.apexcharts-series:nth-child(1) .apexcharts-line) { stroke: var(--dk-accent, currentColor); }
.is-high-contrast .history-chart :deep(.apexcharts-line) { stroke: currentColor; }
@media (forced-colors: active) {
	.history-chart :deep(.apexcharts-line) { stroke: CanvasText; }
}
</style>
