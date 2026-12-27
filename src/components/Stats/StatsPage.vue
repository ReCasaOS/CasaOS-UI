<template>
	<div class="modal-card stats-page touch-targets">
		<header class="modal-card-head has-tile">
			<span aria-hidden="true" class="_tile"><b-icon icon="chart-box-outline" /></span>
			<div class="is-flex is-align-items-center is-flex-grow-1">
				<h3 ref="title" class="title is-header mb-0 mr-2" tabindex="-1">{{ $t('Statistics') }}</h3>
			</div>
			<NewTabButton :params="{ item: selectedKey }" page="stats" />
			<button :aria-label="$t('Close')" class="close-button ml-2" type="button" @click="$emit('close')">
				<b-icon icon="close-outline" pack="casa" />
			</button>
		</header>

		<section class="modal-card-body">
			<b-loading :active="loading" :is-full-page="false"></b-loading>

			<div class="stats-split">
				<div class="stats-side">
					<!-- wide windows: buttons grouped by kind -->
					<nav :aria-label="$t('Statistics items')" class="stats-list">
						<div v-for="group in groups" :key="group.id" class="stats-group">
							<h3 class="stats-group-title">{{ $t(group.label) }}</h3>
							<app-tree v-if="group.id === 'containers'" v-model:open="openApps" :apps="apps">
								<template #app="{ app }">
									<button :aria-pressed="String(keyOf(app) === selectedKey)"
										:class="{ 'is-selected': keyOf(app) === selectedKey, 'is-stale': columns.app_management.state === 'error' }"
										class="stats-item"
										type="button"
										@click="select(keyOf(app))">
										<span class="app-tree-label">
											<img :src="app.icon || defaultIcon" alt="" class="app-tree-icon" @error="$event.target.src = defaultIcon">
											<span :class="`state-${app.state}`" aria-hidden="true" class="stats-dot"></span>
										</span>
										<span class="is-sr-only">{{ stateWord(app.state, app.kind) }}</span>
										<span v-if="columns.app_management.state === 'error'" class="is-sr-only">{{ $t('Out of date') }}</span>
										<span class="stats-item-name">{{ app.name }}</span>
										<span class="stats-item-cpu">{{ cpuText(app) }}</span>
										<span v-if="app.alerts > 0" class="stats-item-alerts">{{ alertCount(app.alerts) }}</span>
									</button>
								</template>
								<template #child="{ child }">
									<button :aria-pressed="String(keyOf(child) === selectedKey)"
										:class="{ 'is-selected': keyOf(child) === selectedKey, 'is-stale': columns.app_management.state === 'error' }"
										class="stats-item"
										type="button"
										@click="select(keyOf(child))">
										<span :class="`state-${child.state}`" aria-hidden="true" class="stats-dot"></span>
										<span class="is-sr-only">{{ stateWord(child.state, child.kind) }}</span>
										<span v-if="columns.app_management.state === 'error'" class="is-sr-only">{{ $t('Out of date') }}</span>
										<span class="stats-item-name">{{ child.service }}</span>
										<span class="stats-item-cpu">{{ cpuText(child) }}</span>
										<span v-if="child.alerts > 0" class="stats-item-alerts">{{ alertCount(child.alerts) }}</span>
									</button>
								</template>
							</app-tree>
							<ul v-else>
								<li v-for="item in group.items" :key="keyOf(item)">
									<button :aria-pressed="String(keyOf(item) === selectedKey)"
										:class="{ 'is-selected': keyOf(item) === selectedKey, 'is-stale': columns[item.source].state === 'error' }"
										class="stats-item"
										type="button"
										@click="select(keyOf(item))">
										<span :class="`state-${item.state}`" aria-hidden="true" class="stats-dot"></span>
										<span class="is-sr-only">{{ stateWord(item.state, item.kind) }}</span>
										<span v-if="columns[item.source].state === 'error'" class="is-sr-only">{{ $t('Out of date') }}</span>
										<span class="stats-item-name">{{ item.name }}</span>
										<span class="stats-item-cpu">{{ cpuText(item) }}</span>
										<span v-if="item.alerts > 0" class="stats-item-alerts">{{ alertCount(item.alerts) }}</span>
									</button>
								</li>
							</ul>
						</div>
					</nav>

					<!-- narrow windows: the same items in a native select -->
					<select :aria-label="$t('Statistics items')" :value="selectedKey" class="stats-select" @change="select($event.target.value)">
						<optgroup v-for="group in groups" :key="group.id" :label="$t(group.label)">
							<template v-if="group.id === 'containers'">
								<template v-for="app in apps" :key="keyOf(app)">
									<option :value="keyOf(app)">{{ app.children.length ? $t('{app} · whole app', { app: app.name }) : app.name }}</option>
									<option v-for="child in app.children" :key="keyOf(child)" :value="keyOf(child)">{{ `\u2003${child.service}` }}</option>
								</template>
							</template>
							<template v-else>
								<option v-for="item in group.items" :key="keyOf(item)" :value="keyOf(item)">{{ item.name }}</option>
							</template>
						</optgroup>
					</select>

					<b-checkbox v-if="hasRemoved" v-model="showRemoved" class="stats-removed" size="is-small">{{ $t('Show uninstalled apps') }}</b-checkbox>

					<div v-for="failure in failures" :key="failure.source" class="stats-column-error" role="status">
						<p>{{ failure.text }}</p>
						<button class="button is-small is-rounded" type="button" @click="retry(failure.source)">{{ $t('Retry') }}</button>
					</div>
					<p v-for="note in listNoteTexts" :key="note.key" class="stats-note">{{ note.text }}</p>
				</div>

				<div class="stats-main">
					<p v-if="nothingToShow" class="stats-empty">{{ $t('No containers or virtual machines to show') }}</p>
					<template v-if="selected">
						<div class="stats-head">
							<div class="stats-title">
								<h4 class="stats-name">{{ selected.name }}</h4>
								<span class="stats-kind">{{ selected.kind === 'app' ? $t('Application · {n} containers', { n: selected.children.length }) : kindWord(selected.kind) }}</span>
								<span v-if="selected.appName" class="stats-kind">{{ selected.appName }}</span>
								<span :class="`state-${selected.state}`" class="stats-state"><span :class="`state-${selected.state}`" aria-hidden="true" class="stats-dot"></span>{{ stateWord(selected.state, selected.kind) }}</span>
								<span v-if="sinceText" class="stats-since">{{ sinceText }}</span>
								<button v-if="canWrite && selected.kind !== 'app'" class="button is-small is-rounded ml-auto" type="button" @click="openAlerts">{{ $t('Alert settings') }}</button>
							</div>
							<p v-if="detailText" :title="detailText" class="stats-detail">{{ detailText }}</p>
						</div>

						<section v-if="alertLines.length" :aria-label="$t('Active alerts')" class="stats-alerts" role="status">
							<span aria-hidden="true" class="stats-alerts-mark"><b-icon icon="alert-outline" size="is-small" /></span>
							<div>
								<p v-for="line in alertLines" :key="line.key">{{ line.text }}</p>
							</div>
						</section>
						<div v-else-if="alertsState === 'error'" class="stats-alerts-error" role="status">
							<span>{{ $t('Alerts could not be read.') }}</span>
							<button class="button is-small is-rounded" type="button" @click="loadAlerts">{{ $t('Retry') }}</button>
						</div>

						<div class="stats-toolbar">
							<div :aria-label="$t('Period')" class="stats-ranges" role="group">
								<button v-for="r in ranges"
									:key="r.id"
									:aria-pressed="String(r.id === range)"
									:class="{ 'is-active': r.id === range }"
									type="button"
									@click="setRange(r.id)">
									{{ $t(r.label) }}
								</button>
							</div>
							<div :aria-label="$t('Processor shown as')" class="stats-ranges stats-cpu-mode" role="group">
								<button v-for="m in cpuModes"
									:key="m.id"
									:aria-pressed="String(m.id === cpuMode)"
									:class="{ 'is-active': m.id === cpuMode }"
									type="button"
									@click="setCpuMode(m.id)">
									{{ $t(m.label) }}
								</button>
							</div>
							<button v-if="range !== 'live'" class="button is-small is-rounded" type="button" @click="restartSeries">{{ $t('Refresh') }}</button>
							<button v-if="hasData" class="button is-small is-rounded" type="button" @click="zoomIn">{{ $t('Zoom in') }}</button>
							<button v-if="zoom" class="button is-small is-rounded" type="button" @click="zoom = null">{{ $t('Reset zoom') }}</button>
						</div>

						<div v-if="seriesState === 'error'" class="stats-series-error" role="status">
							<p>{{ $t('The measurements could not be read.') }}</p>
							<button class="button is-small is-rounded" type="button" @click="restartSeries">{{ $t('Retry') }}</button>
						</div>
						<template v-else-if="seriesState === 'notfound'">
							<p class="stats-series-error" role="status">{{ $t('This item is no longer there.') }}</p>
							<p class="stats-no-data">{{ $t('No data for this period') }}</p>
						</template>

						<template v-if="seriesData">
							<p v-for="(note, i) in seriesNoteTexts" :key="i" class="stats-series-note">{{ note }}</p>
							<dl class="stats-figures">
								<div v-for="figure in figureList" :key="figure.id" class="stats-figure">
									<dt>{{ figure.label }}</dt>
									<dd>{{ figure.text }}</dd>
								</div>
							</dl>
							<p v-if="!hasData" class="stats-no-data">{{ $t('No data for this period') }}</p>
							<div v-if="hasData" class="stats-charts">
								<stats-chart v-for="chart in charts"
									:key="chart.id"
									:chart="chart"
									:cursor="cursor"
									:locale="locale"
									:range="range"
									:scale="seriesData.scale || null"
									:zoom="zoom"
									@cursor="cursor = $event"
									@toggle="toggleSeries"
									@zoom="zoom = $event" />
							</div>
						</template>
						<b-loading :active="seriesState === 'loading' && !seriesData" :is-full-page="false"></b-loading>
					</template>
				</div>
			</div>
		</section>
		<alert-settings-dialog v-if="alertDialog"
			:item-gone="!flat.some(item => keyOf(item) === alertDialog.key)"
			:item-id="alertDialog.id"
			:item-kind="alertDialog.kind"
			:item-name="alertDialog.name"
			:source="alertDialog.source"
			@close="closeAlerts"
			@saved="onAlertsSaved" />
	</div>
