import { cpp } from '@codemirror/lang-cpp'
import { css } from '@codemirror/lang-css'
import { go } from '@codemirror/lang-go'
import { html } from '@codemirror/lang-html'

import { java } from '@codemirror/lang-java'
import { javascript } from '@codemirror/lang-javascript'
import { markdown } from '@codemirror/lang-markdown'
import { php } from '@codemirror/lang-php'
import { python } from '@codemirror/lang-python'
import { rust } from '@codemirror/lang-rust'
import { sql } from '@codemirror/lang-sql'
import { xml } from '@codemirror/lang-xml'
import { yaml } from '@codemirror/lang-yaml'
/**
 * CodeMirror 6 configuration vocabulary.
 *
 * CodeMirror 5 picked its language, linter and theme from magic strings on the
 * `options` object (`mode: 'text/x-yaml'`, `lint: true`, `theme: 'monokai'`).
 * CodeMirror 6 has no such registry: a language is a Lezer package, a linter is
 * an extension built by `linter()`, a theme is a set of styles. This module
 * keeps the old string vocabulary working so the four call sites can keep
 * passing the option objects they already build from `mime.getType()`.
 *
 * The mode keys below mirror exactly the CodeMirror 5 modes the editors used to
 * import (plus the MIME spellings `mime@4` actually returns, e.g. `text/x-c`
 * where CodeMirror 5 only registered `text/x-csrc`). Anything unknown falls
 * back to plain text, which is what CodeMirror 5 did for an unregistered mode.
 *
 * The linter families also mirror CodeMirror 5: the addons were registered per
 * mode *name*, so `application/json` got the JavaScript linter through the
 * JavaScript mode, not the JSON one. That is preserved here on purpose.
 */
import { HighlightStyle, StreamLanguage, syntaxHighlighting } from '@codemirror/language'
import {
	c as clikeC,
	cpp as clikeCpp,
	csharp,
	dart,
	kotlin,
	objectiveC,
	scala,
} from '@codemirror/legacy-modes/mode/clike'
import { cmake } from '@codemirror/legacy-modes/mode/cmake'
import { http } from '@codemirror/legacy-modes/mode/http'

import { lua } from '@codemirror/legacy-modes/mode/lua'
import { ruby } from '@codemirror/legacy-modes/mode/ruby'
import { shell } from '@codemirror/legacy-modes/mode/shell'
import { linter } from '@codemirror/lint'
import { EditorView } from '@codemirror/view'
import { tags as t } from '@lezer/highlight'

const stream = parser => StreamLanguage.define(parser)
const yamlLanguage = () => yaml()
const xmlLanguage = () => xml()
const cssLanguage = () => css()
const htmlLanguage = () => html()

/**
 * mode string -> { build, lint } where `lint` names the CodeMirror 5 linter the
 * mode used to resolve to, or null when it had none.
 */
