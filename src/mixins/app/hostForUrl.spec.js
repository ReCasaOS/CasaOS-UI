import { describe, expect, it } from 'vitest'
import { hostForUrl } from './hostForUrl'

describe('hostForUrl', () => {
	it('leaves an IPv4 address, a name and an empty host as they are', () => {
		expect(hostForUrl('10.0.0.2')).toBe('10.0.0.2')
		expect(hostForUrl('nas.local')).toBe('nas.local')
		expect(hostForUrl('')).toBe('')
		expect(hostForUrl(undefined)).toBe(undefined)
	})

	it('brackets a bare IPv6 address', () => {
		expect(hostForUrl('fd00::5')).toBe('[fd00::5]')
		expect(hostForUrl('::1')).toBe('[::1]')
	})

	it('reads a number as text', () => {
		expect(hostForUrl(1234)).toBe('1234')
	})

	it('leaves a bracketed IPv6 address as it is', () => {
		expect(hostForUrl('[fd00::5]')).toBe('[fd00::5]')
	})
})
