<!--
 * CodeMirror 6 wrapper for Vue 3.
 * Replaces the old vue-codemirror@4 wrapper that used CodeMirror 5.
 *
 * Uses the CodeMirror 6 API: EditorView, extensions, and basicSetup.
 * Covers what the call sites use: `value` in, `input` out, a `ready` event.
 -->
<template>
	<div class="vue-codemirror CodeMirror" ref="editor"></div>
</template>

<script>
import { EditorView, lineNumbers } from '@codemirror/view'
import { EditorState, Compartment } from '@codemirror/state'
import { basicSetup } from 'codemirror'
import { languageExtension, linterExtension, monokaiTheme } from '@/components/basicComponents/codemirrorSetup'

export default {
	name: 'CodeMirrorEditor',
	emits: ['input', 'ready'],
	data() { return { view: null, languageCompartment: new Compartment(), tabSizeCompartment: new Compartment() } },
	props: {
		value: {
			type: String,
			default: '',
		},
		options: {
			type: Object,
			default: () => ({}),
		},
	},
	computed: {
		codemirror() {
			if (!this.view) return null
			return {
				getValue: () => this.view.state.doc.toString(),
				setValue: (value) => {
					this.view.dispatch({ changes: { from: 0, to: this.view.state.doc.length, insert: value } })
					this.$emit('input', value)
				},
				getOption: (name) => {
					switch (name) {
						case 'tabSize': return this.view.state.tabSize
						case 'lineNumbers': return true
						case 'mode': return this.options?.mode
						case 'theme': return this.options?.theme
						case 'readOnly': return this.options?.readOnly ?? false
						default: return undefined
					}
				},
				setOption: (name, value) => {
					if (name === 'tabSize') {
						this.view.dispatch({ effects: this.tabSizeCompartment.reconfigure(EditorState.tabSize.of(value)) })
					} else if (name === 'mode') {
						const langExt = languageExtension(value)
						if (langExt) {
							this.view.dispatch({ effects: this.languageCompartment.reconfigure(langExt) })
						}
					}
				},
				getCursor: () => {
					const sel = this.view.state.selection.main
					const pos = this.view.state.doc.lineAt(sel.head)
					return { line: pos.number - 1, ch: sel.head - pos.from }
				},
				setCursor: (pos) => {
					if (pos) {
						const line = Math.max(1, Math.min(pos.line + 1, this.view.state.doc.lines))
						const ch = Math.max(0, pos.ch ?? 0)
						const lineObj = this.view.state.doc.line(line)
						this.view.dispatch({ selection: { anchor: lineObj.from + ch } })
					}
				},
				replaceSelection: (text) => {
					const sel = this.view.state.selection.main
					this.view.dispatch({ changes: { from: sel.from, to: sel.to, insert: text } })
				},
				focus: () => this.view.focus(),
			}
		},
	},
	watch: {
		value(next) {
			if (this.view && next !== this.view.state.doc.toString()) {
				const selection = this.view.state.selection.main
				this.view.dispatch({
					changes: { from: 0, to: this.view.state.doc.length, insert: next },
					selection: { anchor: selection.anchor, head: selection.head },
				})
			}
		},
	},
	mounted() {
		const extensions = this.buildExtensions(this.options)
		const parent = this.$refs.editor
		this.view = new EditorView({
			state: EditorState.create({
				doc: this.value,
				extensions: [
					basicSetup,
					monokaiTheme,
					this.tabSizeCompartment.of(EditorState.tabSize.of(this.options?.tabSize ?? 4)),
					this.languageCompartment.of([]),
					...extensions,
					EditorView.updateListener.of((update) => {
						if (update.docChanged) {
							this.$emit('input', update.state.doc.toString())
						}
					}),
				],
			}),
			parent,
		})
		this.$emit('ready', this.codemirror)
	},
	beforeUnmount() {
		if (this.view) {
			try {
				this.view.destroy()
			} catch (e) {
				// Ignore destroy errors in test environment
			}
		}
	},
	methods: {
		buildExtensions(options) {
			const ext = []
			if (options.mode) {
				const langExt = languageExtension(options.mode)
				if (langExt) ext.push(langExt)
			}
			if (options.lint) {
				const lintExt = linterExtension(options.mode)
				if (lintExt) ext.push(lintExt)
			}
			if (options.theme === 'monokai') {
			}
			if (options.lineNumbers !== false) {
				ext.push(lineNumbers())
			}
			return ext
		},
		refresh() {
			if (this.view) {
				this.view.requestMeasure({})
			}
		},
	},
}
</script>