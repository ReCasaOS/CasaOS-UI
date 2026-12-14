// The windows on the desktop: where they are, which is on top, minimised, maximised or snapped.
// Plain state in a reactive() object, so components render it and tests drive it directly.
import { reactive } from 'vue'

export const TASKBAR = 60 // the room kept for the taskbar in every look (afloat or docked)
// the buttons at the right of a title bar; the rest of the bar is where it is dragged
export const BAR_BUTTONS = 210
const BAR = 44 // title bar height
const MIN_W = 360
const MIN_H = 240
const NARROW = 900
const EDGE = 16 // px from an edge that counts as "at the edge" while dragging

/**
 * The snap zone under the pointer while a window is dragged.
 * @param {number} x pointer x in the desktop
 * @param {number} y pointer y in the desktop
 * @param {number} width the desktop's width
 * @param {number} height the height windows may use (above the taskbar)
 * @returns {'left'|'right'|'top'|'top-left'|'top-right'|'bottom-left'|'bottom-right'|null} the zone
 */
export function snapZone(x, y, width, height) {
	const left = x <= EDGE
	const right = x >= width - EDGE
	const top = y <= EDGE
	const bottom = y >= height - EDGE
	if (top && left)
		return 'top-left'
	if (top && right)
		return 'top-right'
	if (bottom && left)
		return 'bottom-left'
	if (bottom && right)
		return 'bottom-right'
	if (left)
		return 'left'
	if (right)
		return 'right'
	if (top)
		return 'top'
	return null
}

const SIZES = { app: [760, 480], folder: [470, 330], monitor: [1080, 680], files: [900, 560], page: [1000, 640] }

/**
 * @param {{ width: number, height: number }} viewport the desktop's size
 * @returns {object} the manager: list, open, close, focus, minimize, toggleMax, snap, move, resize,
 *   viewport, top, keepOnly
 */
