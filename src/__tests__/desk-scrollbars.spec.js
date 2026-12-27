// @vitest-environment node
import { fileURLToPath } from 'node:url'
import { compile } from 'sass'
import { describe, expect, it } from 'vitest'

// Desktop mode's scrollbars (CasaOS#342): the look's own thin bars everywhere, not the browser's grey ones
const css = compile(fileURLToPath(new URL('../assets/scss/common/_desk.scss', import.meta.url))).css

const block = selector => css.slice(css.indexOf(`${selector} {`)).split('}')[0]

describe('the desk look\'s scrollbars', () => {
	it('dresses every scrollbar, with a rule weighing nothing so a part\'s own rule still wins', () => {
		const rule = block(':where(html[data-desk]),\n:where(html[data-desk]) *')
		expect(rule).toContain('scrollbar-color: var(--casa-scrollbar-thumb) transparent')
		expect(rule).toContain('scrollbar-width: thin')
	})

	it.each([
		['html[data-desk=aurora]', 'rgba(238, 241, 244, 0.35)'],
		['html[data-desk=dusk]', 'rgba(238, 241, 244, 0.35)'],
		['html[data-desk=daylight]', 'rgba(22, 32, 58, 0.35)'],
		['html[data-desk=aurora][data-desk-contrast]', 'rgba(255, 255, 255, 0.6)'],
		['html[data-desk=daylight][data-desk-contrast]', 'rgba(255, 255, 255, 0.6)'],
	])('gives %s a thumb in its own ink', (look, thumb) => {
		expect(block(look)).toContain(`--casa-scrollbar-thumb: ${thumb};`)
	})
})
