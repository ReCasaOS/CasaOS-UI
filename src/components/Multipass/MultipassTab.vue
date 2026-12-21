<template>
	<div class="vm-tab">
		<MultipassPage @close="close" />
	</div>
</template>

<script>
import MultipassPage from './MultipassPage.vue'

export default {
	name: 'MultipassTab',
	components: {
		MultipassPage,
	},
	mounted() {
		this.previousTitle = document.title
		document.title = `${this.$t('Multipass')} · ${this.previousTitle}`
	},
	beforeUnmount() {
		document.title = this.previousTitle
	},
	methods: {
		close() {
			window.close()
			if (!window.closed) {
				this.$router.push('/')
			}
		},
	},
}
</script>

<style lang="scss" scoped>
.vm-tab {
	position: relative;
	z-index: 10;
	display: flex;
	height: 100%;

	:deep(.modal-card.vm-page) {
		width: 100%;
		height: 100%;
		max-height: 100%;
		margin: 0;
		border-radius: 0;

		.modal-card-body {
			overflow-y: auto;
		}
	}
}
</style>
