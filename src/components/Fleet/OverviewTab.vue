<template>
	<div class="fleet-overview">
		<div v-if="error" class="fleet-error" role="status">
			<span>{{ $t('The fleet could not be read.') }}</span>
			<button class="button is-small is-rounded ml-2" type="button" @click="retry">{{ $t('Retry') }}</button>
		</div>

		<template v-else>
			<!-- a change of master: under way, failed, done here or on the previous master -->
			<b-message v-for="note in notes" :key="note.key" :type="note.type" class="fleet-note" role="status" size="is-small">
				<div class="is-flex is-align-items-center">
					<span class="is-flex-grow-1">
						{{ note.text }}
						<a v-if="note.url" :href="note.url" class="has-text-weight-semibold" rel="noopener" target="_blank">{{ $t('Open the new master') }}</a>
					</span>
					<button v-if="note.cancel" class="button is-small is-rounded ml-2" type="button" @click="confirmCancelHandover">{{ $t('Cancel the change') }}</button>
					<button v-if="note.dismiss" :aria-label="$t('Dismiss')" class="delete ml-2" type="button" @click="dismiss(note.dismiss)"></button>
				</div>
			</b-message>

			<section :aria-label="$t('Boxes')" class="fleet-summary">
				<div class="fleet-stat">
					<div class="fleet-stat-label">{{ $t('Boxes') }}</div>
					<div class="fleet-stat-value">{{ summary.online }} / {{ summary.boxes }}</div>
					<div class="fleet-stat-note">
						<span class="has-text-full-03">{{ $t('Online') }}</span>
						<b-tag v-if="summary.offline" size="is-small" type="is-danger">{{ $t('{n} offline', { n: summary.offline }) }}</b-tag>
					</div>
				</div>
				<div class="fleet-stat">
					<div class="fleet-stat-label">{{ $t('Applications') }}</div>
					<div class="fleet-stat-value">{{ summary.appsRunning }} / {{ summary.appsTotal }}</div>
					<div class="fleet-stat-note">
						<span class="has-text-full-03">{{ $t('Running') }}</span>
						<b-tag v-if="summary.appsDown" size="is-small" type="is-danger">{{ $t('{n} down', { n: summary.appsDown }) }}</b-tag>
					</div>
				</div>
				<div v-if="summary.vmsTotal" class="fleet-stat">
					<div class="fleet-stat-label">{{ $t('Virtual Machines') }}</div>
					<div class="fleet-stat-value">{{ summary.vmsRunning }} / {{ summary.vmsTotal }}</div>
					<div class="fleet-stat-note">
						<span class="has-text-full-03">{{ $t('Running') }}</span>
					</div>
				</div>
				<div class="fleet-stat">
					<div class="fleet-stat-label">{{ $t('Updates') }}</div>
					<div class="fleet-stat-value">{{ summary.toUpdate }}</div>
					<div class="fleet-stat-note">
						<span class="has-text-full-03">{{ $t('Boxes to update') }}</span>
						<b-tag v-if="summary.appUpdates === 1" size="is-small" type="is-info">{{ $t('{n} app to update', { n: 1 }) }}</b-tag>
						<b-tag v-else-if="summary.appUpdates > 1" size="is-small" type="is-info">{{ $t('{n} apps to update', { n: summary.appUpdates }) }}</b-tag>
					</div>
				</div>
			</section>

			<div class="fleet-toolbar">
				<button v-for="chip in chips" :key="chip.key" :aria-pressed="filter === chip.key" :class="{ 'is-selected': filter === chip.key }" class="fleet-chip" type="button" @click="filter = chip.key">
					{{ chip.label }}
					<span class="fleet-chip-count">{{ counts[chip.key] }}</span>
				</button>
				<span class="fleet-toolbar-gap"></span>
				<label class="has-text-full-03 is-size-7" for="fleet-sort">{{ $t('Sort by') }}</label>
				<div class="select is-small">
					<select id="fleet-sort" v-model="sort">
						<option value="name">{{ $t('Name') }}</option>
						<option value="state">{{ $t('State') }}</option>
					</select>
				</div>
				<!-- the master enrols itself once; it is then a box like any other -->
				<b-button v-if="!loading && !rows.some(r => r.self)" rounded size="is-small" @click="addBox(true)">{{ $t('Add this box') }}</b-button>
				<b-button rounded size="is-small" type="is-primary" @click="addBox(false)">{{ $t('Add a box') }}</b-button>
			</div>

			<div :class="{ 'is-folding': folds }" class="fleet-boxes">
				<b-loading :active="loading && !rows.length" :is-full-page="false" />

				<article v-for="row in shown" :key="row.key" :aria-label="row.name" :class="{ 'is-offline': !row.online, 'is-attention': row.needsRecode || hot(row), 'is-folded': !isOpen(row) }" class="fleet-card fleet-tcard">
					<header class="fleet-tcard-head">
						<button v-if="folds" :aria-expanded="String(isOpen(row))" :aria-label="$t('Details of {name}', { name: row.name })" class="fleet-fold" type="button" @click="toggleFold(row)">
							<fleet-icon :name="isOpen(row) ? 'down' : 'right'" />
						</button>
						<div class="fleet-card-title">
							<div class="fleet-card-name">
								<h4>{{ row.name }}</h4>
								<b-tag v-if="row.self" size="is-small">{{ $t('This box') }}</b-tag>
								<b-tag v-if="row.needsRecode" size="is-small" type="is-warning">{{ $t('New code needed') }}</b-tag>
								<b-tag v-if="row.notFollowed" :title="$t('It stayed with the previous master: give it a new code, or remove it.')" size="is-small" type="is-warning">{{ $t('Did not follow') }}</b-tag>
								<template v-if="row.online && row.version">
									<b-tag v-if="isUpdating(row)" size="is-small" type="is-info">{{ $t('Updating…') }}</b-tag>
									<!-- the master updates from its own settings: for it the tag only says so -->
									<button v-else-if="row.version.available && row.version.latest && !row.self" :title="$t('Update ReCasaOS on {name}?', { name: row.name })" class="tag is-small is-info fleet-update" type="button" @click="confirmUpdate(row)">{{ $t('Update available: {version}', { version: row.version.latest }) }}</button>
									<b-tag v-else-if="row.version.available && row.version.latest" :title="$t('Update the master from its own settings')" size="is-small" type="is-info">{{ $t('Update available: {version}', { version: row.version.latest }) }}</b-tag>
									<b-tag v-else size="is-small" type="is-success">{{ $t('Up to date') }}</b-tag>
								</template>
							</div>
							<div class="fleet-card-status">
								<span :class="row.online ? 'is-online' : 'is-offline'" aria-hidden="true" class="fleet-dot"></span>
								<span v-if="!row.online">{{ offlineText(row) }}</span>
								<span v-else-if="row.pending" class="has-text-full-03">{{ $t('Loading…') }}</span>
								<template v-else>
									<span>{{ $t('Online') }}</span>
									<span class="has-text-full-03" data-version>· {{ row.version ? `ReCasaOS ${row.version.current}` : `${$t('Version')} ${blank(row, 'version')}` }}</span>
								</template>
							</div>
						</div>

						<!-- folded, the box says its load on its one line -->
						<template v-if="!isOpen(row) && row.online && !row.pending">
							<span v-for="meter in meters" :key="meter.field" :data-fig="meter.field" class="fleet-fig">
								<span class="has-text-full-03">{{ $t(meter.label) }}</span>
								<b>{{ row[meter.field] === null ? blank(row, 'utilization') : pct(row[meter.field]) }}</b>
							</span>
						</template>

						<span class="fleet-row-actions">
							<button :aria-label="$t('Statistics of {name}', { name: row.name })" :disabled="!row.online" :title="$t('Statistics')" class="fleet-icon-button" data-action="stats" type="button" @click="openStats(row)"><fleet-icon name="stats" /></button>
							<!-- not the master's own card: it would cut the session that asks -->
							<template v-if="!row.self">
								<button :aria-label="$t('Restart {name}', { name: row.name })" :disabled="!row.online" :title="$t('Restart')" class="fleet-icon-button" data-action="restart" type="button" @click="confirmPower(row, 'restart')"><fleet-icon name="restart" /></button>
								<button :aria-label="$t('Shut down {name}', { name: row.name })" :disabled="!row.online" :title="$t('Shut down')" class="fleet-icon-button" data-action="shutdown" type="button" @click="confirmPower(row, 'shutdown')"><fleet-icon name="power" /></button>
							</template>
							<!-- what is left in the menu is about the fleet: the name, the code, the master role, leaving -->
							<b-dropdown :mobile-modal="false" append-to-body aria-role="list" position="is-bottom-left">
								<template #trigger>
									<button :aria-label="$t('Actions')" :class="row.needsRecode ? 'is-warning' : 'is-text'" class="button fleet-card-menu" type="button">
										<b-icon icon="dots-vertical-outline" pack="casa" />
									</button>
								</template>
								<b-dropdown-item aria-role="listitem" @click="rename(row)">{{ $t('Rename') }}</b-dropdown-item>
								<b-dropdown-item :class="{ 'has-text-warning': row.needsRecode }" aria-role="listitem" @click="newCode(row)">{{ $t('New code') }}</b-dropdown-item>
								<!-- disabled with its reason under it: a screen reader reads both -->
								<b-dropdown-item v-if="!row.self" :disabled="!!handoverBlock(row)" aria-role="listitem" @click="confirmHandover(row)">
									{{ $t('Make it the master') }}
									<span v-if="handoverBlock(row)" class="is-block is-size-7 has-text-full-03">{{ handoverBlock(row) }}</span>
								</b-dropdown-item>
								<b-dropdown-item aria-role="listitem" class="has-text-danger" @click="confirmRemove(row)">{{ $t('Remove') }}</b-dropdown-item>
							</b-dropdown>
						</span>
					</header>

					<template v-if="isOpen(row)">
						<p v-if="!row.online" class="fleet-card-note">{{ $t('The box is not answering the master: its figures come back as soon as it does.') }}</p>

						<template v-else-if="!row.pending">
							<div class="fleet-facts">
								<span data-fact="apps">
									{{ $t('Applications') }}
									<template v-if="row.apps">
										<b>{{ row.apps.running }}/{{ row.apps.total }}</b>
										<b-tag v-if="row.apps.down" size="is-small" type="is-danger">{{ $t('{n} down', { n: row.apps.down }) }}</b-tag>
									</template>
									<span v-else class="has-text-full-03">{{ blank(row, 'grid') }}</span>
								</span>
								<span v-if="hasVms(row)" data-fact="vms">
									{{ $t('Virtual Machines') }}
									<template v-if="row.vms">
										<b>{{ row.vms.running }}/{{ row.vms.total }}</b>
										<b-tag v-if="row.vms.running < row.vms.total" size="is-small" type="is-warning">{{ $t('{n} stopped', { n: row.vms.total - row.vms.running }) }}</b-tag>
									</template>
									<span v-else class="has-text-full-03">{{ blank(row, 'vms') }}</span>
								</span>
								<span data-fact="os">
									<template v-if="row.os">
										{{ row.os.label }}
										<b-tag v-if="supportOf(row.os)" :type="supportOf(row.os)[1]" size="is-small">{{ $t(supportOf(row.os)[0]) }}</b-tag>
									</template>
									<template v-else>
										{{ $t('System') }}
										<span class="has-text-full-03">{{ blank(row, 'os') }}</span>
									</template>
								</span>
								<span class="fleet-toolbar-gap"></span>
								<a v-if="row.url" :href="row.url" class="has-text-weight-semibold" rel="noopener" target="_blank">{{ $t('Open') }}</a>
							</div>

							<div class="fleet-tiles">
								<div v-for="meter in meters" :key="meter.field" :data-tile="meter.field" class="fleet-tile">
									<span class="fleet-tile-label">{{ $t(meter.label) }}</span>
									<span :class="[levelOf(row[meter.field]), { 'has-text-full-03': row[meter.field] === null }]" class="fleet-tile-value">{{ row[meter.field] === null ? blank(row, 'utilization') : pct(row[meter.field]) }}</span>
									<span v-if="detailOf(row, meter.field)" class="fleet-tile-sub">{{ detailOf(row, meter.field) }}</span>
									<!-- the processor draws its last 15 minutes; memory and disk, how full they are -->
									<Sparkline v-if="meter.field === 'cpu' && curveOf(row).length > 1" :label="$t('CPU, last 15 minutes')" :lines="[{ points: curveOf(row), label: 'CPU', fill: true }]" :max="100" class="fleet-tile-foot" />
									<div v-else-if="meter.field !== 'cpu' && row[meter.field] !== null" aria-hidden="true" class="fleet-bar fleet-tile-foot">
										<span :class="levelOf(row[meter.field])" :style="{ width: `${Math.min(100, Math.round(row[meter.field]))}%` }"></span>
									</div>
								</div>
								<div class="fleet-tile" data-tile="net">
									<span class="fleet-tile-label">{{ $t('Network') }}</span>
									<template v-if="row.netRate">
										<span class="fleet-tile-value">↓ {{ speed(row.netRate.down) }}</span>
										<span class="fleet-tile-sub">↑ {{ speed(row.netRate.up) }}</span>
									</template>
									<span v-else class="fleet-tile-value has-text-full-03">{{ blank(row, 'utilization') }}</span>
								</div>
							</div>
						</template>

						<footer v-if="row.needsRecode" class="fleet-card-foot">
							<button class="button is-warning fleet-card-button" type="button" @click="newCode(row)">{{ $t('New code') }}</button>
						</footer>
					</template>
				</article>

				<p v-if="!loading && !rows.length" class="fleet-boxes-empty has-text-centered py-4 has-text-full-03">{{ $t('No box in the fleet yet') }}</p>
				<p v-else-if="rows.length && !shown.length" class="fleet-boxes-empty has-text-centered py-4 has-text-full-03">{{ $t('No box matches this filter') }}</p>
			</div>

			<cluster-card @state="cluster = $event" />
			<swarm-services v-if="clusterOn(cluster)" :cluster="cluster" />
		</template>
	</div>
