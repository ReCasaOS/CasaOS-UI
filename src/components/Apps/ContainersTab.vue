<template>
	<section :lang="locale" class="modal-card-body containers-tab">
		<section class="settings-card has-anatomy">
			<div class="_head">
				<span class="_tile is-plain" aria-hidden="true"><b-icon icon="layers-outline" /></span>
				<div class="_text">
					<p class="_name">{{ $t('Containers') }}</p>
					<p class="_hint">
						{{ $t('One card per container of this app, as Docker sees it right now.') }}
					</p>
				</div>
				<span v-if="withContainer.length" class="_chip">{{ countText }}</span>
				<span v-if="total" class="_chip" data-total>{{ total }}</span>
				<b-button :loading="isLoading" rounded size="is-small" @click="load()">
					{{ $t('Refresh') }}
				</b-button>
			</div>
		</section>

		<b-message v-if="error" size="is-small" type="is-danger">
			{{ error }}
		</b-message>
		<div v-else-if="!rows.length && isLoading" class="containers-tab__loading" data-loading>
			<b-loading :is-full-page="false" :model-value="true" />
		</div>
		<p v-else-if="!rows.length" class="has-text-centered has-text-full-03 is-size-7 py-4">
			{{ $t('Docker knows no container for this app.') }}
		</p>

		<!-- One card per container. An app of one or two containers shows them whole; past two, a card is one line that says the
			essential and opens on its chevron: five whole cards are twice the height of the window. -->
		<template v-if="!error">
			<article v-for="row in rows" :key="row.key" :class="{ 'is-folded': !unfoldedOf(row), 'is-alert': alarming(row) }" class="settings-card has-chip containers-tab__card" data-container>
				<div class="containers-tab__head">
					<button v-if="folds" :aria-expanded="unfoldedOf(row)" :aria-label="$t('Details of {name}', { name: row.replicas > 1 ? row.name : row.service })"
						class="containers-tab__fold" data-action="fold" type="button" @click="fold(row)">
						<b-icon :icon="unfoldedOf(row) ? 'chevron-down' : 'chevron-right'" custom-size="mdi-18px" />
					</button>
					<div class="containers-tab__name">
						<div :title="row.service" class="containers-tab__cut has-text-weight-semibold">
							{{ row.service }}
						</div>
						<!-- Almost every service holds a single container and naming it would say
						nothing; a scaled one needs the name to tell its replicas apart. -->
						<div v-if="row.replicas > 1" :title="row.name" class="containers-tab__cut containers-tab__mono has-text-full-03">
							{{ row.name }}
						</div>
					</div>

					<!-- the state, with the exit code of a container that really stopped -->
					<span v-if="stateOf(row)" :class="toneOf(stateOf(row).type)" :title="$t(stateOf(row).hint)" class="_chip" data-state>{{ stateText(row) }}</span>
					<span v-else data-state>{{ row.state }}</span>

					<!-- The chip opens what it stands for: the command, how often it runs and
					what it last answered. -->
					<button v-if="healthOf(row).tag" :aria-expanded="isOpen(row)" :title="isOpen(row) ? $t('Hide the health check') : $t('Show the health check')"
						class="containers-tab__health" data-action="health" type="button" @click="toggle(row)">
						<span :class="toneOf(healthOf(row).tag.type)" class="_chip">
							{{ $t(healthOf(row).tag.label) }}
						</span>
						<b-icon :icon="isOpen(row) ? 'chevron-up' : 'chevron-down'" custom-size="mdi-18px" />
					</button>
					<!-- a container without a check shows no chip: said to who cannot see that there is none -->
					<span v-else-if="healthOf(row).text" class="is-sr-only">{{ $t(healthOf(row).text) }}</span>

					<!-- the red of a card in alert, said to who does not see it -->
					<span v-if="alarming(row)" class="is-sr-only" data-alert>{{ $t('Past 90 % of its processor or of its memory') }}</span>
					<span class="containers-tab__grow"></span>

					<!-- folded, the line keeps what one looks for first -->
					<template v-if="!unfoldedOf(row)">
						<span v-if="statsOf(row)" :class="{ 'is-alert': cpuAlert(row) }" class="containers-tab__fig" data-fig="cpu"><span class="is-sr-only">{{ `${$t('CPU')}: ` }}</span>{{ cpuLine(row) }}</span>
						<span v-if="statsOf(row)" :class="{ 'is-alert': memoryShare(statsOf(row)) > ALERT }" class="containers-tab__fig" data-fig="memory"><span class="is-sr-only">{{ `${$t('Memory')}: ` }}</span>{{ memoryLine(statsOf(row)) }}</span>
						<span v-if="row.id" class="containers-tab__fig has-text-full-03" data-fig="ports">{{ portsText(row) }}</span>
					</template>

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
				</div>

				<template v-if="unfoldedOf(row)">
					<!-- the image on its own line, whole in its title and behind the copy button -->
					<div v-if="row.image" class="containers-tab__image">
						<b-icon custom-size="mdi-16px" icon="package-variant-closed" />
						<span :title="row.image" class="containers-tab__mono">{{ row.image }}</span>
						<button :aria-label="$t('Copy the image name')" :title="$t('Copy the image name')" class="containers-tab__copy" data-action="copy-image" type="button" @click="copyImage(row)">
							<b-icon custom-size="mdi-16px" icon="content-copy" />
						</button>
					</div>

					<div class="containers-tab__tiles">
						<!-- in cores of those it is allowed, like the memory against its limit -->
						<div class="containers-tab__tile" data-tile="cpu">
							<span class="containers-tab__label">{{ cpuLabel(row) }}</span>
							<div v-if="statsOf(row)" :title="cpuCaption(row)" class="containers-tab__cpu">
								<span :class="{ 'is-alert': cpuAlert(row) }" class="_value">{{ coresText(statsOf(row).cpu_percent / 100) }}</span>
								<span v-if="allocOf(row)" class="_of containers-tab__sub">{{ $t('of {n}', { n: count(allocOf(row)).text }) }}</span>
								<Sparkline v-if="historyOf(row)" :label="$t('CPU, last 15 minutes')" :lines="[{ points: historyOf(row).points, label: 'CPU', tone: cpuAlert(row) ? 'danger' : 'primary' }]" :max="cpuMax(historyOf(row))" />
							</div>
							<span v-else class="containers-tab__sub" data-unmeasured>{{ unmeasuredText(row) }}</span>
						</div>

						<div class="containers-tab__tile" data-tile="memory">
							<span class="containers-tab__label">{{ $t('Memory') }}</span>
							<div v-if="statsOf(row)" class="containers-tab__memory" data-memory>
								<span class="_value">{{ size(statsOf(row).memory_used) }}</span>
								<template v-if="memoryShare(statsOf(row)) !== null">
									<span class="containers-tab__bar"><span :class="{ 'is-alert': memoryShare(statsOf(row)) > ALERT }" :style="{ width: `${memoryShare(statsOf(row))}%` }"></span></span>
									<span class="containers-tab__sub">{{ $t('{share} % of {limit}', { share: memoryShare(statsOf(row)), limit: size(statsOf(row).memory_limit) }) }}</span>
								</template>
								<span v-else class="containers-tab__sub">{{ $t('No limit') }}</span>
							</div>
							<span v-else class="containers-tab__sub" data-unmeasured>{{ unmeasuredText(row) }}</span>
						</div>

						<div class="containers-tab__tile" data-tile="ports">
							<span class="containers-tab__label">{{ $t('Published ports') }}</span>
							<span v-if="!row.ports.length" class="containers-tab__sub">{{ $t('None') }}</span>
							<div v-else class="containers-tab__ports">
								<template v-for="port in row.ports" :key="port.text">
									<a v-if="webLink(port)" :href="webLink(port)" :title="$t('Open the web interface')" class="_chip containers-tab__port" rel="noreferrer" target="_blank">{{ port.text }}</a>
									<span v-else class="_chip containers-tab__port">{{ port.text }}</span>
								</template>
							</div>
						</div>

						<!-- how long it has run, or how long ago it stopped, under the word of its state -->
						<div class="containers-tab__tile" data-tile="age">
							<span class="containers-tab__label">{{ stateOf(row) ? $t(stateOf(row).label) : row.state }}</span>
							<span class="_value" data-age>{{ ageText(row) || '—' }}</span>
						</div>
					</div>

					<div v-if="isOpen(row)" class="containers-tab__check" data-health-detail>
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
			</article>
		</template>
	</section>
