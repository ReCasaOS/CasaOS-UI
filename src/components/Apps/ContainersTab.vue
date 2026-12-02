<template>
	<section :lang="locale" class="modal-card-body containers-tab">
		<section class="settings-card has-anatomy">
			<div class="_head">
				<span class="_tile is-plain" aria-hidden="true"><b-icon icon="layers-outline" /></span>
				<div class="_text">
					<p class="_name">{{ $t('Containers') }}</p>
					<p class="_hint">
						{{ $t('One row per container of this app, as Docker sees it right now.') }}
					</p>
				</div>
				<span v-if="withContainer.length" class="_chip">{{ countText }}</span>
				<span v-if="total" class="_chip" data-total>{{ total }}</span>
				<b-button :loading="isLoading" rounded size="is-small" @click="load()">
					{{ $t('Refresh') }}
				</b-button>
			</div>

			<b-message v-if="error" class="mx-4 mb-4" size="is-small" type="is-danger">
				{{ error }}
			</b-message>

			<b-table v-else :data="rows" :loading="isLoading" :mobile-cards="false" :opened-detailed="opened"
				:show-detail-icon="false" class="is-size-7" custom-row-key="key" detail-key="key" detailed>
				<b-table-column v-slot="{ row }" :label="$t('Service')" :width="COLS[0]" field="service">
					<div :title="row.service" class="containers-tab__cut has-text-weight-semibold">
						{{ row.service }}
					</div>
					<!-- Almost every service holds a single container and naming it would say
					nothing; a scaled one needs the name to tell its replicas apart. -->
					<div v-if="row.replicas > 1" :title="row.name" class="containers-tab__cut containers-tab__mono has-text-full-03">
						{{ row.name }}
					</div>
				</b-table-column>

				<!-- the chip, and under it how long it has run or how long ago it stopped -->
				<b-table-column v-slot="{ row }" :label="$t('State')" :width="COLS[1]" field="state">
					<span v-if="stateOf(row)" :class="toneOf(stateOf(row).type)" :title="$t(stateOf(row).hint)" class="_chip containers-tab__wrap">
						{{ stateText(row) }}
					</span>
					<span v-else>{{ row.state }}</span>
					<div v-if="ageText(row)" class="containers-tab__sub">
						{{ ageText(row) }}
					</div>
				</b-table-column>

				<b-table-column v-slot="{ row }" :label="$t('Health')" :width="COLS[2]" field="health">
					<!-- The chip opens what it stands for: the command, how often it runs and
					what it last answered. -->
					<button v-if="healthOf(row).tag" :aria-expanded="isOpen(row)" :title="isOpen(row) ? $t('Hide the health check') : $t('Show the health check')"
						class="containers-tab__health" data-action="health" type="button" @click="toggle(row)">
						<span :class="toneOf(healthOf(row).tag.type)" class="_chip containers-tab__wrap">
							{{ $t(healthOf(row).tag.label) }}
						</span>
						<b-icon :icon="isOpen(row) ? 'chevron-up' : 'chevron-down'" custom-size="mdi-18px" />
					</button>
					<span v-else-if="healthOf(row).text" :title="$t(healthOf(row).text)" class="has-text-full-03"><span aria-hidden="true">—</span><span class="is-sr-only">{{ $t(healthOf(row).text) }}</span></span>
					<span v-else class="has-text-full-03">—</span>
				</b-table-column>

				<b-table-column v-slot="{ row }" :label="$t('Image')" field="image">
					<div v-if="row.image" class="containers-tab__image">
						<span :title="row.image" class="containers-tab__mono">{{ row.image }}</span>
						<button :aria-label="$t('Copy the image name')" :title="$t('Copy the image name')" class="containers-tab__copy" data-action="copy-image" type="button" @click="copyImage(row)">
							<b-icon custom-size="mdi-16px" icon="content-copy" />
						</button>
					</div>
				</b-table-column>

				<!-- in cores of those it is allowed, like the memory against its limit -->
				<b-table-column v-slot="{ row }" :label="$t('CPU')" :width="COLS[4]" field="cpu">
					<div v-if="statsOf(row)" :title="cpuCaption(row)" class="containers-tab__cpu">
						<span :class="{ 'is-alert': cpuAlert(row) }" class="_value">{{ coresText(statsOf(row).cpu_percent / 100) }}</span>
						<span v-if="allocOf(row)" class="_of containers-tab__sub">{{ $t('of {n}', { n: count(allocOf(row)).text }) }}</span>
						<Sparkline v-if="historyOf(row)" :label="$t('CPU, last 15 minutes')" :lines="[{ points: historyOf(row).points, label: 'CPU', tone: cpuAlert(row) ? 'danger' : 'primary' }]" :max="cpuMax(historyOf(row))" />
					</div>
					<span v-else class="has-text-full-03">—</span>
				</b-table-column>

				<b-table-column v-slot="{ row }" :label="$t('Memory')" :width="COLS[5]" field="memory">
					<div v-if="statsOf(row)" class="containers-tab__memory" data-memory>
						<span>{{ memoryText(statsOf(row)) }}</span>
						<template v-if="memoryShare(statsOf(row)) !== null">
							<span class="containers-tab__bar"><span :class="{ 'is-alert': memoryShare(statsOf(row)) > ALERT }" :style="{ width: `${memoryShare(statsOf(row))}%` }"></span></span>
							<span>{{ memoryShare(statsOf(row)) }} %</span>
						</template>
					</div>
					<span v-else class="has-text-full-03">—</span>
				</b-table-column>

				<b-table-column v-slot="{ row }" :label="$t('Published ports')" :width="COLS[6]" field="ports">
					<span v-if="!row.ports.length" class="has-text-full-03">{{ $t('None') }}</span>
					<div v-else class="containers-tab__ports">
						<template v-for="port in row.ports" :key="port.text">
							<a v-if="webLink(port)" :href="webLink(port)" :title="$t('Open the web interface')" class="_chip containers-tab__port" rel="noreferrer" target="_blank">{{ port.text }}</a>
							<span v-else class="_chip containers-tab__port">{{ port.text }}</span>
						</template>
					</div>
				</b-table-column>

				<b-table-column v-slot="{ row }" :label="$t('Actions')" :width="COLS[7]" header-class="has-text-right">
					<div class="containers-tab__actions">
						<!-- One service at a time: the app-level buttons take the whole stack
						down, which is a bigger outage than the fault they usually fix. -->
						<b-tooltip v-for="act in actionsFor(row)" :key="act.action" :label="$t(act.label)"
							position="is-left" type="is-dark">
							<b-button :aria-label="$t(act.label)"
								:data-action="act.action"
								:disabled="!!busy[row.id]"
								:icon-left="act.icon"
								:loading="busy[row.id] === act.action"
								rounded
								size="is-small"
								@click="run(row, act.action)" />
						</b-tooltip>
						<b-tooltip :label="logsTooltip(row)" position="is-left" type="is-dark">
							<b-button :aria-label="logsTooltip(row)"
								:disabled="!row.id"
								data-action="logs"
								icon-left="text-box-outline"
								rounded
								size="is-small"
								@click="open(row, 'logs')" />
						</b-tooltip>
						<b-tooltip :label="terminalTooltip(row)" position="is-left" type="is-dark">
							<b-button :aria-label="terminalTooltip(row)"
								:disabled="row.state !== 'running'"
								data-action="terminal"
								icon-left="console"
								rounded
								size="is-small"
								@click="open(row, 'terminal')" />
						</b-tooltip>
						<!-- the container's files are read through its running process -->
						<b-tooltip :label="filesTooltip(row)" position="is-left" type="is-dark">
							<b-button :aria-label="filesTooltip(row)"
								:disabled="row.state !== 'running'"
								data-action="files"
								icon-left="folder-outline"
								rounded
								size="is-small"
								@click="open(row, 'files')" />
						</b-tooltip>
					</div>
				</b-table-column>

				<template #detail="{ row }">
					<div class="containers-tab__check" data-health-detail>
						<div class="containers-tab__check-head">
							<div class="containers-tab__check-text">
								<p class="has-text-weight-semibold">
									{{ $t('Health check') }}
								</p>
								<p v-if="health[row.id] && !healthError[row.id]" class="has-text-full-03">
									{{ timingOf(health[row.id]) }}
								</p>
							</div>
							<!-- the Compose tab of an app built from a repository only says where its file is edited -->
							<b-button v-if="canEditCompose" data-action="edit-check" rounded size="is-small" @click="$emit('compose')">
								{{ $t('Edit in Compose') }}
							</b-button>
							<b-button data-action="check-logs" rounded size="is-small" @click="open(row, 'logs')">
								{{ $t('Logs') }}
							</b-button>
						</div>
						<b-message v-if="healthError[row.id]" class="mb-0" size="is-small" type="is-danger">
							{{ healthError[row.id] }}
						</b-message>
						<p v-else-if="!health[row.id]" class="has-text-full-03">
							{{ $t('Loading…') }}
						</p>
						<template v-else>
							<template v-if="health[row.id].command">
								<p class="has-text-full-03">
									{{ $t('Command') }}
								</p>
								<p class="containers-tab__mono containers-tab__command mb-2">
									{{ health[row.id].command }}
								</p>
							</template>

							<p class="has-text-full-03">
								{{ $t('Last checks') }}
							</p>
							<p v-if="!runsOf(row).length" class="has-text-full-03">
								{{ $t('The check has not run yet.') }}
							</p>
							<p v-for="(check, index) in runsOf(row)" :key="index" :class="check.passed ? 'has-text-success' : 'has-text-danger'"
								class="containers-tab__mono">
								{{ check.at }} {{ check.passed ? $t('passed') : $t('failed ({code})', { code: check.exitCode }) }}<template v-if="check.output"> — {{ check.output }}</template>
							</p>
						</template>

					</div>
				</template>

				<template #empty>
					<p class="has-text-centered has-text-full-03 is-size-7 py-4">
						{{ $t('Docker knows no container for this app.') }}
					</p>
				</template>
			</b-table>
		</section>
	</section>
