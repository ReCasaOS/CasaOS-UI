import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Layout is not computed in jsdom, so this pins the rule itself: Files puts the viewer in a centring
// flex box (.doc-container), and without a width the PDF view is 0 px wide and the preview is blank
// with no error (CasaOS#408).
describe('pdfViewer', () => {
	it('gives the PDF view the full width of its flex container', () => {
		const sfc = readFileSync(new URL('./PdfViewer.vue', import.meta.url), 'utf8')
		const rule = sfc.match(/:deep\(\.vue-office-pdf\)\s*\{([^}]*)\}/)
		expect(rule?.[1]).toMatch(/(^|[;\s])width:\s*100%/)
	})
})
