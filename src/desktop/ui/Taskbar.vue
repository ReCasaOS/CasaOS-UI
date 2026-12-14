<template>
	<nav :aria-label="$t('Taskbar')" class="dk-taskbar">
		<!-- too narrow to read, it is not reached either (a clipped link would take the focus out of sight) -->
		<div ref="lead" class="dk-bar-side is-lead" :class="{ 'is-squeezed': squeezed }">
			<slot name="lead" />
		</div>
		<div class="dk-bar-main">
			<button :aria-expanded="String(startOpen)" :aria-label="$t('Start')" class="dk-start-btn dk-hover" :class="{ 'is-on': startOpen }"
				type="button" @click.stop="$emit('toggleStart')">
				<svg aria-hidden="true" height="22" viewBox="0 0 24 24" width="22"><path d="M3 11.2 12 4l9 7.2V20H3z" fill="var(--dk-accent, #F2B54A)" /><rect fill="var(--dk-ground)" height="3.4" rx=".6" width="3.6" x="7.5" y="12.5" /><rect fill="var(--dk-ground)" height="3.4" rx=".6" width="3.6" x="12.9" y="12.5" /></svg>
			</button>
			<button :aria-label="$t('Search')" class="dk-search-pill" type="button" @click.stop="$emit('search')">
				<svg aria-hidden="true" height="15" viewBox="0 0 24 24" width="15"><circle cx="11" cy="11" fill="none" r="6.5" stroke="currentColor" stroke-width="2" /><path d="M16 16l4 4" stroke="currentColor" stroke-linecap="round" stroke-width="2" /></svg>
				<span>{{ $t('Search') }}</span>
			</button>
			<div ref="tasks" class="dk-tasks" :class="{ 'is-crowded': crowded }">
				<button v-for="task in tasks" :key="task.key" :aria-current="task.win && task.win.id === front ? 'true' : null" :aria-label="task.title" :aria-pressed="String(Boolean(task.win))"
					class="dk-task dk-hover" :data-label="task.title" :class="{ 'is-open': Boolean(task.win), 'is-front': task.win && task.win.id === front }" type="button"
					@click.stop="press(task)" @contextmenu.prevent.stop="task.app && $emit('menu', task.app, { x: $event.clientX, y: $event.clientY })">
					<AppTile v-if="task.app" :app="task.app" :size="28" />
					<span v-else aria-hidden="true" class="dk-task-folder"></span>
					<span aria-hidden="true" class="dk-task-mark"></span>
				</button>
			</div>
		</div>
		<div class="dk-bar-side is-end">
			<div class="dk-tray">
				<slot name="tray" />
				<HealthDot v-if="health" :announce="!healthShownElsewhere" class="dk-tray-health" compact :health="health" />
				<button v-if="stats && stats.available && stats.sample" :aria-label="$t('CPU {cpu}%, RAM {ram}%', { cpu, ram })"
					class="dk-meters dk-hover" :class="{ 'is-stale': stats.stale }" type="button" @click.stop="$emit('openMonitor')">
					<span class="dk-meter-row"><span class="dk-meter-name">{{ $t('CPU') }}</span><span class="dk-meter-track"><span class="dk-meter-fill is-accent" :style="{ width: `${cpu}%` }"></span></span></span>
					<span class="dk-meter-row"><span class="dk-meter-name">{{ $t('RAM') }}</span><span class="dk-meter-track"><span class="dk-meter-fill" :style="{ width: `${ram}%` }"></span></span></span>
				</button>
				<button ref="clock" :aria-expanded="String(calendar)" class="dk-task-clock dk-hover" type="button" @click.stop="calendar = !calendar">
					<span class="dk-clock-time">{{ time }}</span>
					<span class="dk-clock-date">{{ date }}</span>
				</button>
				<MiniCalendar v-if="calendar" ref="calendar" :locale="locale" :today="now" @keydown.esc.stop="closeCalendar(true)" />
			</div>
		</div>
	</nav>
