<template>
	<!-- A graph of the last minute or so, as the Task Manager's Performance page draws one: a grid, the area, the line. -->
	<svg aria-hidden="true" class="tm-graph" :class="{ 'is-small': small }" preserveAspectRatio="none" viewBox="0 0 100 100">
		<template v-if="!small">
			<line v-for="x in 9" :key="`x${x}`" class="tm-grid" vector-effect="non-scaling-stroke" :x1="x * 10" :x2="x * 10" y1="0" y2="100" />
			<line v-for="y in 4" :key="`y${y}`" class="tm-grid" vector-effect="non-scaling-stroke" x1="0" x2="100" :y1="y * 20" :y2="y * 20" />
		</template>
		<g v-for="(serie, index) in drawn" :key="index">
			<path :d="serie.area" :style="{ fill: serie.colour, opacity: index ? 0.08 : 0.18 }" />
			<path :d="serie.line" fill="none" :stroke-dasharray="index ? '3 2' : null" :style="{ stroke: serie.colour }" stroke-width="1.5" vector-effect="non-scaling-stroke" />
		</g>
	</svg>
</template>

<script>
import { graphPath } from './model'

export default {
	name: 'TmGraph',
	props: {
		// one or two lines: { points: (number|null)[], colour }
		series: { type: Array, required: true },
		max: { type: Number, default: 100 },
		small: { type: Boolean, default: false }, // the thumbnail in the list: no grid
	},
	computed: {
		drawn() {
			return this.series.map(serie => ({ ...graphPath(serie.points, this.max), colour: serie.colour }))
		},
	},
}
</script>

<style scoped>
.tm-graph {
	display: block;
	width: 100%;
	height: 100%;
	border: 1px solid rgb(var(--dk-ink) / 0.16);
	border-radius: 6px;
	background: rgb(var(--dk-well) / 0.35);
}

.tm-graph.is-small {
	border-radius: 4px;
}

.tm-grid {
	stroke: rgb(var(--dk-ink) / 0.07);
	stroke-width: 1;
}
</style>
