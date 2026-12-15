<template>
	<div class="dk-files file-panel">
		<!-- file-panel: the class the dashboard's Files styles are written under (its pop-up has it) -->
		<FilePanel ref="panel" :active="active" @close="$emit('close')" />
	</div>
</template>

<script>
// The dashboard's own file browser (FilePanel), in a desktop window instead of its pop-up.
// FilePanel listens to the whole page's paste and keyup, and its image viewer to the window's keyup
// (it was a full-screen pop-up). In a window those reach it only while its window is the one in
// use, and only from inside Files, or from the page itself when the last click was in Files:
// never after a click on the desktop, in Start's search or in another window. Its own keydown
// (Ctrl+K, Escape) listens only while its window is in use (FilePanel's active). Opened on demand.
import FilePanel from '@/components/filebrowser/FilePanel.vue'
import events from '@/events/events'

// the page-wide handlers FilePanel and its viewers set, by the object they are set on
const GUARDED = [['document', 'onpaste'], ['document', 'onkeyup'], ['window', 'onkeyup']]
const targetOf = where => (where === 'window' ? window : document)

export default {
	name: 'FilesWindowBody',
	components: { FilePanel },
	props: {
		active: { type: Boolean, default: true }, // the Files window is the focused one, not minimised
	},
	emits: ['close'],
	created() {
		// whatever FilePanel or a viewer sets as document.onpaste / document.onkeyup / window.onkeyup is
		// stored guarded: the page calls the guarded handler, and reading the property gives that back
		this.guards = []
		for (const [where, name] of GUARDED) {
			const target = targetOf(where)
			// window's handler properties are its own, document's come from its prototype
			const own = Object.getOwnPropertyDescriptor(target, name)
			let owner = target
			while (owner && !Object.getOwnPropertyDescriptor(owner, name))
				owner = Object.getPrototypeOf(owner)
			const native = owner && Object.getOwnPropertyDescriptor(owner, name)
			let guarded = null
			Object.defineProperty(target, name, {
				configurable: true,
				get: () => guarded,
				set: (fn) => {
					guarded = typeof fn === 'function' ? event => (this.allows(event) ? fn(event) : undefined) : null
					native?.set?.call(target, guarded)
				},
			})
			this.guards.push({ target, name, native, own })
		}
		// where the last press was: a paste or a key aimed at the page itself counts as Files' only
		// when the person was last in Files
		this.pressedInside = false
		this.onPress = (event) => {
			this.pressedInside = Boolean(this.$el?.contains?.(event.target))
		}
		document.addEventListener('pointerdown', this.onPress, true)
	},
	mounted() {
		// as FilesTab: the lists measure themselves once shown
		this.$nextTick(() => this.$EventBus.$emit(events.AFTER_FILES_ENTER))
		// FilePanel opens its first folder at the second of two init() calls: its own, once it knows
		// the root, and the opener's (Home's showFiles). Without this one it never opens a folder.
		this.$refs.panel?.init?.()
	},
	beforeUnmount() {
		document.removeEventListener('pointerdown', this.onPress, true)
		for (const { target, name, native, own } of this.guards) {
			native?.set?.call(target, null)
			if (own)
				Object.defineProperty(target, name, own)
			else
				delete target[name]
		}
	},
	methods: {
		allows(event) {
			if (!this.active)
				return false
			const target = event.target
			if (this.$el?.contains?.(target))
				return true
			const page = target === document.body || target === document.documentElement || target === window || target === document
			return page && this.pressedInside
		},
	},
}
</script>

<style scoped>
.dk-files {
	flex: 1;
	min-height: 0;
	display: flex;
	overflow: hidden;
	background: var(--casa-surface, #fff);
	/* the dashboard's own text colour: the desktop's light ink is for its dark glass */
	color: var(--casa-text-body, #2c3e50);
	border-radius: 0 0 12px 12px;
}

/* FilePanel's root is a flex item here: without this it is only as wide as what it lists (a list view
   then stops half way across a large window) */
.dk-files > div {
	flex: 1;
	min-width: 0;
}

/* the window's title bar closes: the pop-up's own cross (Files, Shared, Trash, FilesDrop) would be a
   second one under it. Dialogs and viewers keep theirs */
.dk-files :deep(.modal-close-container > div.close-button),
.dk-files :deep(.modal-card-head > span.close-button) {
	display: none;
}

/* FilePanel is built as a modal card: here it fills the window instead */
.dk-files :deep(.modal-card) {
	width: 100%;
	max-width: none;
	height: 100%;
	max-height: none;
	margin: 0;
	border-radius: 0;
}
</style>
