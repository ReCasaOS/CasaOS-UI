<template>
	<section class="tm-page">
		<header class="tm-head">
			<h2>{{ $t('Details') }}</h2>
			<input v-model="query" :aria-label="$t('Search')" class="tm-search" :placeholder="$t('Type a name to search')" type="search">
		</header>
		<p v-if="failed" class="tm-failed" role="status">
			{{ $t('The box did not answer: this list may be out of date. Asking again…') }}
		</p>
		<div class="tm-table-wrap">
			<table class="tm-table">
				<thead>
					<tr>
						<th v-for="col in columns" :key="col.key" :aria-sort="sort.key === col.key ? (sort.dir > 0 ? 'ascending' : 'descending') : 'none'" :class="{ 'is-num': col.num }" scope="col">
							<button class="tm-th dk-hover" type="button" @click="sortBy(col.key)">
								{{ $t(col.label) }}<span v-if="sort.key === col.key" aria-hidden="true" class="tm-arrow">{{ sort.dir > 0 ? '▲' : '▼' }}</span>
							</button>
						</th>
					</tr>
				</thead>
				<tbody>
					<tr v-for="row in rows" :key="row.key" :class="{ 'is-off': row.state !== 'running' }">
						<td class="tm-strong">
							{{ row.name }}
						</td>
						<td>{{ row.app }}</td>
						<td>{{ $t(KIND_WORDS[row.kind] || 'Container') }}</td>
						<td>{{ $t(STATE_WORDS[row.state] || 'Unknown') }}</td>
						<td class="is-num">
							{{ Number.isFinite(row.cpu) ? `${row.cpu.toFixed(1)}%` : '' }}
						</td>
						<td class="is-num">
							{{ Number.isFinite(row.memory) ? bytes(row.memory) : '' }}
						</td>
						<td class="is-num">
							{{ row.limit ? bytes(row.limit) : $t('No limit') }}
						</td>
						<td class="is-num">
							{{ uptime(row) }}
						</td>
					</tr>
				</tbody>
			</table>
			<p v-if="!rows.length && !failed" class="tm-empty">
				{{ query ? $t('Nothing matches “{query}”.', { query }) : loaded ? $t('Nothing is running.') : $t('Loading…') }}
			</p>
		</div>
	</section>
</template>

<script>
// The Details page: every container and virtual machine on its own line, with what it may use and
// how long it has been running, as the Windows Task Manager's Details page lists every process.
import { formatBytes } from '../stats/format'
import { detailRows, upFor } from './model'

const STATE_WORDS = { running: 'Running', paused: 'Paused', crashed: 'Crashed', stopped: 'Stopped', unknown: 'Unknown' }
const KIND_WORDS = { 'app-container': 'App container', 'container': 'Container', 'vm': 'Virtual machine' }
const COLUMNS = [
	{ key: 'name', label: 'Name' },
	{ key: 'app', label: 'App' },
	{ key: 'kind', label: 'Type' },
	{ key: 'state', label: 'Status' },
	{ key: 'cpu', label: 'CPU', num: true },
	{ key: 'memory', label: 'Memory', num: true },
	{ key: 'limit', label: 'Memory limit', num: true },
	{ key: 'started', label: 'Running for', num: true },
]

export default {
	name: 'DetailsPage',
	props: {
		items: { type: Array, required: true },
		cores: { type: Number, default: 0 },
		now: { type: Number, required: true },
		loaded: { type: Boolean, default: false },
		failed: { type: Boolean, default: false }, // the last reading of the list did not come whole
	},
	data() {
		return { query: '', sort: { key: 'name', dir: 1 }, columns: COLUMNS, STATE_WORDS, KIND_WORDS }
	},
	computed: {
		rows() {
			const q = this.query.trim().toLocaleLowerCase()
			const { key, dir } = this.sort
			const value = (row) => {
				if (key === 'started')
					return row.started ? -Date.parse(row.started) : null
				return row[key]
			}
			return detailRows(this.items, this.cores)
				.filter(row => !q || row.name.toLocaleLowerCase().includes(q) || row.app.toLocaleLowerCase().includes(q))
				.sort((a, b) => {
					const x = value(a)
					const y = value(b)
					if (x === null || x === undefined)
						return y === null || y === undefined ? a.name.localeCompare(b.name) : 1
					if (y === null || y === undefined)
						return -1
					return (typeof x === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true })) * dir
				})
		},
	},
	methods: {
		sortBy(key) {
			this.sort = this.sort.key === key ? { key, dir: -this.sort.dir } : { key, dir: ['cpu', 'memory', 'limit', 'started'].includes(key) ? -1 : 1 }
		},
		uptime(row) {
			if (row.state !== 'running')
				return ''
			const up = upFor(row.started, this.now)
			if (!up)
				return ''
			if (up.d)
				return this.$t('{d} d {h} h', up)
			if (up.h)
				return this.$t('{h} h {m} min', up)
			return this.$t('{m} min', up)
		},
		bytes: formatBytes,
	},
}
</script>

<style scoped>
.tm-page {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
}

.tm-head {
	display: flex;
	align-items: center;
	gap: 14px;
	padding: 14px 18px 10px;
}

.tm-head h2 {
	margin: 0;
	font-size: 17px;
	font-weight: 600;
}

.tm-search {
	flex: 1;
	max-width: 320px;
	padding: 6px 12px;
	border: 1px solid rgb(var(--dk-ink) / 0.18);
	border-radius: 6px;
	background: rgb(var(--dk-well) / 0.5);
	color: inherit;
	font: inherit;
}

.tm-table-wrap {
	flex: 1;
	min-height: 0;
	overflow: auto;
	padding: 0 8px 12px;
}

.tm-table {
	width: 100%;
	border-collapse: collapse;
	font-size: 13px;
}

.tm-table thead th {
	position: sticky;
	top: 0;
	padding: 0;
	background: rgb(var(--dk-panel, 20 26 40) / 0.96);
	border-bottom: 1px solid rgb(var(--dk-ink) / 0.12);
	text-align: left;
	font-weight: 400;
}

.tm-th {
	width: 100%;
	padding: 7px 10px;
	border: 0;
	background: transparent;
	color: var(--dk-secondary);
	font: inherit;
	text-align: inherit;
	white-space: nowrap;
}

.tm-arrow {
	margin-left: 4px;
	font-size: 9px;
}

.tm-table td {
	padding: 5px 10px;
	white-space: nowrap;
	border-bottom: 1px solid rgb(var(--dk-ink) / 0.04);
}

.tm-table tbody tr:hover td {
	background: rgb(var(--dk-ink) / 0.05);
}

.is-off td {
	opacity: 0.6;
}

.tm-strong {
	font-weight: 500;
}

.is-num {
	text-align: right;
	font-variant-numeric: tabular-nums;
}

.tm-failed {
	margin: 0 16px 8px;
	padding: 6px 10px;
	border-radius: 6px;
	background: rgb(var(--dk-warn, 220 150 40) / 0.16);
	font-size: 0.85rem;
}

.tm-empty {
	padding: 30px;
	text-align: center;
	color: var(--dk-secondary);
}
</style>
