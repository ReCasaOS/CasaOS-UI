// @vitest-environment node
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * The frosted menus (CasaOS#273) are opt-in: `is-glass` on the b-dropdown, styled in
 * common/_dropdown.scss. jsdom applies no stylesheet, so the opt-in is what can be pinned: the menus over
 * the wallpaper and the Settings panel carry it, the Files menus that share .file-dropdown do not.
 */
const read = file => readFileSync(fileURLToPath(new URL(`../${file}`, import.meta.url)), 'utf8')

const tags = file => read(file).match(/<b-dropdown\s[^>]*>/g) ?? []

describe('frosted menus', () => {
	it.each([
		['components/TopBar.vue', 2],
		['components/Apps/AppCard.vue', 1],
		['components/Apps/AppSection.vue', 2],
		['components/wallpaper/ContextMenu.vue', 1],
	])('opts every menu of %s in', (file, count) => {
		const menus = tags(file)
		expect(menus).toHaveLength(count)
		for (const menu of menus)
			expect(menu).toMatch(/class="[^"]*\bis-glass\b/)
	})

	// the gates of the stylesheet: a phone, a browser without the blur, a modal window and a reader who
	// asked for less transparency all keep a solid menu
	it('gates the glass', () => {
		const css = read('assets/scss/common/_dropdown.scss')
		expect(css).toContain('@supports (backdrop-filter: blur(1px))')
		expect(css).toMatch(/@media \(min-width: 769px\) \{\s*html \.dropdown\.is-glass:not\(\.is-mobile-modal\)/)
		expect(css).toMatch(/@media \(min-width: 1024px\) \{\s*html \.dropdown\.is-glass\.is-mobile-modal/)
		expect(css).toContain('@media (prefers-reduced-transparency: reduce)')
		// the passkey list also has .account-item rows, outside a card: its words must not land on the glass
		expect(css).toContain('.account-panel:has(.settings-card .account-item)')
	})

	it('leaves the Files menus solid', () => {
		expect(read('components/filebrowser/components/ContextMenu.vue')).not.toContain('is-glass')
	})
})
