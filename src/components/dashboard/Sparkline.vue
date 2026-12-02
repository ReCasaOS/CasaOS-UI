<template>
	<div v-if="paths.length" class="sparkline-box">
		<svg class="sparkline" role="img" :aria-label="label" :viewBox="`0 0 ${WIDTH} ${HEIGHT}`" preserveAspectRatio="none">
			<title>{{ label }}</title>
			<template v-for="(line, i) in paths" :key="i">
				<path v-if="line.area" :d="line.area" :class="`tone-${line.tone}`" class="sparkline-area" stroke="none" />
				<path :d="line.d" :class="`tone-${line.tone}`" class="sparkline-line" fill="none" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke">
					<title>{{ line.label }}</title>
				</path>
			</template>
		</svg>
		<!-- the label says the span already -->
		<span v-if="note" aria-hidden="true" class="sparkline-note">{{ note }}</span>
	</div>
</template>

<script>
import { sparkPath } from './metricCards.js'

const WIDTH = 100
const HEIGHT = 28

// each segment of a path closed down to the base: one Z for the whole path would join the segments across a gap
function areaOf(d) {
	return (d.match(/M[^M]+/g) || []).map((segment) => {
		const xs = segment.match(/[ML](\S+) /g).map(step => step.slice(1, -1))
		return `${segment}L${xs.at(-1)} ${HEIGHT}L${xs[0]} ${HEIGHT}Z`
	}).join('')
}

// Static by design: no transition or animation, so prefers-reduced-motion needs nothing.
export default {
	name: 'Sparkline',
	props: {
		// each { points, label, tone, fill }: fill draws a light area under the line
		lines: { type: Array, default: () => [] },
		max: { type: Number, default: 100 },
		label: { type: String, default: '' },
		// a short word in a corner, such as the span of the curve
		note: { type: String, default: '' },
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
				.map(l => ({ ...l, area: l.fill ? areaOf(l.d) : '' }))
		},
	},
}
</script>

<style lang="scss" scoped>
.sparkline-box {
	position: relative;
}

.sparkline {
	display: block;
	width: 100%;
	height: 1.75rem;

	// one colour per tone: the line strokes it, the area fills it lightly
	.tone-primary {
		color: var(--casa-chart-primary);
	}

	.tone-secondary {
		color: var(--casa-text-secondary);
	}

	.tone-danger {
		color: var(--casa-text-danger);
	}
}

.sparkline-line {
	stroke: currentColor;
}

.sparkline-area {
	fill: currentColor;
	opacity: 0.16;
}

.sparkline-note {
	position: absolute;
	top: -0.25rem;
	right: 0;
	padding: 0 0.25rem;
	border-radius: 0.25rem;
	background: rgba(15, 23, 42, 0.72);
	font-size: 0.625rem;
	line-height: 0.875rem;
	opacity: 0.85;
	pointer-events: none;
}
</style>
