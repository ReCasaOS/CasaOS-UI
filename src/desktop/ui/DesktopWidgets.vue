<template>
	<div v-if="apiWidgets.length" :aria-label="$t('Widgets')" class="dk-widgets" role="region" @click.stop @contextmenu.stop>
		<ModuleCard v-for="widget in apiWidgets" :key="widget.name" :module="{ name: widget.name, title: widget.title }" :source="widget.source" @gone="apiWidgetGone($event)" />
	</div>
</template>

<script>
// The owner's API widgets (Settings › API widgets) on the desktop: the same cards as the
// dashboard's home, read through the box with their saved credentials. The core lets only the
// owner read them, so other accounts see none (and ask nothing).
import { apiWidgetsMixin } from '@/components/apiWidgets/apiWidgetsMixin'
import ModuleCard from '@/components/moduleCards/ModuleCard.vue'

export default {
	name: 'DesktopWidgets',
	components: { ModuleCard },
	mixins: [apiWidgetsMixin],
	emits: ['count'],
	watch: {
		// the desktop keeps its icons out from under the cards
		'apiWidgets.length': {
			immediate: true,
			handler(count) {
				this.$emit('count', count || 0)
			},
		},
	},
}
</script>

<style scoped>
.dk-widgets {
	position: absolute;
	/* under the clock, beside the This box panel (ThisBoxPanel: top 298px): higher, the clock's digits reach it */
	top: 298px;
	right: 440px;
	z-index: 4;
	width: 320px;
	/* above the taskbar */
	max-height: calc(100% - 298px - 80px);
	display: flex;
	flex-direction: column;
	gap: 12px;
	overflow: auto;
}

/* the dashboard's cards on the look's glass (their own is a thin grey veil) */
.dk-widgets :deep(.blur-background) {
	background: var(--dk-widget);
	backdrop-filter: var(--dk-blur);
	border: 1px solid rgb(255 255 255 / 0.12);
}

@media (max-width: 1300px) {
	.dk-widgets {
		display: none;
	}
}
</style>
