// @vitest-environment happy-dom

import { describe, expect, it, vi } from 'vitest'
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

	it('are forgotten after a month even in a page left open', () => {
		vi.useFakeTimers()
		rememberRefusal('http://box:9000/')
		vi.advanceTimersByTime(29 * 86400000)
		expect(refusesFrame('http://box:9000/')).toBe(true)
		vi.advanceTimersByTime(2 * 86400000)
		expect(refusesFrame('http://box:9000/')).toBe(false)
		vi.useRealTimers()
	})
})
