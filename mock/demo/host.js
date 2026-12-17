// What the static host of the public demo (CasaOS#362) must send with each file: the `_headers` of Cloudflare
// Pages, written into the demo build by vite-plugin.js and applied by walk.mjs's own server, so the walk
// meets the same Content-Security-Policy as a visitor.
import { createHash } from 'node:crypto'

/** The CSP sources of the inline scripts of a page: each by its hash, so no other inline script runs. */
export function inlineScriptHashes(html) {
	return [...html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)]
		// the browser hashes what its parser made of the file: CRLF is LF there
		.map(([, code]) => `'sha256-${createHash('sha256').update(code.replace(/\r\n/g, '\n')).digest('base64')}'`)
}

/** The page as search engines get it: a box asks them to stay away, the demo wants to be found, at one address. */
export function demoHead(html) {
	const hidden = '<meta content="noindex" name="robots">'
	if (!html.includes(hidden)) {
		throw new Error('index.html: the noindex the demo takes out is not there')
	}
	return html.replace(hidden, `<link href="https://demo.recasaos.org/" rel="canonical">
	<meta content="Try ReCasaOS in your browser: the dashboard of the home server, with sample data and nothing to install." name="description">`)
}

export function headersFile(html) {
	const csp = [
		'default-src \'none\'',
		`script-src 'self' ${inlineScriptHashes(html).join(' ')}`,
		// the app sets styles on its elements, and its editor and charts add <style> blocks
		'style-src \'self\' \'unsafe-inline\'',
		// blob: the picture chosen for an account, and the cover of a song the player opens
		'img-src \'self\' data: blob:',
		'media-src \'self\'',
		'font-src \'self\'',
		'connect-src \'self\'',
		'worker-src \'self\'',
		'manifest-src \'self\'',
		// Desktop mode opens the dashboard's own pages (Statistics, Logs...) in frames
		'frame-src \'self\'',
		'base-uri \'none\'',
		'form-action \'none\'',
		'frame-ancestors \'self\'',
	].join('; ')
	// Two rules that match one path join their values: no
	// Cache-Control on /*. /assets holds only files named by their content (vite.config.js).
	return `/*
  Content-Security-Policy: ${csp}
/
  Cache-Control: no-cache
/sw.js
  Cache-Control: no-cache
/assets/*
  Cache-Control: public, max-age=31536000, immutable
`
}

/** The headers a `_headers` file gives a path, as Cloudflare Pages reads it: exact paths and one `*`. */
export function headersFor(file, path) {
	const headers = {}
	let matches = false
	for (const line of file.split('\n').map(l => l.trim()).filter(Boolean)) {
		if (line.startsWith('/')) {
			const [start, end] = line.split('*')
			matches = end === undefined ? path === line : path.startsWith(start) && path.endsWith(end)
		} else if (matches) {
			const at = line.indexOf(':')
			const name = line.slice(0, at).toLowerCase()
			const value = line.slice(at + 1).trim()
			headers[name] = headers[name] ? `${headers[name]}, ${value}` : value
		}
	}
	return headers
}
