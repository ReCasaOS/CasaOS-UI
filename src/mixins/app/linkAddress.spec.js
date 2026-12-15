import { describe, expect, it } from 'vitest'
import { normalizeLinkAddress } from './linkAddress'

describe('normalizeLinkAddress', () => {
	it('keeps an http or https address, trimmed', () => {
		expect(normalizeLinkAddress('  https://www.google.com ')).toBe('https://www.google.com')
		expect(normalizeLinkAddress('HTTP://nas.local:8080/x')).toBe('HTTP://nas.local:8080/x')
	})

	it('completes an address without a scheme', () => {
		expect(normalizeLinkAddress('192.168.1.1:5000')).toBe('http://192.168.1.1:5000')
		expect(normalizeLinkAddress('monhote:5000')).toBe('http://monhote:5000')
		expect(normalizeLinkAddress('localhost')).toBe('http://localhost')
	})

	it('gives a //host:port address the scheme of the page', () => {
		expect(normalizeLinkAddress('//192.168.1.1:5000', 'https:')).toBe('https://192.168.1.1:5000')
		expect(normalizeLinkAddress('//192.168.1.1:5000', 'http:')).toBe('http://192.168.1.1:5000')
		expect(normalizeLinkAddress('//box', 'file:')).toBe('http://box')
	})

	it('refuses what is not a web address', () => {
		for (const bad of ['', '   ', 'http://', 'https://', 'javascript:alert(1)', 'JavaScript://x/%0aalert(1)', 'data:text/html,<b>x</b>', 'file:///etc/passwd', 'ftp://host', 'mailto:a@b.c', 'http://bad host', 'http://:80', '//']) {
			expect(normalizeLinkAddress(bad), bad).toBeNull()
		}
	})

	it('refuses credentials in the address', () => {
		expect(normalizeLinkAddress('http://user:pw@host')).toBeNull()
		expect(normalizeLinkAddress('https://user@host')).toBeNull()
	})

	it('reads nothing as an address', () => {
		expect(normalizeLinkAddress(undefined)).toBeNull()
		expect(normalizeLinkAddress(null)).toBeNull()
	})
})
