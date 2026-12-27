<template>
	<div class="dk-phone">
		<header class="dk-phone-head">
			<div class="dk-phone-time">
				{{ time }}
			</div>
			<div class="dk-phone-date">
				{{ date }}
			</div>
			<div v-if="total > 0" class="dk-phone-status">
				<span aria-hidden="true" class="dk-phone-dot" :class="{ 'is-quiet': running < total }"></span>
				{{ running >= total ? $t('All {n} apps are running', { n: total }) : $t('{r} of {n} apps are running', { r: running, n: total }) }}
			</div>
			<div v-if="stats.available && stats.sample" class="dk-phone-stats" :class="{ 'is-stale': stats.stale }">
				<div v-for="tile in statTiles" :key="tile.key" class="dk-phone-stat">
					<div class="dk-phone-stat-name">
						{{ $t(tile.name) }}
					</div>
					<div class="dk-phone-stat-value">
						{{ tile.value }}%
					</div>
					<div class="dk-phone-stat-track">
						<span :class="{ 'is-accent': tile.accent }" :style="{ width: `${tile.value}%` }"></span>
					</div>
				</div>
			</div>
		</header>

		<div class="dk-phone-grid">
			<div v-for="item in items" :key="item.id" :class="tileClasses(item)" @pointercancel="cancelPress" @pointerdown="startPress($event, item)" @pointermove="movePress" @pointerup="endPress" @touchend="liftPress">
				<DesktopIcon :class="{ 'has-meter': item.kind === 'app' && readings.has(item.ref) }" :app="item.kind === 'app' ? catalog[item.ref] : null" :badge="badges[item.ref] || null" :folder="folderOf(item)" :size="60" @select="tap(item)" />
				<AppReadingButton v-if="item.kind === 'app' && readings.has(item.ref)" :group="readings.get(item.ref)" :title="catalog[item.ref].title" :size="item.span ?? readings.get(item.ref).settings?.size ?? 1" @configure="$emit('configure', item.ref, $event)" @defaults="$emit('defaults')" @gone="$emit('gone', $event)" />
			</div>
		</div>

		<nav :aria-label="$t('Taskbar')" class="dk-phone-dock">
			<button v-for="app in dock" :key="app.ref" :aria-label="titleOf(app)" type="button" @click="$emit('open', app)"
				@contextmenu.prevent="$emit('menu', app, { x: $event.clientX, y: $event.clientY })">
				<AppTile :app="app" :size="58" />
			</button>
		</nav>

		<div v-if="sheet" class="dk-phone-scrim" @click="closeSheet" @keydown.esc.stop="closeSheet" @keydown.tab="trapTab">
			<div ref="sheetEl" :aria-label="sheet.name" aria-modal="true" class="dk-phone-sheet" role="dialog" tabindex="-1" @click.stop>
				<div aria-hidden="true" class="dk-phone-grip"></div>
				<div class="dk-phone-sheet-head">
					<span>{{ sheet.name }}</span>
					<button type="button" @click="closeSheet">
						{{ $t('Done') }}
					</button>
				</div>
				<div class="dk-phone-sheet-grid">
					<div v-for="app in sheet.apps" :key="app.ref" @pointercancel="cancelPress" @pointerdown="startPress($event, { id: app.ref, kind: 'app', ref: app.ref })" @pointermove="movePress" @pointerup="endPress" @touchend="liftPress">
						<DesktopIcon :app="app" :size="58" @select="tapSheet(app)" />
					</div>
				</div>
			</div>
		</div>
	</div>
</template>

<script>
import AppReadingButton from './AppReadingButton.vue'
// Desktop mode on a phone: the clock, the box's figures, the desktop's items as a grid (folders
// open as a sheet), a dock of four pinned apps. A long press opens an app's menu.
import AppTile from './AppTile.vue'
import DesktopIcon from './DesktopIcon.vue'

const LONG_PRESS_MS = 500
const STILL_PX = 8
const DOUBLE_TAP_MS = 400