</template>

<script>
import copy from 'clipboard-copy'
import escape from 'lodash/escape'
import { CONTAINER_STATES, containerActions, containerRows, healthCell, healthRuns } from './containerSummary'
import Sparkline from '@/components/dashboard/Sparkline.vue'
import { appendPoint, shortSize } from '@/components/dashboard/metricCards'
import { createPoller } from '@/components/Stats/poller'
import { cleanSeries } from '@/components/Stats/statsData'
import { webScheme } from '@/mixins/app/webScheme'
import { statsApi } from '@/service/stats'

const ALERT = 90

// The widths of the eight columns in the chosen design, at the panel's 72rem; the
// image (null) takes what is left. Cells pad 4 px each side, the design's 8 px gap.
const COLS = [118, 118, 60, null, 96, 110, 126, 172]

// The container's CPU as Statistics shows it: user + system, in percent of ONE core.
// The allocation (its limit, or all the cores without one) is the curve's top and
// what the alarm is measured against. No CPU point is no history.
function cpuHistory(response) {
	const alloc = response?.scale?.cpu_allocation
	if (!(alloc > 0) || !Array.isArray(response.series))
		return null
	const byTime = new Map()
	for (const s of response.series.filter(s => s?.chart === 'cpu' && (s.name === 'user' || s.name === 'system'))) {
		for (const p of cleanSeries(s.points, { stepSeconds: response.step_seconds }).points) {
			const before = byTime.has(p.t) ? byTime.get(p.t) : 0
			byTime.set(p.t, p.avg === null || before === null ? null : before + p.avg)
		}
	}
	if (!byTime.size)
		return null
	const notes = Array.isArray(response.notes) ? response.notes : []
	const points = [...byTime].sort((a, b) => a[0] - b[0]).map(([t, v]) => ({ t, v }))
	return { alloc, points, notes, scale: response.scale, machine: notes.includes('no_cpu_limit') }
}