</template>

<script>
import escape from 'lodash/escape'
import { cpuFrequency } from '@/components/dashboard/healthTiles'
import { appendPoint, hostCurves } from '@/components/dashboard/metricCards'
import Sparkline from '@/components/dashboard/Sparkline.vue'
import events from '@/events/events'
import { renderSize } from '@/mixins/file_utils'
import { fleetApi } from '@/service/fleet'
import AddBoxDialog from './AddBoxDialog.vue'
import BoxStatsDialog from './BoxStatsDialog.vue'
import { actions } from './bulk'
import ClusterCard from './ClusterCard.vue'
import { forgetFleet } from './entry'
import { backupNotes, BOX_FILTERS, filterBoxes, fleetNotes, fleetSummary, overviewRow, sortBoxes } from './fleetData'
import FleetIcon from './FleetIcon.vue'
import { SUPPORT_WORDS } from './fleetWords'
import { clusterOn } from './swarmData'
import SwarmServices from './SwarmServices.vue'
import tabMixin from './tabMixin'

const DISMISSED = 'fleet-notes-dismissed'
// past this many boxes a card arrives folded to one line
const FOLD_FROM = 6
// what the processor's curve covers, in seconds
const CURVE_SPAN = 900

function readDismissed() {
	try {
		const list = JSON.parse(localStorage.getItem(DISMISSED) || '[]')
		return Array.isArray(list) ? list : []
	} catch {
		return []
	}
}

