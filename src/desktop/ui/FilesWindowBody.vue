<template>
	<!-- file-panel: the class the dashboard's Files styles are written under (its pop-up has it) -->
	<div class="dk-files file-panel">
		<FilePanel ref="panel" @close="$emit('close')" />
	</div>
</template>

<script>
// The dashboard's own file browser (FilePanel), in a desktop window instead of its pop-up.
// FilePanel listens to the whole page's paste and keyup (it was a full-screen pop-up): in a window
// those reach it only while its window is the one in use, and only from the page itself or Files,
// never from Start's search or another field. Opened on demand; one at a time.
import FilePanel from '@/components/filebrowser/FilePanel.vue'
import events from '@/events/events'

const GUARDED = ['onpaste', 'onkeyup']

export default {
	name: 'FilesWindowBody',
	components: { FilePanel },
	props: {
		active: { type: Boolean, default: true }, // the Files window is the focused one, not minimised
	},
	emits: ['close'],
	created() {
		// whatever FilePanel sets as document.onpaste / onkeyup is stored guarded: the page calls the
		// guarded handler, and reading the property gives it back
		this.native = {}
		for (const name of GUARDED) {
			let owner = Object.getPrototypeOf(document)
			while (owner && !Object.getOwnPropertyDescriptor(owner, name))
				owner = Object.getPrototypeOf(owner)
			const native = owner && Object.getOwnPropertyDescriptor(owner, name)
			this.native[name] = native
			let wrapped = null
			Object.defineProperty(document, name, {
				configurable: true,
				get: () => wrapped,
				set: (fn) => {
					wrapped = typeof fn === 'function' ? event => (this.allows(event) ? fn(event) : undefined) : null
					native?.set?.call(document, wrapped)
				},
			})
		}
	},
	mounted() {
		// as FilesTab: the lists measure themselves once shown
		this.$nextTick(() => this.$EventBus.$emit(events.AFTER_FILES_ENTER))
		// FilePanel opens its first folder at the second of two init() calls: its own, once it knows
		// the root, and the opener's (Home's showFiles). Without this one it never opens a folder.
		this.$refs.panel?.init?.()
	},
	beforeUnmount() {
		for (const name of GUARDED) {
			this.native[name]?.set?.call(document, null)
			delete document[name]
		}
	},
	methods: {
		allows(event) {
			if (!this.active)
				return false
			const target = event.target
			return target === document.body || target === document.documentElement || Boolean(this.$el?.contains?.(target))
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
	color: rgb(74 74 74);
	border-radius: 0 0 12px 12px;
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