export default {
	name: 'ContainersTab',
	components: { Sparkline },
	props: {
		appId: { type: String, required: true },
		// false for an app whose compose file is not edited here (built from a repository)
		canEditCompose: { type: Boolean, default: true },
		// the app's x-casaos block: the port its card opens is the one chip that links
		webUi: { type: Object, default: () => ({}) },
	},
	emits: ['open', 'compose'],
	data() {
		return {
			rows: [],
			isLoading: false,
			error: '',
			// container id -> the action running on it, so one row's button spins
			// without disabling the tab
			busy: {},
			// container id -> its last sample. Kept apart from the rows, which are
			// rebuilt on every reload: merged in, a refresh would blank both columns
			// for as long as the sample takes, which is most of the time between two.
			stats: {},
			// the items AppManagement keeps a history for; item id -> { alloc, points, machine }
			items: [],
			history: {},
			ALERT,
			COLS,
			// the keys of the rows whose health check is open
			opened: [],
			// container id -> its health check, as last read; and what went wrong reading it
			health: {},
			healthError: {},
		}
	},
	computed: {
		// a service the compose file declares with no container has a line, and is not counted
		withContainer() {
			return this.rows.filter(row => row.id)
		},
		// "5 containers · 4 services": a scaled service holds several
		countText() {
			const containers = this.withContainer.length
			const services = new Set(this.rows.map(row => row.service)).size
			return `${this.$t(containers === 1 ? '{count} container' : '{count} containers', { count: containers })} · ${this.$t(services === 1 ? '{count} service' : '{count} services', { count: services })}`
		},
		// Intl wants fr-fr, the interface says fr_fr
		locale() {
			return this.$i18n?.locale?.replace('_', '-')
		},
		// "806 MB · 4.1 cores of 4" beside the count, for an app of several containers.
		// The "of" adds up the allocations of the sampled containers, never past the
		// machine's cores when they are known: unlimited containers share them, not 4 each.
		total() {
			const sampled = this.withContainer.filter(row => this.stats[row.id])
			if (this.withContainer.length < 2 || !sampled.length)
				return ''
			const cpu = sampled.reduce((sum, row) => sum + this.stats[row.id].cpu_percent, 0) / 100
			const memory = sampled.reduce((sum, row) => sum + this.stats[row.id].memory_used, 0)
			const allocs = sampled.map(row => this.allocOf(row))
			const alloc = allocs.every(Boolean) ? Math.min(allocs.reduce((a, b) => a + b, 0), this.machineCores || Infinity) : 0
			const cores = this.coresText(cpu)
			return `${shortSize(memory, this.locale)} · ${alloc ? `${cores} ${this.$t('of {n}', { n: this.count(alloc).text })}` : cores}`
		},
		// the machine's cores, when the history of a container without a limit gave them
		machineCores() {
			return Object.values(this.history).find(h => h.machine)?.alloc || null
		},
	},
	mounted() {
		this.stopped = false
		// Numbers nobody refreshes are not worth a column. Stopped on unmount -- a timer
		// that outlives its component is how this dashboard once made people log in twice.
		this.poller = createPoller({ run: this.loadStats, intervalMs: 5000 })
		this.onVisibility = () => {
			this.poller.visibilityChanged()
			// back on the tab: the curves have a hole the 5 s samples cannot fill
			if (!document.hidden)
				this.loadHistory()
		}
		document.addEventListener('visibilitychange', this.onVisibility)
		this.poller.start()
		this.load({ stats: false }).then(() => this.loadHistory())
	},
	beforeUnmount() {
		this.stopped = true
		document.removeEventListener('visibilitychange', this.onVisibility)
		this.poller.stop()
	},
	methods: {
		// a state or a health as the chip of the cards: the light tag cannot be read on a dark card
		toneOf(type) {
			return { 'is-success': 'is-ok', 'is-warning': 'is-warn', 'is-danger': 'is-bad' }[type] || ''
		},
		actionsFor(row) {
			return containerActions(row)
		},

		statsOf(row) {
			return row.id ? this.stats[row.id] : null
		},

		// The history item of a row: AppManagement names a compose container
		// app:<project>:<service>:<n>, and the project is the app's id.
		// Its n is the container-number label, as AppManagement reads it; a container
		// without the label is taken for the service's one item only when it is alone.
		itemOf(row) {
			if (!row.id)
				return null
			const prefix = `app:${this.appId}:${row.service}:`
			const found = this.items.filter(item => item.app === this.appId && !item.removed && item.id.startsWith(prefix))
			if (row.number)
				return found.find(item => item.id === prefix + row.number)?.id || null
			return row.replicas === 1 && found.length === 1 ? found[0].id : null
		},

		historyOf(row) {
			const id = this.itemOf(row)
			return id ? this.history[id] : null
		},

		// the curve's top: a limit is the allocation; without one, like Statistics, the highest point + 10 %, at least one core
		cpuMax(history) {
			if (!history.machine)
				return history.alloc * 100
			return Math.max(100, 1.1 * Math.max(0, ...history.points.map(p => p.v).filter(Number.isFinite)))
		},

		// "1,5" and whether the language says it in the singular; an allocation of 0.1 + 0.2 reads 0,3
		count(value, digits = 2) {
			const options = { maximumFractionDigits: digits }
			// an interface language Intl does not know is written in English
			const locale = Intl.NumberFormat.supportedLocalesOf(this.locale || []).length ? this.locale : 'en'
			return { text: new Intl.NumberFormat(locale, options).format(value), one: new Intl.PluralRules(locale, options).select(value) === 'one' }
		},

		// "2.1 cores", "1,9 cœur": one decimal at most, singular or plural as the language counts it
		coresText(value) {
			const { text, one } = this.count(value, 1)
			return this.$t(one ? '{count} core' : '{count} cores', { count: text })
		},

		// the cores a container may use: its limit, or the machine's without one (only known from a history)
		allocOf(row) {
			return this.historyOf(row)?.alloc || this.machineCores
		},

		// The sample is in percent of ONE core, like Statistics and `docker stats` (two
		// whole cores read 200 %): an alarm past 90 % of the container's allocation.
		cpuAlert(row) {
			const cores = this.allocOf(row)
			return Boolean(cores) && this.statsOf(row).cpu_percent > ALERT * cores
		},

		// what the "of" is: a limit, or the machine's cores
		cpuCaption(row) {
			const history = this.historyOf(row)
			if (!history)
				return ''
			if (history.machine)
				return this.$t('No processor limit is set: the cores of the machine are the reference.')
			const { text, one } = this.count(history.alloc)
			return this.$t(one ? '{n} core allocated' : '{n} cores allocated', { n: text })
		},

		// "Stopped · code 137": the exit code of a container that really stopped, in its chip
		stateText(row) {
			const label = this.$t(this.stateOf(row).label)
			return row.exitCode === null || row.exitCode === undefined ? label : `${label} · ${this.$t('code {code}', { code: row.exitCode })}`
		},

		// "since 3 h" for a container that runs, "5 min ago" for one that stopped; Docker's words when they did not parse
		ageText(row) {
			const age = row.age
			if (!age)
				return ''
			if (age.text)
				return age.text
			const min = Math.floor((age.since ?? age.ago) / 60)
			if (min < 1)
				return this.$t('just now')
			const [unit, n] = min < 60 ? [0, min] : min < 48 * 60 ? [1, Math.floor(min / 60)] : [2, Math.floor(min / 1440)]
			const keys = age.since === undefined ? ['{n} min ago', '{n} h ago', '{n} d ago'] : ['since {n} min', 'since {n} h', 'since {n} d']
			return this.$t(keys[unit], { n })
		},

		memoryText(stat) {
			if (!stat.memory_limit)
				return shortSize(stat.memory_used, this.locale)

			return `${shortSize(stat.memory_used, this.locale)} / ${shortSize(stat.memory_limit, this.locale)}`
		},

		memoryShare(stat) {
			return stat.memory_limit > 0 ? Math.min(100, Math.round((stat.memory_used / stat.memory_limit) * 100)) : null
		},

		// only the port the app's card opens is known to speak HTTP
		webLink(port) {
			const ui = this.webUi || {}
			if (!ui.port_map || String(ui.port_map) !== String(port.published) || port.protocol !== 'tcp')
				return ''
			return `${webScheme(ui.scheme)}://${ui.hostname || this.$baseIp}:${port.published}${ui.index || ''}`
		},

		// A browser may refuse the clipboard (a box served over plain http): say so.
		copyImage(row) {
			Promise.resolve(copy(row.image)).then(
				() => this.$buefy.toast.open({ message: this.$t('Copied to clipboard'), type: 'is-success' }),
				() => this.$buefy.toast.open({ message: this.$t('The text could not be copied.'), type: 'is-danger' }),
			)
		},

		// Read on open and on coming back to the tab; the 5 s samples extend it. A
		// refused or failed read leaves the rows without curves; their values stay.
		async loadHistory() {
			let items = []
			try {
				const list = await statsApi.list('app_management')
				items = Array.isArray(list?.items) ? list.items.filter(item => item && typeof item.id === 'string') : []
			} catch {
				// no history: values only
			}
			if (this.stopped)
				return
			this.items = items
			const ids = this.withContainer.map(row => this.itemOf(row)).filter(Boolean)
			const read = await Promise.all(ids.map(id => statsApi.series('app_management', id, 'live').then(cpuHistory, () => null)))
			if (this.stopped)
				return
			const history = {}
			ids.forEach((id, i) => {
				if (read[i])
					history[id] = read[i]
			})
			this.history = history
		},

		// Failure here is silent on purpose: this runs every few seconds in the
		// background, and a toast per tick would bury the tab. The columns fall back
		// to showing nothing, which is what "not measured" looks like.
		async loadStats() {
			try {
				const res = await this.$api.container.getContainerStats(this.appId)
				const byId = {}
				for (const stat of res.data.data || [])
					byId[stat.container_id] = stat

				if (this.stopped)
					return
				this.stats = byId
				// each sample extends its curve, in Unix seconds like the series; never before its last point (the browser clock may lag the box)
				const now = Math.round(Date.now() / 1000)
				const history = { ...this.history }
				for (const row of this.withContainer) {
					const id = this.itemOf(row)
					if (id && history[id] && byId[row.id])
						history[id] = { ...history[id], points: appendPoint(history[id].points, Math.max(now, (history[id].points.at(-1)?.t ?? 0) + 1), byId[row.id].cpu_percent) }
				}
				this.history = history
			} catch {
				// keep the last sample rather than blanking the columns on one bad tick
			}
		},

		// Synchronously, then reload: the row has to show what actually happened, and
		// the endpoint answers once Docker has done it rather than promising to.
		async run(row, action) {
			if (!row.id || this.busy[row.id])
				return

			this.busy = { ...this.busy, [row.id]: action }
			try {
				await this.$api.container.setContainerStatus(this.appId, row.id, action)
				await this.load()
			} catch (error) {
				const data = error.response && error.response.data
				this.$buefy.toast.open({
					message: escape((data && data.message) || error.message),
					type: 'is-danger',
					position: 'is-top',
					duration: 5000,
				})
			} finally {
				const { [row.id]: _done, ...rest } = this.busy
				this.busy = rest
			}
		},

		stateOf(row) {
			return CONTAINER_STATES[row.state]
		},

		isOpen(row) {
			return this.opened.includes(row.key)
		},

		toggle(row) {
			if (this.isOpen(row)) {
				this.opened = this.opened.filter(key => key !== row.key)
				return
			}
			this.opened = [...this.opened, row.key]
			this.loadHealth(row)
		},

		async loadHealth(row) {
			const { [row.id]: _gone, ...rest } = this.healthError
			this.healthError = rest
			try {
				const res = await this.$api.container.getContainerHealth(this.appId, row.id)
				this.health = { ...this.health, [row.id]: res.data.data || {} }
			} catch (error) {
				const data = error.response && error.response.data
				this.healthError = { ...this.healthError, [row.id]: (data && data.message) || error.message }
			}
		},

		runsOf(row) {
			return healthRuns(this.health[row.id] && this.health[row.id].checks)
		},

		// One sentence for the four numbers of a check; the start period only when there is one.
		timingOf(check) {
			const words = this.$t('Every {interval} s, {timeout} s allowed per run. Failed runs in a row before it is unhealthy: {retries}.', {
				interval: check.interval,
				timeout: check.timeout,
				retries: check.retries,
			})

			return check.start_period ? `${words} ${this.$t('Failed runs in the first {start} s do not count.', { start: check.start_period })}` : words
		},

		healthOf(row) {
			return healthCell(row)
		},

		terminalTooltip(row) {
			// A shell can only be opened inside a process that is running; saying so
			// beats a button that fails when pressed.
			if (!row.id)
				return this.$t('The compose file declares this service, but Docker runs no container for it.')

			return row.state === 'running' ? this.$t('Terminal') : this.$t('Only a running service has a terminal.')
		},

		filesTooltip(row) {
			if (!row.id)
				return this.$t('The compose file declares this service, but Docker runs no container for it.')

			return row.state === 'running' ? this.$t('Files') : this.$t('Only a running service shows its files.')
		},

		logsTooltip(row) {
			return row.id ? this.$t('Logs') : this.$t('The compose file declares this service, but Docker runs no container for it.')
		},

		// The row names the exact container, so a service with several of them opens the
		// one that was clicked instead of whichever the panel would have guessed.
		open(row, tab) {
			this.$emit('open', { service: row.service, containerId: row.id, tab })
		},

		async load({ stats = true } = {}) {
			this.isLoading = true
			this.error = ''
			try {
				const res = await this.$openAPI.appManagement.compose.composeAppContainers(this.appId)
				this.rows = containerRows(res.data.data)
				if (stats) {
					this.poller.now()
					// a container started or recreated since has no history read yet
					if (this.withContainer.some(row => !this.historyOf(row)))
						this.loadHistory()
				}
				// An open check is re-read with its row. It is closed when its container is
				// gone or stopped: the chip that would close it is no longer drawn.
				this.opened = this.opened.filter(key => this.rows.some(row => row.key === key && healthCell(row).tag))
				this.rows.filter(row => this.isOpen(row)).forEach(row => this.loadHealth(row))
			} catch (error) {
				const data = error.response && error.response.data
				this.error = (data && data.message) || error.message
			} finally {
				this.isLoading = false
			}
		},
	},
}
</script>

