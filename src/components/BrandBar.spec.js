// @vitest-environment happy-dom

import { mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { describe, expect, it, vi } from 'vitest'
import BrandBar from '@/components/BrandBar.vue'
import i18n from '@/plugins/i18n'

vi.mock('@/assets/lang', () => ({ default: { en_us: {} } }))

describe('the brand bar', () => {
	it('says who made it and whose work it stands on, in small type, each part kept whole', () => {
		const wrapper = mount(BrandBar, { global: { plugins: [Buefy, i18n] } })
		expect(wrapper.classes()).toContain('is-compact')
		expect(wrapper.findAll('.brand-line')).toHaveLength(1)
		const parts = wrapper.findAll('.brand-line > .brand-part').map(part => part.text())
		expect(parts).toEqual(['Made with ❤️ by ReCasaOS and YOU!', 'Built on CasaOS by IceWhale', 'Support ReCasaOS on Ko-fi'])
		expect(wrapper.find('img').attributes('height')).toBe('16')
		wrapper.unmount()
	})

	it('links to the Ko-fi page in a new tab, without handing it this page', () => {
		const wrapper = mount(BrandBar, { global: { plugins: [Buefy, i18n] } })
		const link = wrapper.find('a.brand-part')
		expect(link.attributes('href')).toBe('https://ko-fi.com/recasaos')
		expect(link.attributes('rel')).toContain('noopener')
		expect(link.attributes('target')).toBe('_blank')
		wrapper.unmount()
	})
})
