<template>
	<Transition name="dk-min">
		<section v-show="!win.min" :aria-label="win.title" class="dk-win dk-glass dk-pop" :class="{ 'is-focused': focused, 'is-max': win.max }"
			:data-win="win.id" :style="box" @pointerdown="wm.focus(win.id)">
			<div class="dk-win-bar" @dblclick="wm.toggleMax(win.id)" @pointerdown="startMove">
				<button v-if="phone" :aria-label="$t('Home')" class="dk-win-btn dk-hover" type="button" @click.stop="wm.minimize(win.id)" @pointerdown.stop>
					<svg aria-hidden="true" height="18" viewBox="0 0 24 24" width="18"><path d="M3 11.2 12 4l9 7.2V20H3z" fill="var(--dk-accent, #F2B54A)" /></svg>
				</button>
				<span class="dk-win-title">{{ win.title }}</span>
				<button v-if="win.kind === 'app' || win.kind === 'page'" :aria-label="$t('Open in a new tab')" class="dk-win-btn dk-hover" :title="$t('Open in a new tab')"
					type="button" @click.stop="toTab" @pointerdown.stop>
					<svg aria-hidden="true" height="13" viewBox="0 0 24 24" width="13"><path d="M14 4h6v6M20 4l-8 8M18 14v6H4V6h6" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" /></svg>
				</button>
				<button :aria-label="$t('Minimise')" class="dk-win-btn dk-hover" type="button" @click.stop="wm.minimize(win.id)" @pointerdown.stop>
					<svg aria-hidden="true" height="12" viewBox="0 0 12 12" width="12"><path d="M2 6h8" stroke="currentColor" stroke-width="1.4" /></svg>
				</button>
				<button v-if="!phone" :aria-label="$t('Snap to half')" class="dk-win-btn dk-hover" type="button" @click.stop="snapToggle" @pointerdown.stop>
					<svg aria-hidden="true" height="12" viewBox="0 0 12 12" width="12"><rect fill="none" height="9" rx="1.5" stroke="currentColor" stroke-width="1.3" width="9" x="1.5" y="1.5" /><path d="M6 1.5v9" stroke="currentColor" stroke-width="1.3" /></svg>
				</button>
				<button v-if="!phone" :aria-label="win.max || win.snap ? $t('Restore') : $t('Maximise')" class="dk-win-btn dk-hover" type="button" @click.stop="wm.toggleMax(win.id)" @pointerdown.stop>
					<svg aria-hidden="true" height="12" viewBox="0 0 12 12" width="12"><rect fill="none" height="8" rx="1.5" stroke="currentColor" stroke-width="1.3" width="8" x="2" y="2" /></svg>
				</button>
				<button :aria-label="$t('Close')" class="dk-win-btn dk-hover is-close" type="button" @click.stop="wm.close(win.id)" @pointerdown.stop>
					<svg aria-hidden="true" height="12" viewBox="0 0 12 12" width="12"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" stroke="currentColor" stroke-width="1.4" /></svg>
				</button>
			</div>
			<div class="dk-win-body" :class="{ 'is-busy': busy, 'is-loading': win.kind === 'page' && !pageShown }">
				<div v-if="win.kind === 'app' && refused" class="dk-win-refused">
					<p>{{ refusal }}</p>
					<button class="dk-hover" type="button" @click="toTab">
						{{ $t('Open in a new tab') }}
					</button>
				</div>
				<iframe v-else-if="win.kind === 'app'" allow="autoplay; fullscreen" referrerpolicy="no-referrer" :src="win.url" :title="win.title"></iframe>
				<iframe v-else-if="win.kind === 'page'" allow="clipboard-write; fullscreen" :class="{ 'is-waiting': !pageShown }" :src="win.url" :title="win.title" @load="watchPage"></iframe>
				<slot v-else />
			</div>
			<span v-if="!win.max && !win.snap" aria-hidden="true" class="dk-win-grip" @pointerdown.stop="startResize"></span>
			<Teleport :disabled="!previewTarget" :to="previewTarget || 'body'">
				<div v-if="preview" aria-hidden="true" class="dk-snap-preview" :style="preview"></div>
			</Teleport>
		</section>
	</Transition>
</template>

<script>
// A window's frame: title bar (drag to move, double-click to maximise), its buttons, a corner to
// resize. An app's page goes in a frame (or, when the app refuses frames, a way to a tab); a
// folder's content in the slot.
import { rememberRefusal } from '../apps/refusals'
import { timesForgotten } from '../forget'
import { snapZone, TASKBAR } from './manager'

