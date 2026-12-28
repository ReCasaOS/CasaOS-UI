<template>
	<section class="tm-page">
		<header class="tm-head">
			<h2>{{ $t('Processes') }}</h2>
			<input v-model="query" :aria-label="$t('Search')" class="tm-search" :placeholder="$t('Type a name to search')" type="search">
			<div v-if="canWrite" class="tm-actions">
				<button class="tm-act dk-hover" type="button" @click="$emit('install')">
					<svg aria-hidden="true" height="15" viewBox="0 0 24 24" width="15"><path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2" /></svg>
					{{ $t('Run new task') }}
				</button>
				<button class="tm-act dk-hover" :disabled="!selectedApp || selected.state !== 'running' || Boolean(selected.busy)" type="button" @click="act('restart')">
					<svg aria-hidden="true" height="15" viewBox="0 0 24 24" width="15"><path d="M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" /></svg>
					{{ $t('Restart') }}
				</button>
				<button v-if="selectedApp && selected.state !== 'running'" class="tm-act dk-hover" type="button" @click="act('start')">
					<svg aria-hidden="true" height="15" viewBox="0 0 24 24" width="15"><path d="M7 5v14l11-7z" fill="currentColor" /></svg>
					{{ $t('Start') }}
				</button>
				<button v-else class="tm-act dk-hover" :disabled="!selectedApp" type="button" @click="act('stop')">
					<svg aria-hidden="true" height="15" viewBox="0 0 24 24" width="15"><circle cx="12" cy="12" fill="none" r="8.5" stroke="currentColor" stroke-width="2" /><path d="m6 6 12 12" stroke="currentColor" stroke-width="2" /></svg>
					{{ $t('End task') }}
				</button>
			</div>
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
								<span v-if="col.total !== undefined" class="tm-total">{{ col.total }}</span>
								<span>{{ $t(col.label) }}<span v-if="sort.key === col.key" aria-hidden="true" class="tm-arrow">{{ sort.dir > 0 ? '▲' : '▼' }}</span></span>
							</button>
						</th>
					</tr>
				</thead>
				<tbody v-for="group in shown" :key="group.id">
					<tr class="tm-group">
						<th colspan="4" scope="rowgroup">
							{{ $t(group.label, { n: group.rows.length }) }}
						</th>
					</tr>
					<template v-for="row in group.rows" :key="row.key">
						<tr :aria-selected="selectedKey === row.key" class="tm-row" :class="{ 'is-selected': selectedKey === row.key, 'is-off': row.state !== 'running' }" tabindex="0"
							@click="selectedKey = row.key" @contextmenu.prevent.stop="menu(row, $event)" @dblclick="open(row)" @keydown.enter="open(row)"
							@keydown.left="expanded[row.key] = false" @keydown.right="expanded[row.key] = true">
							<td class="tm-name">
								<button v-if="row.children.length" :aria-expanded="Boolean(expanded[row.key])" :aria-label="$t(expanded[row.key] ? 'Collapse' : 'Expand')" class="tm-twist dk-hover"
									type="button" @click.stop="expanded[row.key] = !expanded[row.key]">
									<svg aria-hidden="true" :class="{ 'is-open': expanded[row.key] }" height="10" viewBox="0 0 10 10" width="10"><path d="M3.5 2 7 5l-3.5 3" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.5" /></svg>
								</button>
								<span v-else class="tm-twist-space"></span>
								<AppTile v-if="row.app" :app="row.app" :size="20" />
								<span v-else aria-hidden="true" class="tm-glyph">{{ row.kind === 'vm' ? '▣' : '◇' }}</span>
								<span class="tm-title">{{ row.title }}</span>
								<span v-if="row.children.length > 1" class="tm-count">({{ row.children.length }})</span>
							</td>
							<td class="tm-state">
								<span aria-hidden="true" class="tm-dot" :class="`is-${dotOf(row)}`"></span>{{ stateWords(row) }}
								<span v-if="row.app && errors[row.name]" class="tm-error">{{ errors[row.name] }}</span>
							</td>
							<td class="is-num tm-figure" :style="shade(row.cpu)">
								{{ percent(row.cpu) }}
							</td>
							<td class="is-num tm-figure" :style="shade(memShare(row.memory))">
								{{ bytes(row.memory) }}
							</td>
						</tr>
						<template v-if="expanded[row.key]">
							<tr v-for="child in row.children" :key="child.key" class="tm-row is-child" :class="{ 'is-off': child.state !== 'running' }">
								<td class="tm-name">
									<span class="tm-twist-space"></span><span class="tm-twist-space"></span>
									<span aria-hidden="true" class="tm-glyph">◇</span>
									<span class="tm-title">{{ child.title }}</span>
								</td>
								<td class="tm-state">
									<span aria-hidden="true" class="tm-dot" :class="`is-${dotOf(child)}`"></span>{{ stateWords(child) }}
								</td>
								<td class="is-num tm-figure" :style="shade(child.cpu)">
									{{ percent(child.cpu) }}
								</td>
								<td class="is-num tm-figure" :style="shade(memShare(child.memory))">
									{{ bytes(child.memory) }}
								</td>
							</tr>
						</template>
					</template>
				</tbody>
			</table>
			<p v-if="!shown.length && !failed" class="tm-empty">
				{{ query ? $t('Nothing matches “{query}”.', { query }) : loaded ? $t('Nothing is running.') : $t('Loading…') }}
			</p>
		</div>
	</section>
