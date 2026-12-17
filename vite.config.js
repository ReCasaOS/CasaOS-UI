import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import legacy from '@vitejs/plugin-legacy'
import vue from '@vitejs/plugin-vue'
import autoprefixer from 'autoprefixer'
import { defineConfig, loadEnv } from 'vite'
import { nodePolyfills } from 'vite-plugin-node-polyfills'
import { demoWorker } from './mock/demo/vite-plugin.js'

export default defineConfig(({ mode }) => {
	const env = loadEnv(mode, process.cwd(), '')
	// the demo's static host keeps a whole folder for a year: every file named by its content goes in it
	const scripts = mode === 'demo' ? 'assets/' : ''
	const gateway = `http://${env.VUE_APP_DEV_IP}:${env.VUE_APP_DEV_PORT}`

	return {
		// demo: the public demo of CasaOS#362, its fake box in a service worker (mock/demo)
		// (no legacy build there: its data: scripts break the demo's CSP, so the demo asks for a recent browser)
		plugins: [vue(), nodePolyfills(), mode === 'demo' ? demoWorker() : legacy()],
		base: '/',
		publicDir: 'public',
		envPrefix: ['VUE_APP_'],
		// @novnc/novnc uses top-level await, which a downleveled target rejects
		// (the production build sets build.target below).
		oxc: { target: 'esnext' },
		optimizeDeps: {
			rolldownOptions: { transform: { target: 'esnext' } },
		},
		resolve: {
			alias: {
				'@': fileURLToPath(new URL('./src', import.meta.url)),
			},
			// vue-cli resolves extensionless imports of .vue files; vite does not.
			extensions: ['.mjs', '.js', '.ts', '.json', '.vue'],
		},
		css: {
			postcss: {
				plugins: [autoprefixer()],
			},
			preprocessorOptions: {
				scss: {
					// Replaces style-resources-loader (vue.config.js). The loader text-prepended
					// _variables.scss to every block, which also made its @use'd mixins and
					// functions visible; a module @use does not re-export those, so name them.
					additionalData: [
						'@use "@/assets/scss/common/variables" as *;',
						'@use "bulma/sass/utilities/mixins" as *;',
						'@use "bulma/sass/utilities/functions" as *;',
						'',
					].join('\n'),
					loadPaths: ['./node_modules', './src/assets'],
					quietDeps: true,
				},
			},
		},
		server: {
			port: 8080,
			open: true,
			proxy: {
				'/v1': { target: gateway, changeOrigin: true },
				// ws: true forwards the socket.io upgrade. Without it the upgrade is
				// not proxied and socket.io silently falls back to HTTP long-polling,
				// logging a repeating "WebSocket is closed before the connection is
				// established" warning.
				'/v2': { target: gateway, changeOrigin: true, ws: true },
				// /v3/file streams raw file bytes (image/video preview, downloads).
				'/v3': { target: gateway, changeOrigin: true },
			},
		},
		build: {
			outDir: mode === 'demo' ? 'build/demo' : 'build/sysroot/var/lib/casaos/www',
			emptyOutDir: true,
			sourcemap: false,
			// an image stays a file: inlined, the 290 icons of the asset helper would ride in the entry
			assetsInlineLimit: 0,
			// Use browserslist target for broader compatibility (older Safari/iOS/Chrome)
			target: 'es2020',
			copyPublicDir: true,
			// Source is ESM (message_bus is .mjs); only dependencies are CommonJS.
			// Rolldown handles CJS interop natively, so no commonjsOptions are needed.
			rolldownOptions: {
				output: {
					entryFileNames: `${scripts}[name].[hash:8].js`,
					chunkFileNames: `${scripts}[name].[hash:8].js`,
					assetFileNames: 'assets/[name].[hash:8][extname]',
					// Rolldown's default CJS handling emits every lodash internal as its
					// own chunk (some under 200 bytes). Keep them in one cached chunk.
					codeSplitting: {
						groups: [{ name: 'lodash', test: /[\\/]node_modules[\\/]\.pnpm[\\/]lodash@/ }],
					},
				},
			},
		},
	}
})
