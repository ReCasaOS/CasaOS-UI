// @vitest-environment happy-dom

import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import i18n from '@/plugins/i18n'
import DeskClock from './DeskClock.vue'

vi.mock('@/assets/lang', () => ({ default: { en_us: {
	'All {n} apps are running': 'All {n} apps are running',
	'{r} of {n} apps are running': '{r} of {n} apps are running',
} } }))

const at = new Date(2026, 11, 6, 20, 5)
const clock = props => mount(DeskClock, { props: { now: at, locale: 'en-GB', running: 12, total: 12, ...props }, global: { plugins: [i18n] } })

describe('the desk clock', () => {
	it('shows the time on 24 hours and the long date', () => {
		const wrapper = clock()
		expect(wrapper.find('.desk-time').text()).toBe('20:05')
		expect(wrapper.find('.desk-date').text()).toBe('Sunday 6 December')
	})

	it('says all apps are running when they are', () => {
		expect(clock().find('.desk-status').text()).toBe('All 12 apps are running')
	})

	it('says how many are running when some are not', () => {
		expect(clock({ running: 10 }).find('.desk-status').text()).toBe('10 of 12 apps are running')
	})

	it('says nothing about apps on a box that has none', () => {
		expect(clock({ running: 0, total: 0 }).find('.desk-status').exists()).toBe(false)
	})
})
