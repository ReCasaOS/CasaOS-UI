<template>
	<button v-if="year" :aria-label="wish" :title="wish" class="new-year-hint" type="button" @click.stop="play">
		<span aria-hidden="true">✨</span>
	</button>
</template>

<script>
import { celebrate, newYearOf } from './newYear'

export default {
	name: 'NewYearHint',
	props: {
		now: { type: Date, default: () => new Date() },
	},
	computed: {
		year() {
			return newYearOf(this.now)
		},
		wish() {
			return this.$t('Happy New Year {year}', { year: this.year })
		},
	},
	methods: {
		play() {
			celebrate(this.wish)
		},
	},
}
</script>

<style scoped>
.new-year-hint {
	margin-left: 0.4em;
	padding: 0;
	border: 0;
	background: none;
	font-size: 0.875rem;
	line-height: 1;
	vertical-align: middle;
	cursor: pointer;
}
</style>
