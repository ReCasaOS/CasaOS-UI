// @vitest-environment happy-dom

import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import i18n from '@/plugins/i18n'
import HealthDot from './HealthDot.vue'

vi.mock('@/assets/lang', () => ({ default: { en_us: { '{app} is stopped': '{app} is stopped' } } }))

const dot = health => mount(HealthDot, { props: { health }, global: { plugins: [i18n] } })

describe('the health dot', () => {
	it('says all is good with a green circle', () => {
		const wrapper = dot({ level: 'ok', words: 'All good', params: {} })
		expect(wrapper.find('.dk-health').classes()).toContain('is-ok')
		expect(wrapper.find('.dk-health-shape').text()).toBe('●')
		expect(wrapper.text()).toContain('All good')
	})

	it('shows a warning as an amber triangle, with its words filled in', () => {
		const wrapper = dot({ level: 'warn', words: '{app} is stopped', params: { app: 'Jellyfin' } })
		expect(wrapper.find('.dk-health').classes()).toContain('is-warn')
		expect(wrapper.find('.dk-health-shape').text()).toBe('▲')
		expect(wrapper.text()).toContain('Jellyfin is stopped')
	})

	it('shows trouble as a red square', () => {
		expect(dot({ level: 'bad', words: 'A disk needs replacing', params: {} }).find('.dk-health-shape').text()).toBe('■')
	})

	it('can show the shape alone, with the words for screen readers', () => {
		const wrapper = mount(HealthDot, { props: { health: { level: 'ok', words: 'All good', params: {} }, compact: true }, global: { plugins: [i18n] } })
		expect(wrapper.find('.dk-health').attributes('title')).toBe('All good')
		expect(wrapper.find('.dk-health-words').classes()).toContain('is-sr-only')
	})
})