// What the person is told, by the reason the box gives (AppManagement /web/frame-check), in the
// words of the Classic dashboard's AppIframe
const REFUSALS = {
	'x-frame-options': '{name} does not allow being shown inside another page.',
	'frame-ancestors': '{name} does not allow being shown inside another page.',
	'untrusted-certificate': '{name} uses an HTTPS certificate the browser does not trust, and inside the dashboard there is no way to accept it.',
	'mixed-content': '{name} is served over plain HTTP, which the browser does not show inside a dashboard opened over HTTPS.',
}
const KEPT_REFUSALS = ['x-frame-options', 'frame-ancestors']

const SNAP_REST_MS = 400

export default {
	name: 'DesktopWindow',
	props: {
		win: { type: Object, required: true },
		wm: { type: Object, required: true },
		focused: { type: Boolean, default: false },
		openTab: { type: Function, required: true },
		phone: { type: Boolean, default: false }, // the house button goes back to the home screen
	},
	data() {
		// refused: the reason the box gave for the app's page not showing in a frame (AppIframe's)
		// pageShown: a page's frame is shown once its first screen is there (until then the window's own
		// background and a spinner, never the frame's blank page nor a half-built one: CasaOS#342)
		return { pageShown: false, busy: false, refused: null, zone: null, preview: null, previewTarget: null }
	},
	computed: {
		refusal() {
			return this.$t(REFUSALS[this.refused] || '{name} does not allow being shown inside another page.', { name: this.win.title })
		},
		box() {
			if (this.win.max)
				return { left: '0px', top: '0px', width: '100%', height: `calc(100% - ${TASKBAR}px)`, zIndex: this.win.z }
			return { left: `${this.win.x}px`, top: `${this.win.y}px`, width: `${this.win.w}px`, height: `${this.win.h}px`, zIndex: this.win.z }
		},
	},
	mounted() {
		if (this.win.kind === 'app')
			this.check(this.win.url)
		// a page that never fires load is shown 8 s after the window opens
		if (this.win.kind === 'page') {
			this.pageTimer = setTimeout(() => {
				this.pageShown = true
			}, 8000)
		}
	},
	beforeUnmount() {
		this.stop()
		clearTimeout(this.pageTimer)
	},
	methods: {
		// as the dashboard's own frame (AppIframe.check): the box asks the app whether it may be
		// framed, since a browser that refuses says nothing; only an account that may manage apps asks
		async check(url) {
			if (this.$store?.getters?.canWrite === false || !this.$api?.webFrame)
				return
			const forgotten = timesForgotten()
			try {
				const res = await this.$api.webFrame.check(url, window.location.origin)
				const answer = res.data?.data
				if (url === this.win.url && answer?.embeddable === false) {
					this.refused = answer.reason || 'x-frame-options'
					// only the app's own refusal is kept: a certificate or plain HTTP under an HTTPS
					// dashboard depends on how the dashboard was opened this time
					if (KEPT_REFUSALS.includes(this.refused) && timesForgotten() === forgotten)
						rememberRefusal(url)
				}
			} catch {
				// not an answer either way
			}
		},
		// the page's router has resolved its first screen (its lazy page included), and the page shows
		// something to read (the App Store fetches its list after that): two frames later the frame is
		// shown. A frame that cannot be looked into is shown at once; any frame 8 s at the latest.
		async showPageWhenReady(frame) {
			const show = () => {
				this.pageShown = true
				clearTimeout(this.pageTimer)
			}
			clearTimeout(this.pageTimer)
			const started = Date.now()
			this.pageTimer = setTimeout(show, 8000)
			try {
				const doc = frame.contentDocument
				await doc?.querySelector('#app')?.__vue_app__?.config.globalProperties.$router?.isReady()
				// innerText, not textContent: only text the page shows counts, not a hidden screen reader's
				while (!this.pageShown && !doc.body?.innerText?.trim() && Date.now() - started < 8000)
					await new Promise(resolve => setTimeout(resolve, 100))
				const view = frame.contentWindow
				await new Promise(resolve => view.requestAnimationFrame(() => view.requestAnimationFrame(resolve)))
			} catch {
				// not ours to read: shown at once
			}
			show()
		},
		// a page of the dashboard's own (App Store, Terminal…) closes its window when it leaves its
		// address: its own close button sends it to the dashboard's home page, which has no place here
		watchPage(event) {
			const frame = event.target
			this.showPageWhenReady(frame)
			const page = new URL(this.win.url, window.location.href).hash.split('?')[0]
			try {
				const view = frame.contentWindow
				const left = () => {
					if (view.location.hash.split('?')[0] !== page)
						this.wm.close(this.win.id)
				}
				left()
				view.addEventListener('hashchange', left)
				// the page's router moves with pushState and replaceState, which fire no event
				for (const name of ['pushState', 'replaceState']) {
					const move = view.history[name]
					view.history[name] = (...args) => {
						move.apply(view.history, args)
						left()
					}
				}
			} catch {
				// not the dashboard's own origin after all: nothing to watch
			}
		},
		toTab() {
			if (this.win.kind === 'page')
				this.openTab(this.win.url, true)
			else
				this.openTab(this.win.url)
			this.wm.close(this.win.id)
		},
		snapToggle() {
			if (this.win.snap === 'left')
				this.wm.snap(this.win.id, 'right')
			else if (this.win.snap === 'right')
				this.wm.toggleMax(this.win.id)
			else
				this.wm.snap(this.win.id, 'left')
		},
		// while a window is dragged its frame must not take the pointer (busy hides iframes from it)
		// false when nothing was started: not the main button, or a drag is already running (a second
		// finger on the bar would otherwise leave the first one's listener behind for good)
		track(event, apply) {
			if (event.button !== 0 || this.onMove)
				return false
			this.pointerId = event.pointerId
			const start = { x: event.clientX, y: event.clientY, win: { ...this.win } }
			// the pointer stays with this bar even over another window's page (a frame of its own)
			event.currentTarget?.setPointerCapture?.(event.pointerId)
			this.busy = true
			this.wm.setDragging(true)
			this.onMove = (e) => {
				if (e.pointerId !== this.pointerId)
					return
				apply(start, e.clientX - start.x, e.clientY - start.y)
				if (this.moving)
					this.watchZone(e)
			}
			window.addEventListener('pointermove', this.onMove)
			window.addEventListener('pointerup', this.stop)
			window.addEventListener('pointercancel', this.stop)
			return true
		},
		startMove(event) {
			if (this.win.max)
				return
			// only a drag that started watches the edges: a right-click on the bar starts none
			if (this.track(event, (start, dx, dy) => this.wm.move(this.win.id, start.win.x + dx, start.win.y + dy)))
				this.moving = true
		},
		startResize(event) {
			// the corner stops the press from reaching the frame, so it raises the window itself
			this.wm.focus(this.win.id)
			this.track(event, (start, dx, dy) => this.wm.resize(this.win.id, start.win.w + dx, start.win.h + dy))
		},
		// resting at an edge for a moment shows where the window would snap; letting go snaps it
		watchZone(event) {
			const desk = this.$el.offsetParent?.getBoundingClientRect?.() || { left: 0, top: 0 }
			const zone = snapZone(event.clientX - desk.left, event.clientY - desk.top, this.wm.width, this.wm.height - TASKBAR)
			if (zone === this.zone)
				return
			this.zone = zone
			this.preview = null
			clearTimeout(this.zoneTimer)
			if (zone)
				this.zoneTimer = setTimeout(() => this.showPreview(zone), SNAP_REST_MS)
		},
		showPreview(zone) {
			const w = this.wm.width
			const h = this.wm.height - TASKBAR
			const half = { w: w / 2, h: h / 2 }
			const boxes = {
				'top': [0, 0, w, h],
				'left': [0, 0, half.w, h],
				'right': [half.w, 0, half.w, h],
				'top-left': [0, 0, half.w, half.h],
				'top-right': [half.w, 0, half.w, half.h],
				'bottom-left': [0, half.h, half.w, half.h],
				'bottom-right': [half.w, half.h, half.w, half.h],
			}
			const [x, y, bw, bh] = boxes[zone]
			this.previewTarget = this.$el.offsetParent || null
			this.preview = { left: `${x}px`, top: `${y}px`, width: `${bw}px`, height: `${bh}px` }
		},
		stop(event) {
			// another finger lifting does not end this drag
			if (this.onMove && event?.pointerId !== undefined && this.pointerId !== undefined && event.pointerId !== this.pointerId)
				return
			const snapTo = this.preview ? this.zone : null
			const dragged = Boolean(this.onMove)
			clearTimeout(this.zoneTimer)
			this.preview = null
			this.zone = null
			this.moving = false
			if (dragged)
				this.wm.setDragging(false)
			if (snapTo)
				this.wm.snap(this.win.id, snapTo)
			else if (dragged)
				this.wm.settle(this.win.id)
			this.busy = false
			if (this.onMove)
				window.removeEventListener('pointermove', this.onMove)
			window.removeEventListener('pointerup', this.stop)
			window.removeEventListener('pointercancel', this.stop)
			this.onMove = null
		},
	},
}
</script>

