// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import DashboardBeta from './DashboardBeta.vue'

// the app section pulls in lottie-web, which paints into a canvas the moment it is imported
vi.mock('lottie-web-vue', () => ({ default: { name: 'lottie-animation', template: '<div/>' } }))

const showAttention = vi.fn()
const openLayout = vi.fn()
const HealthStrip = {
	template: '<div><slot /></div>',
	emits: ['attention'],
	methods: { showAttention, openLayout },
}

function dashboard(isAdmin = false, { canWrite = true, ...props } = {}) {
	return mount(DashboardBeta, {
		props,
		global: {
			stubs: { 'HealthStrip': HealthStrip, 'SearchBar': true, 'CoreService': true, 'AppSection': true, 'FleetHomeSections': true, 'WeatherWidget': true, 'b-tag': true, 'b-button': true, 'b-icon': true },
			mocks: {
				$t: (key, params) => (params ? key.replace(/\{(\w+)\}/g, (_, name) => params[name]) : key),
				$store: { state: { searchEngineSwitch: false }, getters: { canWrite, canReadModule: () => true, isAdmin } },
			},
		},
	})
}

describe('beta dashboard weather', () => {
	// CasaOS#188: the owner's, and on the new dashboard only
	it('is there for the owner and not for another account', () => {
		expect(dashboard(true).findComponent({ name: 'WeatherWidget' }).exists()).toBe(true)
		expect(dashboard(false).findComponent({ name: 'WeatherWidget' }).exists()).toBe(false)
	})
})

describe('the fleet on the beta dashboard (CasaOS#425)', () => {
	const shown = (...options) => dashboard(...options).findComponent({ name: 'FleetHomeSections' }).exists()

	it('is off by default, and the owner\'s once turned on', () => {
		expect(shown(true)).toBe(false)
		expect(shown(true, { fleetApps: true })).toBe(true)
		expect(shown(false, { fleetApps: true, canWrite: false })).toBe(false)
	})
})

describe('beta dashboard bell', () => {
	it('shows the number of things that need a person, and none when nothing does', async () => {
		const wrapper = dashboard()
		expect(wrapper.find('.beta-bell-count').exists()).toBe(false)
		expect(wrapper.find('.beta-bell').attributes('aria-label')).toBe('Needs attention')

		await wrapper.findComponent(HealthStrip).vm.$emit('attention', 3)

		expect(wrapper.find('.beta-bell-count').text()).toBe('3')
		expect(wrapper.find('.beta-bell').attributes('aria-label')).toBe('Needs attention (3)')
	})

	it('brings the attention list into view when it is clicked', async () => {
		const wrapper = dashboard()

		await wrapper.find('.beta-bell').trigger('click')

		expect(showAttention).toHaveBeenCalledTimes(1)
	})
})

describe('beta dashboard stacking (#107)', () => {
	it('stays below the top bar (z-index 20), so the cards\' badges never cover its open menus', () => {
		const source = readFileSync('src/components/DashboardBeta.vue', 'utf8')
		const rule = source.match(/\n\.dashboard-beta \{([^}]*)/)[1]
		expect(rule).toMatch(/position: relative;/)
		expect(Number(rule.match(/z-index: (\d+);/)[1])).toBeLessThan(20)
	})
})

describe('beta dashboard layout button', () => {
	it('opens the window of the layout, for any account: each account has its own', async () => {
		for (const isAdmin of [true, false]) {
			openLayout.mockClear()
			const wrapper = dashboard(isAdmin)
			const button = wrapper.find('[data-customize]')
			expect(button.attributes('aria-label')).toBe('Customize the dashboard')
			await button.trigger('click')
			expect(openLayout).toHaveBeenCalledTimes(1)
		}
	})
})