</template>

<script>
// The taskbar: Start, search, pinned apps and open windows (a marker under each open one), tray.
import AppTile from './AppTile.vue'
import HealthDot from './HealthDot.vue'
import MiniCalendar from './MiniCalendar.vue'

// below this, a headline on the free side shows hardly a word
const LEAD_MIN = 140

export default {
	name: 'Taskbar',
	components: { AppTile, HealthDot, MiniCalendar },
	props: {
		pinned: { type: Array, required: true }, // DesktopApps
		wm: { type: Object, required: true },
		catalog: { type: Object, required: true }, // ref → DesktopApp
		startOpen: { type: Boolean, default: false },
		healthShownElsewhere: { type: Boolean, default: false }, // the This box panel says the box's health too: one of the two reads a change out
		now: { type: Date, required: true },
		stats: { type: Object, default: null },
		health: { type: Object, default: null }, // stats/health.js: the dot in the tray // the stats source: CPU and RAM meters when it is available
		locale: { type: String, default: () => (typeof navigator !== 'undefined' && navigator.language) || 'en-GB' },
	},
	emits: ['toggleStart', 'search', 'open', 'menu', 'openMonitor'],
	data() {
		return { calendar: false, crowded: false, squeezed: false }
	},
	computed: {
		front() {
			return this.wm.top()
		},
		tasks() {
			const windowOf = ref => this.wm.list.find(win => win.ref === ref)
			const pinnedRefs = new Set(this.pinned.map(app => app.ref))
			const pins = this.pinned.map(app => ({ key: app.ref, title: this.titleOf(app), app, win: windowOf(app.ref) }))
			const others = this.wm.list.filter(win => !pinnedRefs.has(win.ref)).map(win => ({
				key: win.ref,
				title: win.title,
				app: this.catalog[win.ref] || null,
				win,
			}))
			return [...pins, ...others]
		},
		cpu() {
			return Math.round(Math.max(0, Math.min(100, this.stats?.sample?.cpu?.percent || 0)))
		},
		ram() {
			return Math.round(Math.max(0, Math.min(100, this.stats?.sample?.mem?.percent || 0)))
		},
		time() {
			return new Intl.DateTimeFormat(this.locale, { hour: '2-digit', minute: '2-digit' }).format(this.now)
		},
		// the day under the time, as a desktop's clock shows it
		date() {
			return new Intl.DateTimeFormat(this.locale, { weekday: 'short', day: 'numeric', month: 'short' }).format(this.now)
		},
	},
	watch: {
		// the calendar takes the focus, and closes on a click elsewhere
		calendar(open) {
			if (open) {
				document.addEventListener('mousedown', this.outsideCalendar)
				document.addEventListener('keydown', this.escCalendar)
				// a click in an app's page takes the focus from this one
				window.addEventListener('blur', this.blurCalendar)
				this.$nextTick(() => this.$refs.calendar?.$el?.querySelector('button')?.focus())
			} else {
				this.unlistenCalendar()
			}
		},
	},
	mounted() {
		window.addEventListener('resize', this.measure)
		this.measure()
	},
	updated() {
		this.measure()
	},
	beforeUnmount() {
		this.unlistenCalendar()
		window.removeEventListener('resize', this.measure)
	},
	methods: {
		// the row scrolls only once its tasks no longer fit: a scrolling row clips their hover cards
		// (measured from the buttons' own places, which scrolling does not move: the row's scroll width
		// also counts the hover cards and marks)
		measure() {
			const row = this.$refs.tasks
			const first = row?.firstElementChild
			const last = row?.lastElementChild
			const crowded = Boolean(last && last.offsetLeft + last.offsetWidth - first.offsetLeft > row.clientWidth + 1)
			if (crowded !== this.crowded)
				this.crowded = crowded
			const lead = this.$refs.lead
			// measured whether or not a headline is there yet: one that comes later finds the side already marked
			const squeezed = Boolean(lead) && lead.clientWidth < LEAD_MIN
			if (squeezed !== this.squeezed)
				this.squeezed = squeezed
		},
		unlistenCalendar() {
			document.removeEventListener('mousedown', this.outsideCalendar)
			document.removeEventListener('keydown', this.escCalendar)
			window.removeEventListener('blur', this.blurCalendar)
		},
		// Esc from elsewhere closes it and leaves the focus where it is
		escCalendar(event) {
			if (event.key !== 'Escape')
				return
			const active = document.activeElement
			this.closeCalendar(!active || active === document.body || Boolean(this.$refs.calendar?.$el?.contains(active)))
		},
		blurCalendar() {
			this.closeCalendar(false)
		},
		outsideCalendar(event) {
			const inside = [this.$refs.calendar?.$el, this.$refs.clock].some(el => el?.contains(event.target))
			if (!inside)
				this.closeCalendar(false)
		},
		closeCalendar(refocus) {
			this.calendar = false
			if (refocus)
				this.$refs.clock?.focus()
		},
		titleOf(app) {
			return app.kind === 'tool' ? this.$t(app.title) : app.title
		},
		press(task) {
			if (!task.win) {
				this.$emit('open', task.app)
				return
			}
			if (task.win.id === this.front && !task.win.min)
				this.wm.minimize(task.win.id)
			else
				this.wm.focus(task.win.id)
		},
	},
}
</script>