const MODES = {
	// shell (.sh, .env)
	'text/x-sh': { build: () => stream(shell), lint: null },
	'application/x-sh': { build: () => stream(shell), lint: null },
	'text/x-shellscript': { build: () => stream(shell), lint: null },
	'application/x-shellscript': { build: () => stream(shell), lint: null },
	'sh': { build: () => stream(shell), lint: null },
	'shell': { build: () => stream(shell), lint: null },

	// yaml
	'text/x-yaml': { build: yamlLanguage, lint: 'yaml' },
	'text/yaml': { build: yamlLanguage, lint: 'yaml' },
	'application/x-yaml': { build: yamlLanguage, lint: 'yaml' },
	'application/yaml': { build: yamlLanguage, lint: 'yaml' },
	'yaml': { build: yamlLanguage, lint: 'yaml' },

	// javascript / typescript / json (CodeMirror 5 routed json through javascript)
	'text/javascript': { build: () => javascript(), lint: 'javascript' },
	'application/javascript': { build: () => javascript(), lint: 'javascript' },
	'application/x-javascript': { build: () => javascript(), lint: 'javascript' },
	'text/x-javascript': { build: () => javascript(), lint: 'javascript' },
	'text/ecmascript': { build: () => javascript(), lint: 'javascript' },
	'application/ecmascript': { build: () => javascript(), lint: 'javascript' },
	'application/node': { build: () => javascript(), lint: 'javascript' },
	'javascript': { build: () => javascript(), lint: 'javascript' },
	'text/jsx': { build: () => javascript({ jsx: true }), lint: 'javascript' },
	'application/json': { build: () => javascript(), lint: 'json' },
	'text/x-json': { build: () => javascript(), lint: 'json' },
	'json': { build: () => javascript(), lint: 'json' },
	'text/typescript': { build: () => javascript({ typescript: true }), lint: 'javascript' },
	'application/typescript': { build: () => javascript({ typescript: true }), lint: 'javascript' },
	'typescript': { build: () => javascript({ typescript: true }), lint: 'javascript' },
	'text/typescript-jsx': { build: () => javascript({ jsx: true, typescript: true }), lint: 'javascript' },

	// css and its preprocessors (no preprocessor parser here, plain CSS grammar)
	'text/css': { build: cssLanguage, lint: 'css' },
	'css': { build: cssLanguage, lint: 'css' },
	'text/x-scss': { build: cssLanguage, lint: null },
	'text/x-sass': { build: cssLanguage, lint: null },
	'text/less': { build: cssLanguage, lint: null },

	// html, xml and friends
	'text/html': { build: htmlLanguage, lint: 'html' },
	'html': { build: htmlLanguage, lint: 'html' },
	'text/x-vue': { build: htmlLanguage, lint: 'html' },
	'vue': { build: htmlLanguage, lint: 'html' },
	'text/xml': { build: xmlLanguage, lint: null },
	'application/xml': { build: xmlLanguage, lint: null },
	'application/xhtml+xml': { build: xmlLanguage, lint: null },
	'image/svg+xml': { build: xmlLanguage, lint: null },
	'xml': { build: xmlLanguage, lint: null },

	// python
	'text/x-python': { build: () => python(), lint: null },
	'application/x-python': { build: () => python(), lint: null },
	'python': { build: () => python(), lint: null },

	// go
	'text/x-go': { build: () => go(), lint: null },
	'application/x-go': { build: () => go(), lint: null },
	'go': { build: () => go(), lint: null },

	// rust
	'text/x-rustsrc': { build: () => rust(), lint: null },
	'text/x-rust': { build: () => rust(), lint: null },
	'rust': { build: () => rust(), lint: null },

	// ruby
	'text/x-ruby': { build: () => stream(ruby), lint: null },
	'ruby': { build: () => stream(ruby), lint: null },

	// lua
	'text/x-lua': { build: () => stream(lua), lint: null },
	'application/x-lua': { build: () => stream(lua), lint: null },
	'lua': { build: () => stream(lua), lint: null },

	// php
	'application/x-httpd-php': { build: () => php(), lint: null },
	'text/x-php': { build: () => php(), lint: null },
	'php': { build: () => php(), lint: null },

	// sql
	'text/x-sql': { build: () => sql(), lint: null },
	'application/sql': { build: () => sql(), lint: null },
	'sql': { build: () => sql(), lint: null },

	// cmake
	'text/x-cmake': { build: () => stream(cmake), lint: null },
	'cmake': { build: () => stream(cmake), lint: null },

	// markdown
	'text/x-markdown': { build: () => markdown(), lint: null },
	'text/markdown': { build: () => markdown(), lint: null },
	'markdown': { build: () => markdown(), lint: null },

	// http
	'message/http': { build: () => stream(http), lint: null },
	'http': { build: () => stream(http), lint: null },

	// c family
	'text/x-csrc': { build: () => cpp(), lint: null },
	'text/x-c': { build: () => cpp(), lint: null },
	'text/x-c++src': { build: () => cpp(), lint: null },
	'text/x-objectivec': { build: () => stream(objectiveC), lint: null },
	'text/x-csharp': { build: () => stream(csharp), lint: null },
	'text/x-java': { build: () => java(), lint: null },
	'text/x-java-source': { build: () => java(), lint: null },
	'java': { build: () => java(), lint: null },
	'text/x-scala': { build: () => stream(scala), lint: null },
	'text/x-kotlin': { build: () => stream(kotlin), lint: null },
	'text/x-dart': { build: () => stream(dart), lint: null },
	// bare-mode aliases CodeMirror 5 also answered to
	'clike': { build: () => stream(clikeC), lint: null },
	'c': { build: () => stream(clikeC), lint: null },
	'cpp': { build: () => stream(clikeCpp), lint: null },
}