</template>

<script>
import AppTree from '@/components/basicComponents/AppTree.vue'
import NewTabButton from '@/components/basicComponents/NewTabButton.vue'
import { clean } from '@/components/settings/osPlan'
import { hasVirtualMachines } from '@/components/VirtualMachines/entry'
import { assetUrl } from '@/plugins/assetUrl'
import { logsApi } from '@/service/logs'
import { STATS_SOURCES, statsApi } from '@/service/stats'
import AlertSettingsDialog from './AlertSettingsDialog.vue'
import { createPoller } from './poller'
import StatsChart from './StatsChart.vue'
import { buildCharts, figures, groupItems, listNotes, normalizeItems, noteText, sumSeries } from './statsData'
import { cpuShare, formatDateTime, formatValue, localeTag } from './statsFormat'

const REFRESH_MS = 5000

// What each source is called when it fails
const COLUMN_NAMES = { app_management: 'Containers', virt_management: 'Virtual Machines', core: 'Machine' }

const STATE_WORDS = { running: 'Running', stopped: 'Stopped', paused: 'Paused', crashed: 'Crashed', unknown: 'Unknown' }

const KIND_WORDS = { 'app-container': 'Container', 'container': 'Container', 'vm': 'Virtual machine', 'host': 'Machine' }

const RANGES = [
	{ id: 'live', label: 'Live' },
	{ id: '15m', label: '15 min' },
	{ id: '1h', label: '1 h' },
	{ id: '24h', label: '24 h' },
	{ id: '7d', label: '7 days' },
]

