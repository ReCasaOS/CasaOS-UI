import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { demoHead, headersFile, headersFor, inlineScriptHashes } from './host.js'

const sha = code => `'sha256-${createHash('sha256').update(code).digest('base64')}'`
const PAGE = '<script>\r\n  a()\r\n</script><script type="module" crossorigin src="/assets/i.js"></script><script nomodule>b()</script>'

describe('the demo\'s static host', () => {
	it('allows the inline scripts of the page by their hash, as the browser counts it, and no other', () => {
		expect(inlineScriptHashes(PAGE)).toEqual([sha('\n  a()\n'), sha('b()')])
		const csp = headersFor(headersFile(PAGE), '/')['content-security-policy']
		const scripts = csp.split('; ').find(d => d.startsWith('script-src'))
		expect(scripts).toBe(`script-src 'self' ${sha('\n  a()\n')} ${sha('b()')}`)
	})

	it('keeps only the files named by their content', () => {
		const file = headersFile(PAGE)
		const cache = path => headersFor(file, path)['cache-control']
		expect(cache('/assets/index.abc12345.js')).toBe('public, max-age=31536000, immutable')
		expect(cache('/')).toBe('no-cache')
		expect(cache('/sw.js')).toBe('no-cache')
		// left to the host, which asks again each time
		expect(cache('/js/custom.js')).toBeUndefined()
	})

	it('lets search engines in, where the box\'s own page keeps them out', () => {
		const box = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
		expect(box).toContain('noindex')
		const demo = demoHead(box)
		expect(demo).not.toContain('noindex')
		expect(demo).toContain('<link href="https://demo.recasaos.org/" rel="canonical">')
		expect(headersFile(demo)).not.toMatch(/robots/i)
		expect(() => demoHead(demo)).toThrow('noindex')
	})
})