</template>

<script>
import copy from 'clipboard-copy'
import escape from 'lodash/escape'
import { appendPoint, shortSize } from '@/components/dashboard/metricCards'
import Sparkline from '@/components/dashboard/Sparkline.vue'
import { createPoller } from '@/components/Stats/poller'
import { cleanSeries } from '@/components/Stats/statsData'
import { hostForUrl } from '@/mixins/app/hostForUrl'
import { webScheme } from '@/mixins/app/webScheme'
import { statsApi } from '@/service/stats'
import { CONTAINER_STATES, containerActions, containerRows, healthCell, healthRuns } from './containerSummary'

const ALERT = 90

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
			// the keys of the rows whose health check is open
			opened: [],
			// row key -> whether its card is open, in an app of more than two containers; and the ones somebody opened or folded
			unfolded: {},
			touched: {},
			// the first measures have come, and the cards in alert were opened for them
			alertsOpened: false,
			historyRead: false,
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
		// past two cards (a service without a container has one too) they fold to a line: five whole cards are twice the
		// height of the window
		folds() {
			return this.rows.length > 2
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

		// "2.1 cores", "1,9 cœur": one decimal at most, singular or plural as the language counts it.
		// A load that one decimal would write 0 is not none: "less than 0.1 core".
		coresText(value) {
			if (value > 0 && Number(value.toFixed(1)) === 0)
				return this.$t('less than {count} core', { count: this.count(0.1, 1).text })
			const { text, one } = this.count(value, 1)
			return this.$t(one ? '{count} core' : '{count} cores', { count: text })
		},

		size(bytes) {
			return shortSize(bytes, this.locale)
		},

		// the tile says what its curve covers; written on the curve, as on the home's glass, it cannot be read on a light window
		cpuLabel(row) {
			return this.historyOf(row) ? this.$t('CPU, last 15 minutes') : this.$t('CPU')
		},

		// a folded card's load on one line: "2.1 cores of 4", the cores alone when what it may use is not known
		cpuLine(row) {
			const cores = this.coresText(this.statsOf(row).cpu_percent / 100)
			return this.allocOf(row) ? `${cores} ${this.$t('of {n}', { n: this.count(this.allocOf(row)).text })}` : cores
		},

		// a folded card's memory on one line: the amount, and its share of the limit when there is one
		memoryLine(stat) {
			const share = this.memoryShare(stat)
			return share === null ? this.size(stat.memory_used) : this.$t('{size} · {share} %', { size: this.size(stat.memory_used), share })
		},

		portsText(row) {
			const count = row.ports.length
			return count ? this.$t(count === 1 ? '{count} port' : '{count} ports', { count }) : this.$t('no port')
		},

		// why a tile has no figure: a container that does not run has none to give, one that runs was not sampled
		unmeasuredText(row) {
			return row.state === 'running' || !row.id ? '—' : this.$t('No measure: the container is not running.')
		},

		// A card is known by the name of its container, which an update that recreates it keeps (its id changes); a
		// service without a container by its own name.
		foldKey(row) {
			return row.name || `service:${row.service}`
		},

		unfoldedOf(row) {
			return !this.folds || this.unfolded[this.foldKey(row)] === true
		},

		fold(row) {
			const open = !this.unfoldedOf(row)
			this.touched = { ...this.touched, [this.foldKey(row)]: true }
			this.unfolded = { ...this.unfolded, [this.foldKey(row)]: open }
			// a folded card shows no health check: it is closed with it, or its chip would say open what nobody sees
			if (!open)
				this.opened = this.opened.filter(key => key !== row.key)
		},

		// what makes a card arrive open: a container that is there and does not run, or one whose check fails
		troubled(row) {
			return (Boolean(row.id) && row.state !== 'running') || healthCell(row).tag?.type === 'is-danger'
		},

		// past 90 % of its cores or of its memory limit
		alarming(row) {
			const stat = this.statsOf(row)
			return Boolean(stat) && (this.cpuAlert(row) || this.memoryShare(stat) > ALERT)
		},

		// Once, when the first measures are in: a container in alert arrives open too. Not later: a load that
		// crosses the line back and forth would open and leave open a card nobody asked for.
		openAlerting() {
			// not before the containers are read: a first reading that failed would use up the one time
			if (this.alertsOpened || !this.historyRead || !this.withContainer.length || !Object.keys(this.stats).length)
				return
			this.alertsOpened = true
			const open = this.withContainer.filter(row => !this.touched[this.foldKey(row)] && this.alarming(row))
			if (open.length)
				this.unfolded = { ...this.unfolded, ...Object.fromEntries(open.map(row => [this.foldKey(row), true])) }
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

		memoryShare(stat) {
			return stat.memory_limit > 0 ? Math.min(100, Math.round((stat.memory_used / stat.memory_limit) * 100)) : null
		},

		// only the port the app's card opens is known to speak HTTP
		webLink(port) {
			const ui = this.webUi || {}
			if (!ui.port_map || String(ui.port_map) !== String(port.published) || port.protocol !== 'tcp')
				return ''
			return `${webScheme(ui.scheme)}://${hostForUrl(ui.hostname || this.$baseIp)}:${port.published}${ui.index || ''}`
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
			// read while no container was known, it has read nothing: the alerts wait for the next one
			this.historyRead = this.withContainer.length > 0
			this.openAlerting()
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
				this.openAlerting()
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
			// the check is drawn in the card: a folded one opens for it
			this.unfolded = { ...this.unfolded, [this.foldKey(row)]: true }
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
				// a card that is seen for the first time arrives folded, unless its container needs a look
				this.unfolded = { ...Object.fromEntries(this.rows.map(row => [this.foldKey(row), this.troubled(row)])), ...this.unfolded }
				// a history read that came before the containers could open nothing
				this.openAlerting()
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
  // the room of the first reading's spinner
  &__loading {
    position: relative;
    min-height: 6rem;
  }

  // a card: its head, the image, four tiles, and the health check when it is open
  &__card {
    display: flex;
    flex-direction: column;
    gap: 0.625rem;
    min-width: 0;

    // said by the figure in red too: the frame is for the eye that scans the list
    &.is-alert {
      border-color: var(--casa-text-danger);
    }
  }

  // the name, the state and the health, then the actions at the right; on a narrow window the actions go under
  &__head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
    min-height: 2rem;
  }

  &__name {
    min-width: 0;
    max-width: 16rem;
    font-size: 0.9375rem;
  }

  &__grow {
    flex: 1 1 0;
  }

  &__fold {
    display: inline-flex;
    flex: none;
    padding: 0.125rem;
    border: 0;
    border-radius: 0.375rem;
    background: none;
    color: var(--casa-text-secondary);
    cursor: pointer;

    &:focus-visible {
      outline: 2px solid var(--casa-accent);
    }
  }

  // what a folded card says of its load, its memory and its ports: in columns from one card to the next
  &__fig {
    flex: none;
    min-width: 7.5rem;
    font-size: 0.8125rem;
    white-space: nowrap;

    // "less than 0.1 core of 4" is the longest of the three
    &[data-fig='cpu'] {
      min-width: 10.5rem;
    }
  }

  // one line, cut with an ellipsis; the whole text in its title
  &__cut {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    word-break: normal;
  }

  // the small line under a value: of how many, of which limit
  &__sub {
    display: block;
    color: var(--casa-text-secondary);
    font-size: 0.75rem;
  }

  &__mono {
    font-family: 'Monaco', 'Consolas', monospace;
    word-break: break-all;
  }

  // the image on one line, cut with an ellipsis; the whole name is in its title and the copy button
  &__image {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-width: 0;
    padding: 0.3125rem 0.5rem 0.3125rem 0.625rem;
    border-radius: 0.5rem;
    background: var(--casa-hover-tint);
    font-size: 0.75rem;

    .containers-tab__mono {
      flex: 1 1 0;
      min-width: 0;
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

  // four tiles in a row; two by two on a phone
  &__tiles {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.625rem;

    @include mobile {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  &__tile {
    display: flex;
    flex-direction: column;
    gap: 0.3125rem;
    min-width: 0;
    min-height: 5.75rem;
    padding: 0.625rem 0.75rem;
    border-radius: 0.625rem;
    background: var(--casa-hover-tint);
    font-size: 0.8125rem;

    ._value {
      font-size: 1.125rem;
      font-weight: 600;
      line-height: 1.25;
    }
  }

  &__label {
    color: var(--casa-text-secondary);
    font-size: 0.75rem;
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

  // the cores and "of 4" on one line, the curve under them on the width of the tile
  &__cpu {
    display: flex;
    flex: 1;
    flex-wrap: wrap;
    align-items: baseline;
    column-gap: 0.375rem;

    ._of {
      display: inline;
    }

    :deep(.sparkline-box) {
      flex: 1 0 100%;
      align-self: flex-end;
      margin-top: 0.25rem;
    }

    :deep(.sparkline) {
      height: 24px;
    }
  }

  // the figure past 90 % of what the container may use; the card that holds it only gets its frame
  ._value.is-alert,
  &__fig.is-alert {
    color: var(--casa-text-danger);
  }

  // the amount, its bar, and its share of the limit under it
  &__memory {
    display: flex;
    flex-direction: column;
    gap: 0.3125rem;
  }

  &__bar {
    height: 0.3125rem;
    overflow: hidden;
    border-radius: 3px;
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

  // the five buttons on one line
  &__actions {
    display: flex;
    flex: none;
    gap: 0.25rem;
  }

  // the chip and its chevron, as one control
  &__health {
    display: inline-flex;
    align-items: center;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    cursor: pointer;
  }

  // the health check a chip opens: under the tiles, inside the card of its container
  &__check {
    padding-top: 0.625rem;
    border-top: 1px solid var(--casa-divider-soft);
    font-size: 0.8125rem;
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
}
</style>
