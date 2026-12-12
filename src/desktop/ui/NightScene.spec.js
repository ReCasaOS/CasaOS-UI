// @vitest-environment happy-dom

import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import NightScene from './NightScene.vue'

async function scene(theme) {
	const wrapper = mount(NightScene, { props: theme ? { theme } : {} })
	await vi.dynamicImportSettled()
	await flushPromises()
	return wrapper
}

describe('the drawn wallpaper', () => {
	it('is one picture that assistive technology skips', async () => {
		const wrapper = await scene()
		expect(wrapper.findAll('svg')).toHaveLength(1)
		expect(wrapper.find('svg').attributes('aria-hidden')).toBe('true')
	})

	it('draws each look its own sky, and the first for a look it does not know', async () => {
		const sky = async theme => (await scene(theme)).find('linearGradient').attributes('id')
		expect(await sky('aurora')).toBe('c-sky')
		expect(await sky('dusk')).toBe('a-sky')
		expect(await sky('daylight')).toBe('b-sky')
		expect(await sky('nope')).toBe('c-sky')
	})

	it('lights the windows of the house in every look', async () => {
		for (const theme of ['aurora', 'dusk', 'daylight'])
			expect((await scene(theme)).findAll('g[transform] rect').length).toBeGreaterThanOrEqual(2)
	})
})
