<template>
	<!-- The drawn wallpaper of the account's look. Only the one in use is fetched. -->
	<component :is="scene" class="dk-scene" />
</template>

<script>
import { defineAsyncComponent } from 'vue'

const SCENES = {
	aurora: defineAsyncComponent(() => import('./scenes/AuroraScene.vue')),
	dusk: defineAsyncComponent(() => import('./scenes/DuskScene.vue')),
	daylight: defineAsyncComponent(() => import('./scenes/DaylightScene.vue')),
}

export default {
	name: 'NightScene',
	props: {
		theme: { type: String, default: 'aurora' },
	},
	computed: {
		scene() {
			return SCENES[this.theme] || SCENES.aurora
		},
	},
}
</script>

<style>
.desktop-root .dk-scene {
	position: absolute;
	inset: 0;
	width: 100%;
	height: 100%;
}
</style>