function LOOKUP(mode) {
	if (!mode)
		return null
	const key = typeof mode === 'string' ? mode.toLowerCase() : mode.name?.toLowerCase()
	if (!key)
		return null
	return MODES[key] || MODES[key.split(';')[0].trim()] || null
}

/** Language support for a CodeMirror 5 `mode` string, or null for plain text. */
export function languageExtension(mode) {
	const entry = LOOKUP(mode)
	return entry ? entry.build() : null
}

/** Whether a mode had a CodeMirror 5 lint addon, so `lint: true` can attach one. */
export function hasLinter(mode) {
	return Boolean(LOOKUP(mode)?.lint)
}

const clamp = (view, pos) => Math.min(Math.max(pos, 0), view.state.doc.length)

// 1-based line and column, as JSHINT / CSSLint / HTMLHint report them.
function posFromLineCol(doc, line, col) {
	const lineNo = Math.min(Math.max(line || 1, 1), doc.lines)
	const text = doc.line(lineNo)
	return Math.min(text.from + Math.max((col || 1) - 1, 0), text.to)
}

// 0-based line and column, as js-yaml's `mark` reports them.
function posFromMark(doc, mark) {
	const lineNo = Math.min(Math.max((mark?.line ?? 0) + 1, 1), doc.lines)
	const text = doc.line(lineNo)
	return Math.min(text.from + Math.max(mark?.column ?? 0, 0), text.to)
}

function lintJavascript(view, JSHINT) {
	const source = view.state.doc.toString()
	try {
		if (JSHINT(source, {}, {}))
			return []
	} catch (error) {
		return [{ from: 0, to: 0, severity: 'error', message: String(error?.message || error) }]
	}
	return (JSHINT.errors || []).filter(Boolean).map((error) => {
		const from = posFromLineCol(view.state.doc, error.line, error.character)
		return {
			from,
			to: clamp(view, from + 1),
			severity: String(error.code || '').startsWith('W') ? 'warning' : 'error',
			message: error.reason || 'Syntax error',
		}
	})
}

function lintCss(view, CSSLint) {
	let result = null
	try {
		result = CSSLint.verify(view.state.doc.toString())
	} catch (error) {
		return [{ from: 0, to: 0, severity: 'error', message: String(error?.message || error) }]
	}
	return (result?.messages || []).map((message) => {
		const from = posFromLineCol(view.state.doc, message.line, message.col)
		return {
			from,
			to: clamp(view, from + 1),
			severity: message.type === 'warning' ? 'warning' : 'error',
			message: message.message || 'CSS error',
		}
	})
}

// The rule set CodeMirror 5's html-lint addon shipped with.
const HTML_RULES = {
	'tagname-lowercase': true,
	'attr-lowercase': true,
	'attr-value-double-quotes': true,
	'doctype-first': false,
	'tag-pair': true,
	'spec-char-escape': true,
	'id-unique': true,
	'src-not-empty': true,
	'attr-no-duplication': true,
	'title-require': true,
}

function lintHtml(view, HTMLHint) {
	let messages = []
	try {
		messages = HTMLHint.verify(view.state.doc.toString(), HTML_RULES)
	} catch (error) {
		return [{ from: 0, to: 0, severity: 'error', message: String(error?.message || error) }]
	}
	return messages.map((message) => {
		const from = posFromLineCol(view.state.doc, message.line, message.col)
		return {
			from,
			to: clamp(view, from + 1),
			severity: message.type === 'warning' ? 'warning' : 'error',
			message: message.message || 'HTML error',
		}
	})
}

function lintYaml(view, jsyaml) {
	const source = view.state.doc.toString()
	try {
		jsyaml.loadAll(source)
		return []
	} catch (error) {
		const from = posFromMark(view.state.doc, error.mark)
		return [{ from, to: clamp(view, from + 1), severity: 'error', message: error.reason || error.message || 'YAML error' }]
	}
}