<style scoped>
/* docked edge to edge, or afloat with round corners: the look says which (desktop.scss) */
.dk-taskbar {
	position: absolute;
	left: var(--dk-bar-inset);
	right: var(--dk-bar-inset);
	bottom: var(--dk-bar-bottom);
	z-index: 140;
	height: var(--dk-bar-height);
	box-sizing: border-box;
	display: flex;
	align-items: center;
	padding: 0 10px;
	border: solid var(--dk-edge);
	border-width: var(--dk-bar-border);
	border-radius: var(--dk-bar-radius);
	background: var(--dk-glass);
	backdrop-filter: var(--dk-blur);
	box-shadow: var(--dk-shadow-soft);
}

/* Start, the search and the apps stand in the middle; the tray at the end */
.dk-bar-side {
	flex: 1 1 0;
	min-width: 0;
	display: flex;
}

/* what DesktopRoot puts on the free side (the headlines): it gives way first, Start stays in the middle */
.dk-bar-side.is-lead {
	overflow: hidden;
}
.dk-bar-side.is-lead.is-squeezed > * {
	visibility: hidden;
}
/* a margin inside: a padding of the side would move the middle off centre */
.dk-bar-side.is-lead > * {
	margin-right: 12px;
}
@media (max-width: 900px) {
	.dk-bar-side.is-lead > * {
		display: none;
	}
}
.dk-bar-side.is-end {
	justify-content: flex-end;
	/* the tray keeps its room: the tasks in the middle give way (and scroll) before it */
	min-width: max-content;
}

.dk-bar-main {
	flex: 0 1 auto;
	min-width: 0;
	display: flex;
	align-items: center;
	gap: 4px;
}

.dk-task-clock {
	display: flex;
	flex-direction: column;
	align-items: flex-end;
	line-height: 1.25;
}

.dk-clock-time {
	font-weight: 500;
}

.dk-clock-date {
	font-size: 12px;
	color: var(--dk-text-2);
}

.dk-start-btn,
.dk-task {
	position: relative;
	width: 44px;
	height: 42px;
	flex: none;
	display: flex;
	align-items: center;
	justify-content: center;
	border: 0;
	border-radius: 9px;
	background: transparent;
}

/* the row of tasks scrolls sideways inside its room once full (Start and the tray stay put); until
   then it does not, so the hover card above each task is not clipped */
.dk-tasks {
	flex: 0 1 auto;
	min-width: 0;
	display: flex;
	gap: 4px;
}

