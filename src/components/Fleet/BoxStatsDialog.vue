<template>
	<!-- A box's own Statistics history (its CPU, memory, disk and network curves), read from the box through the
		relay: the master stores nothing. -->
	<div class="modal-card box-stats-dialog">
		<header class="modal-card-head has-tile">
			<span aria-hidden="true" class="_tile"><b-icon icon="chart-box-outline" /></span>
			<div class="_text">
				<h3 class="title is-header">{{ $t('Statistics of {name}', { name: box.name }) }}</h3>
			</div>
		</header>

		<section class="modal-card-body">
			<div class="box-stats-toolbar">
				<div :aria-label="$t('Period')" class="box-stats-ranges" role="group">
					<button v-for="r in RANGES" :key="r.id" :aria-pressed="String(r.id === range)" :class="{ 'is-active': r.id === range }" type="button" @click="setRange(r.id)">{{ $t(r.label) }}</button>
				</div>
				<button class="button is-small is-rounded" type="button" @click="load">{{ $t('Refresh') }}</button>
			</div>

			<p v-if="state === 'offline'" class="box-stats-note" role="status">{{ $t('The box is not answering the master: its figures come back as soon as it does.') }}</p>
			<div v-else-if="state === 'error'" class="box-stats-note" role="status">
				<span>{{ $t('The measurements could not be read.') }}</span>
				<button class="button is-small is-rounded ml-2" type="button" @click="load">{{ $t('Retry') }}</button>
			</div>
			<p v-else-if="data && !charts.length" class="box-stats-note">{{ $t('No data for this period') }}</p>
			<div v-else-if="data" class="box-stats-charts">
				<stats-chart v-for="chart in charts"
					:key="chart.id"
					:chart="chart"
					:locale="locale"
					:range="range"
					:scale="data.scale || null"
					@toggle="toggle" />
			</div>
			<b-loading :active="state === 'loading' && !data" :is-full-page="false" />
		</section>

		<footer class="modal-card-foot is-flex is-justify-content-flex-end">
			<b-button :label="$t('Close')" rounded @click="$emit('close')" />
		</footer>
	</div>
</template>

<script>
import { fleetApi } from '@/service/fleet'
import StatsChart from '../Stats/StatsChart.vue'
import { buildCharts } from '../Stats/statsData'
import { localeTag } from '../Stats/statsFormat'
import { failureCode } from './fleetData'

const RANGES = [
	{ id: 'live', label: 'Live' },
	{ id: '15m', label: '15 min' },
	{ id: '1h', label: '1 h' },
	{ id: '24h', label: '24 h' },
	{ id: '7d', label: '7 days' },
]

// The curves a box's card is about; the others of the machine (processes, graphics card...) stay on its own page.
const SHOWN = ['cpu', 'memory', 'network', 'disk', 'fs']

export default {
	name: 'BoxStatsDialog',
	components: { StatsChart },
	props: {
		// { id, name }
		box: { type: Object, required: true },
	},
	emits: ['close'],
	data() {
		return {
			RANGES,
			range: 'live',
			// loading | ok | offline | error
			state: 'loading',
			data: null,
			hidden: [],
			// the newest read: an older answer never replaces a newer one
			ticket: 0,
		}
	},
	computed: {
		locale() {
			return localeTag(this.$i18n.locale)
		},
		charts() {
			return buildCharts(this.data, { range: this.range, hidden: new Set(this.hidden), kind: 'host', locale: this.locale, t: (key, params) => this.$t(key, params) }).filter(c => SHOWN.includes(c.id))
		},
	},
	created() {
		this.load()
	},
	methods: {
		setRange(id) {
			if (id !== this.range) {
				this.range = id
				this.data = null
				this.load()
			}
		},
		toggle(key) {
			this.hidden = this.hidden.includes(key) ? this.hidden.filter(k => k !== key) : [...this.hidden, key]
		},
		// the box's own route, answered in the core's envelope: {success, message, data}
		async load() {
			const ticket = ++this.ticket
			this.state = 'loading'
			try {
				const res = await fleetApi.relay(this.box.id, 'get', '/v1/sys/stats/host', { params: { range: this.range } })
				if (ticket === this.ticket) {
					this.data = res?.data?.data ?? null
					this.state = this.data ? 'ok' : 'error'
				}
			} catch (e) {
				if (ticket === this.ticket) {
					this.data = null
					this.state = failureCode(e) === 'offline' ? 'offline' : 'error'
				}
			}
		},
	},
}
</script>

<style lang="scss" scoped>
.box-stats-dialog {
	width: min(60rem, 100vw);
	--stats-accent-fill: hsl(216, 90%, 40%);
}

.box-stats-toolbar {
	display: flex;
	flex-wrap: wrap;
	gap: 0.5rem;
	align-items: center;
	margin-bottom: 0.75rem;
}

.box-stats-ranges {
	display: inline-flex;
	border: 1px solid var(--casa-border);
	border-radius: 1rem;

	button {
		min-height: 2rem;
		padding: 0.25rem 0.75rem;
		border: 0;
		border-radius: 1rem;
		background: transparent;
		color: inherit;
		font-size: 0.75rem;
		cursor: pointer;

		@media (max-width: 600px) {
			min-height: 2.75rem;
		}

		&:focus-visible {
			outline: 2px solid var(--stats-accent-fill);
			outline-offset: -2px;
		}

		&.is-active {
			background: var(--stats-accent-fill);
			color: #fff;
		}
	}
}

.box-stats-note {
	padding: 0.875rem;
	border: 1px solid rgba(248, 113, 113, 0.3);
	border-radius: 0.625rem;
	background: rgba(248, 113, 113, 0.1);
	font-size: 0.8125rem;
}

.box-stats-charts {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(min(100%, 22rem), 1fr));
	gap: 0.75rem;
	min-height: 8rem;
}
</style>
