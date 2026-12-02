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
		expect(wrapper.html()).not.toContain('<svg')
	})

	it('titles each path with its line label', () => {
		const wrapper = mount(Sparkline, { props: { label: 'Net', lines: [{ points: pts([1, 2]), label: 'download', tone: 'primary' }] } })
		expect(wrapper.find('path title').text()).toBe('download')
	})

	it('defaults the tone to primary', () => {
		const wrapper = mount(Sparkline, { props: { label: 'Net', lines: [{ points: pts([1, 2]), label: 'x' }] } })
		expect(wrapper.find('path').classes()).toContain('tone-primary')
	})

	it('starts a new segment after a gap', () => {
		const wrapper = mount(Sparkline, { props: { label: 'Net', lines: [{ points: pts([1, 2, null, 3, 4]), label: 'x', tone: 'secondary' }] } })
		expect(wrapper.find('path').attributes('d').match(/M/g)).toHaveLength(2)
	})

	it('draws a lone point as a zero-length line so the cap shows a dot', () => {
		const wrapper = mount(Sparkline, { props: { label: 'Net', lines: [{ points: pts([40]), label: 'x', tone: 'primary' }] } })
		expect(wrapper.find('path').attributes('d')).toMatch(/^M(\S+ \S+)L\1$/)
	})
})