<style scoped>
.dk-win {
	position: absolute;
	display: flex;
	flex-direction: column;
	overflow: hidden;
	border-radius: 14px;
	border-color: rgb(var(--dk-ink) / 0.09);
}

.dk-win.is-focused {
	border-color: rgb(var(--dk-ink) / 0.2);
}

.dk-win.is-max {
	border-radius: 0;
}

.dk-win-bar {
	background: rgb(var(--dk-ink) / 0.04);
	height: 44px;
	flex: none;
	display: flex;
	align-items: center;
	gap: 2px;
	padding: 0 6px 0 14px;
	cursor: default;
	touch-action: none;
	user-select: none;
}

.dk-win-title {
	flex: 1;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	font-size: 13.5px;
	font-weight: 500;
}

.dk-win-btn {
	width: 40px;
	height: 32px;
	display: flex;
	align-items: center;
	justify-content: center;
	border: 0;
	border-radius: 7px;
	background: transparent;
	color: var(--dk-text-2);
}

.dk-win-btn.is-close:hover {
	background: #d8434f;
	color: #fff;
}

.dk-win-body {
	position: relative;
	flex: 1;
	min-height: 0;
	display: flex;
	flex-direction: column;
}

.dk-win-body iframe {
	flex: 1;
	width: 100%;
	border: 0;
	background: rgb(var(--dk-well));
}

