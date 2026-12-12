// @vitest-environment happy-dom

import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import i18n from '@/plugins/i18n'
import MiniCalendar, { monthGrid } from './MiniCalendar.vue'

vi.mock('@/assets/lang', () => ({ default: { en_us: {} } }))

describe('the month calendar', () => {
	it('lays a month out in weeks starting on Monday', () => {
		const weeks = monthGrid(2026, 11)
		expect(weeks[0].slice(0, 2)).toEqual([null, 1]) // 1 December 2026 is a Tuesday
		expect(weeks.flat().filter(Boolean)).toHaveLength(31)
	})

	it('marks today and moves between months', async () => {
		const wrapper = mount(MiniCalendar, { props: { today: new Date(2026, 11, 8), locale: 'en-GB' }, global: { plugins: [i18n] } })
		expect(wrapper.find('.is-today').text()).toBe('8')
		expect(wrapper.find('.dk-cal-title').text()).toBe('December 2026')
		await wrapper.find('button[aria-label="Next month"]').trigger('click')
		expect(wrapper.find('.dk-cal-title').text()).toBe('January 2027')
		expect(wrapper.find('.is-today').exists()).toBe(false)
	})
})
