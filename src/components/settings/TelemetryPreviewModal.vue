<template>
	<div class="modal-card telemetry-preview-modal touch-targets">
		<header class="modal-card-head has-tile">
			<span class="_tile is-plain" aria-hidden="true"><b-icon icon="chart-box-outline" /></span>
			<div class="_text">
				<h3 class="title is-header">
					{{ $t('What is sent') }}
				</h3>
			</div>
		</header>

		<section class="modal-card-body">
			<p class="settings-intro mb-3">
				{{ $t('When statistics are on, these properties go to PostHog (EU) every three hours and after each install or update.') }}
				<a href="https://github.com/ReCasaOS/CasaOS-Install#anonymous-statistics" rel="noopener noreferrer" target="_blank">{{ $t('Learn more') }}</a>
			</p>

			<b-loading v-model="isLoading" :is-full-page="false" />

			<b-message v-if="loadError" size="is-small" type="is-warning">
				{{ loadError }}
			</b-message>
			<section v-else-if="properties" class="settings-card has-anatomy">
				<pre class="_json">{{ json }}</pre>
			</section>
		</section>

		<footer class="modal-card-foot is-flex is-justify-content-flex-end">
			<b-button :label="$t('Close')" rounded @click="$emit('close')" />
		</footer>
	</div>
</template>

<script>
export default {
	name: 'TelemetryPreviewModal',
	emits: ['close'],
	data() {
		return {
			properties: null,
			isLoading: true,
			loadError: '',
		}
	},
	computed: {
		json() {
			return JSON.stringify(this.properties, null, 2)
		},
	},
	// Asked for when it opens: the core builds the preview with the function its
	// sender uses, so this is what would go out now.
	async mounted() {
		try {
			const res = await this.$api.sys.getTelemetry()
			this.properties = res.data.data.preview.properties
		} catch {
			this.loadError = this.$t('The preview could not be loaded.')
		} finally {
			this.isLoading = false
		}
	},
}
</script>

<style lang="scss" scoped>
// room for the spinner before the preview arrives, as in AppLaunchModal
.telemetry-preview-modal .modal-card-body {
  position: relative;
  min-height: 8rem;
}

// the card is the frame: the text block has no ground of its own
.telemetry-preview-modal ._json {
  margin: 0;
  padding: 0.875rem 1rem;
  background: transparent;
  color: inherit;
  font-size: 0.8125rem;
  overflow-x: auto;
}
</style>