// Docker's percent of one core, or that divided by the machine's cores; remembered per account
const CPU_MODES = [
	{ id: 'core', label: '% of one core' },
	{ id: 'machine', label: '% of the machine' },
]
const VIEW_KEY = 'stats_view'

const DETAIL_MAX = 200

// The narrowest window the zoom goes to
const MIN_WINDOW_MS = 10000

// Failed refreshes in a row before a column that has items says so
const FAILS_BEFORE_ERROR = 2

// At most one forced re-read of the list for an item the series says is gone
const GONE_RETRY_MS = 30000

const blank = () => ({ state: 'loading', items: [], notes: [], error: '', fails: 0 })

// Why a column could not be read: signin | down | failed
function failureCode(e) {
	const response = e?.response
	if (response?.status === 401) {
		return 'signin'
	}
	if (!response) {
		return typeof navigator !== 'undefined' && navigator.onLine === false ? 'failed' : 'down'
	}
	return [502, 503, 504].includes(response.status) ? 'down' : 'failed'
}

export default {
	name: 'StatsPage',
	components: { AppTree, NewTabButton, AlertSettingsDialog, StatsChart },
	props: {
		initialItem: { type: String, default: '' },
	},
	emits: ['close'],
	data() {
		return {
			columns: Object.fromEntries(STATS_SOURCES.map(source => [source, blank()])),
			selectedKey: '',
			// the items of uninstalled apps, hidden unless asked for or selected
			showRemoved: false,
			// the newest ask of each column: an older answer never replaces a newer one
			listTicket: Object.fromEntries(STATS_SOURCES.map(source => [source, 0])),
			ranges: RANGES,
			range: 'live',
			seriesState: 'loading',
			seriesData: null,
			// the item the series belongs to
			seriesKey: '',
			seriesTicket: 0,
			zoom: null,
			cursor: null,
			// the lines the person hid, by key (the keys are unique across charts)
			hiddenKeys: [],
			// the active alerts of the selected item: idle | ok | error
			alertsState: 'idle',
			alertsActive: [],
			alertTicket: 0,
			// the item the open dialog is for, as it was when it opened: {key, id, source, name}
			alertDialog: null,
			// the apps' titles and icons, from the list of the Logs page; an app it does not name keeps its id
			appInfo: {},
			// the apps opened over their containers, by app
			openApps: {},
			defaultIcon: assetUrl('/img/app/default.svg'),
			cpuModes: CPU_MODES,
			cpuMode: 'core',
			// the logical cores of the box the page reads, or null while unknown
			hostCores: null,
		}
	},
	computed: {
		// the alert settings are written to the box: the owner's
		canWrite() {
			return this.$store.getters.canWrite
		},
		locale() {
			return localeTag(this.$i18n.locale)
		},
		allItems() {
			return STATS_SOURCES.flatMap(source => this.columns[source].items)
		},
		hasRemoved() {
			return this.allItems.some(item => item.removed)
		},
		groups() {
			return groupItems(this.allItems.filter(item => !item.removed || this.showRemoved || this.keyOf(item) === this.selectedKey))
		},
		// The containers of the apps, one line per app: the app is the sum of its containers, and opens over them.
		// An app of one container is that container under the app's name, with nothing to open.
		apps() {
			const byApp = new Map()
			for (const item of this.groups.find(g => g.id === 'containers')?.items ?? []) {
				const app = item.app ?? item.id
				byApp.set(app, [...(byApp.get(app) ?? []), item])
			}
			return [...byApp.entries()].map(([app, items]) => {
				const info = this.appInfo[app]
				const name = items[0].app ? (info?.title?.[this.$i18n.locale] || info?.title?.en_us || app) : items[0].name
				if (items.length === 1) {
					return { ...items[0], key: app, name, icon: info?.icon, children: [] }
				}
				// app:<project>:<service>:<n>
				const children = items.map(item => ({ ...item, key: item.id, service: item.id.split(':')[2] || item.name, appName: name }))
				const cpus = items.map(item => item.cpu_percent).filter(v => v !== null)
				return {
					key: app,
					id: `app:${app}`,
					source: 'app_management',
					kind: 'app',
					name,
					icon: info?.icon,
					children,
					state: ['running', 'paused', 'crashed'].find(state => items.some(item => item.state === state)) ?? 'stopped',
					cpu_percent: cpus.length > 0 ? cpus.reduce((a, b) => a + b, 0) : null,
					alerts: items.reduce((a, item) => a + item.alerts, 0),
					started_at: null,
					detail: null,
				}
			}).sort((a, b) => a.name.localeCompare(b.name))
		},
		flat() {
			return [
				...this.apps.flatMap(app => [app, ...app.children]),
				...this.groups.filter(group => group.id !== 'containers').flatMap(group => group.items),
			]
		},
		selected() {
			return this.flat.find(item => this.keyOf(item) === this.selectedKey) || null
		},
		sinceText() {
			const item = this.selected
			if (!item || !['running', 'paused'].includes(item.state) || !item.started_at) {
				return ''
			}
			return this.$t('Running since {since}', { since: formatDateTime(item.started_at, this.locale) })
		},
		detailText() {
			return this.selected?.detail ? Array.from(this.selected.detail).slice(0, DETAIL_MAX).join('') : ''
		},
		settled() {
			return STATS_SOURCES.every(source => this.columns[source].state !== 'loading')
		},
		nothingToShow() {
			return this.settled && this.flat.length === 0 && this.failures.length === 0
		},
		// the divisor of every processor percent the page shows: null = per core, 0 = asked but the cores are not known
		cores() {
			return this.cpuMode === 'machine' ? (this.hostCores ?? 0) : null
		},
		figureList() {
			return figures(this.seriesData, this.selected, this.locale, this.$t, this.cores)
		},
		// a string, so that a new object for the same item (every poll of the list) does not build the charts again
		selectedKind() {
			return this.selected?.kind || ''
		},
		charts() {
			return buildCharts(this.seriesData, { range: this.range, hidden: new Set(this.hiddenKeys), kind: this.selectedKind, locale: this.locale, t: (key, params) => this.$t(key, params), cores: this.cores })
		},
		hasData() {
			return this.charts.some(chart => !chart.empty)
		},
		seriesNoteTexts() {
			const notes = Array.isArray(this.seriesData?.notes) ? this.seriesData.notes : []
			return notes.filter(code => typeof code === 'string').slice(0, 10).map(code => noteText(code, this.$t))
		},
		// what changes the alerts: the item, or the count the list gives for it
		alertSignature() {
			return this.selected ? `${this.selectedKey}|${this.selected.alerts}` : ''
		},
		alertLines() {
			return this.alertsActive.map((alert, i) => ({ key: i, text: this.alertText(alert) }))
		},
		loading() {
			return STATS_SOURCES.some(source => this.columns[source].state === 'loading') && this.flat.length === 0
		},
		failures() {
			return STATS_SOURCES
				.filter(source => this.columns[source].state === 'error')
				.map(source => ({ source, text: this.failureText(source, this.columns[source].error) }))
		},
		listNoteTexts() {
			return STATS_SOURCES.flatMap(source => this.columns[source].state === 'ok'
				? this.columns[source].notes.map((code, i) => ({ key: `${source}${i}`, text: noteText(code, this.$t) }))
				: [])
		},
	},
	watch: {
		selectedKey(key) {
			// a container asked for (a notification, an address) shows inside its app, opened
			const app = this.apps.find(a => a.children.some(child => this.keyOf(child) === key))
			if (app && !this.openApps[app.key]) {
				this.openApps = { ...this.openApps, [app.key]: true }
			}
			this.restartSeries()
		},
		alertSignature() {
			this.loadAlerts()
		},
	},
	mounted() {
		this.initialDone = false
		this.userPicked = false
		this.goneAt = {}
		this.seriesPoller = createPoller({ run: () => this.fetchSeries(), intervalMs: REFRESH_MS })
		this.listPoller = createPoller({ run: () => this.loadAll(), intervalMs: REFRESH_MS })
		document.addEventListener('visibilitychange', this.onVisibility)
		window.addEventListener('stats-open-item', this.onOpenItem)
		this.$refs.title.focus()
		this.listPoller.start()
		this.$api.users.getCustomStorage(VIEW_KEY).then((res) => {
			const saved = res?.data?.data?.cpu
			if (CPU_MODES.some(m => m.id === saved)) {
				this.cpuMode = saved
				this.loadCores()
			}
		}).catch(() => {})
		logsApi.apps(null).then((res) => {
			this.appInfo = res?.ok ? Object.fromEntries((res.data ?? []).map(a => [a.app, a])) : {}
		})
	},
	beforeUnmount() {
		document.removeEventListener('visibilitychange', this.onVisibility)
		window.removeEventListener('stats-open-item', this.onOpenItem)
		this.listPoller.stop()
		this.seriesPoller.stop()
	},
	sockets: {
		'resource:alert-firing': function (res) {
			this.onResourceAlert(res)
		},
		'resource:alert-resolved': function (res) {
			this.onResourceAlert(res)
		},
	},
	methods: {
		// An alert fired or ended: the list is read again (the poller folds a burst into one more ask), and the alerts of the
		// open item too when the event is about it.
		onResourceAlert(res) {
			this.listPoller?.now()
			const item = res?.Properties?.item
			if (typeof item === 'string' && this.selected?.id === item) {
				this.loadAlerts()
			}
		},
		keyOf(item) {
			return `${item.source}|${item.id}`
		},
		stateWord(state, kind) {
			// 'Crashed' is the word for a virtual machine; a container that failed has exited with an error
			if (state === 'crashed' && kind !== 'vm') {
				return this.$t('Exited with an error')
			}
			return this.$t(STATE_WORDS[state] || 'Unknown')
		},
		alertCount(n) {
			return n === 1 ? this.$t('{n} alert', { n: 1 }) : this.$t('{n} alerts', { n })
		},
		cpuText(item) {
			return formatValue(cpuShare(item.cpu_percent, this.cores), 'percent', this.locale)
		},
		failureText(source, code) {
			const name = this.$t(COLUMN_NAMES[source])
			if (code === 'signin') {
				return this.$t('Sign in again to read {name}.', { name })
			}
			return this.$t(code === 'down' ? '{name} did not answer.' : '{name} could not be read.', { name })
		},
		kindWord(kind) {
			return this.$t(KIND_WORDS[kind] || 'Container')
		},
		onVisibility() {
			this.listPoller.visibilityChanged()
			this.seriesPoller.visibilityChanged()
		},

		// The three sources at once; the virtual machines only where the module answers.
		async loadAll() {
			// the box's own and the VMs' figures are the "system" and "vm" modules': an account without them reads the apps' only
			const virt = this.mayRead('vm')
				? hasVirtualMachines().then(there => there ? this.loadColumn('virt_management') : this.markAbsent('virt_management'))
				: this.markAbsent('virt_management')
			const apps = this.loadColumn('app_management')
			const core = this.mayRead('system') ? this.loadColumn('core') : this.markAbsent('core')
			await Promise.allSettled([apps, core, virt])
			this.reconcile()
		},
		mayRead(module) {
			return this.$store.getters.canReadModule(module)
		},
		markAbsent(source) {
			this.listTicket[source]++
			Object.assign(this.columns[source], { state: 'absent', items: [], notes: [], error: '', fails: 0 })
		},
		async loadColumn(source) {
			const ticket = ++this.listTicket[source]
			const column = this.columns[source]
			try {
				const raw = await statsApi.list(source)
				if (!raw || !Array.isArray(raw.items)) {
					// an answer that is not a list is a column that failed, not one that did not answer
					throw Object.assign(new Error('not a list'), { response: {} })
				}
				if (ticket === this.listTicket[source]) {
					Object.assign(column, { state: 'ok', items: normalizeItems(raw, source), notes: listNotes(raw), error: '', fails: 0 })
					this.reconcile()
				}
			} catch (e) {
				if (ticket !== this.listTicket[source]) {
					return
				}
				if (e?.response?.status === 404) {
					Object.assign(column, { state: 'absent', items: [], notes: [], error: '', fails: 0 })
				} else if (column.items.length === 0 || ++column.fails >= FAILS_BEFORE_ERROR) {
					// a column with items keeps them (marked out of date) and says so from the second failure in a row
					Object.assign(column, { state: 'error', error: failureCode(e) }, column.items.length === 0 ? { items: [], notes: [] } : {})
				}
			}
		},
		async retry(source) {
			this.columns[source].state = 'loading'
			await this.loadColumn(source)
			this.reconcile()
		},

		// The selection: kept while its item exists, else the one asked for at the start, else the first.
		reconcile() {
			if (!this.initialDone) {
				// 'source|id' or the id alone; the choice waits for the column that has it, unless the person chose first
				const asked = this.initialItem ? this.flat.find(item => this.keyOf(item) === this.initialItem || item.id === this.initialItem) : null
				if (asked && !this.userPicked) {
					this.initialDone = true
					this.selectedKey = this.keyOf(asked)
					return
				}
				if (asked || !this.initialItem || this.settled) {
					this.initialDone = true
				}
			}
			if (this.selectedKey && this.flat.some(item => this.keyOf(item) === this.selectedKey)) {
				return
			}
			const pick = this.flat[0]
			this.selectedKey = pick ? this.keyOf(pick) : ''
		},
		// An alert notification asked for an item while this window is open: show it, if the list has it.
		onOpenItem(event) {
			const asked = typeof event?.detail === 'string' ? this.flat.find(item => this.keyOf(item) === event.detail || item.id === event.detail) : null
			if (asked) {
				this.select(this.keyOf(asked))
			}
		},
		select(key) {
			this.userPicked = true
			this.selectedKey = key
		},

		setCpuMode(id) {
			this.cpuMode = id
			this.loadCores()
			this.$api.users.setCustomStorage(VIEW_KEY, { cpu: id }).catch(() => {})
		},
		// The machine's logical cores, the scale of the core's own series: read once, when a share of the machine is asked.
		loadCores() {
			if (this.cpuMode !== 'machine' || this.hostCores !== null || this.coresAsked) {
				return
			}
			this.coresAsked = true
			statsApi.series('core', 'host', '15m').then((res) => {
				const n = res?.scale?.cpu_allocation
				this.hostCores = Number.isFinite(n) && n > 0 ? n : null
			}).catch(() => {}).finally(() => {
				this.coresAsked = false
			})
		},
		setRange(id) {
			if (id !== this.range) {
				this.range = id
				this.restartSeries()
			}
		},
		alertText(alert) {
			return alert.who ? `${alert.who} · ${this.alertLine(alert)}` : this.alertLine(alert)
		},
		alertLine(alert) {
			const since = formatDateTime(alert.since, this.locale)
			const value = Number.isFinite(alert.value) ? formatValue(alert.value, 'count', this.locale) : null
			const named = { cpu_high: ['Processor at {value} % since {since}', 'Processor high since {since}'], mem_high: ['Memory at {value} % since {since}', 'Memory high since {since}'] }[alert.key]
			if (named) {
				return value === null ? this.$t(named[1], { since }) : this.$t(named[0], { value, since })
			}
			return alert.key === 'vm_crashed' ? this.$t('The virtual machine crashed since {since}', { since }) : this.$t('Alert {key} since {since}', { key: alert.key, since })
		},
		// The active alerts of the selected item; an answer for another item (or an older one) is dropped.
		async loadAlerts() {
			const item = this.selected
			const ticket = ++this.alertTicket
			if (!item) {
				this.alertsActive = []
				this.alertsState = 'idle'
				return
			}
			const key = this.selectedKey
			if (this.alertsKey !== key) {
				this.alertsActive = []
			}
			try {
				// an app's alerts are its containers', each said with the container it is about
				const raw = item.kind === 'app'
					? { active: (await Promise.all(item.children.map(c => statsApi.alerts(c.source, c.id).then(r => (Array.isArray(r?.active) ? r.active : []).map(a => ({ ...a, who: c.service })))))).flat() }
					: await statsApi.alerts(item.source, item.id)
				if (!raw || !Array.isArray(raw.active)) {
					throw new Error('not alerts')
				}
				if (ticket === this.alertTicket) {
					this.setActive(raw.active, key)
				}
			} catch {
				if (ticket === this.alertTicket) {
					this.alertsKey = key
					this.alertsState = 'error'
				}
			}
		},
		setActive(list, key) {
			this.alertsKey = key
			this.alertsActive = list.slice(0, 20).filter(a => a && typeof a === 'object' && typeof a.key === 'string').map(a => ({
				who: typeof a.who === 'string' ? clean(a.who, 60) : '',
				key: clean(a.key, 60),
				since: a.since,
				value: typeof a.value === 'number' || (typeof a.value === 'string' && a.value.trim() !== '') ? Number(a.value) : Number.NaN,
			}))
			this.alertsState = 'ok'
		},
		openAlerts(event) {
			if (!this.selected) {
				return
			}
			const { id, source, name, kind } = this.selected
			this.alertOpener = event.currentTarget
			this.alertDialog = { key: this.selectedKey, id, source, name, kind }
		},
		// The focus goes back to the button that opened the dialog, or to the heading when that button is gone.
		closeAlerts() {
			const opener = this.alertOpener
			this.alertDialog = null
			this.alertOpener = null
			this.$nextTick(() => {
				opener?.focus?.({ preventScroll: true })
				if (!opener?.isConnected || document.activeElement !== opener) {
					this.$refs.title?.focus?.({ preventScroll: true })
				}
			})
		},
		// What the service answered to the save is the state of the banner.
		onAlertsSaved(response) {
			if (response && Array.isArray(response.active) && this.alertDialog?.key === this.selectedKey) {
				this.alertTicket++
				this.setActive(response.active, this.selectedKey)
			}
		},
		toggleSeries(key) {
			this.hiddenKeys = this.hiddenKeys.includes(key) ? this.hiddenKeys.filter(k => k !== key) : [...this.hiddenKeys, key]
		},
		// Halves the window around the cursor, or the middle of the window. Never refetches.
		zoomIn() {
			const from = this.zoom ? this.zoom.min : this.seriesData?.from * 1000
			const to = this.zoom ? this.zoom.max : this.seriesData?.to * 1000
			if (!Number.isFinite(from) || !Number.isFinite(to) || to - from < 2 * MIN_WINDOW_MS) {
				return
			}
			const half = (to - from) / 4
			const centre = this.cursor === null ? (from + to) / 2 : Math.min(Math.max(this.cursor * 1000, from + half), to - half)
			this.zoom = { min: centre - half, max: centre + half }
		},
		// A new item or period: the answers still on their way are no longer wanted, and the curves of another item are not kept.
		restartSeries() {
			this.seriesTicket++
			this.zoom = null
			this.cursor = null
			this.seriesPoller.stop()
			if (this.seriesKey !== this.selectedKey) {
				this.hiddenKeys = []
				this.seriesData = null
				this.seriesKey = ''
			}
			this.seriesState = 'loading'
			if (!this.selected) {
				return
			}
			if (this.range === 'live') {
				this.seriesPoller.start()
			} else {
				this.fetchSeries()
			}
		},
		async fetchSeries() {
			const item = this.selected
			if (!item) {
				return
			}
			const ticket = this.seriesTicket
			const key = this.selectedKey
			try {
				// an app: the sum of its containers; a container gone (404) is left out, any other failure fails the app,
				// so that a container that did not answer never shows as a smaller sum
				const gone = e => (e?.response?.status === 404 ? null : Promise.reject(e))
				const raw = item.kind === 'app'
					? sumSeries(await Promise.all(item.children.map(c => statsApi.series(c.source, c.id, this.range).catch(gone))))
					: await statsApi.series(item.source, item.id, this.range)
				if (!raw || !Array.isArray(raw.series)) {
					throw Object.assign(new Error('not a series'), { response: {} })
				}
				if (ticket === this.seriesTicket) {
					this.seriesData = raw
					this.seriesKey = key
					this.seriesState = 'ok'
					// live data slides: a window it has slid past is of nothing now
					if (this.range === 'live' && this.zoom && Number.isFinite(raw.from) && this.zoom.min < raw.from * 1000) {
						this.zoom = null
					}
				}
			} catch (e) {
				if (ticket !== this.seriesTicket) {
					return
				}
				if (e?.response?.status === 404) {
					// the item went: the list is read again, and the selection falls back
					this.seriesData = null
					this.seriesKey = ''
					this.seriesState = 'notfound'
					// the list is read again, but not at every poll if it still holds the item
					const now = Date.now()
					if (!(now - (this.goneAt[key] ?? -Infinity) < GONE_RETRY_MS)) {
						this.goneAt[key] = now
						this.listPoller.now()
					}
				} else {
					this.seriesState = 'error'
				}
			}
		},
	},
}
</script>