export default {
	name: 'PhoneHome',
	components: { AppReadingButton, AppTile, DesktopIcon },
	props: {
		readings: { type: Map, default: () => new Map() },
		layout: { type: Object, required: true },
		catalog: { type: Object, required: true }, // ref → DesktopApp
		badges: { type: Object, default: () => ({}) },
		stats: { type: Object, required: true },
		now: { type: Date, required: true },
		running: { type: Number, default: 0 },
		total: { type: Number, default: 0 },
		locale: { type: String, default: () => (typeof navigator !== 'undefined' && navigator.language) || 'en-GB' },
	},
	emits: ['configure', 'defaults', 'gone', 'open', 'menu'],
	data() {
		// sheetRef: the folder open, kept by reference so its apps follow the catalogue
		return { sheetRef: null, press: null }
	},
	computed: {
		sheet() {
			return this.sheetRef ? this.folderOf({ kind: 'folder', ref: this.sheetRef }) : null
		},
		// the desktop's order: column by column, top to bottom
		items() {
			return [...this.layout.desktop.items]
				.filter(item => item.kind === 'folder' ? this.layout.folders[item.ref] : this.catalog[item.ref])
				.sort((a, b) => a.col - b.col || a.row - b.row)
		},
		dock() {
			return this.layout.taskbar.pinned.map(ref => this.catalog[ref]).filter(Boolean).slice(0, 4)
		},
		statTiles() {
			const s = this.stats.sample
			const tiles = [{ key: 'cpu', name: 'CPU', value: Math.round(s.cpu.percent), accent: true }]
			if (s.gpus?.length)
				tiles.push({ key: 'gpu', name: 'GPU', value: Math.round(s.gpus[0].load), accent: true })
			tiles.push({ key: 'ram', name: 'RAM', value: Math.round(s.mem.percent) })
			if (s.disk?.size)
				tiles.push({ key: 'disk', name: 'Storage', value: Math.round(s.disk.used / s.disk.size * 100) })
			return tiles
		},
		time() {
			return new Intl.DateTimeFormat(this.locale, { hour: '2-digit', minute: '2-digit' }).format(this.now)
		},
		date() {
			return new Intl.DateTimeFormat(this.locale, { weekday: 'long', day: 'numeric', month: 'long' }).format(this.now)
		},
	},
	watch: {
		// the sheet takes the focus when it opens and gives it back to the folder on close
		sheet(now, before) {
			if (now && !before) {
				this.opener = document.activeElement
				this.$nextTick(() => this.$refs.sheetEl?.focus())
			} else if (!now && before) {
				this.opener?.focus?.()
				this.opener = null
			}
		},
	},
	beforeUnmount() {
		this.cancelPress()
	},
	methods: {
		tileClasses(item) {
			const group = item.kind === 'app' && this.readings.get(item.ref)
			if (!group)
				return []
			const size = item.span ?? group.settings?.size ?? 1
			return ['dk-reading', `dk-size-${size}`]
		},
		// closes the sheet as the Done button does (the focus goes back to the folder)
		closeSheet() {
			this.sheetRef = null
		},
		// Tab stays in the sheet: the page behind it is out of reach
		trapTab(event) {
			const items = [...this.$refs.sheetEl.querySelectorAll('button')]
			const edge = event.shiftKey ? [this.$refs.sheetEl, items[0]] : [items.at(-1)]
			if (items.length && edge.includes(document.activeElement)) {
				event.preventDefault()
				items[event.shiftKey ? items.length - 1 : 0].focus()
			}
		},
		// the click that ends a long press does not open the app
		tapSheet(app) {
			const long = this.press?.long
			this.press = null
			if (!long)
				this.openFromSheet(app)
		},
		titleOf(app) {
			return app.kind === 'tool' ? this.$t(app.title) : app.title
		},
		folderOf(item) {
			if (item.kind !== 'folder')
				return null
			const folder = this.layout.folders[item.ref]
			if (!folder)
				return null
			return { name: folder.name, apps: folder.items.map(ref => this.catalog[ref]).filter(Boolean) }
		},
		startPress(event, item) {
			this.cancelPress()
			const press = { item, x: event.clientX, y: event.clientY, long: false }
			press.timer = setTimeout(() => {
				press.long = true
				const app = item.kind === 'app' ? this.catalog[item.ref] : null
				if (app)
					this.$emit('menu', app, { x: press.x, y: press.y })
			}, LONG_PRESS_MS)
			this.press = press
		},
		movePress(event) {
			if (this.press && Math.hypot(event.clientX - this.press.x, event.clientY - this.press.y) > STILL_PX)
				this.cancelPress()
		},
		endPress() {
			if (this.press)
				clearTimeout(this.press.timer)
		},
		// the finger lifting after a long press is not a tap: its click would fall on the menu and close it
		liftPress(event) {
			if (this.press?.long && event.cancelable) {
				event.preventDefault()
				// no click will come to clear it: the next Enter or Space must open
				this.press = null
			}
		},
		cancelPress() {
			if (this.press)
				clearTimeout(this.press.timer)
			this.press = null
		},
		// the sheet closes as its app opens: a window would open behind it
		openFromSheet(app) {
			// the catalogue may have been polled since the sheet opened: launch the current app
			const current = this.catalog[app.ref]
			this.sheetRef = null
			if (current)
				this.$emit('open', current)
		},
		// a tap opens; the click that ends a long press does not, nor the second tap of a double tap
		tap(item) {
			const long = this.press?.long && this.press.item.id === item.id
			this.press = null
			if (long)
				return
			const now = Date.now()
			if (this.lastTap && this.lastTap.id === item.id && now - this.lastTap.at < DOUBLE_TAP_MS)
				return
			this.lastTap = { id: item.id, at: now }
			if (item.kind === 'folder') {
				this.sheetRef = item.ref
				return
			}
			const app = this.catalog[item.ref]
			if (app)
				this.$emit('open', app)
		},
	},
}
</script>

<style scoped>
.dk-phone {
	position: absolute;
	inset: 0;
	display: flex;
	flex-direction: column;
	overflow-y: auto;
	padding-bottom: 110px;
}

.dk-phone-head {
	padding: 28px 24px 0;
	color: var(--dk-on-wall);
	/* thin light text straight on a wallpaper: readable on a bright one too */
	text-shadow: var(--dk-text-shadow);
}

