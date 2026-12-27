// @vitest-environment happy-dom

import { beforeEach, describe, expect, it } from 'vitest'
import { forgetDesktop } from './forget'

describe('signing out', () => {
	beforeEach(() => localStorage.clear())

	it('forgets what the desktop kept of the accounts, and keeps the device\'s look', () => {
		localStorage.setItem('recasaos.desktop.layout.anna', '{}')
		localStorage.setItem('recasaos.desktop.apps.anna', '{}')
		localStorage.setItem('recasaos.desktop.notices.anna', '[]')
		localStorage.setItem('recasaos.desktop.look', '{}')
		localStorage.setItem('recasaos.desktop.skin', 'aurora')
		localStorage.setItem('lang', 'en_us')
		forgetDesktop()
		expect(Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).sort()).toEqual(['lang', 'recasaos.desktop.look'])
		// the sign-in page is undressed at once
		expect(document.documentElement.dataset.desk).toBeUndefined()
	})

	it('lets the start app open again after the next sign-in', () => {
		sessionStorage.setItem('recasaos.desktop.started.anna', '1')
		forgetDesktop()
		expect(sessionStorage.getItem('recasaos.desktop.started.anna')).toBeNull()
	})
})