export default {
	name: 'OverviewTab',
	components: { ClusterCard, FleetIcon, Sparkline, SwarmServices },
	mixins: [tabMixin],
	data() {
		return {
			sources: ['version', 'os', 'utilization', 'grid', 'vms'],
			intervalMs: 30000,
			// box id → the version it had when its update started, until it comes back with another
			updating: {},
			// GET /v1/fleet/swarm as the card last read it; null on a core without clusters
			cluster: null,
			filter: 'all',
			sort: 'name',
			// the notes the owner closed, by key: kept in the browser
			dismissed: readDismissed(),
			// this box's own backup runs (GET /backup/runs), for what the list of boxes can be restored from; null unread
			runs: null,
			// row key → open or folded, once the owner chose; until then a box that needs a look arrives open
			opened: {},
			// box id → the processor's last 15 minutes, in % of the machine: read once from the box, then grown by each read
			curves: {},
			meters: [
				{ field: 'cpu', label: 'CPU' },
				{ field: 'mem', label: 'Memory' },
				{ field: 'disk', label: 'Disk' },
			],
		}
	},
	computed: {
		summary() {
			return fleetSummary(this.rows)
		},
		chips() {
			return [
				{ key: 'all', label: this.$t('All') },
				{ key: 'online', label: this.$t('Online') },
				{ key: 'offline', label: this.$t('Offline') },
				{ key: 'update', label: this.$t('To update') },
			]
		},
		counts() {
			return Object.fromEntries(Object.keys(BOX_FILTERS).map(key => [key, filterBoxes(this.rows, key).length]))
		},
		folds() {
			return this.rows.length > FOLD_FROM
		},
		shown() {
			return sortBoxes(filterBoxes(this.rows, this.filter), this.sort)
		},
		handover() {
			return this.fleet?.master?.handover || null
		},
		notes() {
			return [...fleetNotes(this.fleet, this.rows, this.$t), ...backupNotes(this.runs, this.fleet, this.$t, Date.now())].filter(n => !n.dismiss || !this.dismissed.includes(n.dismiss))
		},
	},
	watch: {
		fleet(now, before) {
			// this box handed the role over: the dashboard's Fleet entries read the fleet again, also when this tab
			// was opened (or opened again) after the switch, while the post still says where the role went
			if (now?.role === 'member' && (before?.role === 'master' || (!before && now.member?.moved))) {
				forgetFleet()
				this.$EventBus?.$emit(events.FLEET_CHANGED)
			}
			// a new change of master is under way: a closed note of an earlier one must not hide how this one ends
			const step = now?.master?.handover?.step
			if (step && !['failed', 'cancelled', 'cancelling'].includes(step) && this.dismissed.some(k => /^(?:failed|cancelled):/.test(k))) {
				this.dismissed = this.dismissed.filter(k => !/^(?:failed|cancelled):/.test(k))
				localStorage.setItem(DISMISSED, JSON.stringify(this.dismissed))
			}
		},
		// a box back with another version is no longer updating
		rows(rows) {
			for (const row of rows) {
				if (this.updating[row.id] !== undefined && row.online && row.version?.current && row.version.current !== this.updating[row.id]) {
					delete this.updating[row.id]
				}
				this.grow(row)
			}
		},
	},
	created() {
		// the rows whose figure is already on its curve: the list is set again for every box that answers
		this.drawn = new WeakSet()
		// read once: a backup or a restore of this box does not happen under the page
		this.$api?.backup?.getRuns().then((res) => {
			this.runs = Array.isArray(res?.data?.data) ? res.data.data : []
		}, () => {})
	},
	methods: {
		clusterOn,
		build(box, answers) {
			return overviewRow(box, answers, this.rows.find(r => r.key === box.id))
		},
		// bytes per second; a fraction of a byte is not worth a figure
		speed(bytesPerSecond) {
			return `${renderSize(Math.round(bytesPerSecond))}/s`
		},
		pendingRow(box) {
			return { ...overviewRow(box, {}), pending: true }
		},
		// folded only in a long list, and never before the owner asks when the box needs a look
		isOpen(row) {
			return !this.folds || (this.opened[row.key] ?? this.troubled(row))
		},
		toggleFold(row) {
			this.opened[row.key] = !this.isOpen(row)
		},
		troubled(row) {
			return !row.online || row.needsRecode || row.notFollowed || this.hot(row)
		},
		// one of its three meters is amber
		hot(row) {
			return this.meters.some(m => this.levelOf(row[m.field]) !== '')
		},
		curveOf(row) {
			return this.curves[row.id] || []
		},
		// The first figure of a box asks it for its last 15 minutes, once; every later read adds its own figure.
		// A box that does not answer keeps its figure, without a curve.
		grow(row) {
			if (!row.online || row.pending || row.cpu === null || this.drawn.has(row)) {
				return
			}
			this.drawn.add(row)
			const now = Math.floor(Date.now() / 1000)
			const add = (t, v) => {
				this.curves[row.id] = appendPoint(this.curveOf(row), t, v).filter(p => p.t >= now - CURVE_SPAN)
			}
			if (!this.curves[row.id]) {
				this.curves[row.id] = []
				fleetApi.relay(row.id, 'get', '/v1/sys/stats/host', { params: { range: '15m' } }).then((res) => {
					hostCurves(res?.data?.data).cpu.filter(p => p.v !== null).forEach(p => add(p.t, p.v))
				}, () => {})
			}
			add(now, row.cpu)
		},
		supportOf(os) {
			return SUPPORT_WORDS[os.support] || null
		},
		hasVms(row) {
			return row.vms ? row.vms.total > 0 : row.online && row.errors.includes('vms')
		},
		isUpdating(row) {
			return this.updating[row.id] !== undefined
		},
		// "8 cores · 3.4 GHz · 52°C", "4.6 GB / 15.6 GB": what the box does not send is left out
		detailOf(row, field) {
			if (field === 'cpu') {
				const c = row.cpuInfo
				return c ? [c.cores ? this.$t('{count} cores', { count: c.cores }) : '', cpuFrequency(c.freq), c.temperature ? `${c.temperature}°C` : ''].filter(Boolean).join(' · ') : ''
			}
			const d = field === 'mem' ? row.memInfo : row.diskInfo
			return d ? `${renderSize(d.used)} / ${renderSize(d.total)}` : ''
		},
		// asked first, as on the Updates tab: the box goes offline while it updates
		confirmUpdate(row) {
			this.$buefy.dialog.confirm({
				title: this.$t('Update ReCasaOS on {name}?', { name: row.name }),
				message: this.$t('The box goes offline for a few minutes and comes back with its new version.'),
				type: 'is-warning',
				hasIcon: true,
				confirmText: this.$t('Update'),
				cancelText: this.$t('Cancel'),
				onConfirm: async () => {
					const done = (await this.act(actions.box.update, [row])).get(row.key)
					if (done?.state === 'done') {
						this.updating[row.id] = row.version?.current ?? ''
					} else {
						this.failed(new Error(done?.message || done?.state || ''))
					}
				},
			})
		},
		// the box's own curves, read from it through the relay
		openStats(row) {
			this.$buefy.modal.open({
				component: BoxStatsDialog,
				hasModalCard: true,
				trapFocus: true,
				props: { box: { id: row.id, name: row.name } },
			})
		},
		// asked first; shutting down cannot be undone from here, and the text says so
		confirmPower(row, kind) {
			const off = kind === 'shutdown'
			this.$buefy.dialog.confirm({
				title: off ? this.$t('Shut down {name}?', { name: row.name }) : this.$t('Restart {name}?', { name: row.name }),
				message: off
					? this.$t('The box switches off and cannot be switched on again from here: someone has to turn it on at the box.')
					: this.$t('The box goes offline for a minute or two and comes back by itself.'),
				type: off ? 'is-danger' : 'is-warning',
				hasIcon: true,
				confirmText: off ? this.$t('Shut down') : this.$t('Restart'),
				cancelText: this.$t('Cancel'),
				focusOn: 'cancel',
				onConfirm: async () => {
					const done = (await this.act(actions.box[kind], [row])).get(row.key)
					if (done?.state !== 'done') {
						this.failed(new Error(done?.message || done?.state || ''))
					}
				},
			})
		},
		pct(value) {
			return `${Math.round(value)} %`
		},
		// a full disk or a busy processor is amber from 85 %
		levelOf(value) {
			return value >= 85 ? 'is-warning' : ''
		},
		// a box enrolled and never connected has no last_seen: new Date(null) would be 1970
		offlineText(row) {
			const date = row.lastSeen ? new Date(row.lastSeen) : null
			return date && date.getFullYear() >= 2000 ? this.$t('Offline since {time}', { time: date.toLocaleString() }) : this.$t('Never connected')
		},
		// the toast writes its message as HTML: what the core says is escaped
		failed(e) {
			this.$buefy.toast.open({ message: escape(e?.response?.data?.message || e?.message || String(e)), type: 'is-danger', queue: false })
		},
		// The code is shown once: the dialog closes from its own button only, not from Escape or a click outside.
		addBox(self) {
			this.$buefy.modal.open({
				component: AddBoxDialog,
				hasModalCard: true,
				trapFocus: true,
				canCancel: [],
				props: { self },
				events: { added: () => this.poller.now() },
			})
		},
		// A new code replaces the box's key at once and cuts its tunnel: asked first, as Remove is.
		newCode(row) {
			this.$buefy.dialog.confirm({
				title: this.$t('New code for {name}?', { name: row.name }),
				message: this.$t('Its current code stops working: the box must be enrolled again with the new one.'),
				type: 'is-warning',
				hasIcon: true,
				confirmText: this.$t('New code'),
				cancelText: this.$t('Cancel'),
				focusOn: 'cancel',
				onConfirm: () => this.$buefy.modal.open({
					component: AddBoxDialog,
					hasModalCard: true,
					trapFocus: true,
					canCancel: [],
					props: { rotate: { id: row.id, name: row.name } },
				}),
			})
		},
		rename(row) {
			this.$buefy.dialog.prompt({
				message: this.$t('New name'),
				inputAttrs: { value: row.name, maxlength: 64, required: true },
				confirmText: this.$t('Rename'),
				cancelText: this.$t('Cancel'),
				trapFocus: true,
				onConfirm: value => fleetApi.renameBox(row.id, { name: value.trim() }).then(() => this.poller.now(), this.failed),
			})
		},
		dismiss(key) {
			this.dismissed = [...this.dismissed, key].slice(-20)
			localStorage.setItem(DISMISSED, JSON.stringify(this.dismissed))
		},
		// why the box cannot take the master role now, '' when it can
		handoverBlock(row) {
			if (!(this.fleet?.relay || this.fleet?.master?.relay)) {
				return this.$t('Only a fleet over a relay can change master')
			}
			if (this.handover && !['failed', 'cancelled'].includes(this.handover.step)) {
				return this.$t('A change of master is under way')
			}
			// the box answers 409 while the cluster is on
			if (clusterOn(this.cluster)) {
				return this.$t('Turn the cluster off first')
			}
			if (!row.online) {
				return this.$t('The box is offline')
			}
			return row.canHandover ? '' : this.$t('Update ReCasaOS on it first')
		},
		// asked first, with what the change leaves behind: the boxes away, the boxes too old, the alert channels
		confirmHandover(row) {
			const others = this.rows.filter(r => !r.self && r.id !== row.id)
			// a core too old to follow stays behind, online or not
			const away = others.filter(r => !r.online && r.canHandover)
			const old = others.filter(r => !r.canHandover)
			this.$buefy.dialog.confirm({
				title: this.$t('Make {name} the master?', { name: row.name }),
				message: `<p class="mb-2">${this.$t('{name} becomes the master of this fleet, and this box one of its boxes. The Fleet page is then on {name}: a link to it shows here.', { name: escape(row.name) })}</p>${
					away.length ? `<p class="mb-2">${this.$t('Offline now, these boxes follow when they come back: {names}', { names: away.map(r => escape(r.name)).join(', ') })}</p>` : ''
				}${old.length ? `<p class="mb-2">${this.$t('Too old to follow, these boxes stay behind until they get a new code: {names}', { names: old.map(r => escape(r.name)).join(', ') })}</p>` : ''
				}<p>${this.$t('The alert channels of this box are not copied: set them again on {name}.', { name: escape(row.name) })}</p>`,
				type: 'is-warning',
				hasIcon: true,
				confirmText: this.$t('Make it the master'),
				cancelText: this.$t('Cancel'),
				focusOn: 'cancel',
				onConfirm: () => fleetApi.handover(row.id).then(() => this.poller.now(), this.failed),
			})
		},
		// the way back when the new master is gone for good; asked first, and asked again when the relay cannot renew the secret
		confirmCancelHandover() {
			const name = this.handover?.to_name || this.handover?.to || ''
			this.$buefy.dialog.confirm({
				title: this.$t('Cancel the change of master?'),
				message: `<p class="mb-2">${this.$t('Only when {name} is gone for good: while it may still answer, keep waiting.', { name: escape(name) })}</p><p>${this.$t('This box renews the fleet\'s secret at the relay, stays the master, and its boxes forget {name}. If {name} comes back, remove it from the fleet, then add it again.', { name: escape(name) })}</p>`,
				type: 'is-danger',
				hasIcon: true,
				confirmText: this.$t('Cancel the change'),
				cancelText: this.$t('Keep waiting'),
				focusOn: 'cancel',
				onConfirm: () => this.cancelHandover(false),
			})
		},
		cancelHandover(withoutRenewal) {
			return fleetApi.cancelHandover(withoutRenewal).then(() => this.poller.now(), (e) => {
				if (e?.response?.status !== 409 || e.response.data?.data?.needs !== 'without_renewal') {
					return this.failed(e)
				}
				const name = this.handover?.to_name || this.handover?.to || ''
				this.$buefy.dialog.confirm({
					title: this.$t('The relay cannot renew the fleet\'s secret'),
					message: `<p>${this.$t('{name} keeps a copy of the fleet\'s secret that still works at the relay: if it comes back, it can still act on the fleet there. Cancel anyway?', { name: escape(name) })}</p>`,
					type: 'is-danger',
					hasIcon: true,
					confirmText: this.$t('Cancel anyway'),
					cancelText: this.$t('Keep waiting'),
					focusOn: 'cancel',
					onConfirm: () => this.cancelHandover(true),
				})
			})
		},
		confirmRemove(row) {
			this.$buefy.dialog.confirm({
				title: this.$t('Remove {name} from the fleet?', { name: row.name }),
				message: this.$t('Its tunnel is cut and its code no longer works.'),
				type: 'is-danger',
				hasIcon: true,
				confirmText: this.$t('Remove'),
				cancelText: this.$t('Cancel'),
				focusOn: 'cancel',
				onConfirm: () => fleetApi.removeBox(row.id).then(() => this.poller.now(), this.failed),
			})
		},
	},
}
</script>

