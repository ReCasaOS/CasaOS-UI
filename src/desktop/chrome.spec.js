import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// as checked out: a Windows copy has CRLF
const read = path => readFileSync(resolve(__dirname, path), 'utf8').replace(/\r\n/g, '\n')

describe('the dashboard\'s top bar beside the desktop', () => {
	const scss = read('desktop.scss')

	it('gives way on a screen with a taskbar, its menus and the system support badge still shown', () => {
		const block = scss.match(/body:has\(\.desktop-root:not\(\.is-phone\)\) \.top-bar \{[\s\S]*?\n\}/)[0]
		expect(block).toMatch(/^\tvisibility: hidden;\n\tpointer-events: none;/m)
		expect(block).toMatch(/\.dropdown-menu \{\s*visibility: visible;\s*pointer-events: auto;/)
		expect(block).toMatch(/\.os-support-badge \{[\s\S]*?visibility: visible;\s*pointer-events: auto;/)
	})

	it('stays above a phone\'s desktop, which has no taskbar nor Start', () => {
		const root = read('DesktopRoot.vue')
		expect(root).toContain('\'is-phone\': isPhone')
		expect(root).toMatch(/\.desktop-root\.is-phone \{\s*inset: calc\(2\.75rem \+ var\(--demo-banner-height, 0px\)\) 0 0;/)
		expect(scss).toContain('body:has(.desktop-root.is-phone) .top-bar {')
	})
})

describe('daylight in high contrast', () => {
	it('writes problems in the light red the dark panels need', () => {
		expect(read('desktop.scss')).toMatch(/&\[data-theme='daylight'\]\.is-high-contrast \{\s*--dk-bad-text: #f3b4af;/)
	})

	it('gives the search and selects a dark well for their white words', () => {
		expect(read('desktop.scss')).toMatch(/&\[data-theme='daylight'\]\.is-high-contrast \{[^}]*--dk-well: 3 9 20;/)
	})
})

describe('daylight in high contrast over the account\'s own wallpaper', () => {
	it('keeps the light clock and date the wallpaper needs', () => {
		const root = read('DesktopRoot.vue')
		expect(root).toContain('.desktop-root.is-high-contrast[data-theme=\'daylight\']:not(.is-own-wall) {')
		expect(root).not.toMatch(/\.desktop-root\.is-high-contrast\[data-theme='daylight'\] (\{|:deep)/)
	})
})

describe('fewer effects', () => {
	it('takes the blur off the scene\'s lights too', () => {
		expect(read('DesktopRoot.vue')).toMatch(/\.desktop-root\.is-light :deep\(\.dk-scene \[filter\]\) \{\s*filter: none !important;/)
	})
})

describe('the owner\'s widgets beside the clock', () => {
	it('start no higher than the This box panel, below the clock\'s digits', () => {
		const top = file => Number(read(file).match(/\{\s*position: absolute;[\s\S]*?top: (\d+)px;/)[1])
		expect(top('ui/DesktopWidgets.vue')).toBeGreaterThanOrEqual(top('ui/ThisBoxPanel.vue'))
	})
})
