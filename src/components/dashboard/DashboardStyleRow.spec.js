// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { describe, expect, it } from 'vitest'
import DashboardStyleRow from './DashboardStyleRow.vue'

function mountWith(barData, readsAModule = true) {
	return mount(DashboardStyleRow, {
		props: { barData, readsAModule },
		global: { plugins: [Buefy], mocks: { $t: key => key } },
	})
}

describe('the dashboard style row', () => {
	it('offers the three dashboards, the new one chosen for an account that never chose', () => {
		const wrapper = mountWith({ dashboard_beta: false })
		expect(wrapper.findAll('option').map(option => option.text())).toEqual(['New dashboard', 'Classic dashboard', 'Desktop mode'])
		expect(wrapper.find('select').element.value).toBe('beta')
	})

	it('shows the account\'s own choice', () => {
		expect(mountWith({ dashboard_style: 'desktop' }).find('select').element.value).toBe('desktop')
		expect(mountWith({ dashboard_style: 'classic' }).find('select').element.value).toBe('classic')
	})

	it('writes the choice into the settings and asks for a save', async () => {
		const barData = { lang: 'en_us' }
		const wrapper = mountWith(barData)
		await wrapper.find('select').setValue('desktop')
		expect(barData).toEqual({ lang: 'en_us', dashboard_style: 'desktop', dashboard_beta: false })
		expect(wrapper.emitted('save')).toHaveLength(1)
	})

	it('has no new dashboard for an account that reads no module, which sees Classic', () => {
		const wrapper = mountWith({}, false)
		expect(wrapper.findAll('option').map(option => option.text())).toEqual(['Classic dashboard', 'Desktop mode'])
		expect(wrapper.find('select').element.value).toBe('classic')
	})
})
