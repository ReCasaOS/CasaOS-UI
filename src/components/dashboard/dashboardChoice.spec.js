import { describe, expect, it } from 'vitest'
import { chooseDashboardStyle, chooseNewDashboard, showsNewDashboard } from './dashboardChoice'

describe('the dashboard an account sees', () => {
	it('is the new one by default, for a new account and for one that never chose', () => {
		expect(showsNewDashboard(undefined)).toBe(true)
		expect(showsNewDashboard({})).toBe(true)
		// every account was saved with this from its first sign-in, before the choice was written
		expect(showsNewDashboard({ dashboard_beta: false })).toBe(true)
	})

	it('stays the one an account chose', () => {
		expect(showsNewDashboard({ dashboard_beta: true })).toBe(true)
		expect(showsNewDashboard({ dashboard_style: 'beta', dashboard_beta: true })).toBe(true)
		expect(showsNewDashboard({ dashboard_style: 'classic', dashboard_beta: false })).toBe(false)
		expect(showsNewDashboard({ dashboard_style: 'desktop', dashboard_beta: true })).toBe(false)
	})

	it('writes the choice, and the switch older builds read', () => {
		expect(chooseNewDashboard({ lang: 'en_us' }, false)).toEqual({ lang: 'en_us', dashboard_beta: false, dashboard_style: 'classic' })
		expect(chooseNewDashboard({ dashboard_style: 'classic' }, true)).toEqual({ dashboard_beta: true, dashboard_style: 'beta' })
	})
	it('writes Desktop mode as no new dashboard', () => {
		expect(chooseDashboardStyle({ dashboard_beta: true }, 'desktop')).toEqual({ dashboard_beta: false, dashboard_style: 'desktop' })
	})
})
