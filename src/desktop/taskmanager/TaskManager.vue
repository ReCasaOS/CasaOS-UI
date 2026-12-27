<template>
	<!-- The Task Manager, after Windows': a rail of pages on the left, the page on the right. -->
	<div class="tm" :class="{ 'is-stale': stats.stale }">
		<nav :aria-label="$t('Task Manager')" class="tm-rail">
			<button v-for="tab in tabs" :key="tab.id" :aria-current="page === tab.id ? 'page' : undefined" class="tm-tab dk-hover" :class="{ 'is-on': page === tab.id }"
				:title="$t(tab.label)" type="button" @click="page = tab.id">
				<svg aria-hidden="true" height="18" viewBox="0 0 24 24" width="18"><path :d="tab.icon" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" /></svg>
				<span>{{ $t(tab.label) }}</span>
			</button>
		</nav>

		<ProcessesPage v-if="page === 'processes'" :busy="busy" :can-write="canWrite" :catalog="catalog" :cores="cores" :errors="usage.error" :failed="failed" :items="items" :loaded="loaded"
			:mem-total="memTotal" :sample="stats.sample" @install="$emit('install')" @manage="(app, what) => $emit('manage', app, what)" @menu="(app, pos) => $emit('menu', app, pos)"
			@open="app => $emit('open', app)" @open-tool="id => $emit('openTool', id)" />
		<PerformancePage v-else-if="page === 'performance'" :disks="stats.disks" :hidden-drives="$store.state?.hiddenDrives" :history="history" :sample="stats.sample" :iface="stats.iface" :speed="stats.speed" />
		<DetailsPage v-else :cores="cores" :failed="failed" :items="items" :loaded="loaded" :now="now" />
	</div>
</template>

<script>
import { createPoller } from '@/components/Stats/poller'
// The Task Manager window: what runs on the box and what it uses, with the means to stop, start,
// restart and look after the apps. Loaded when opened, not with the desktop. It asks the box for
// every container and machine every 5 s while it is open and its page is shown.
import { normalizeItems } from '@/components/Stats/statsData'
import { statsApi } from '@/service/stats'
import DetailsPage from './DetailsPage.vue'
import { pushPoint } from './model'
import PerformancePage from './PerformancePage.vue'
import ProcessesPage from './ProcessesPage.vue'

const TABS = [
	{ id: 'processes', label: 'Processes', icon: 'M4 5h16M4 10h16M4 15h10M4 20h7' },
	{ id: 'performance', label: 'Performance', icon: 'M3 17l5-6 4 4 4-7 5 6M3 21h18' },
	{ id: 'details', label: 'Details', icon: 'M5 4h14v16H5zM8 8h8M8 12h8M8 16h5' },
]

