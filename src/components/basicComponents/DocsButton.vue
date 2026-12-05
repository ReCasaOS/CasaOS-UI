<template>
	<!-- the page of docs.recasaos.org about this window, on a tab of its own -->
	<a :aria-label="$t('Help for this window')" :href="`https://docs.recasaos.org/${page}`" :title="$t('Help for this window')"
		class="close-button docs-button" rel="noopener noreferrer" target="_blank">
		<b-icon icon="help-circle-outline" />
	</a>
</template>

<script>
export default {
	name: 'DocsButton',
	props: {
		// the page's path on docs.recasaos.org, as in backups/how-backups-work
		page: { type: String, required: true },
	},
}
</script>

<style scoped>
/* drawn as the window's other header controls */
a.close-button {
	color: inherit;
}
</style>