export function createWindowManager({ width, height, onSettle = () => {} }) {
	// active: the window the person is working in; none after it is minimised or closed
	const state = reactive({ list: [], width, height, z: 10, seq: 0, active: null, dragging: false, drags: 0 })

	const find = id => state.list.find(win => win.id === id)

	// the title bar stays reachable: fully below the top, above the taskbar, 120 px of it on screen
	function clamp(win) {
		win.w = Math.max(MIN_W, Math.min(win.w, state.width))
		win.h = Math.max(MIN_H, Math.min(win.h, state.height - TASKBAR))
		win.x = Math.min(Math.max(win.x, 120 + BAR_BUTTONS - win.w), state.width - 120)
		win.y = Math.min(Math.max(win.y, 0), state.height - TASKBAR - BAR)
	}

	// layers stay between 11 and 10 + the number of windows, under the taskbar and menus
	function raise(win) {
		win.z = ++state.z
		if (state.z > 60) {
			const order = [...state.list].sort((a, b) => a.z - b.z)
			order.forEach((w, i) => {
				w.z = 11 + i
			})
			state.z = 10 + order.length
		}
	}

	function focus(id) {
		const win = find(id)
		if (!win)
			return
		win.min = false
		if (state.active !== id || win.z !== state.z)
			raise(win)
		state.active = id
	}

	function open(spec) {
		const existing = state.list.find(win => win.ref === spec.ref)
		if (existing) {
			focus(existing.id)
			return existing.id
		}
		const [w, h] = SIZES[spec.kind] || SIZES.app
		const n = state.list.length
		const box = spec.box && [spec.box.x, spec.box.y, spec.box.w, spec.box.h].every(Number.isFinite) ? spec.box : null
		const win = {
			id: `w${++state.seq}`,
			ref: spec.ref,
			title: spec.title,
			kind: spec.kind,
			url: spec.url,
			x: box ? box.x : 220 + n * 40,
			y: box ? box.y : 60 + n * 34,
			w: box ? box.w : w,
			h: box ? box.h : h,
			z: 0,
			min: false,
			max: state.width < NARROW || Boolean(box?.max),
			// maximised because the screen was narrow, not by the person: undone when it grows
			forcedMax: state.width < NARROW && !box?.max,
			// the size it was meant to have, given back when a phone's narrow screen grows
			want: { w: box ? box.w : w, h: box ? box.h : h },
			snap: null,
			restore: null,
		}
		clamp(win)
		// a new window, not one put back where it was, opens whole on the screen: its buttons in reach
		if (!box) {
			win.x = Math.max(0, Math.min(win.x, state.width - win.w))
			win.y = Math.max(0, Math.min(win.y, state.height - TASKBAR - win.h))
		}
		state.list.push(win)
		// through raise, as every window that comes forward: the layers are numbered again in time
		raise(win)
		state.active = win.id
		return win.id
	}

	function close(id) {
		const win = find(id)
		if (win)
			onSettle(win)
		state.list = state.list.filter(win => win.id !== id)
		if (state.active === id)
			state.active = null
	}

	function minimize(id) {
		const win = find(id)
		if (win)
			win.min = true
		if (state.active === id)
			state.active = null
	}

	const box = win => ({ x: win.x, y: win.y, w: win.w, h: win.h })

	function toggleMax(id) {
		const win = find(id)
		if (!win)
			return
		if (win.snap) {
			Object.assign(win, win.restore, { snap: null, restore: null, max: false })
			// the desktop may have shrunk since it was snapped
			clamp(win)
			focus(id)
			return
		}
		win.max = !win.max
		win.forcedMax = false
		// the box kept while maximised fits the desktop as it is now
		if (!win.max)
			clamp(win)
		focus(id)
	}

	function snap(id, side) {
		const win = find(id)
		if (!win)
			return
		if (!win.snap)
			win.restore = box(win)
		if (side === 'top') {
			win.snap = null
			win.restore = null
			win.max = true
			focus(id)
			return
		}
		Object.assign(win, snapBox(side), { snap: side, max: false })
		focus(id)
	}

	// the half or quarter of the desktop a side names, at the desktop's size now
	function snapBox(side) {
		const half = Math.floor(state.width / 2)
		const tall = state.height - TASKBAR
		const halfTall = Math.floor(tall / 2)
		const boxes = {
			'left': [0, 0, half, tall],
			'right': [state.width - half, 0, half, tall],
			'top-left': [0, 0, half, halfTall],
			'top-right': [state.width - half, 0, half, halfTall],
			'bottom-left': [0, tall - halfTall, half, halfTall],
			'bottom-right': [state.width - half, tall - halfTall, half, halfTall],
		}
		const [x, y, w, h] = boxes[side] || boxes.left
		return { x, y, w, h }
	}

	function move(id, x, y) {
		const win = find(id)
		if (!win)
			return
		if (win.snap)
			Object.assign(win, { w: win.restore.w, h: win.restore.h, snap: null, restore: null })
		Object.assign(win, { x, y, max: false })
		clamp(win)
	}

	function resize(id, w, h) {
		const win = find(id)
		if (!win)
			return
		Object.assign(win, { w, h, snap: null, max: false })
		clamp(win)
	}

	function viewport(nextWidth, nextHeight) {
		state.width = nextWidth
		state.height = nextHeight
		for (const win of state.list) {
			if (nextWidth < NARROW && !win.max) {
				// the place it had, given back when the screen grows again
				win.want = { x: win.x, y: win.y, w: win.w, h: win.h }
				win.max = true
				win.forcedMax = true
			} else if (nextWidth >= NARROW && win.forcedMax) {
				win.max = false
				win.forcedMax = false
				if (win.want)
					Object.assign(win, win.want)
			}
			// a snapped window stays the half it was snapped to, at the new size, even under the
			// least size of a window
			// a maximised window keeps its own box for later, untouched
			if (win.snap && !win.max)
				Object.assign(win, snapBox(win.snap))
			else if (!win.max)
				clamp(win)
		}
	}

	// a drag or resize ended: the place a window was left is worth keeping
	function settle(id) {
		const win = find(id)
		if (win)
			onSettle(win)
	}

	// counted: two fingers drag two windows, one lifting leaves the other dragging
	function setDragging(on) {
		state.drags = Math.max(0, state.drags + (on ? 1 : -1))
		state.dragging = state.drags > 0
	}

	function top() {
		const win = find(state.active)
		return win && !win.min ? win.id : null
	}

	// the person went to the desktop itself (a click outside any window): no window is in use, and
	// none takes the keys or a paste meant for the page
	function blur() {
		state.active = null
	}

	function keepOnly(refs) {
		state.list = state.list.filter(win => refs.has(win.ref))
		if (!find(state.active))
			state.active = null
	}

	return {
		get list() {
			return state.list
		},
		get width() {
			return state.width
		},
		get height() {
			return state.height
		},
		get dragging() {
			return state.dragging
		},
		open,
		close,
		focus,
		minimize,
		toggleMax,
		snap,
		move,
		resize,
		viewport,
		top,
		keepOnly,
		blur,
		settle,
		setDragging,
	}
}
