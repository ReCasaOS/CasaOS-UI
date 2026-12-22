<template>
	<!-- The small ones (CasaOS#339): the weather and the API widgets made chips, in a row under the big clock (DesktopRoot's #dk-chips).
		Past the room of the row, the others are behind a "+N". A chip opens its details; its right-click (or the menu key) makes it a card. -->
	<Teleport defer to="#dk-chips">
		<div ref="row" :aria-label="$t('Widgets')" class="dk-chips" role="region" @click.stop @contextmenu.stop.prevent>
			<span ref="weather" class="dk-chips-weather">
				<WeatherWidget />
			</span>
			<!-- Every chip is drawn here, the folded ones hidden but measured: each widget is read once, and its width is known before it
				is folded or comes back. The "+N" list shows the folded ones from what their chip read. -->
			<span ref="chipsBox" class="dk-chips-box">
				<ModuleCard v-for="(item, index) in split.chips" :key="item.name" :module="{ name: item.name, title: item.title }" :source="item.source" variant="panel"
					@gone="apiWidgetGone($event)" @loaded="chipLoaded">
					<template #default="{ card }">
						<CardSeen :card="card" @seen="seen = { ...seen, [item.name]: $event }" />
						<b-dropdown :aria-hidden="index >= shownChips ? 'true' : undefined" :class="{ 'is-folded': index >= shownChips }" :data-chip="item.name"
							:mobile-modal="false" :trigger-tabindex="-1" aria-role="dialog" class="dk-chip-drop" position="is-bottom-left" @active-change="activeChips[item.name] = $event">
							<template #trigger>
								<button :aria-label="`${chipTitle(card, item)}: ${chipValue(card)}`" :title="chipTitle(card, item)" class="dk-chip" type="button"
									@contextmenu.prevent.stop="menu(item, true, $event)" @keydown.shift.f10.prevent.stop="menu(item, true, $event)"
									@keydown.context-menu.prevent.stop="menu(item, true, $event)">
									<b-icon :icon="card ? card.icon : fallbackIcon" pack="casa" size="is-small" />
									<span class="dk-chip-name">{{ chipName(card, item) }}</span>
									<span :class="`is-${chipLevel(card)}`" class="dk-chip-value">{{ chipValue(card) }}</span>
								</button>
							</template>
							<b-dropdown-item :focusable="false" class="dk-chip-card" custom>
								<p class="dk-chip-head">
									{{ chipName(card, item) }}
									<span v-if="card && card.status" :class="`is-${card.status.level}`" class="dk-chip-value">{{ card.status.text }}</span>
								</p>
								<ul v-if="card && card.rows.length">
									<li v-for="(row, line) in card.rows" :key="line" class="dk-chip-row is-line">
										<span class="dk-chip-name">{{ row.label }}</span>
										<span :class="`is-${row.level || 'none'}`" class="dk-chip-value">{{ row.value }}</span>
									</li>
								</ul>
								<HistoryAccess v-if="activeChips[item.name]" :id="item.id" :card="card" />
								<a v-if="card && card.link" :href="card.link.url" class="dk-chip-link" rel="noopener noreferrer" target="_blank">{{ card.link.label }}</a>
							</b-dropdown-item>
						</b-dropdown>
					</template>
				</ModuleCard>
			</span>
			<b-dropdown v-if="foldedChips.length" :mobile-modal="false" :trigger-tabindex="-1" aria-role="list" class="dk-chip-drop" position="is-bottom-left" @active-change="moreOpen = $event">
				<template #trigger>
					<button :aria-label="$t('{n} more', { n: foldedChips.length })" class="dk-chip is-more" type="button">
						+{{ foldedChips.length }}
					</button>
				</template>
				<b-dropdown-item :focusable="false" class="dk-chip-card" custom>
					<!-- each folded chip opens in place, with the same details as a chip of the row -->
					<details v-for="item in foldedChips" :key="item.name" class="dk-chip-fold" @toggle="foldOpen[item.name] = $event.target.open">
						<summary :title="chipTitle(seen[item.name], item)" class="dk-chip-row" @contextmenu.prevent.stop="menu(item, true, $event)"
							@keydown.context-menu.prevent.stop="menu(item, true, $event)" @keydown.shift.f10.prevent.stop="menu(item, true, $event)">
							<b-icon :icon="seen[item.name] ? seen[item.name].icon : fallbackIcon" pack="casa" size="is-small" />
							<span class="dk-chip-name">{{ chipName(seen[item.name], item) }}</span>
							<span :class="`is-${chipLevel(seen[item.name])}`" class="dk-chip-value">{{ chipValue(seen[item.name]) }}</span>
						</summary>
						<template v-if="seen[item.name]">
							<p v-if="seen[item.name].status" :class="`is-${seen[item.name].status.level}`" class="dk-chip-value">{{ seen[item.name].status.text }}</p>
							<ul v-if="seen[item.name].rows.length">
								<li v-for="(row, line) in seen[item.name].rows" :key="line" class="dk-chip-row is-line">
									<span class="dk-chip-name">{{ row.label }}</span>
									<span :class="`is-${row.level || 'none'}`" class="dk-chip-value">{{ row.value }}</span>
								</li>
							</ul>
							<HistoryAccess v-if="moreOpen && foldOpen[item.name]" :id="item.id" :card="seen[item.name]" />
							<a v-if="seen[item.name].link" :href="seen[item.name].link.url" class="dk-chip-link" rel="noopener noreferrer" target="_blank">{{ seen[item.name].link.label }}</a>
						</template>
					</details>
				</b-dropdown-item>
			</b-dropdown>
		</div>
	</Teleport>

	<!-- the others, as cards in a column beside the This box panel -->
	<div v-if="split.cards.length" :aria-label="$t('Widgets')" class="dk-widgets" role="region" :style="cardsStyle" @click.stop @contextmenu.stop.prevent @pointerdown="$emit('press', $event)">
		<div v-for="widget in split.cards" :key="widget.name" :aria-label="widget.title || widget.id" class="dk-widget" role="group" tabindex="0"
			@contextmenu.prevent.stop="menu(widget, false, $event)" @keydown.shift.f10.prevent.stop="menu(widget, false, $event)"
			@keydown.context-menu.prevent.stop="menu(widget, false, $event)">
			<ModuleCard :module="{ name: widget.name, title: widget.title }" :source="widget.source" @gone="apiWidgetGone($event)" />
		</div>
	</div>
</template>

<script>
// The owner's API widgets (Settings › API widgets) and the weather on the desktop, read through the box as the dashboards read them.
// The core lets only the owner read the widgets, so other accounts see none (and ask nothing). Their order, the hidden ones and which
// are chips are the account's choice of the dashboards (`widgets_config`, ../widgets.js): changed here, it changes there too.
import { apiWidgetsMixin } from '@/components/apiWidgets/apiWidgetsMixin'
import { chipLevel, chipName, chipTitle, chipValue } from '@/components/apiWidgets/chip'
import HistoryAccess from '@/components/apiWidgets/HistoryAccess.vue'
import ModuleCard from '@/components/moduleCards/ModuleCard.vue'
import { CARD_ICON_FALLBACK } from '@/components/moduleCards/moduleCards'
import WeatherWidget from '@/components/weather/WeatherWidget.vue'
import { signedInAs } from '../signedIn'
import { deskWidgets, fitChips, withSize } from '../widgets'

// The choice as the box answers it, for the reading and the writing alike: a choice never saved is an empty one (an empty body, or an
// answer that says success with nothing in it); any other answer, a value that is not a list included, is a failure (false): a size
// written over it would drop the entries it may hold.
function savedChoice(res) {
	if (res?.status === 200 && res.data === '')
		return []
	if (res?.data?.success !== 200)
		return false
	const data = res.data.data
	if (Array.isArray(data))
		return data
	return data === '' || data == null ? [] : false
}

// what a chip's ModuleCard read, handed up for the "+N" list (that list reads nothing itself)
const CardSeen = {
	name: 'CardSeen',
	props: { card: { type: Object, default: null } },
	emits: ['seen'],
	watch: {
		card: {
			immediate: true,
			handler(card) {
				this.$emit('seen', card)
			},
		},
	},
	render: () => null,
}

// shortcut: a chip not measured yet counts as wide as a chip can be (its max-width); a folded chip keeps that guess until it is shown
const CHIP_MAX = 196
const MORE_WIDTH = 48
const GAP = 6

export default {
	name: 'DesktopWidgets',
	components: { CardSeen, HistoryAccess, ModuleCard, WeatherWidget },
	mixins: [apiWidgetsMixin],
	props: {
		// where the person moved the column (DesktopRoot.blockStyle); its own place when null
		cardsStyle: { type: Object, default: null },
	},
	emits: ['count', 'menu', 'press'],
	data() {
		return {
			// the dashboards' choice as it was read: null before, false when it could not be (then nothing is shown)
			saved: null,
			savedSerial: 0,
			activeChips: {},
			foldOpen: {},
			moreOpen: false,
			// the width of each chip once drawn, and the room of the row for them
			widths: {},
			room: Number.POSITIVE_INFINITY,
			observer: null,
			fallbackIcon: CARD_ICON_FALLBACK,
			// what each chip's card said, by name
			seen: {},
			// the size changes go one after the other: each reads what the one before wrote
			sizeSave: Promise.resolve(),
			gone: false,
		}
	},
	computed: {
		split() {
			return deskWidgets(this.apiWidgets, this.saved)
		},
		shownChips() {
			return fitChips(this.split.chips.map(item => this.widths[item.name] ?? CHIP_MAX), this.room, MORE_WIDTH)
		},
		foldedChips() {
			return this.split.chips.slice(this.shownChips)
		},
	},
	watch: {
		// the desktop keeps its icons out from under the cards (the chips are in the clock's place)
		'split.cards.length': {
			immediate: true,
			handler(count) {
				this.$emit('count', count || 0)
			},
		},
	},
	mounted() {
		window.addEventListener('resize', this.measure)
		if (typeof ResizeObserver !== 'undefined') {
			// the row's room changes with the weather's width and the page's; the chips' with their values
			this.observer = new ResizeObserver(() => this.measure())
			for (const el of [this.$refs.row, this.$refs.weather, this.$refs.chipsBox])
				el && this.observer.observe(el)
		}
		this.measure()
	},
	beforeUnmount() {
		window.removeEventListener('resize', this.measure)
		this.observer?.disconnect()
		this.savedSerial++
		this.gone = true
	},
	methods: {
		chipLevel,
		chipName,
		chipTitle,
		chipValue,
		// the mixin asks before each reading of the list: the choice is read with it, so that a change made elsewhere is seen
		async apiWidgetsBefore() {
			const serial = ++this.savedSerial
			try {
				const saved = savedChoice(await this.$api.users.getCustomStorage('widgets_config'))
				if (serial === this.savedSerial)
					this.saved = saved
			} catch {
				// not knowing which are hidden, none is shown
				if (serial === this.savedSerial)
					this.saved = false
			}
		},
		chipLoaded() {
			this.$nextTick(this.measure)
		},
		measure() {
			const row = this.$refs.row
			if (!row)
				return
			const widths = { ...this.widths }
			let changed = false
			for (const el of row.querySelectorAll('[data-chip]')) {
				const width = el.offsetWidth + GAP
				if (width > GAP && widths[el.dataset.chip] !== width) {
					widths[el.dataset.chip] = width
					changed = true
				}
			}
			if (changed)
				this.widths = widths
			const room = row.clientWidth - (this.$refs.weather?.offsetWidth || 0) - GAP
			if (row.clientWidth > 0 && room !== this.room)
				this.room = room
		},
		menu(widget, compact, event) {
			const box = event.currentTarget?.getBoundingClientRect?.()
			// the menu key gives no place: the menu opens under the widget
			const x = event.clientX || box?.left || 0
			const y = event.clientY || box?.bottom || 0
			this.$emit('menu', { name: widget.name, compact }, { x, y })
		},
		// A chip made a card, or a card a chip: written over the choice as the box has it now, as the new dashboard writes its layout.
		// Only for the account this page was opened for: another sign-in in this browser since then gets nothing of it.
		setSize(name, compact) {
			const who = this.$store.state.user?.username || ''
			this.sizeSave = this.sizeSave.then(() => this.writeSize(who, name, compact))
			return this.sizeSave
		},
		async writeSize(who, name, compact) {
			try {
				if (this.gone || !signedInAs(who))
					return
				const saved = savedChoice(await this.$api.users.getCustomStorage('widgets_config'))
				if (!Array.isArray(saved))
					throw new Error('not a list')
				if (this.gone || !signedInAs(who))
					return
				const next = withSize(saved, name, compact)
				if ((await this.$api.users.setCustomStorage('widgets_config', next))?.data?.success !== 200)
					throw new Error('not saved')
				this.savedSerial++
				this.saved = next
			} catch {
				if (!this.gone)
					this.$buefy.toast.open({ message: this.$t('The dashboard\'s settings could not be saved.'), type: 'is-danger', duration: 5000 })
			}
		},
	},
}
</script>

<style scoped>
/* under the clock, right-aligned with it; the place above the This box panel (top 298px) */
.dk-chips {
	position: relative;
	z-index: 6;
	width: min(560px, calc(100vw - 420px));
	margin: 12px 0 0 auto;
	display: flex;
	justify-content: flex-end;
	align-items: center;
	gap: 6px;
	text-align: left;
	text-shadow: none;
}

.dk-chips-weather,
.dk-chips-box {
	flex: none;
	display: flex;
	align-items: center;
	gap: 6px;
}

/* the weather's button and the chips: the status pill's glass, the look's own colours in both themes */
.dk-chip,
.dk-chips-weather :deep(.weather-now) {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	max-width: 190px;
	height: 34px;
	padding: 0 12px;
	border: 1px solid rgb(var(--dk-ink) / 0.1);
	border-radius: 999px;
	background: rgb(var(--dk-panel) / 0.55);
	color: var(--dk-text);
	font-size: 13.5px;
	white-space: nowrap;
	cursor: pointer;
}

.dk-chip:hover,
.dk-chips-weather :deep(.weather-now:hover) {
	background: rgb(var(--dk-panel) / 0.8);
}

.dk-chip:focus-visible,
.dk-chips-weather :deep(.weather-now:focus-visible) {
	outline: 2px solid var(--dk-accent);
	outline-offset: 2px;
}

.dk-chip.is-more {
	font-weight: 600;
}

.dk-chip-name {
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	color: var(--dk-text-2);
}

.dk-chip .dk-chip-name {
	max-width: 88px;
}

.dk-chip-value {
	flex: none;
	font-weight: 600;
}

/* a long value is cut inside its chip; the details give it whole */
.dk-chip .dk-chip-value {
	flex: 0 1 auto;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
}

.dk-chip :deep(.icon) {
	flex: none;
}

.dk-chip-fold summary {
	cursor: pointer;
	list-style: none;
}

.dk-chip-fold summary::-webkit-details-marker {
	display: none;
}

.dk-chip-fold summary:focus-visible {
	outline: 2px solid var(--dk-accent);
}

.dk-chip-fold[open] {
	padding-bottom: 6px;
}

.dk-chip-fold[open] .is-line {
	padding-left: 24px;
}

/* the levels as the look says them; a plain value keeps the text's colour */
.dk-chip-value.is-ok {
	color: var(--dk-ok);
}

.dk-chip-value.is-warning {
	color: var(--dk-warn);
}

.dk-chip-value.is-danger {
	color: var(--dk-bad-text);
}

/* Buefy spaces two dropdowns side by side: the row's gap does it here */
.dk-chips .dk-chip-drop {
	margin: 0;
}

/* the details and the folded chips: on the look's glass, above the panel and the icons */
.dk-chip-drop :deep(.dropdown-menu) {
	z-index: 30;
}

.dk-chip-drop :deep(.dropdown-content),
.dk-chips-weather :deep(.dropdown-content) {
	border: 1px solid rgb(var(--dk-ink) / 0.1);
	border-radius: 14px;
	/* nearly solid: inside the clock's place the look's blur does not reach what is behind, and the panel's text would read through */
	background: rgb(var(--dk-panel) / 0.96);
	color: var(--dk-text);
	box-shadow: var(--dk-shadow-soft);
}

.dk-chips-weather :deep(.weather-card) {
	color: var(--dk-text);
}

.dk-chip-card {
	min-width: 220px;
	max-width: 300px;
	padding: 10px 14px;
	white-space: normal;
	color: var(--dk-text);
}

.dk-chip-head {
	display: flex;
	justify-content: space-between;
	gap: 8px;
	margin-bottom: 6px;
	font-weight: 600;
}

.dk-chip-row {
	box-sizing: border-box;
	display: flex;
	align-items: center;
	gap: 8px;
	width: 100%;
	padding: 5px 0;
	border: 0;
	background: transparent;
	color: inherit;
	font: inherit;
	text-align: left;
	white-space: nowrap;
}

.dk-chip-row .dk-chip-name {
	flex: 1;
}

.dk-chip-row:is(a, button):focus-visible,
.dk-chip-link:focus-visible {
	outline: 2px solid var(--dk-accent);
}

.dk-chip-link {
	display: inline-block;
	margin-top: 6px;
	color: var(--dk-accent);
	text-decoration: underline;
}

.dk-widgets {
	position: absolute;
	/* under the clock, beside the This box panel (ThisBoxPanel: top 298px): higher, the clock's digits reach it */
	top: 298px;
	right: 440px;
	z-index: 4;
	width: 320px;
	/* above the taskbar */
	max-height: calc(100% - 298px - 80px);
	display: flex;
	flex-direction: column;
	gap: 12px;
	overflow: auto;
}

.dk-widget {
	border-radius: 14px;
}

.dk-widget:focus-visible {
	outline: 2px solid var(--dk-accent);
	outline-offset: 2px;
}

/* the dashboard's cards on the look's glass (their own is a thin grey veil) */
.dk-widgets :deep(.blur-background) {
	background: var(--dk-widget);
	backdrop-filter: var(--dk-blur);
	border: 1px solid rgb(255 255 255 / 0.12);
}

@media (max-width: 1300px) {
	.dk-widgets {
		display: none;
	}
}

/* past the row's room: still measured, never seen nor reached (after .dk-widgets: chrome.spec reads its place first) */
.dk-chip-drop.is-folded {
	position: absolute;
	visibility: hidden;
	pointer-events: none;
}
</style>
