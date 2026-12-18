<template>
	<div ref="grid" :aria-label="$t('Desktop')" class="dk-grid" role="group" tabindex="0" @keydown="onKey">
		<div v-for="item in shown" :key="item.id" class="dk-cell" :class="[tileClasses(item), { 'is-dragged': drag && drag.id === item.id && drag.moved }]"
			:data-id="item.id" :style="cellStyle(item)" @dragstart.prevent @pointerdown="down($event, item)">
			<DesktopIcon :class="{ 'has-meter': item.kind === 'app' && readings.has(item.ref) }" :app="item.kind === 'app' ? catalog[item.ref] : null" :badge="badges[item.ref] || null" :folder="folderOf(item)" :selected="selected === item.id" :tab="item.kind === 'app' && Boolean(tabs[item.ref])"
				@menu="$emit('menu', item, $event)" @open="$emit('open', item)" @select="clicked(item)" />
			<AppReadingButton v-if="item.kind === 'app' && readings.has(item.ref)" :group="readings.get(item.ref)" :title="catalog[item.ref].title" :size="item.span ?? readings.get(item.ref).settings?.size ?? 1" @configure="$emit('configure', item.ref, $event)" @defaults="$emit('defaults')" @gone="$emit('gone', $event)" />
		</div>
	</div>
</template>

<script>
// The icons on the desktop, on cells of 100 × 112 px: click, double-click, keyboard, drag to move
// an icon or drop an app on a folder.
import AppReadingButton from './AppReadingButton.vue'
import DesktopIcon from './DesktopIcon.vue'

export const CELL_W = 106 // 100 + 6 gap
export const CELL_H = 118 // 112 + 6 gap
const DRAG_START = 5

/**
 * Where an icon dropped on a cell goes.
 * @param {object[]} items the desktop's items
 * @param {object} dragged the item dropped
 * @param {{col: number, row: number}} cell where
 * @returns {{type: 'into', folderRef: string}|{type: 'move', cell: object}|{type: 'none'}} what to do
 */
export function dropTarget(items, dragged, cell) {
	if (dragged.col === cell.col && dragged.row === cell.row)
		return { type: 'none' }
	const there = items.find(item => item.col === cell.col && item.row === cell.row)
	if (there && there.kind === 'folder' && dragged.kind === 'app')
		return { type: 'into', folderRef: there.ref }
	return { type: 'move', cell }
}