<style lang="scss" scoped>
// The window is narrow below this width: one column, the select instead of the list
$stats-narrow: 44rem;

.stats-page {
	position: relative;
	// the layout answers to the width of the window (a modal 66rem wide, a tab, a phone), not to the screen
	container-type: inline-size;

	.modal-card-body {
		position: relative;
		min-height: 16rem;
	}

	// a narrow window keeps the room of its head for the title and its two buttons
	.modal-card-head ._tile {
		@container (max-width: #{$stats-narrow}) {
			display: none;
		}
	}

	// the close control is a button, for the keyboard: nothing of a button's own.
	// This rule outranks the global ones of .close-button, so it gives each state again.
	button.close-button {
		padding: 0;
		border: 0;
		color: inherit;
		background-color: transparent;

		&:hover {
			background-color: var(--casa-hover-tint);
		}

		&:active {
			background-color: var(--casa-active);
		}
	}

	.stats-split {
		display: grid;
		grid-template-columns: 16rem minmax(0, 1fr);
		gap: 1rem;
		align-items: start;

		@container (max-width: #{$stats-narrow}) {
			grid-template-columns: minmax(0, 1fr);
		}
	}

	.stats-side {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}

	.stats-list {
		display: flex;
		flex-direction: column;
		gap: 0.625rem;

		@container (max-width: #{$stats-narrow}) {
			display: none;
		}
	}

	// the blocks of the page are cards, as the blocks of a window are: a group of the list, the chosen item,
	// a figure, what could not be read
	.stats-group,
	.stats-head,
	.stats-figure,
	// (a spec reads this file up to the first ".stats-series-error" followed by a comma: it stays last here)
	.stats-alerts-error,
	.stats-column-error,
	.stats-series-error {
		border-radius: 12px;
		background: var(--casa-surface-card);
		border: 1px solid var(--casa-divider-soft);
	}

	.stats-group {
		padding: 0.5rem 0.375rem 0.375rem;
	}

	.stats-select {
		display: none;
		width: 100%;
		padding: 0.5rem;
		border-radius: 0.5rem;

		@container (max-width: #{$stats-narrow}) {
			display: block;
		}
	}

	.stats-group-title {
		margin-bottom: 0.25rem;
		padding: 0 0.625rem;
		font-size: 0.75rem;
		font-weight: 600;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		color: var(--casa-text-hint);
	}

	.stats-item {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		width: 100%;
		padding: 0.5rem 0.625rem;
		border-radius: 0.5rem;
		border: 1px solid transparent;
		color: inherit;
		background: transparent;
		text-align: left;
		cursor: pointer;

		&:hover {
			background: var(--casa-hover-tile);
		}

		&.is-selected {
			border-color: var(--stats-accent);
			background: var(--casa-hover-tile);
		}
	}

	// on a line of the app tree, the button takes the room the fold button leaves
	.app-tree .stats-item {
		flex-grow: 1;
		min-width: 0;
	}

	.stats-item.is-stale {
		opacity: 0.6;
	}

	.stats-item-name {
		flex-grow: 1;
		min-width: 0;
		overflow: hidden;
		color: var(--casa-text-strong);
		font-weight: 500;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.stats-item-cpu {
		flex-shrink: 0;
		font-size: 0.75rem;
		color: var(--casa-text-hint);
	}

	.stats-item-alerts {
		flex-shrink: 0;
		padding: 0 0.5rem;
		border-radius: 1rem;
		font-size: 0.75rem;
		font-weight: 600;
		color: var(--casa-text-warning);
		background: var(--casa-warning-tint);
	}

	// a shape per state, so that the colour is not the only sign
	.stats-dot {
		flex-shrink: 0;
		width: 0.5rem;
		height: 0.5rem;
		background: #8a8f98;

		&.state-running {
			border-radius: 50%;
			background: #3dd26b;
		}

		&.state-paused {
			border-radius: 50%;
			background: transparent;
			border: 2px solid #f5a623;
		}

		&.state-crashed {
			background: #e5484d;
			transform: rotate(45deg);
		}

		&.state-unknown {
			background: transparent;
			border: 1px dashed #8a8f98;
		}
	}

	.stats-main {
		position: relative;
		min-width: 0;
		min-height: 20rem;
	}

	.stats-head {
		padding: 0.75rem 1rem;
	}

	.stats-title {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
	}

	.stats-name {
		font-size: 1.125rem;
		font-weight: 600;
		color: var(--casa-text-strong);
		overflow-wrap: anywhere;
	}

	.stats-since,
	.stats-detail {
		font-size: 0.75rem;
		color: var(--casa-text-hint);
	}

	// the kind and the state of the chosen item: two chips; the state keeps the mark it has in the list
	.stats-kind,
	.stats-state {
		display: inline-flex;
		flex-shrink: 0;
		align-items: center;
		gap: 0.375rem;
		height: 1.375rem;
		padding: 0 0.5625rem;
		border-radius: 0.6875rem;
		font-size: 0.75rem;
		font-weight: 600;
		color: var(--casa-text);
		background: var(--casa-hover-tint);
		white-space: nowrap;
	}

	.stats-state {
		&.state-running {
			color: var(--bulma-success-on-scheme, #1f9d4c);
			background: rgb(61 210 107 / 16%);
		}

		&.state-paused {
			color: var(--casa-text-warning);
			background: var(--casa-warning-tint);
		}

		&.state-crashed {
			color: var(--casa-text-danger);
			background: var(--casa-danger-soft);
		}
	}

	// what the source says of the item (an image, a path): letters of one width
	.stats-detail {
		margin-top: 0.375rem;
		overflow: hidden;
		font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.stats-toolbar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
		margin: 0.75rem 0;
	}

	.stats-ranges {
		display: inline-flex;
		border-radius: 1rem;
		border: 1px solid var(--casa-border);

		button {
			padding: 0.25rem 0.75rem;
			border-radius: 1rem;

			// a finger, not a pointer
			@media (max-width: 600px) {
				min-height: 2.75rem;
			}

			&:focus-visible {
				outline: 2px solid var(--stats-accent);
				outline-offset: -2px;
			}
			border: 0;
			font-size: 0.75rem;
			color: inherit;
			background: transparent;
			cursor: pointer;

			&.is-active {
				color: var(--casa-on-accent);
				background: var(--stats-accent-fill);
			}
		}
	}

	.stats-series-error,
	.stats-empty,
	.stats-series-note,
	.stats-no-data {
		margin-bottom: 0.5rem;
		font-size: 0.8125rem;
		color: var(--casa-text-hint);
	}

	.stats-figures {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(8rem, 1fr));
		gap: 0.5rem;
		margin-bottom: 1rem;

		@container (max-width: #{$stats-narrow}) {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
	}

	.stats-figure {
		padding: 0.5rem 0.75rem;

		dt {
			font-size: 0.75rem;
			color: var(--casa-text-hint);
		}

		dd {
			font-size: 1.125rem;
			font-weight: 600;
			color: var(--casa-text-strong);
		}
	}

	.stats-alerts,
	.stats-alerts-error {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		margin: 0.75rem 0;
		padding: 0.625rem 1rem;
		font-size: 0.8125rem;
	}

	.stats-alerts {
		border-radius: 12px;
		color: var(--casa-text-warning);
		background: var(--casa-warning-tint);
		border: 1px solid rgb(245 166 35 / 45%);
	}

	.stats-alerts-mark {
		display: flex;
		flex-shrink: 0;
		align-items: center;
		justify-content: center;
		width: 2rem;
		height: 2rem;
		border-radius: 0.625rem;
		background: rgb(245 166 35 / 16%);
	}

	.stats-alerts-error {
		color: var(--casa-text-secondary);

		span {
			flex: 1 1 auto;
		}
	}

	// what could not be read says so in red, with its way to try again beside it
	.stats-series-error,
	.stats-column-error {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem 0.75rem;
		padding: 0.625rem 1rem;
		color: var(--casa-text-danger);
		border-color: rgb(229 72 77 / 45%);

		p {
			flex: 1 1 10rem;
		}
	}

	.stats-charts {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.75rem;

		@container (max-width: #{$stats-narrow}) {
			grid-template-columns: minmax(0, 1fr);
		}
	}

	.stats-removed {
		margin: 0 0.625rem;
	}

	.stats-column-error,
	.stats-note {
		font-size: 0.75rem;
	}

	.stats-note {
		padding: 0 0.625rem;
		color: var(--casa-text-hint);
	}
}
</style>

<style lang="scss">
// The modal the page opens in: the same size as the one of the logs.
.stats-modal {
	.animation-content {
		width: 100rem;
		max-width: calc(100vw - 2rem) !important;
	}

	.modal-card.stats-page {
		width: 100%;
		height: calc(100vh - 3rem);
		max-height: calc(100vh - 3rem);

		.modal-card-body {
			overflow-y: auto;
		}
	}
}

// Blue for text and for a filled pill, both readable (at least 4.5:1) against the surface or against white text.
.stats-page {
	--stats-accent: hsl(216, 90%, 40%);
	--stats-accent-fill: hsl(216, 90%, 40%);
}

html[data-theme='dark'] .stats-page {
	--stats-accent: hsl(216, 90%, 72%);
}

// Desktop mode has an accent of its own, with the words that read on it
html[data-desk] .stats-page {
	--stats-accent: var(--casa-accent);
	--stats-accent-fill: var(--casa-accent);
}
</style>
