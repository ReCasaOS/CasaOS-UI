<template>
	<div ref="menu" aria-orientation="vertical" class="dk-menu dk-glass dk-pop" role="menu" :style="place" @keydown="onKey">
		<template v-for="(row, index) in rows" :key="index">
			<div v-if="row.kind === 'rule'" class="dk-menu-rule" role="separator"></div>
			<div v-else-if="row.kind === 'head'" class="dk-menu-head">
				{{ label(row) }}
			</div>
			<button v-else :aria-checked="marked(row) ? String(Boolean(row.checked)) : undefined" class="dk-menu-row dk-hover"
				:role="row.kind === 'radio' ? 'menuitemradio' : row.kind === 'check' ? 'menuitemcheckbox' : 'menuitem'" tabindex="-1" type="button" @click="$emit('pick', row.action)">
				<span aria-hidden="true" class="dk-menu-mark">
					<svg v-if="row.checked" height="14" viewBox="0 0 16 16" width="14"><path d="M3 8.5 6.5 12 13 4.5" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2" /></svg>
				</span>
				<span>{{ label(row) }}</span>
				<span v-if="row.sub" aria-hidden="true" class="dk-menu-sub">›</span>
			</button>
		</template>
	</div>
</template>

<script>
// A right-click menu: rows from ./menus.js, keyboard and outside clicks handled, kept on screen.
const WIDTH = 248

export default {
	name: 'ContextMenu',
	props: {
		rows: { type: Array, required: true },
		x: { type: Number, required: true },
		y: { type: Number, required: true },
	},
	emits: ['pick', 'close'],
	data() {
		return { height: 0 }
	},
	computed: {
		place() {
			const vw = typeof window !== 'undefined' ? window.innerWidth : 1440
			const vh = typeof window !== 'undefined' ? window.innerHeight : 900
			const left = this.x + WIDTH > vw ? Math.max(8, this.x - WIDTH) : this.x
			const top = this.y + this.height > vh - 8 ? Math.max(8, vh - 8 - this.height) : this.y
			return { left: `${left}px`, top: `${top}px`, width: `${WIDTH}px` }
		},
	},
	watch: {
		// a menu opened over another (touch) keeps this component: measure the new rows, not the old
		rows() {
			this.$nextTick(() => {
				this.height = this.$refs.menu?.offsetHeight ?? 0
			})
		},
	},
	mounted() {
		this.height = this.$refs.menu.offsetHeight
		this.buttons()[0]?.focus()
		document.addEventListener('mousedown', this.outside, true)
		// the place was worked out for the window as it was: a resized one closes the menu
		window.addEventListener('resize', this.close)
	},
	beforeUnmount() {
		document.removeEventListener('mousedown', this.outside, true)
		window.removeEventListener('resize', this.close)
	},
	methods: {
		marked(row) {
			return row.kind === 'radio' || row.kind === 'check'
		},
		label(row) {
			return row.raw ? row.label : this.$t(row.label, row.params || {})
		},
		buttons() {
			return [...this.$refs.menu.querySelectorAll('button')]
		},
		close() {
			this.$emit('close')
		},
		outside(event) {
			if (!this.$refs.menu.contains(event.target))
				this.$emit('close')
		},
		onKey(event) {
			const buttons = this.buttons()
			const at = buttons.indexOf(document.activeElement)
			if (event.key === 'Escape') {
				event.preventDefault()
				this.$emit('close')
			} else if (event.key === 'Tab') {
				// the focus leaving the menu closes it (and goes back to what opened it)
				event.preventDefault()
				this.$emit('close')
			} else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
				event.preventDefault()
				const step = event.key === 'ArrowDown' ? 1 : -1
				buttons[(at + step + buttons.length) % buttons.length]?.focus()
			} else if (event.key === 'Home' || event.key === 'End') {
				event.preventDefault()
				buttons[event.key === 'Home' ? 0 : buttons.length - 1]?.focus()
			}
		},
	},
}
</script>

<style scoped>
.dk-menu {
	position: fixed;
	z-index: 200;
	/* a long menu on a short screen scrolls inside itself */
	max-height: calc(100vh - 16px);
	overflow-y: auto;
	box-sizing: border-box;
	max-height: calc(100vh - 16px);
	overflow: auto;
	padding: 6px;
	border-radius: 10px;
	background: rgb(var(--dk-panel) / 0.97);
	font-size: 13.5px;
}

.dk-menu-rule {
	height: 1px;
	margin: 5px 6px;
	background: rgb(var(--dk-ink) / 0.09);
}

.dk-menu-head {
	padding: 8px 10px 4px;
	font-size: 12px;
	color: var(--dk-muted);
}

.dk-menu-row {
	width: 100%;
	display: flex;
	align-items: center;
	gap: 10px;
	padding: 8px 10px;
	border: 0;
	border-radius: 6px;
	background: transparent;
	text-align: left;
}

.dk-menu-sub {
	margin-left: auto;
	opacity: 0.7;
}

.dk-menu-mark {
	width: 16px;
	display: inline-flex;
	align-items: center;
	flex: none;
	color: var(--dk-accent);
}
</style>
