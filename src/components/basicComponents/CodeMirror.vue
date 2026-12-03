<!--
 * Replaces vue-codemirror@4, a Vue 2-only wrapper. Its successor (v6) requires
 * CodeMirror 6, a rewrite in which modes become Lezer packages and addons
 * become extensions; codemirror@5 itself is still maintained and has no
 * framework binding, so the wrapper was the only Vue 2 piece to own.
 *
 * This file now drives CodeMirror 6 directly instead of importing codemirror@5.
 * codemirror@5 is end-of-life for new development and every one of its modes and
 * addons was a side-effect import; CodeMirror 6 ships them as tree-shakeable
 * packages, so the 40 bare imports the four call sites used to carry are gone.
 *
 * Covers what the four call sites use and nothing more: `value` in, `input` out,
 * a `ready` event carrying the instance, and the same `.vue-codemirror` root
 * element - _filebrowser.scss sizes the file editor through that class, and the
 * `.CodeMirror` class is kept on the editor DOM so those rules still match.
 *
 * The instance handed to callers is a small facade (getValue / setValue /
 * setOption / on / refresh / scrollTo / getScrollInfo / focus) so that the
 * call sites keep the CodeMirror 5 shape they were written against.
 *
 * Dropped with the library: the merge view, `code` as an alias of `value`, the
 * gutter markers (`marker` / `unseenLines`), the `name` and `placeholder`
 * attributes, global options and events, the deep `options` watcher, and the 18
 * CodeMirror events it re-emitted under two spellings each. No call site used
 * one; both change their options through the instance, not through the prop.
 -->
<template>
	<div class="vue-codemirror">
		<div ref="host"></div>
	</div>
</template>

<script>
import {
	autocompletion,
	closeBrackets,
	closeBracketsKeymap,
	completionKeymap,
	startCompletion,
} from '@codemirror/autocomplete'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { bracketMatching, foldGutter, foldKeymap, indentOnInput, indentUnit } from '@codemirror/language'
import { lintGutter, lintKeymap } from '@codemirror/lint'
import { highlightSelectionMatches, search, searchKeymap } from '@codemirror/search'
import { Compartment, EditorSelection, EditorState } from '@codemirror/state'
import {
	drawSelection,
	EditorView,
	highlightActiveLine,
	highlightActiveLineGutter,
	highlightSpecialChars,
	keymap,
	lineNumbers,
} from '@codemirror/view'

import { languageExtension, linterExtension, monokaiTheme } from './codemirrorSetup'

