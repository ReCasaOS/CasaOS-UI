import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { headersFile, headersFor, inlineScriptHashes } from './host.js'

const sha = code => `'sha256-${createHash('sha256').update(code).digest('base64')}'`
const PAGE = '<script>\r\n  a()\r\n</script><script type="module" crossorigin src="/assets/i.js"></script><script nomodule>b()</script>'

describe('the demo\'s static host', () => {
	it('allows the inline scripts of the page by their hash, as the browser counts it, and no other', () => {
		expect(inlineScriptHashes(PAGE)).toEqual([sha('\n  a()\n'), sha('b()')])
		const csp = headersFor(headersFile(PAGE), '/')['content-security-policy']
		const scripts = csp.split('; ').find(d => d.startsWith('script-src'))
		expect(scripts).toBe(`script-src 'self' ${sha('\n  a()\n')} ${sha('b()')}`)
	})

	it('keeps only the files named by their content, and hides every path from search engines', () => {
		const file = headersFile(PAGE)
		const cache = path => headersFor(file, path)['cache-control']
		expect(cache('/assets/index.abc12345.js')).toBe('public, max-age=31536000, immutable')
		expect(cache('/')).toBe('no-cache')
		expect(cache('/sw.js')).toBe('no-cache')
		// left to the host, which asks again each time
		expect(cache('/js/custom.js')).toBeUndefined()
		for (const path of ['/', '/sw.js', '/assets/a.js', '/elsewhere']) {
			expect(headersFor(file, path)['x-robots-tag']).toBe('noindex')
		}
	})
})
