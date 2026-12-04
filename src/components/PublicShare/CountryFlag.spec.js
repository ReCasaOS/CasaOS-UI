// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import CountryFlag from './CountryFlag.vue'

// Codes that are not two letters, or that no flag file carries, never draw.
describe('countryFlag', () => {
	it('draws the flag of a country it has a file for', async () => {
		const wrapper = mount(CountryFlag, { props: { cc: 'FR' } })
		await vi.waitFor(() => expect(wrapper.find('img').exists()).toBe(true))
		expect(wrapper.find('img').attributes('src')).toContain('svg')
	})

	it('draws nothing for an empty or malformed code', () => {
		for (const cc of ['', 'FRA', 'f1', '../x', 'ZZ']) {
			expect(mount(CountryFlag, { props: { cc } }).find('img').exists()).toBe(false)
		}
	})
})
