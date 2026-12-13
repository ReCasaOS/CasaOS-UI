import { describe, expect, it } from 'vitest'
import { dashboardStyle } from './mode'

describe('which dashboard an account sees', () => {
	it('is the one the account chose', () => {
		expect(dashboardStyle({ dashboard_style: 'desktop' }, {})).toBe('desktop')
		expect(dashboardStyle({ dashboard_style: 'classic' }, { VUE_APP_DEFAULT_DASHBOARD: 'desktop' })).toBe('classic')
		expect(dashboardStyle({ dashboard_style: 'beta', dashboard_beta: true }, { VUE_APP_DEFAULT_DASHBOARD: 'classic' })).toBe('beta')
	})

	it('is the build\'s default for an account that never chose', () => {
		expect(dashboardStyle({}, { VUE_APP_DEFAULT_DASHBOARD: 'desktop' })).toBe('desktop')
		expect(dashboardStyle({ dashboard_beta: false }, { VUE_APP_DEFAULT_DASHBOARD: 'classic' })).toBe('classic')
	})

	it('is the new dashboard when neither says anything it knows', () => {
		expect(dashboardStyle({ dashboard_style: 'x' }, {})).toBe('beta')
		expect(dashboardStyle({ dashboard_beta: false }, { VUE_APP_DEFAULT_DASHBOARD: 'nope' })).toBe('beta')
		expect(dashboardStyle(undefined, {})).toBe('beta')
	})
})
