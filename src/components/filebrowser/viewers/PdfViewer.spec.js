// @vitest-environment happy-dom

import { existsSync } from 'node:fs'
import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import PdfViewer from './PdfViewer.vue'
import sfc from './PdfViewer.vue?raw'

// require.context has no Vite equivalent; an empty table makes $t return its key.
vi.mock('@/assets/lang', () => ({ default: { en_us: {} } }))

// Layout is not computed in jsdom, so this pins the rule itself: Files puts the viewer in a centring
// flex box (.doc-container), and without a width the PDF view is 0 px wide and the preview is blank
// with no error (CasaOS#408).
describe('pdfViewer', () => {
	it('gives the PDF view the full width of its flex container', () => {
		const rule = sfc.match(/:deep\(\.vue-office-pdf\)\s*\{([^}]*)\}/)
		expect(rule?.[1]).toMatch(/(^|[;\s])width:\s*100%/)
	})

	it('stops the spinner and says so when the PDF cannot be loaded', async () => {
		const viewer = { name: 'VueOfficePdf', props: ['staticFileUrl'], emits: ['error', 'rendered'], template: '<div class="stub-pdf" />' }
		const wrapper = mount(PdfViewer, {
			props: { item: { name: 'a.pdf', path: '/DATA/a.pdf', is_dir: false } },
			global: {
				mocks: { $store: { state: { access_token: 't' } }, $t: key => key, $protocol: 'http:', $baseURL: 'box' },
				stubs: { 'b-loading': true, 'b-button': true, 'b-icon': true, 'VueOfficePdf': viewer },
			},
		})
		expect(wrapper.find('[data-pdf-error]').exists()).toBe(false)
		// the library fetches <staticFileUrl>cmaps/<name>.bcmap, which public/pdfjs/cmaps serves: no unpkg.com
		expect(wrapper.findComponent(viewer).props('staticFileUrl')).toBe('/pdfjs/')
		expect(existsSync('public/pdfjs/cmaps/UniJIS-UCS2-H.bcmap')).toBe(true)

		wrapper.findComponent(viewer).vm.$emit('error', new Error('Invalid PDF structure'))
		await wrapper.vm.$nextTick()

		expect(wrapper.find('[data-pdf-error]').text()).toBe('The preview could not be loaded.')
		expect(wrapper.find('.stub-pdf').exists()).toBe(false)
		expect(wrapper.vm.isLoading).toBe(false)
	})
})