<style lang="scss" scoped>
.containers-tab {
  // Eight columns of fixed widths (COLS) that fit the panel at 72rem; on a narrower
  // window the table scrolls inside its card rather than crushing every cell, and
  // the dialog itself never scrolls sideways. The card's edges are the wrapper's padding.
  :deep(.table-wrapper) {
    overflow-x: auto;
    padding: 0 0.75rem;
  }

  :deep(.table) {
    min-width: 60rem;
    table-layout: fixed;
  }

  // one line, cut with an ellipsis; the whole text in its title
  &__cut {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    word-break: normal;
  }

  // the small line under a value: since when, of how many
  &__sub {
    display: block;
    margin-top: 0.125rem;
    color: var(--casa-text-secondary);
    font-size: 0.6875rem;
  }

  &__mono {
    font-family: 'Monaco', 'Consolas', monospace;
    word-break: break-all;
  }

  // the image on one line, cut with an ellipsis; the whole name is in its title and the copy button
  &__image {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    min-width: 0;

    .containers-tab__mono {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      word-break: normal;
    }
  }

  &__copy {
    flex: none;
    padding: 0;
    border: 0;
    background: none;
    color: var(--casa-text-secondary);
    cursor: pointer;
  }

  // a port mapping breaking mid-token turned `6881 → 6881/tcp` into a column one character wide
  &__ports {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
  }

  &__port {
    font-family: 'Monaco', 'Consolas', monospace;
    white-space: nowrap;
  }

  a.containers-tab__port {
    color: var(--casa-chart-primary);
  }

  // the cores, "of 4" under them, the curve under that at 90 × 20
  &__cpu {
    ._value {
      font-weight: 600;
      white-space: nowrap;
    }

    :deep(.sparkline-box) {
      width: 90px;
      margin-top: 0.125rem;
    }

    :deep(.sparkline) {
      height: 20px;
    }
  }

  .is-alert {
    color: var(--casa-text-danger);
  }

  // used / limit, bar and share; the bar and share wrap under the amount in the narrow column
  &__memory {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    column-gap: 0.5rem;
    white-space: nowrap;
  }

  &__bar {
    flex: none;
    width: 3rem;
    height: 0.25rem;
    overflow: hidden;
    border-radius: 2px;
    background: var(--casa-divider-soft);

    > span {
      display: block;
      height: 100%;
      background: var(--casa-chart-primary);

      &.is-alert {
        background: var(--casa-text-danger);
      }
    }
  }

  // the five buttons on one line, at the right
  &__actions {
    display: flex;
    justify-content: flex-end;
    gap: 0.25rem;
  }

  // the chip and its chevron, as one control
  // in the 60 px column a longer word ("Healthy") puts the chevron under the chip
  &__health {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    max-width: 100%;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    cursor: pointer;
  }

  // a narrower chip: "Unhealthy" and "Starting up" stay inside the column's gap
  &__health ._chip {
    padding-right: 5px;
    padding-left: 5px;
  }

  // a state or a health in other words ("En mauvaise santé", "Parado · código 137") wraps
  // inside its column rather than run over the next; one line keeps the chip's look. A single
  // word wider than the 60 px column ("Inicializando") is hyphenated in the tab's language,
  // cut anywhere where the browser has no dictionary for it
  ._chip.containers-tab__wrap {
    flex-shrink: 1;
    min-width: 0;
    max-width: 100%;
    overflow-wrap: anywhere;
    hyphens: auto;
    height: auto;
    min-height: 1.375rem;
    padding-top: 0.125rem;
    padding-bottom: 0.125rem;
    line-height: 1.2;
    text-align: left;
    white-space: normal;
  }

  // the health check a line opens: a card of its own inside the table
  &__check {
    padding: 0.75rem 1rem;
    border: 1px solid $primary;
    border-radius: 12px;
    background: var(--casa-surface-card);
  }

  // what the check is and how often it runs, its two buttons at the right
  &__check-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
    margin-bottom: 0.5rem;
  }

  &__check-text {
    flex: 1 1 14rem;
    min-width: 0;
  }

  &__command {
    padding: 0.375rem 0.625rem;
    border-radius: 0.5rem;
    background: var(--casa-hover-tint);
  }

  // the table is the card's body: no ground of its own, edges on the card's padding
  .settings-card {
    overflow: hidden;
  }

  :deep(.table) {
    background: transparent;

    th {
      border-width: 0 0 1px;
      color: var(--casa-text-secondary);
      font-size: 0.75rem;
      font-weight: 600;
    }

    // 4 px each side: the design's 8 px between columns, around the widths of COLS
    th,
    td {
      box-sizing: content-box;
      padding-right: 4px;
      padding-left: 4px;
    }

    td {
      border-color: var(--casa-divider-soft);
      vertical-align: middle;
    }

    tr:last-child td {
      border-bottom-width: 0;
    }

    // the line a health check opens under: no ground nor shadow of its own, the card inside frames it
    tr.detail {
      background: transparent;
      box-shadow: none;

      .detail-container {
        padding: 0.25rem 0;
      }
    }
  }
}
</style>