.dk-tasks.is-crowded {
	overflow-x: auto;
	overflow-y: hidden;
	scrollbar-width: none;
}

.dk-tasks::-webkit-scrollbar {
	display: none;
}

/* many pins and windows on a narrow desktop: the tasks give way, the bell and the clock stay */
.dk-task {
	flex: 0 1 44px;
	min-width: 30px;
}

.dk-start-btn.is-on {
	background: var(--dk-accent-soft);
}

.dk-search-pill {
	width: 240px;
	height: 36px;
	margin: 0 6px;
	display: flex;
	align-items: center;
	gap: 8px;
	padding: 0 14px;
	border: 1px solid rgb(var(--dk-ink) / 0.1);
	border-radius: 18px;
	background: rgb(var(--dk-well) / 0.45);
	color: var(--dk-muted);
	font-size: 13.5px;
}

.dk-task.is-open {
	background: rgb(var(--dk-ink) / 0.06);
}

.dk-task.is-front {
	background: rgb(var(--dk-ink) / 0.12);
}

.dk-task-mark {
	position: absolute;
	bottom: 3px;
	left: 50%;
	width: 0;
	height: 3px;
	border-radius: 3px;
	background: var(--dk-accent);
	transform: translateX(-50%);
	transition: width 0.15s;
}

.dk-task.is-open .dk-task-mark {
	width: 8px;
}

.dk-task.is-front .dk-task-mark {
	width: 16px;
}

.dk-task-folder {
	width: 28px;
	height: 28px;
	border-radius: 8px;
	background: rgb(var(--dk-ink) / 0.16);
}

.dk-tray {
	margin-left: auto;
	flex: none;
	display: flex;
	align-items: center;
	gap: 4px;
}

.dk-tray-health {
	padding: 0 6px;
}

/* one column for the names, as wide as the longest in the account's language: « Processeur » ran
over its bar and hid a low fill */
.dk-meters {
	display: grid;
	grid-template-columns: auto auto;
	align-items: center;
	gap: 5px 8px;
	padding: 6px 10px;
	border: 0;
	border-radius: 8px;
	background: transparent;
	font-size: 11.5px;
	color: var(--dk-text-2);
}

.dk-meters.is-stale .dk-meter-fill {
	opacity: 0.4;
}

.dk-meter-row {
	display: contents;
}

.dk-meter-name {
	text-align: left;
}

.dk-meter-track {
	display: block;
	width: 52px;
	height: 4px;
	border-radius: 4px;
	background: rgb(var(--dk-ink) / 0.14);
	overflow: hidden;
}

.dk-meter-fill {
	display: block;
	height: 100%;
	border-radius: 4px;
	background: var(--dk-text);
}

.dk-meter-fill.is-accent {
	background: var(--dk-accent);
}

/* a hover card with the window's whole title above its button */
.dk-task::after {
	content: attr(data-label);
	position: absolute;
	bottom: calc(100% + 8px);
	left: 50%;
	transform: translateX(-50%);
	padding: 6px 10px;
	border-radius: 7px;
	background: rgb(var(--dk-panel) / 0.97);
	border: 1px solid var(--dk-edge);
	font-size: 12.5px;
	white-space: nowrap;
	opacity: 0;
	pointer-events: none;
	transition: opacity 0.12s 0.3s;
}

.dk-task:hover::after,
.dk-task:focus-visible::after {
	opacity: 1;
}

.dk-task-clock {
	border: 0;
	border-radius: 8px;
	background: transparent;
	padding: 5px 10px;
	font-size: 13px;
	font-variant-numeric: tabular-nums;
}

@media (max-width: 1100px) {
	.dk-search-pill span {
		display: none;
	}

	.dk-search-pill {
		width: 40px;
		justify-content: center;
		padding: 0;
	}
}

@media (prefers-reduced-motion: reduce) {
	.dk-task-mark {
		transition: none;
	}
}
</style>
