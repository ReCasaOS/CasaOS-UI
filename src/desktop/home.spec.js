// @vitest-environment happy-dom

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { chooseDashboardStyle } from '@/components/dashboard/dashboardChoice'
import { desktopHome } from './home'

const isDesktop = (username, barData) => desktopHome.computed.isDesktop.call({ $store: { state: { user: { username } } }, barData })

describe('switching the dashboard', () => {
	beforeEach(() => {
		localStorage.setItem('user', JSON.stringify({ username: 'anna' }))
	})
	const $store = { state: { user: { username: 'anna' } } }

	it('writes nothing for an account the browser is no longer signed in as', async () => {
		const page = { $store, barData: { dashboard_style: 'desktop' }, $api: { users: { setCustomStorage: vi.fn() } } }
		// another tab signed in as bob
		localStorage.setItem('user', JSON.stringify({ username: 'bob' }))
		await desktopHome.methods.setDashboardStyle.call(page, 'beta')
		expect(page.$api.users.setCustomStorage).not.toHaveBeenCalled()
		expect(page.barData.dashboard_style).toBe('beta')
	})

	it('keeps a style chosen while the box was saving an earlier one', async () => {
		let answer
		const page = { $store, barData: { dashboard_style: 'desktop' }, $api: { users: { setCustomStorage: vi.fn(() => new Promise((resolve) => {
			answer = resolve
		})) } } }
		const saving = desktopHome.methods.setDashboardStyle.call(page, 'beta')
		// Settings, meanwhile, chooses Desktop mode again on the same settings
		chooseDashboardStyle(page.barData, 'desktop')
		answer({ data: { success: 200, data: { dashboard_style: 'beta' } } })
		await saving
		expect(page.barData.dashboard_style).toBe('desktop')
	})
})

describe('leaving Desktop mode', () => {
	it('gives the windows the device\'s theme again', () => {
		localStorage.setItem('recasaos.desktop.skin', 'aurora')
		const $store = { commit: vi.fn() }
		desktopHome.watch.leftDesktop.call({ $store }, false)
		expect(localStorage.getItem('recasaos.desktop.skin')).toBe('aurora')
		desktopHome.watch.leftDesktop.call({ $store }, true)
		expect(localStorage.getItem('recasaos.desktop.skin')).toBeNull()
	})
})

describe('which dashboard the home page shows', () => {
	it('shows the desktop to a signed-in account that chose it', () => {
		expect(isDesktop('alice', { dashboard_style: 'desktop' })).toBe(true)
		expect(isDesktop('alice', { dashboard_style: 'classic' })).toBe(false)
	})

	it('shows no desktop while nobody is signed in (the page during a sign-out)', () => {
		expect(isDesktop('', { dashboard_style: 'desktop' })).toBe(false)
		expect(isDesktop(undefined, { dashboard_style: 'desktop' })).toBe(false)
	})
})
