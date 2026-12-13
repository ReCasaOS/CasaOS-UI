import { describe, expect, it } from 'vitest'
import { desktopHome } from './home'

const isDesktop = (username, barData) => desktopHome.computed.isDesktop.call({ $store: { state: { user: { username } } }, barData })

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
