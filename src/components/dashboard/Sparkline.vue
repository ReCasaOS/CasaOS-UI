<template>
	<svg v-if="paths.length" class="sparkline" role="img" :aria-label="label" :viewBox="`0 0 ${WIDTH} ${HEIGHT}`" preserveAspectRatio="none">
		<title>{{ label }}</title>
		<path v-for="(line, i) in paths" :key="i" :d="line.d" :class="`tone-${line.tone}`" fill="none" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke">
			<title>{{ line.label }}</title>
		</path>
	</svg>
</template>

<script>
import { sparkPath } from './metricCards.js'

const WIDTH = 100
const HEIGHT = 28

// Static by design: no transition or animation, so prefers-reduced-motion needs nothing.
export default {
	name: 'Sparkline',
	props: {
		lines: { type: Array, default: () => [] },
		max: { type: Number, default: 100 },
		label: { type: String, default: '' },
	},
	data() {
		return { WIDTH, HEIGHT }
	},
	computed: {
		paths() {
			return this.lines
				// a lone point is "M x y" alone, which draws nothing: repeat it so the round cap shows a dot
				.map(l => ({ ...l, tone: l.tone || 'primary', d: sparkPath(l.points, { width: WIDTH, height: HEIGHT, max: this.max }).replace(/M(\S+ [^ML]+)(?=M|$)/g, 'M$1L$1') }))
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
		stroke: var(--casa-chart-primary);
	}

	.tone-secondary {
		stroke: var(--casa-text-secondary);
	}

	.tone-danger {
		stroke: var(--casa-text-danger);
	}
}
</style>
