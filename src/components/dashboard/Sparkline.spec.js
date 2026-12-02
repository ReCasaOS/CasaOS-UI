// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import Sparkline from './Sparkline.vue'

const pts = vs => vs.map((v, t) => ({ t, v }))

describe('sparkline', () => {
	it('draws one path per line, labelled', () => {
		const wrapper = mount(Sparkline, {
			props: { label: 'CPU', max: 100, lines: [{ points: pts([1, 50, 20]), label: 'in', tone: 'primary' }, { points: pts([5, 6]), label: 'out', tone: 'danger' }] },
		})
		const svg = wrapper.find('svg')
		expect(svg.attributes('role')).toBe('img')
		expect(svg.attributes('aria-label')).toBe('CPU')
		expect(wrapper.findAll('path')).toHaveLength(2)
		expect(wrapper.find('title').text()).toBe('CPU')
	})

	it('renders nothing when every line is empty', () => {
		const wrapper = mount(Sparkline, { props: { label: 'CPU', max: 100, lines: [{ points: [], label: 'a', tone: 'primary' }, { points: pts([null]), label: 'b', tone: 'danger' }] } })
		expect(wrapper.find('svg').exists()).toBe(false)
	})
})