export default {
	name: 'DesktopGrid',
	components: { AppReadingButton, DesktopIcon },
	props: {
		readings: { type: Map, default: () => new Map() },
		items: { type: Array, required: true },
		catalog: { type: Object, required: true }, // ref → DesktopApp
		folders: { type: Object, required: true },
		rows: { type: Number, required: true },
		cols: { type: Number, default: Infinity }, // columns on screen: an icon is never dropped past the last
		blocked: { type: Set, default: () => new Set() }, // cells under a block of the desktop ("col:row"): no icon is dropped there
		selected: { type: String, default: null },
		badges: { type: Object, default: () => ({}) }, // ref → badge (apps/badges.js)
		tabs: { type: Object, default: () => ({}) }, // ref → true: it opens in a new tab
	},
	emits: ['configure', 'defaults', 'gone', 'select', 'open', 'menu', 'move', 'into', 'dragging'],
	data() {
		return { drag: null }
	},
	computed: {
		// an app the catalog no longer has is not drawn (DesktopRoot prunes it on the next save)
		shown() {
			return this.items.filter(item => item.kind === 'folder' ? this.folders[item.ref] : this.catalog[item.ref])
		},
	},
	beforeUnmount() {
		// taken away in the middle of a drag: the desktop is told the drag is over
		if (this.drag?.moved)
			this.$emit('dragging', false)
		this.stopListening()
	},
	methods: {
		tileClasses(item) {
			const group = item.kind === 'app' && this.readings.get(item.ref)
			if (!group)
				return []
			const size = item.span ?? group.settings?.size ?? 1
			return ['dk-reading', `dk-size-${size}`, size >= 2 ? `dk-style-${group.settings?.style}` : '']
		},
		// a folder opens at one click, as on a phone or a Mac's Dock; an app is selected, and opens at two
		clicked(item) {
			this.$emit('select', item.id)
			if (item.kind === 'folder')
				this.$emit('open', item)
		},
		folderOf(item) {
			if (item.kind !== 'folder')
				return null
			const folder = this.folders[item.ref]
			return { name: folder.name, apps: folder.items.map(ref => this.catalog[ref]).filter(Boolean) }
		},
		cellStyle(item) {
			const dx = this.drag && this.drag.id === item.id ? this.drag.dx : 0
			const dy = this.drag && this.drag.id === item.id ? this.drag.dy : 0
			return { transform: `translate(${item.col * CELL_W + dx}px, ${item.row * CELL_H + dy}px)` }
		},
		// a second finger on a touchscreen neither starts another drag nor moves or ends this one
		otherPointer(event) {
			return event?.pointerId !== undefined && event.pointerId !== this.drag?.pointerId
		},
		down(event, item) {
			if (event.button !== 0 || this.drag)
				return
			// The pointer is captured only once the icon really moves (moveDrag): captured from the
			// press, Chrome sends the click and the double-click to the cell, never to the icon's button.
			this.drag = { id: item.id, x: event.clientX, y: event.clientY, dx: 0, dy: 0, moved: false, cell: event.currentTarget, pointerId: event.pointerId }
			window.addEventListener('pointermove', this.moveDrag)
			window.addEventListener('pointerup', this.endDrag)
			window.addEventListener('pointercancel', this.cancelDrag)
		},
		moveDrag(event) {
			if (!this.drag || this.otherPointer(event))
				return
			const dx = event.clientX - this.drag.x
			const dy = event.clientY - this.drag.y
			if (!this.drag.moved && Math.hypot(dx, dy) < DRAG_START)
				return
			if (!this.drag.moved) {
				try {
					this.drag.cell?.setPointerCapture?.(this.drag.pointerId)
				} catch {
					// the pointer already went (released outside the window): the drag ends with pointerup
				}
				this.$emit('dragging', true)
			}
			this.drag = { ...this.drag, dx, dy, moved: true }
		},
		endDrag(event) {
			if (this.otherPointer(event))
				return
			const drag = this.drag
			this.stopListening()
			this.drag = null
			if (drag?.moved)
				this.$emit('dragging', false)
			if (!drag || !drag.moved)
				return
			const item = this.items.find(i => i.id === drag.id)
			// the icon went (its app was uninstalled) while it was dragged
			if (!item)
				return
			const cell = {
				col: Math.min(Math.max(0, this.cols - 1), Math.max(0, Math.round(item.col + drag.dx / CELL_W))),
				row: Math.min(this.rows - 1, Math.max(0, Math.round(item.row + drag.dy / CELL_H))),
			}
			// under a block it could not be seen: the icon goes back
			if (this.blocked.has(`${cell.col}:${cell.row}`))
				return
			const target = dropTarget(this.items, item, cell)
			if (target.type === 'into')
				this.$emit('into', target.folderRef, item.ref)
			else if (target.type === 'move')
				this.$emit('move', item.id, target.cell)
		},
		// the browser took the pointer (a scroll, a call on a phone): the icon goes back, nothing moves
		cancelDrag(event) {
			if (this.otherPointer(event))
				return
			const drag = this.drag
			this.stopListening()
			this.drag = null
			if (drag?.moved)
				this.$emit('dragging', false)
		},
		stopListening() {
			window.removeEventListener('pointermove', this.moveDrag)
			window.removeEventListener('pointerup', this.endDrag)
			window.removeEventListener('pointercancel', this.cancelDrag)
		},
		onKey(event) {
			// the icon that has the focus, else the selected one
			const focusedId = event.target?.closest?.('.dk-cell')?.dataset.id
			const current = this.shown.find(item => item.id === focusedId) || this.shown.find(item => item.id === this.selected)
			if (!current) {
				if (event.key.startsWith('Arrow') && this.shown.length) {
					event.preventDefault()
					this.pick(this.shown[0])
				}
				return
			}
			if (event.key === 'Enter') {
				event.preventDefault()
				this.$emit('open', current)
				return
			}
			if (event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey)) {
				event.preventDefault()
				const box = this.$refs.grid.getBoundingClientRect()
				this.$emit('menu', current, { x: box.left + current.col * CELL_W + 60, y: box.top + current.row * CELL_H + 60 })
				return
			}
			const steps = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }
			const step = steps[event.key]
			if (!step)
				return
			event.preventDefault()
			const next = this.nearest(current, step)
			if (next)
				this.pick(next)
		},
		// the selection and the focus move together
		pick(item) {
			this.$emit('select', item.id)
			this.$nextTick(() => this.$refs.grid?.querySelector(`.dk-cell[data-id="${CSS.escape(item.id)}"] .dk-icon`)?.focus())
		},
		// the closest icon in the direction of the arrow
		nearest(from, [sc, sr]) {
			let best = null
			let bestScore = Infinity
			for (const item of this.shown) {
				const dc = item.col - from.col
				const dr = item.row - from.row
				const along = sc ? dc * sc : dr * sr
				if (along <= 0)
					continue
				const across = sc ? Math.abs(dr) : Math.abs(dc)
				const score = along * 10 + across
				if (score < bestScore) {
					best = item
					bestScore = score
				}
			}
			return best
		},
	},
}
</script>

<style scoped>
.dk-grid {
	position: absolute;
	top: 28px;
	left: 24px;
	outline: none;
}

.dk-cell {
	position: absolute;
	top: 0;
	left: 0;
}

.dk-cell.is-dragged {
	z-index: 2;
	opacity: 0.85;
}
</style>
