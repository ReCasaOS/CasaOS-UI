<template>
	<div class="modal-card dk-visibility">
		<header class="modal-card-head">
			<p class="modal-card-title">
				{{ $t('Who can see {app}', { app: title }) }}
			</p>
			<button :aria-label="$t('Close')" class="delete" type="button" @click="$emit('close')"></button>
		</header>
		<section class="modal-card-body">
			<AppVisibility :app-id="appId" />
		</section>
	</div>
</template>

<script>
// The dashboard's own "who sees this app" editor (AppPanel's Visibility tab), opened from an app's
// menu on the desktop. Owners only; the box keeps the rule.
import { defineAsyncComponent } from 'vue'

export default {
	name: 'VisibilityModal',
	components: { AppVisibility: defineAsyncComponent(() => import('@/components/Apps/AppVisibility.vue')) },
	props: {
		appId: { type: String, required: true },
		title: { type: String, default: '' },
	},
	emits: ['close'],
}
</script>
