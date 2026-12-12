<template>
	<span class="dk-health" :class="[`is-${health.level}`, { 'is-compact': compact }]" :role="announce ? 'status' : null" :title="compact ? sentence : null">
		<span aria-hidden="true" class="dk-health-shape">{{ shape }}</span>
		<span class="dk-health-words" :class="{ 'is-sr-only': compact }">{{ sentence }}</span>
	</span>
</template>

<script>
// The box's health in a colour, a shape (for people who cannot tell the colours apart) and words.
const SHAPES = { ok: '●', warn: '▲', bad: '■' }

export default {
	name: 'HealthDot',
	props: {
		health: { type: Object, required: true }, // { level, words, params } from stats/health.js
		compact: { type: Boolean, default: false }, // the shape alone, the words as its title
		announce: { type: Boolean, default: true }, // a change is read out; off for a second copy of the same words on screen
	},
	computed: {
		shape() {
			return SHAPES[this.health.level] || SHAPES.ok
		},
		sentence() {
			return this.$t(this.health.words, this.health.params || {})
		},
	},
}
</script>

<style scoped>
.dk-health {
	display: inline-flex;
	align-items: center;
	gap: 7px;
	font-size: 13px;
	color: var(--dk-text-2);
}

.dk-health-shape {
	font-size: 11px;
	line-height: 1;
}

.is-ok .dk-health-shape {
	color: var(--dk-ok);
}

.is-warn .dk-health-shape {
	color: var(--dk-warn);
}

.is-bad .dk-health-shape {
	color: var(--dk-bad);
}

.is-bad {
	color: var(--dk-bad-text);
}
</style>
