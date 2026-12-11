// @vitest-environment happy-dom

import { describe, expect, it } from 'vitest'
import { forgetDesktop } from '../forget'
import { refusesFrame, rememberRefusal } from './refusals'

describe('the apps found to refuse a frame', () => {
	it('are the account\'s, and forgotten when it signs out', () => {
		rememberRefusal('http://box:8096/')
		expect(refusesFrame('http://box:8096/')).toBe(true)
		forgetDesktop()
		expect(refusesFrame('http://box:8096/')).toBe(false)
		expect(localStorage.getItem('recasaos.desktop.noFrame')).toBe(null)
	})
})
