<template>
	<svg v-if="paths.length" class="sparkline" role="img" :aria-label="label" :viewBox="`0 0 ${width} ${height}`" preserveAspectRatio="none">
		<title>{{ label }}</title>
		<path v-for="(line, i) in paths" :key="i" :d="line.d" :class="`tone-${line.tone}`" fill="none" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke">
			<title>{{ line.label }}</title>
		</path>
	</svg>
</template>

<script>
import { sparkPath } from './metricCards.js'

// Static by design: no transition or animation, so prefers-reduced-motion needs nothing.
export default {
	name: 'Sparkline',
	props: {
		lines: { type: Array, default: () => [] },
		max: { type: Number, default: 100 },
		label: { type: String, default: '' },
	},
	data() {
		return { width: 100, height: 28 }
	},
	computed: {
		paths() {
			return this.lines
				.map(l => ({ ...l, d: sparkPath(l.points, { width: this.width, height: this.height, max: this.max }) }))
				.filter(l => l.d)
		},
	},
}
</script>

<style lang="scss" scoped>
.sparkline {
	display: block;
	width: 100%;
	height: 1.75rem;

	.tone-primary {
		stroke: var(--casa-primary, #3b82f6);
	}

	.tone-secondary {
		stroke: var(--casa-text-secondary, #94a3b8);
	}

	.tone-danger {
		stroke: var(--casa-text-danger, #f87171);
	}
}
</style>