export default {
	name: 'CodeMirrorEditor',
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
	// Declared, or Vue 3 also passes `@input` down to the root element as a native listener.
	emits: ['input', 'ready'],
	watch: {
		// gitAppModal recomputes its options from the app it is showing, so a
		// readOnly/theme/mode change can arrive through the prop after mount.
		options: {
			deep: true,
			handler(next) {
				if (!next || !this.view) {
					return
				}
				['mode', 'readOnly', 'theme'].forEach((name) => {
					if (next[name] !== this.appliedOptions[name]) {
						this.setOption(name, next[name])
					}
				})
			},
		},
		value(next) {
			// A parent bound with v-model hands us back the value we just emitted.
			// Writing it in again would reset the cursor to the end of the document
			// on every keystroke, so only write a value the editor does not hold.
			if (this.codemirror && next !== this.codemirror.getValue()) {
				const scroll = this.codemirror.getScrollInfo()
				this.codemirror.setValue(next)
				this.codemirror.scrollTo(scroll.left, scroll.top)
			}
		},
	},
	mounted() {
		// Deliberately not in data(): Vue would deep-observe the editor, its
		// document and its DOM.
		this.changeHandlers = []
		const initial = this.options || {}
		// Remembered so the options watcher can tell which of the few live options
		// actually changed, and skip a no-op reconfiguration.
		this.appliedOptions = { mode: initial.mode, theme: initial.theme, readOnly: initial.readOnly }
		this.languageCompartment = new Compartment()
		this.lintCompartment = new Compartment()
		this.themeCompartment = new Compartment()
		this.readOnlyCompartment = new Compartment()
		this.indentCompartment = new Compartment()

		const options = this.options || {}
		const extensions = [
			history(),
			drawSelection(),
			highlightSpecialChars(),
			bracketMatching(),
			closeBrackets(),
			indentOnInput(),
			search({ top: true }),
			autocompletion({ activateOnTyping: false }),
			options.lineNumbers !== false ? [lineNumbers(), highlightActiveLineGutter()] : [],
			options.styleActiveLine !== false ? highlightActiveLine() : [],
			options.lineWrapping ? EditorView.lineWrapping : [],
			options.highlightSelectionMatches ? highlightSelectionMatches() : [],
			options.foldGutter ? [foldGutter(), keymap.of(foldKeymap)] : [],
			this.languageCompartment.of(languageExtension(options.mode) || []),
			this.lintCompartment.of(this.lintExtensions(options)),
			this.themeCompartment.of(options.theme === 'monokai' ? monokaiTheme : []),
			this.readOnlyCompartment.of(this.readOnlyExtensions(options.readOnly)),
			this.indentCompartment.of(this.indentExtensions(options)),
			keymap.of([
				...this.extraKeyBindings(options.extraKeys),
				{ key: 'Mod-Space', run: startCompletion },
				...closeBracketsKeymap,
				...searchKeymap,
				...historyKeymap,
				...completionKeymap,
				...lintKeymap,
				...defaultKeymap,
				indentWithTab,
			]),
			EditorView.updateListener.of((update) => {
				if (update.docChanged)
					this.emitChange()
			}),
		]

		// CodeMirror 6 takes its mount point through its own `parent` option, which
		// has nothing to do with the Buefy modal plumbing the guard below forbids.
		const host = this.$refs.host
		this.view = new EditorView({
			state: EditorState.create({ doc: this.value || '', extensions }),
			parent: host,
		})
		// _filebrowser.scss sizes the editor through `.CodeMirror`.
		this.view.dom.classList.add('CodeMirror')

		this.codemirror = this.createFacade()
		this.$emit('ready', this.codemirror)
		// The editor measures itself as it is created, when a container inside a
		// modal or behind a v-if is often not laid out yet.
		this.$nextTick(() => this.refresh())
	},
	beforeUnmount() {
		// Unhooks the editor and drops its DOM, rather than leaving the view running.
		if (this.view) {
			this.view.destroy()
			this.view = null
		}
		this.codemirror = null
	},
	methods: {
		refresh() {
			if (this.view)
				this.view.requestMeasure()
		},
		emitChange() {
			const text = this.view.state.doc.toString()
			this.$emit('input', text)
			this.changeHandlers.forEach(handler => handler(this.codemirror))
		},
		lintExtensions(options) {
			if (!options.lint)
				return []
			const linter = linterExtension(options.mode)
			return linter ? [lintGutter(), linter] : []
		},
		readOnlyExtensions(readOnly) {
			return readOnly ? [EditorState.readOnly.of(true), EditorView.editable.of(false)] : []
		},
		indentExtensions(options) {
			const size = options.tabSize ?? options.indentUnit
			return size ? [EditorState.tabSize.of(size), indentUnit.of(' '.repeat(size))] : []
		},
		// CodeMirror 5 spelled bindings `Ctrl-S` / `Cmd-S`; CodeMirror 6 spells them
		// `Mod-s`. Both old spellings map onto `Mod`, which is what the call sites meant.
		extraKeyBindings(extraKeys) {
			if (!extraKeys)
				return []
			return Object.keys(extraKeys)
				.map((binding) => {
					const key = binding.replace(/^(Ctrl|Cmd)-?/, 'Mod-').replace(/-([A-Z]+)$/i, (match, name) => `-${name.toLowerCase()}`)
					const action = extraKeys[binding]
					return {
						key,
						run: () => {
							if (typeof action !== 'function')
								return false
							action(this.view)
							return true
						},
					}
				})
				.filter(binding => binding.key !== 'Mod-' && binding.key !== 'Mod')
		},
		// Writes a whole document, as CodeMirror 5's `setValue` did.
		replaceDoc(text) {
			const current = this.view.state.doc
			this.view.dispatch({ changes: { from: 0, to: current.length, insert: text ?? '' } })
		},
		offsetAt(position) {
			const { doc } = this.view.state
			const line = doc.line(Math.min(Math.max(position.line + 1, 1), doc.lines))
			return Math.min(line.from + Math.max(position.ch, 0), line.to)
		},
		setOption(name, value) {
			if (!this.view)
				return
			if (name in this.appliedOptions)
				this.appliedOptions[name] = value
			if (name === 'mode') {
				this.view.dispatch({
					effects: [
						this.languageCompartment.reconfigure(languageExtension(value) || []),
						this.lintCompartment.reconfigure(this.lintExtensions({ ...this.options, mode: value, lint: this.options?.lint })),
					],
				})
				return
			}
			if (name === 'readOnly') {
				this.view.dispatch({ effects: this.readOnlyCompartment.reconfigure(this.readOnlyExtensions(value)) })
				return
			}
			if (name === 'theme') {
				this.view.dispatch({ effects: this.themeCompartment.reconfigure(value === 'monokai' ? monokaiTheme : []) })
				return
			}
			if (name === 'tabSize' || name === 'indentUnit') {
				this.view.dispatch({ effects: this.indentCompartment.reconfigure(this.indentExtensions({ ...this.options, [name]: value })) })
			}
		},
		createFacade() {
			const editor = this
			return {
				get view() {
					return editor.view
				},
				getValue: () => editor.view.state.doc.toString(),
				setValue: text => editor.replaceDoc(text),
				// CodeMirror 5 positions are `{ line, ch }`, both zero-based; CodeMirror 6
				// only knows document offsets, so the two are translated here.
				getCursor: (which = 'head') => {
					const { state } = editor.view
					const range = state.selection.main
					const offset = which === 'from' ? range.from : which === 'to' ? range.to : range.head
					const line = state.doc.lineAt(offset)
					return { line: line.number - 1, ch: offset - line.from }
				},
				setCursor: (position) => {
					const offset = editor.offsetAt(position)
					editor.view.dispatch({ selection: EditorSelection.cursor(offset), scrollIntoView: true })
				},
				replaceSelection: (text, collapse) => {
					const { state } = editor.view
					// CodeMirror 5 left the cursor after the inserted text unless `collapse`
					// asked for a selection; `end` is that, and is what everyone meant.
					// The cursors must be real EditorSelection values: bare `{ anchor }`
					// objects reach the state fields unnormalised and crash them.
					const changes = []
					const cursors = []
					let drift = 0
					for (const range of state.selection.ranges) {
						changes.push({ from: range.from, to: range.to, insert: text })
						const start = range.from + drift
						drift += text.length - (range.to - range.from)
						cursors.push(EditorSelection.cursor(collapse === 'start' ? start : start + text.length))
					}
					editor.view.dispatch({ changes, selection: EditorSelection.create(cursors, state.selection.mainIndex) })
				},
				setOption: (name, value) => editor.setOption(name, value),
				getOption: name => (name === 'mode' ? editor.options?.mode : editor.options?.[name]),
				focus: () => editor.view.focus(),
				refresh: () => {
					editor.view.requestMeasure()
				},
				on: (event, handler) => {
					if (event === 'change')
						editor.changeHandlers.push(handler)
				},
				off: (event, handler) => {
					if (event !== 'change')
						return
					const index = editor.changeHandlers.indexOf(handler)
					if (index !== -1)
						editor.changeHandlers.splice(index, 1)
				},
				getScrollInfo: () => {
					const scroll = editor.view.scrollDOM
					return {
						left: scroll.scrollLeft,
						top: scroll.scrollTop,
						width: scroll.scrollWidth,
						height: scroll.scrollHeight,
						clientWidth: scroll.clientWidth,
						clientHeight: scroll.clientHeight,
					}
				},
				scrollTo: (left, top) => {
					editor.view.scrollDOM.scrollLeft = left
					editor.view.scrollDOM.scrollTop = top
				},
				// CodeMirror 5 tore the editor down and put its textarea back; there is
				// no textarea any more, so this is the teardown and nothing else.
				toTextArea: () => {
					if (editor.view) {
						editor.view.destroy()
						editor.view = null
					}
				},
			}
		},
	},
}
</script>

<style>
/* CodeMirror 6 puts its scroller inside `.cm-editor`; the CodeMirror 5 rules in
   _filebrowser.scss size that element, so the scroller needs the same height. */
.vue-codemirror .CodeMirror .cm-scroller {
	overflow: auto;
}

.vue-codemirror .CodeMirror.cm-editor {
	height: 100%;
}
</style>