<style lang="scss" scoped>
$line: var(--casa-border);
$panel: var(--casa-hover-tint);

.fleet-note {
	margin-bottom: 0.75rem;
}

.fleet-summary {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
	gap: 0.75rem;
	margin-bottom: 1rem;
}

.fleet-stat {
	min-width: 0;
	padding: 0.75rem 1rem;
	border: 1px solid $line;
	border-radius: 0.875rem;
	background: $panel;
}

.fleet-stat-label {
	font-size: 0.75rem;
	letter-spacing: 0.04em;
	text-transform: uppercase;
	opacity: 0.8;
}

.fleet-stat-value {
	margin: 0.375rem 0;
	font-size: 1.625rem;
	font-weight: 600;
	line-height: 1;
}

.fleet-stat-note {
	display: flex;
	flex-wrap: wrap;
	gap: 0.25rem 0.5rem;
	align-items: center;
	min-height: 1.5rem;
	font-size: 0.75rem;
}

.fleet-boxes {
	position: relative;
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(min(100%, 30rem), 1fr));
	gap: 1rem;
	align-items: start;
	min-height: 6rem;

	// a long list: one box a line
	&.is-folding {
		grid-template-columns: minmax(0, 1fr);
		gap: 0.5rem;

		// the master has fewer buttons: the figures still line up from one box to the next
		@media screen and (min-width: 769px) {
			.fleet-row-actions {
				justify-content: flex-end;
				min-width: 12.5rem;
			}
		}

		// on a phone: the name beside the chevron, then the figures, then the buttons
		@media screen and (max-width: 768px) {
			.fleet-card-title {
				flex-basis: calc(100% - 3.5rem);
			}

			.fleet-fig {
				// three fill the line, so the buttons take the next one
				flex: 1 1 30%;
				flex-direction: column;
				gap: 0;
				min-width: 0;
			}
		}
	}
}

