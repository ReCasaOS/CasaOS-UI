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

describe('the drive choices at sign-out', () => {
	it('are gone with the account, and not read for the next one until its own read succeeds', async () => {
		vi.resetModules()
		const store = (await import('@/store')).default
		store.commit('SET_HIDDEN_DRIVES', ['A|b'])
		store.commit('SET_DRIVE_NAMES', { SN1: 'Photos' })
		store.commit('SET_DRIVE_CHOICES_READ', true)
		store.commit('CLEAR_USER')
		expect(store.state).toMatchObject({ hiddenDrives: [], driveNames: {}, drivesRead: false })
		// the next account's read fails: a save keeps to this visit and writes nothing into its storage
		const { saveDriveName } = await import('@/components/dashboard/shownDevices')
		const api = { users: { getCustomStorage: async () => Promise.reject(new Error('down')), setCustomStorage: vi.fn(async () => ({})) } }
		await saveDriveName(api, store, 'SN2', 'Mine')
		expect(api.users.setCustomStorage).not.toHaveBeenCalled()
		expect(store.state.driveNames).toEqual({ SN2: 'Mine' })
	})
})
