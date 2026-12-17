<template>
	<!-- the public demo (src/demo.js): says nothing here is real, and where to get the real thing -->
	<div ref="banner" class="demo-banner" data-demo-banner role="note">
		<span>{{ $t('Demo: nothing here is real, and nothing you do leaves this browser.') }}</span>
		<a :href="installUrl" rel="noopener" target="_blank">{{ $t('Install ReCasaOS') }}</a>
	</div>
</template>

<script>
export const INSTALL_URL = 'https://docs.recasaos.org/get-started/install'

export default {
	name: 'DemoBanner',
	data() {
		return { installUrl: INSTALL_URL }
	},
	// Desktop mode's workspace is fixed to the window: it starts below the banner, however many lines it takes
	mounted() {
		this.observer = new ResizeObserver(() => document.documentElement.style.setProperty('--demo-banner-height', `${this.$refs.banner.offsetHeight}px`))
		this.observer.observe(this.$refs.banner)
	},
	beforeUnmount() {
		this.observer.disconnect()
		document.documentElement.style.removeProperty('--demo-banner-height')
	},
}
</script>

<style scoped>
.demo-banner {
	position: relative;
	z-index: 50;
	display: flex;
	flex-wrap: wrap;
	justify-content: center;
	gap: 0 0.75rem;
	padding: 0.25rem 1rem;
	font-size: 0.8125rem;
	line-height: 1.25rem;
	color: #fff;
	background: rgba(0, 0, 0, 0.72);
}

.demo-banner a {
	color: #fff;
	font-weight: 600;
	text-decoration: underline;
}
</style>
