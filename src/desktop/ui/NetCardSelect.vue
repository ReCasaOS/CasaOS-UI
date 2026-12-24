<template>
	<select v-if="net.length > 1" :aria-label="$t('Network interface')" class="dk-net-select" :value="chosen" @change="pick($event.target.value)">
		<option value="">
			{{ $t('Automatic') }}
		</option>
		<option v-for="card in net" :key="card.name" :value="card.name">
			{{ card.name }}
		</option>
	</select>
</template>

<script>
// The network card Desktop mode follows (CasaOS#291): the same choice as the dashboard's pickers, shown when the box has several.
import { pickNetInterface } from '@/components/dashboard/netInterface'

export default {
	name: 'NetCardSelect',
	props: {
		net: { type: Array, default: () => [] }, // the cards of the box's sample
	},
	computed: {
		// the card picked while it is listed, else Automatic
		chosen() {
			const pick = this.$store.state.networkInterface
			return this.net.some(card => card.name === pick) ? pick : ''
		},
	},
	methods: {
		pick(name) {
			pickNetInterface(this.$api, this.$store, name)
		},
	},
}
</script>

<style scoped>
.dk-net-select {
	max-width: 100%;
	min-height: 28px;
	padding: 2px 6px;
	border: 1px solid rgb(var(--dk-ink) / 0.2);
	border-radius: 8px;
	background: transparent;
	color: inherit;
	font-size: 12.5px;
}
</style>
