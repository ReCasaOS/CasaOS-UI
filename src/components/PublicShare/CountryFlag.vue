<template>
	<img v-if="src" class="country-flag" :src="src" alt="" aria-hidden="true" width="16" height="12">
</template>

<script>
// The flags of flag-icons (MIT), one SVG per country, each fetched only when shown.
const flags = import.meta.glob('/node_modules/flag-icons/flags/4x3/*.svg', { query: '?url', import: 'default' })

export default {
	name: 'CountryFlag',
	props: {
		cc: { type: String, default: '' },
	},
	data() {
		return { src: '' }
	},
	watch: {
		cc: {
			immediate: true,
			async handler(cc) {
				this.src = ''
				const load = /^[a-z]{2}$/i.test(cc || '') && flags[`/node_modules/flag-icons/flags/4x3/${cc.toLowerCase()}.svg`]
				if (!load) {
					return
				}
				const url = await load()
				if (this.cc === cc) {
					this.src = url
				}
			},
		},
	},
}
</script>

<style scoped>
.country-flag {
	display: inline-block;
	vertical-align: -1px;
	margin-right: 0.25rem;
	border-radius: 1px;
}
</style>
