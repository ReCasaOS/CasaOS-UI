<template>
	<div class="meter" @click.stop @contextmenu.stop @dblclick.stop @keydown.stop @pointerdown.stop>
		<button :aria-label="$t('Widget layout')" class="configure" type="button" @click="$refs.settings.open()">•••</button>
		<button v-if="size" class="pill" :class="{ alert }" :aria-label="hint" aria-haspopup="dialog" :title="hint" type="button" @click="$refs.panel.showModal()">
			<span v-if="alert" class="alert-mark">!</span>
			<span v-if="size >= 2 && settings.mode === 2 && model.visible.length" class="reading-lines">
				<span v-for="(row, index) in model.visible.slice(0, size === 3 ? 8 : 3)" :key="index"><span>{{ row.label }}</span><b>{{ row.value }}</b></span>
			</span>
			<template v-else>
				<span class="value">{{ model.primary?.value || chipValue(first) }}</span>
				<small v-if="size >= 2 && model.primary">{{ model.primary.label }}</small>
				<span v-if="size >= 2 && settings.mode === 1" class="summary">{{ model.summary.map(row => `${row.label} ${row.value}`).join(' · ') }}</span>
			</template>
			<span v-if="size === 3 && settings.mode === 1" class="reading-lines">
				<span v-for="(row, index) in extra" :key="index"><span>{{ row.label }}</span><b>{{ row.value }}</b></span>
			</span>
			<small v-if="size === 1 && group.widgets.length > 1">+{{ group.widgets.length - 1 }}</small>
		</button>
		<dialog ref="panel" class="details" :aria-label="title" :class="{ compact: group.view === 'compact' }">
			<header>
				<strong>{{ title }}</strong>
				<button type="button" :aria-label="$t('Close')" @click="$refs.panel.close()">&times;</button>
			</header>
			<section v-for="widget in group.widgets" :key="widget.name">
				<ModuleCard :module="widget" :source="widget.source" variant="panel" @gone="$emit('gone', $event)">
					<template #default="{ card, texts, state }">
						<CardSeen :card="card" @seen="remember(widget.name, $event)" />
						<b>{{ card?.title || widget.title }}</b>
						<p v-if="state === 'unavailable'" role="status">{{ $t(texts.unavailable) }}</p>
						<p v-else-if="card?.status">{{ card.status.text }}</p>
						<dl v-if="card && state !== 'unavailable'">
							<div v-for="(row, index) in card.rows" :key="index">
								<dt>{{ row.label }}</dt>
								<dd>{{ row.value }}</dd>
								<progress v-if="group.view === 'detail' && typeof row.bar === 'number'" :aria-label="row.label" :value="row.bar" max="100"></progress>
							</div>
						</dl>
						<p v-if="card?.more > 0 && state !== 'unavailable'" class="omitted">+{{ card.more }}</p>
						<a v-if="card?.link" :href="card.link.url" target="_blank" rel="noopener noreferrer">{{ card.link.label }}</a>
					</template>
				</ModuleCard>
			</section>
		</dialog>
		<ReadingSettings ref="settings" :cards="cards" :defaults="group.defaults" :group="group" :title="title" @defaults="$emit('defaults')" @save="$emit('configure', $event)" />
	</div>
</template>

<script>
import { chipTitle, chipValue } from '@/components/apiWidgets/chip'
import ModuleCard from '@/components/moduleCards/ModuleCard.vue'
import { present } from '../layout/readings'
import CardSeen from './CardSeen'
import ReadingSettings from './ReadingSettings.vue'

export default {
	components: { CardSeen, ModuleCard, ReadingSettings },
	props: {
		size: { type: Number, default: 1 },
		group: { type: Object, required: true },
		title: { type: String, required: true },
	},
	emits: ['gone', 'configure', 'defaults'],
	data: () => ({ cards: new Map() }),
	computed: {
		settings() {
			return this.group.settings || {}
		},
		model() {
			return present(this.group.widgets, this.cards, this.settings)
		},
		extra() {
			const { visible, primary, summary } = this.model
			return visible.filter(row => row !== primary && !summary.includes(row)).slice(0, 4)
		},
		first() {
			return this.cards.get(this.group.widgets[0].name)
		},
		alert() {
			return this.group.widgets.some(({ name }) => {
				const card = this.cards.get(name)
				return this.cards.has(name) && (!card || [card.status, ...card.rows].some(row => ['danger', 'warning'].includes(row?.level)))
			})
		},
		hint() {
			return [this.title, this.model.primary?.label, this.model.primary?.value, ...this.group.widgets.map((widget) => {
				const card = this.cards.get(widget.name)
				return [chipTitle(card, widget), chipValue(card), card?.status?.text].filter(Boolean).join(' · ')
			})].join('\n')
		},
	},
	methods: {
		chipValue,
		remember(name, card) {
			this.cards.set(name, card)
		},
	},
}
</script>

<style src="./readingTiles.css"></style>

<style scoped>
.configure {
	position: absolute;
	inset: 0 0 auto auto;
	border: none;
	border-radius: 12px;
	width: 32px;
	height: 28px;
	color: white;
	background: #0c223d9c;
	font-size: 13px;
	z-index: 1;
}
.configure:hover { background: #245170; }
@media (max-width: 767px) {
	.configure { width: 40px; height: 38px; }
}
.meter {
	width: 100px;
	max-width: 100%;
	margin: auto;
}
.pill {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 4px;
	width: 100%;
	height: 26px;
	border: 1px solid #ffffff36;
	border-radius: 14px;
	background: #102532ed;
	color: #99f6e4;
	font: 600 12px system-ui, sans-serif;
	font-variant-numeric: tabular-nums;
}
.alert { color: #ffda92; background: #482611; }
.value { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
dialog.details {
	width: min(390px, 94vw);
	max-height: 75dvh;
	margin: auto;
	padding: 18px;
	border: 1px solid #ffffff36;
	border-radius: 20px;
	background: #102532;
	color: #f3fafc;
	overflow-wrap: anywhere;
}
dialog.details::backdrop { background: #06121c88; }
header, dl > div { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
header strong, dd, a { color: #99f6e4; }
header button { width: 44px; height: 44px; border-radius: 50%; border: none; background: #ffffff19; color: white; font-size: 24px; }
section { border-top: 1px solid #ffffff29; margin-top: 12px; padding-top: 12px; }
dl > div { padding: 8px 0; }
.omitted { color: #99f6e4; font-size: 11px; margin: 4px 0 0; }
.compact dl > div { padding: 2px 0; }
progress { width: 100%; height: 5px; accent-color: #5eead4; }
@media (max-width: 767px) {
	.meter { width: 100%; }
	.pill { height: 44px; font-size: 11px; }
	dialog.details { margin: auto auto 0; width: 100vw; max-width: 100vw; border-radius: 20px 20px 0 0; padding-bottom: max(20px, env(safe-area-inset-bottom)); }
}
</style>
