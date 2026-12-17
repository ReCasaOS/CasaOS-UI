// `vite --mode demo` and `vite build --mode demo` (CasaOS#362). The dev server serves the worker as a
// module from /mock/demo/sw.js, allowed to control the whole site; the build emits it as one classic file,
// /sw.js at the site's root, without the stub's image upload (the only part that needs Node's Buffer and crypto).
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { demoHead, headersFile } from './host.js'

const here = path => fileURLToPath(new URL(path, import.meta.url))

export function demoWorker() {
	let resolved
	return {
		name: 'recasaos-demo-worker',
		configResolved(config) {
			resolved = config
		},
		transformIndexHtml: demoHead,
		configureServer(server) {
			server.middlewares.use((req, res, next) => {
				if (req.url.startsWith('/mock/demo/sw.js')) {
					res.setHeader('Service-Worker-Allowed', '/')
				}
				next()
			})
		},
		async closeBundle() {
			if (resolved.command !== 'build') {
				return
			}
			const out = resolve(resolved.root, resolved.build.outDir)
			const index = join(out, 'index.html')
			writeFileSync(join(out, '_headers'), headersFile(readFileSync(index, 'utf8')))
			// the router lives in the hash, so every address of the demo is /. Any other path gets the same page with a
			// 404: without this file the host answers a missing script with the page and a 200, kept for a year
			copyFileSync(index, join(out, '404.html'))
			await build({
				configFile: false,
				root: resolved.root,
				logLevel: 'warn',
				define: { __DEMO_BUILD__: JSON.stringify(`${Date.now()}`) },
				resolve: { alias: [{ find: /^\.\/upload\.js$/, replacement: here('./no-upload.js') }] },
				build: {
					outDir: out,
					emptyOutDir: false,
					copyPublicDir: false,
					target: 'es2020',
					lib: { entry: here('./sw.js'), formats: ['iife'], name: 'recasaosDemo', fileName: () => 'sw.js' },
				},
			})
		},
	}
}
