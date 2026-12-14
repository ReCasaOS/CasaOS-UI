// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'

vi.setConfig({ testTimeout: 30000 })

describe('the dashboard style at sign-out', () => {
	it('goes back to Classic, so the next account in the tab does not start in the last one\'s', async () => {
		vi.resetModules()
		const store = (await import('@/store')).default
		store.commit('SET_DASHBOARD_STYLE', 'desktop')
		store.commit('CLEAR_USER')
		expect(store.state.dashboardStyle).toBe('classic')
	})
})
