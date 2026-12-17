// `vite --mode demo` and `vite build --mode demo` (CasaOS#362). The dev server serves the worker as a
// module from /mock/demo/sw.js, allowed to control the whole site; the build emits it as one classic file,
// /sw.js at the site's root, without the stub's image upload (the only part that needs Node's Buffer and crypto).
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

const here = path => fileURLToPath(new URL(path, import.meta.url))

export function demoWorker() {
	let resolved
	return {
		name: 'recasaos-demo-worker',
		configResolved(config) {
			resolved = config
		},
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
			await build({
				configFile: false,
				root: resolved.root,
				logLevel: 'warn',
				define: { __DEMO_BUILD__: JSON.stringify(`${Date.now()}`) },
				resolve: { alias: [{ find: /^\.\/upload\.js$/, replacement: here('./no-upload.js') }] },
				build: {
					outDir: resolved.build.outDir,
					emptyOutDir: false,
					copyPublicDir: false,
					target: 'es2020',
					lib: { entry: here('./sw.js'), formats: ['iife'], name: 'recasaosDemo', fileName: () => 'sw.js' },
				},
			})
		},
	}
}