.dk-win-body iframe.is-waiting {
	visibility: hidden;
}

/* while a page loads: the window's own background and a small spinner in its middle */
.dk-win-body.is-loading::after {
	content: '';
	position: absolute;
	top: calc(50% - 14px);
	left: calc(50% - 14px);
	width: 28px;
	height: 28px;
	border: 3px solid rgb(var(--dk-ink) / 0.18);
	border-top-color: var(--dk-accent);
	border-radius: 50%;
	animation: dk-win-spin 0.8s linear infinite;
}

@keyframes dk-win-spin {
	to {
		transform: rotate(360deg);
	}
}

@media (prefers-reduced-motion: reduce) {
	.dk-win-body.is-loading::after {
		animation: none;
	}
}

.dk-win-body.is-busy iframe {
	pointer-events: none;
}

/* a click in a window behind lands on its frame, which raises it: a page's frame would keep it */
.dk-win:not(.is-focused) .dk-win-body iframe {
	pointer-events: none;
}

.dk-win-refused {
	flex: 1;
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 14px;
	padding: 24px;
	text-align: center;
	color: var(--dk-text-2);
}

.dk-win-refused button {
	padding: 10px 16px;
	border: 1px solid var(--dk-edge);
	border-radius: 8px;
	background: transparent;
}

/* minimising shrinks the window down towards the taskbar; it comes back the same way */
.dk-min-enter-active,
.dk-min-leave-active {
	transition: transform 0.16s ease-in, opacity 0.16s ease-in;
	transform-origin: 50% 100%;
}

.dk-min-enter-from,
.dk-min-leave-to {
	transform: translateY(60px) scale(0.7);
	opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
	.dk-min-enter-active,
	.dk-min-leave-active {
		transition: none;
	}
}

.dk-snap-preview {
	position: absolute;
	z-index: 130;
	box-sizing: border-box;
	border: 2px solid rgba(242, 181, 74, 0.7); /* a browser without color-mix keeps the amber */
	border-color: color-mix(in srgb, var(--dk-accent) 70%, transparent);
	border-radius: 12px;
	background: rgba(242, 181, 74, 0.12);
	background: color-mix(in srgb, var(--dk-accent) 12%, transparent);
	pointer-events: none;
}

.dk-win-grip {
	position: absolute;
	right: 0;
	bottom: 0;
	width: 18px;
	height: 18px;
	cursor: nwse-resize;
	touch-action: none;
}
</style>
