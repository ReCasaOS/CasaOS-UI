<template>
	<!-- A card of an app's settings that folds: its name folds it, a line says what it holds. Folded, its content
		stays in the page (v-show): its fields are saved and checked as the others. No other control sits inside
		the folding button: a switch or a chip goes in the "side" slot, beside it. -->
	<section :class="{ 'is-flagged': tone === 'is-bad' }" class="settings-card has-anatomy fold-card">
		<div class="_head">
			<span :class="tone || (open ? '' : 'is-plain')" aria-hidden="true" class="_tile"><b-icon :icon="icon" /></span>
			<!-- named by its name alone: the summary is said after it, as a description -->
			<button :aria-controls="bodyId" :aria-describedby="described" :aria-expanded="String(open)" :aria-label="name" class="_text fold-card__toggle" type="button" @click="toggle">
				<span class="_name">{{ name }}</span>
				<span v-if="summary" :id="`${bodyId}-summary`" class="_hint fold-card__summary">{{ summary }}</span>
			</button>
			<!-- said with the button too: the colour of the tile is not read aloud -->
			<span v-if="chip" :id="`${bodyId}-chip`" :class="chip.tone" class="_chip fold-card__chip">{{ chip.text }}</span>
			<slot name="side" />
			<!-- the same action for the pointer; the keyboard has the button above -->
			<b-icon :icon="open ? 'chevron-up' : 'chevron-down'" aria-hidden="true" class="fold-card__chevron" @click="toggle" />
		</div>
		<div v-show="open" :id="bodyId" :class="{ _body: !bare }">
			<slot />
		</div>
	</section>
</template>

<script>
export default {
	name: 'FoldCard',
	props: {
		name: { type: String, required: true },
		icon: { type: String, required: true },
		// what the card holds, in one line; shown folded and open
		summary: { type: String, default: '' },
		open: { type: Boolean, default: true },
		// the content brings its own body and foot (a table, a row of actions): no body padding here
		bare: { type: Boolean, default: false },
		// '' (plain when folded), 'is-warn' or 'is-bad': the tile says that something inside needs a look
		tone: { type: String, default: '' },
		// { text, tone }: a short word beside the name, as "2 newer versions" or "1 field to correct"
		chip: { type: Object, default: null },
	},
	emits: ['update:open'],
	computed: {
		bodyId() {
			return `fold-card-${this.$.uid}`
		},
		described() {
			return [this.summary && `${this.bodyId}-summary`, this.chip && `${this.bodyId}-chip`].filter(Boolean).join(' ') || null
		},
	},
	methods: {
		toggle() {
			this.$emit('update:open', !this.open)
		},
	},
}
</script>

<style lang="scss" scoped>
.settings-card.fold-card {
	// one line: the name gives way, the tile, the side and the chevron keep their place
	._head {
		flex-wrap: nowrap;
	}

	&.is-flagged {
		border-color: rgba($danger, 0.45);
	}

	// on a phone the head keeps its room for the name and what stands beside it
	@media (max-width: 768px) {
		._tile {
			display: none;
		}

		// a chip that only informs gives its room to the summary; one that says something is wrong stays
		.fold-card__chip.is-info {
			display: none;
		}
	}
}

.fold-card__toggle {
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	gap: 0.125rem;
	padding: 0;
	border: 0;
	color: inherit;
	background: transparent;
	font: inherit;
	text-align: left;
	cursor: pointer;
}

.fold-card__summary {
	max-width: 100%;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.fold-card__chip {
	flex-shrink: 0;
	white-space: nowrap;
}

.fold-card__chevron {
	flex-shrink: 0;
	color: var(--casa-text-secondary);
	cursor: pointer;
}
</style>