.dk-phone-time {
	font-size: 76px;
	font-weight: 300;
	line-height: 1;
	letter-spacing: -2px;
	font-variant-numeric: tabular-nums;
}

.dk-phone-date {
	margin-top: 8px;
	font-size: 17px;
	color: var(--dk-text-2);
}

.dk-phone-status {
	text-shadow: none;
	display: inline-flex;
	align-items: center;
	gap: 9px;
	margin-top: 14px;
	padding: 8px 13px;
	border-radius: 999px;
	background: rgb(var(--dk-panel) / 0.55);
	border: 1px solid rgb(var(--dk-ink) / 0.1);
	font-size: 13px;
	color: var(--dk-text-2);
}

.dk-phone-dot {
	width: 7px;
	height: 7px;
	border-radius: 50%;
	background: var(--dk-ok);
	box-shadow: 0 0 9px var(--dk-accent);
}

.dk-phone-dot.is-quiet {
	background: var(--dk-muted);
	box-shadow: none;
}

.dk-phone-stats {
	text-shadow: none;
	display: grid;
	grid-template-columns: repeat(4, minmax(0, 1fr));
	gap: 8px;
	margin-top: 16px;
}

.dk-phone-stats.is-stale .dk-phone-stat-value,
.dk-phone-stats.is-stale .dk-phone-stat-track {
	opacity: 0.45;
}

.dk-phone-stat {
	padding: 10px 12px;
	border-radius: 14px;
	background: rgb(var(--dk-panel) / 0.62);
	border: 1px solid rgb(var(--dk-ink) / 0.1);
}

.dk-phone-stat-name {
	font-size: 12px;
	color: var(--dk-secondary);
}

.dk-phone-stat-value {
	margin-top: 3px;
	font-size: 19px;
	font-weight: 300;
	font-variant-numeric: tabular-nums;
}

.dk-phone-stat-track {
	height: 4px;
	margin-top: 7px;
	border-radius: 4px;
	background: rgb(var(--dk-ink) / 0.12);
	overflow: hidden;
}

.dk-phone-stat-track span {
	display: block;
	height: 100%;
	background: var(--dk-text);
}

.dk-phone-stat-track span.is-accent {
	background: var(--dk-accent);
}

.dk-phone-grid {
	display: grid;
	grid-template-columns: repeat(4, minmax(0, 1fr));
	gap: 14px 4px;
	padding: 24px 10px 0;
	touch-action: manipulation;
}

/* on the desktop an icon is dragged (touch-action: none); here a swipe that starts on one scrolls */
.dk-phone-grid :deep(.dk-icon),
.dk-phone-sheet-grid :deep(.dk-icon) {
	touch-action: manipulation;
}

.dk-phone-grid :deep(.dk-icon) {
	width: 100%;
}

.dk-phone-dock {
	position: fixed;
	left: 12px;
	right: 12px;
	bottom: 18px;
	z-index: 140; /* as the taskbar: above every window, however many were opened */
	display: flex;
	justify-content: space-around;
	padding: 10px 12px;
	border-radius: 28px;
	background: rgb(var(--dk-panel) / 0.78);
	backdrop-filter: blur(20px);
	border: 1px solid rgb(var(--dk-ink) / 0.1);
}

.dk-phone-dock button {
	padding: 0;
	border: 0;
	background: transparent;
}

.dk-phone-scrim {
	position: fixed;
	inset: 0;
	z-index: 160;
	display: flex;
	align-items: flex-end;
	background: rgba(8, 12, 18, 0.55);
}

.dk-phone-sheet {
	width: 100%;
	max-height: 85%;
	overflow-y: auto;
	padding: 10px 20px 34px;
	border-radius: 26px 26px 0 0;
	background: rgb(var(--dk-panel) / 0.97);
	border-top: 1px solid rgb(var(--dk-ink) / 0.12);
	animation: dk-sheet 0.18s ease-out;
}

.dk-phone-grip {
	width: 40px;
	height: 5px;
	margin: 0 auto 16px;
	border-radius: 5px;
	background: rgb(var(--dk-ink) / 0.25);
}

.dk-phone-sheet-head {
	display: flex;
	align-items: center;
	margin-bottom: 14px;
	font-size: 22px;
	font-weight: 500;
}

.dk-phone-sheet-head span {
	flex: 1;
}

.dk-phone-sheet-head button {
	height: 44px;
	padding: 0 18px;
	border: 0;
	border-radius: 12px;
	background: rgb(var(--dk-ink) / 0.08);
	font-size: 14px;
}

.dk-phone-sheet-grid {
	display: grid;
	grid-template-columns: repeat(4, minmax(0, 1fr));
	gap: 14px 4px;
}

.dk-phone-sheet-grid :deep(.dk-icon) {
	width: 100%;
}

@keyframes dk-sheet {
	from {
		transform: translateY(24px);
		opacity: 0;
	}
}

@media (prefers-reduced-motion: reduce) {
	.dk-phone-sheet {
		animation: none;
	}
}
</style>