function lintJson(view, jsonlint) {
	const source = view.state.doc.toString()
	try {
		jsonlint.parse(source)
		return []
	} catch (error) {
		const from = posFromLineCol(view.state.doc, error.loc?.first_line, error.loc?.first_column)
		return [{ from, to: clamp(view, from + 1), severity: 'error', message: error.message || 'JSON error' }]
	}
}

// Each linter is fetched with the first file that needs it: together they weigh
// more than the dashboard's own entry chunk.
const LIBRARIES = {
	javascript: () => import('jshint').then(mod => mod.JSHINT),
	css: () => import('csslint').then(mod => mod.CSSLint),
	html: () => import('htmlhint').then(mod => mod.HTMLHint || mod.default),
	yaml: () => import('js-yaml'),
	json: () => import('jsonlint-mod').then(mod => mod.default || mod),
}

const LINTERS = {
	javascript: lintJavascript,
	css: lintCss,
	html: lintHtml,
	yaml: lintYaml,
	json: lintJson,
}

/** The `linter()` extension a mode used to get from its CodeMirror 5 addon. */
export function linterExtension(mode) {
	const kind = LOOKUP(mode)?.lint
	return kind && LINTERS[kind] ? linter(async view => LINTERS[kind](view, await LIBRARIES[kind]()), { delay: 300 }) : null
}

/** Monokai, ported from CodeMirror 5's theme/monokai.css. */
export const monokaiTheme = [
	EditorView.theme(
		{
			'&': { color: '#f8f8f2', backgroundColor: '#272822' },
			// its dark ground in every look: a light thumb, on the box that scrolls (the desk look sets one on each element)
			'.cm-scroller': { scrollbarColor: 'rgba(255, 255, 255, 0.35) transparent' },
			'.cm-content': { caretColor: '#f8f8f0' },
			'&.cm-focused .cm-cursor': { borderLeftColor: '#f8f8f0' },
			'&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': { backgroundColor: '#49483e' },
			'.cm-gutters': { backgroundColor: '#272822', color: '#90908a', border: 'none' },
			'.cm-activeLineGutter': { backgroundColor: '#3e3d32', color: '#f8f8f2' },
			'.cm-activeLine': { backgroundColor: '#3e3d3255' },
			'.cm-selectionMatch': { backgroundColor: '#556b2f66' },
			'.cm-foldPlaceholder': { backgroundColor: 'transparent', border: 'none', color: '#75715e' },
			'.cm-panels': { backgroundColor: '#1e1f1c', color: '#f8f8f2' },
		},
		{ dark: true },
	),
	syntaxHighlighting(
		HighlightStyle.define([
			{ tag: t.comment, color: '#75715e' },
			{ tag: [t.keyword, t.modifier, t.controlKeyword, t.operatorKeyword, t.definitionKeyword], color: '#f92672' },
			{ tag: [t.operator, t.punctuation, t.separator], color: '#f92672' },
			{ tag: [t.string, t.special(t.string), t.regexp, t.character], color: '#e6db74' },
			{ tag: [t.number, t.bool, t.null, t.atom], color: '#ae81ff' },
			{ tag: [t.function(t.variableName), t.function(t.propertyName), t.labelName], color: '#a6e22e' },
			{ tag: [t.propertyName, t.attributeName, t.attributeValue], color: '#a6e22e' },
			{ tag: [t.typeName, t.className, t.tagName, t.namespace, t.standard(t.typeName)], color: '#66d9ef' },
			{ tag: [t.self, t.special(t.variableName)], color: '#fd971f' },
			{ tag: [t.angleBracket, t.squareBracket, t.paren, t.brace], color: '#f8f8f2' },
			{ tag: [t.meta, t.processingInstruction, t.annotation], color: '#75715e' },
			{ tag: t.invalid, color: '#f8f8f0', backgroundColor: '#f92672' },
			{ tag: t.link, color: '#66d9ef', textDecoration: 'underline' },
			{ tag: [t.heading, t.strong], color: '#a6e22e', fontWeight: 'bold' },
			{ tag: t.emphasis, fontStyle: 'italic' },
		]),
	),
]
