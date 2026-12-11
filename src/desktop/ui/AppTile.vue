<template>
	<!-- An app's tile: its own icon; without one, a tool's glyph or the app's initial on a tile of the app's own colour (the same app, the same colour, everywhere). -->
	<span class="dk-tile" :class="{ 'is-glyph': drawn }" :style="tileStyle">
		<img v-if="!drawn" alt="" draggable="false" :height="size" :src="app.icon" :width="size" @error="broken = true">
		<b-icon v-else-if="app.glyph" aria-hidden="true" :icon="app.glyph" :style="{ fontSize: `${Math.round(size / 2)}px` }" />
		<span v-else aria-hidden="true" class="dk-tile-letter" :style="{ fontSize: `${Math.round(size * 0.42)}px` }">{{ letter }}</span>
	</span>
</template>

<script>
// pairs of a light and a deep shade: a tile runs from one to the other
export const TILE_COLOURS = [
	['#5aa9ff', '#2f6fde'],
	['#ff8fb1', '#d84a7a'],
	['#b58cff', '#7448d8'],
	['#5fd3e6', '#1f8fb3'],
	['#7fd99a', '#2f9c62'],
	['#ffb36b', '#e0702a'],
	['#ff8a80', '#d8433f'],
	['#8d97ad', '#566079'],
]

/**
 * @param {string} name an app's ref or title
 * @returns {string[]} the pair of shades that app always gets
 */
export function tileColours(name) {
	let sum = 0
	for (const char of String(name))
		sum = (sum * 31 + char.codePointAt(0)) % 9973
	return TILE_COLOURS[sum % TILE_COLOURS.length]
}

export default {
	name: 'AppTile',
	props: {
		app: { type: Object, required: true },
		size: { type: Number, default: 58 },
	},
	data() {
		return { broken: false }
	},
	computed: {
		radius() {
			return Math.round(this.size * 0.27)
		},
		// no icon of its own (or one that did not load): the tile is drawn
		drawn() {
			return !this.app.icon || this.broken
		},
		letter() {
			return [...String(this.app.title || this.app.ref || '?').trim()][0]?.toUpperCase() || '?'
		},
		tileStyle() {
			const style = { width: `${this.size}px`, height: `${this.size}px`, borderRadius: `${this.radius}px` }
			if (this.drawn) {
				const [light, deep] = tileColours(this.app.ref || this.app.title || '')
				style.background = `linear-gradient(160deg, ${light}, ${deep})`
			}
			return style
		},
	},
	watch: {
		// another icon address gets its own try
		'app.icon': function () {
			this.broken = false
		},
	},
}
</script>

<style scoped>
.dk-tile {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	overflow: hidden;
	flex: none;
	box-shadow: var(--dk-shadow-soft);
}

/* a picture is not dragged out of its tile: the browser's own image drag would take the pointer
   from the icon being moved */
.dk-tile img {
	width: 100%;
	height: 100%;
	object-fit: contain;
	-webkit-user-drag: none;
	user-select: none;
	pointer-events: none;
}

.dk-tile.is-glyph {
	box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.35), var(--dk-shadow-soft);
	color: #fff;
}

/* the glyph is half the tile: the icon font ships only four sizes of its own, so the size is set
   on the icon and its glyph follows it */
.dk-tile.is-glyph :deep(.icon) {
	width: auto;
	height: auto;
	font-size: inherit;
}

.dk-tile.is-glyph :deep(.mdi::before) {
	font-size: inherit;
	line-height: 1;
}
.dk-tile-letter {
	font-weight: 600;
	line-height: 1;
}
</style>
