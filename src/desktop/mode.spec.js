import { describe, expect, it } from 'vitest'
import { dashboardStyle } from './mode'

describe('which dashboard an account sees', () => {
	it('is the one the account chose', () => {
		expect(dashboardStyle({ dashboard_style: 'desktop' }, {})).toBe('desktop')
		expect(dashboardStyle({ dashboard_style: 'classic' }, { VUE_APP_DEFAULT_DASHBOARD: 'desktop' })).toBe('classic')
	})

	it('is the build\'s default for an account that never chose', () => {
		expect(dashboardStyle({}, { VUE_APP_DEFAULT_DASHBOARD: 'desktop' })).toBe('desktop')
	})

	it('is Classic when neither says anything it knows', () => {
		expect(dashboardStyle({ dashboard_style: 'x' }, {})).toBe('classic')
		expect(dashboardStyle({}, { VUE_APP_DEFAULT_DASHBOARD: 'nope' })).toBe('classic')
		expect(dashboardStyle(undefined, {})).toBe('classic')
	})
})
