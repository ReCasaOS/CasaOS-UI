// Global test setup for Vitest
// Provides linter globals that CodeMirror expects on window

import { JSHINT } from 'jshint'
import { CSSLint } from 'csslint'
import HTMLHint from 'htmlhint'
import * as jsyaml from 'js-yaml'
import jsonlint from 'jsonlint-mod'

// Make linters available globally for CodeMirror 6 linter extensions
globalThis.JSHINT = JSHINT
globalThis.CSSLint = CSSLint
globalThis.HTMLHint = HTMLHint
globalThis.jsyaml = jsyaml
globalThis.jsonlint = jsonlint

// Mock matchMedia for components that use it
if (typeof window !== 'undefined' && !window.matchMedia) {
	window.matchMedia = vi.fn().mockImplementation(query => ({
		matches: false,
		media: query,
		onchange: null,
		addListener: vi.fn(),
		removeListener: vi.fn(),
		addEventListener: vi.fn(),
		removeEventListener: vi.fn(),
		dispatchEvent: vi.fn(),
	}))
}