</template>

<script>
// The Processes page: the apps (each with its containers), the virtual machines and the other
// containers, what each uses now, and the means to end, start and restart an app. As on Windows:
// click a heading to sort, double-click to open, right-click for the rest, the busiest cells shaded.
import { formatBytes } from '../stats/format'
import AppTile from '../ui/AppTile.vue'
import { managesState } from '../ui/menus'
import { filterRows, heat, processGroups, sortRows } from './model'

const STATE_WORDS = { running: 'Running', paused: 'Paused', crashed: 'Crashed', stopped: 'Stopped', unknown: 'Unknown' }

export default {
	name: 'ProcessesPage',
	components: { AppTile },
	props: {
		items: { type: Array, required: true }, // the stats list's items
		catalog: { type: Array, required: true }, // the account's DesktopApps
		sample: { type: Object, default: null }, // the box's figures now
		cores: { type: Number, default: 0 },
		memTotal: { type: Number, default: 0 },
		busy: { type: Object, required: true }, // { restarting: Set, updating: Set }
		errors: { type: Object, default: () => ({}) }, // app name → what went wrong
		canWrite: { type: Boolean, default: false },
		loaded: { type: Boolean, default: false },
		failed: { type: Boolean, default: false }, // the last reading of the list did not come whole
	},
	emits: ['manage', 'menu', 'open', 'openTool', 'install'],
	data() {
		return { query: '', sort: { key: 'name', dir: 1 }, selectedKey: null, expanded: {} }
	},
	computed: {
		groups() {
			return processGroups({ items: this.items, apps: this.catalog, cores: this.cores, restarting: this.busy.restarting, recreating: this.busy.recreating, updating: this.busy.updating })
		},
		shown() {
			return this.groups
				.map(group => ({ ...group, rows: sortRows(filterRows(group.rows, this.query), this.sort) }))
				.filter(group => group.rows.length)
		},
		selected() {
			for (const group of this.groups) {
				const row = group.rows.find(r => r.key === this.selectedKey)
				if (row)
					return row
			}
			return null
		},
		// Start, End task and Restart: only for an app the box can do them to, as its menu says
		selectedApp() {
			const app = this.selected?.app
			return managesState(app) ? app : null
		},
		columns() {
			const s = this.sample
			return [
				{ key: 'name', label: 'Name' },
				{ key: 'state', label: 'Status' },
				{ key: 'cpu', label: 'CPU', num: true, total: s ? `${Math.round(s.cpu.percent)}%` : '' },
				{ key: 'memory', label: 'Memory', num: true, total: s ? `${Math.round(s.mem.percent)}%` : '' },
			]
		},
	},
	methods: {
		sortBy(key) {
			// as on Windows: names A to Z first, figures most first
			this.sort = this.sort.key === key ? { key, dir: -this.sort.dir } : { key, dir: key === 'cpu' || key === 'memory' ? -1 : 1 }
		},
		act(what) {
			if (this.selectedApp)
				this.$emit('manage', this.selectedApp, what)
		},
		open(row) {
			if (row.app)
				this.$emit('open', row.app)
			else if (row.kind === 'vm')
				this.$emit('openTool', 'vms')
		},
		menu(row, event) {
			this.selectedKey = row.key
			if (row.app)
				this.$emit('menu', row.app, { x: event.clientX, y: event.clientY })
		},
		stateWords(row) {
			if (row.busy === 'recreating')
				return this.$t('Recreating…')
			if (row.busy === 'restarting')
				return this.$t('Restarting…')
			if (row.busy === 'updating')
				return this.$t('Updating…')
			return this.$t(STATE_WORDS[row.state] || 'Unknown')
		},
		dotOf(row) {
			if (row.busy)
				return 'busy'
			return { running: 'on', crashed: 'bad', paused: 'busy' }[row.state] || 'off'
		},
		memShare(memory) {
			return this.memTotal > 0 && Number.isFinite(memory) ? memory / this.memTotal * 100 : null
		},
		shade(share) {
			const h = heat(share)
			return h ? { '--tm-heat': h } : null
		},
		percent(value) {
			return Number.isFinite(value) ? `${value.toFixed(1)}%` : ''
		},
		bytes(value) {
			return Number.isFinite(value) ? formatBytes(value) : ''
		},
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
	flex-wrap: wrap;
	gap: 10px 14px;
	padding: 14px 18px 10px;
}

.tm-head h2 {
	margin: 0;
	font-size: 17px;
	font-weight: 600;
}

.tm-search {
	flex: 1;
	min-width: 140px;
	max-width: 320px;
	padding: 6px 12px;
	border: 1px solid rgb(var(--dk-ink) / 0.18);
	border-radius: 6px;
	background: rgb(var(--dk-well) / 0.5);
	color: inherit;
	font: inherit;
}

.tm-actions {
	display: flex;
	gap: 4px;
	margin-left: auto;
}

.tm-act {
	display: inline-flex;
	align-items: center;
	gap: 7px;
	padding: 6px 11px;
	border: 0;
	border-radius: 6px;
	background: transparent;
	color: inherit;
	font: inherit;
	white-space: nowrap;
}

.tm-act:disabled {
	opacity: 0.4;
	pointer-events: none;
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
	z-index: 1;
	padding: 0;
	background: rgb(var(--dk-panel, 20 26 40) / 0.96);
	border-bottom: 1px solid rgb(var(--dk-ink) / 0.12);
	text-align: left;
	font-weight: 400;
}

.tm-th {
	width: 100%;
	display: flex;
	flex-direction: column;
	gap: 1px;
	padding: 6px 10px;
	border: 0;
	background: transparent;
	color: var(--dk-secondary);
	font: inherit;
	text-align: inherit;
}

.is-num .tm-th {
	align-items: flex-end;
}

.tm-total {
	color: rgb(var(--dk-ink));
	font-size: 15px;
	font-variant-numeric: tabular-nums;
}

.tm-arrow {
	margin-left: 4px;
	font-size: 9px;
}

.tm-group th {
	padding: 12px 10px 4px;
	color: var(--dk-secondary);
	font-weight: 600;
	text-align: left;
}

.tm-row td {
	padding: 5px 10px;
	white-space: nowrap;
	border-bottom: 1px solid rgb(var(--dk-ink) / 0.04);
}

/* over the shading of the figures, not instead of it */
.tm-row:hover td {
	box-shadow: inset 0 0 0 999px rgb(var(--dk-ink) / 0.05);
}

.tm-row.is-selected td {
	box-shadow: inset 0 0 0 999px var(--dk-accent-soft);
}

.tm-row:focus-visible {
	outline: 2px solid var(--dk-accent);
	outline-offset: -2px;
}

.tm-row.is-off .tm-title {
	opacity: 0.6;
}

.tm-name {
	display: flex;
	align-items: center;
	gap: 8px;
	min-width: 220px;
}

.tm-twist {
	width: 18px;
	height: 18px;
	display: grid;
	place-items: center;
	padding: 0;
	border: 0;
	border-radius: 4px;
	background: transparent;
	color: inherit;
}

.tm-twist svg {
	transition: transform 0.12s;
}

.tm-twist svg.is-open {
	transform: rotate(90deg);
}

.tm-twist-space {
	width: 18px;
	flex: none;
}

.tm-glyph {
	width: 20px;
	text-align: center;
	color: var(--dk-secondary);
}

.tm-count {
	color: var(--dk-secondary);
}

.tm-state {
	color: var(--dk-secondary);
}

.tm-dot {
	display: inline-block;
	width: 7px;
	height: 7px;
	margin-right: 7px;
	border-radius: 50%;
	vertical-align: 1px;
	background: var(--dk-muted);
}

.tm-dot.is-on {
	background: var(--dk-ok, #3ecf8e);
}

.tm-dot.is-busy {
	background: var(--dk-warn, #f2b54a);
}

.tm-dot.is-bad {
	background: var(--dk-bad, #ff6b6b);
}

.tm-error {
	margin-left: 8px;
	color: var(--dk-bad, #ff6b6b);
}

.is-num {
	text-align: right;
	font-variant-numeric: tabular-nums;
}

/* the busier, the deeper the amber, as Windows shades its busiest cells */
.tm-figure {
	min-width: 96px;
	background-color: rgb(255 184 28 / calc(var(--tm-heat, 0) * 0.42));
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
