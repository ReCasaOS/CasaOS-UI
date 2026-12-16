<template>
	<!-- the public demo (src/demo.js): says nothing here is real, and where to get the real thing -->
	<div class="demo-banner" data-demo-banner role="note">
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