export default {
	name: 'TaskManager',
	components: { DetailsPage, PerformancePage, ProcessesPage },
	props: {
		stats: { type: Object, required: true }, // stats/source.js
		catalog: { type: Array, required: true }, // the account's DesktopApps
		usage: { type: Object, required: true }, // stats/apps.js: restarting, error
		updating: { type: Object, default: () => new Set() }, // app names the box is updating
		canWrite: { type: Boolean, default: false },
		active: { type: Boolean, default: true }, // its window is shown, not minimised: it asks the box only then
	},
	emits: ['manage', 'menu', 'open', 'openTool', 'install'],
	data() {
		return {
			page: 'processes',
			tabs: TABS,
			items: [],
			bySource: {}, // each list as the box last gave it
			failed: false, // the last reading did not come whole: what is shown may be old
			readSeq: 0,
			loaded: false,
			now: Date.now(),
			// the figures of the last minutes, one point per sample, for the Performance graphs
			history: { cpu: [], mem: [], down: [], up: [], gpu: [] },
		}
	},
	computed: {
		cores() {
			return this.stats.sample?.cpu?.cores || 0
		},
		memTotal() {
			return this.stats.sample?.mem?.total || 0
		},
		busy() {
			return { restarting: this.usage.restarting || new Set(), recreating: this.usage.recreating || new Set(), updating: this.updating }
		},
	},
	watch: {
		active(shown) {
			if (shown)
				this.poller?.start()
			else
				this.poller?.stop()
		},
		'stats.sample': {
			handler(sample) {
				if (!sample)
					return
				const h = this.history
				this.history = {
					cpu: pushPoint(h.cpu, sample.cpu.percent),
					mem: pushPoint(h.mem, sample.mem.percent),
					down: pushPoint(h.down, this.stats.speed?.down ?? null),
					up: pushPoint(h.up, this.stats.speed?.up ?? null),
					gpu: sample.gpus.map((card, index) => pushPoint(h.gpu[index] || [], card.load)),
				}
			},
		},
	},
	created() {
		// what the box kept of the last minutes, so the graphs do not start empty
		const curves = this.stats.curves || {}
		const values = curve => (Array.isArray(curve) ? curve.slice(-59).map(point => (Number.isFinite(point?.v) ? point.v : null)) : [])
		this.history = { ...this.history, cpu: values(curves.cpu), mem: values(curves.mem) }
	},
	mounted() {
		// the only reading of the stats lists while it is open: the This box panel's own (stats/apps.js)
		// stays at its 30 s
		this.poller = createPoller({ run: this.read, intervalMs: 5000 })
		if (this.active)
			this.poller.start()
		this.onVisibility = () => this.poller.visibilityChanged()
		document.addEventListener('visibilitychange', this.onVisibility)
		this.clock = setInterval(() => {
			this.now = Date.now()
		}, 30000)
	},
	beforeUnmount() {
		this.poller?.stop()
		document.removeEventListener('visibilitychange', this.onVisibility)
		clearInterval(this.clock)
	},
	methods: {
		async read() {
			const sources = ['app_management']
			if (this.$store?.getters?.canReadModule?.('vm'))
				sources.push('virt_management')
			const seq = ++this.readSeq
			const answers = await Promise.allSettled(sources.map(source => statsApi.list(source)))
			// a reading that a later one overtook (the window minimised and shown again meanwhile)
			if (seq !== this.readSeq)
				return
			// a list the box did not give keeps what it last gave, and the pages say it may be old
			const kept = { ...this.bySource }
			answers.forEach((answer, index) => {
				if (answer.status === 'fulfilled')
					kept[sources[index]] = normalizeItems(answer.value, sources[index])
			})
			this.bySource = kept
			this.items = sources.flatMap(source => kept[source] || [])
			this.failed = answers.some(answer => answer.status === 'rejected')
			this.loaded = true
			this.now = Date.now()
		},
	},
}
</script>

<style scoped>
.tm {
	container-type: inline-size;
	flex: 1;
	min-height: 0;
	display: flex;
	background: rgb(var(--dk-panel, 20 26 40) / 0.35);
	border-radius: 0 0 12px 12px;
	overflow: hidden;
}

.tm-rail {
	flex: none;
	width: 168px;
	display: flex;
	flex-direction: column;
	gap: 2px;
	padding: 10px 8px;
	border-right: 1px solid rgb(var(--dk-ink) / 0.08);
}

.tm-tab {
	position: relative;
	display: flex;
	align-items: center;
	gap: 12px;
	padding: 9px 12px;
	border: 0;
	border-radius: 6px;
	background: transparent;
	color: inherit;
	font: inherit;
	text-align: left;
}

.tm-tab.is-on {
	background: rgb(var(--dk-ink) / 0.09);
	font-weight: 600;
}

.tm-tab.is-on::before {
	content: '';
	position: absolute;
	left: 0;
	top: 9px;
	bottom: 9px;
	width: 3px;
	border-radius: 2px;
	background: var(--dk-accent);
}

.tm.is-stale :deep(.tm-figure) {
	opacity: 0.5;
}

@container (max-width: 640px) {
	.tm-rail {
		width: 52px;
	}

	.tm-tab span {
		display: none;
	}
}
</style>