.fleet-boxes-empty {
	grid-column: 1 / -1;
}

// amber: the box wants a new code, or one of its meters is high
.fleet-card.is-attention {
	border-color: rgba(251, 191, 36, 0.55);
}

.fleet-card-title {
	display: flex;
	// a base width: the buttons go to the next line before the name breaks in two
	flex: 1 1 8rem;
	flex-direction: column;
	gap: 0.25rem;
	min-width: 0;
}

.fleet-card-name {
	display: flex;
	flex-wrap: wrap;
	gap: 0.25rem 0.5rem;
	align-items: center;

	h4 {
		margin: 0;
		font-size: 1.125rem;
		font-weight: 600;
		line-height: 1.2;
		overflow-wrap: anywhere;
	}
}

.fleet-card-status {
	display: flex;
	flex-wrap: wrap;
	gap: 0.25rem 0.5rem;
	align-items: center;
	font-size: 0.8125rem;
}

.fleet-card-menu {
	width: 2.75rem;
	height: 2.75rem;
	padding: 0;
	border-radius: 0.75rem;
}

.fleet-card-note {
	padding: 0.875rem;
	border: 1px solid rgba(248, 113, 113, 0.3);
	border-radius: 0.625rem;
	background: rgba(248, 113, 113, 0.1);
	font-size: 0.8125rem;
	line-height: 1.5;
}

.fleet-update {
	min-height: 1.5rem;
	border: 0;
	cursor: pointer;

	@media (max-width: 768px), (pointer: coarse) {
		min-height: 2.75rem;
	}

	&:hover {
		filter: brightness(1.15);
	}

	&:focus-visible {
		outline: 2px solid var(--casa-text);
		outline-offset: 2px;
	}
}

.fleet-card-foot {
	display: flex;
	gap: 0.5rem;
	margin-top: auto;
}

.fleet-card-button {
	flex: 1;
	min-height: 2.75rem;
	border-radius: 0.75rem;
	font-weight: 600;
}
</style>
