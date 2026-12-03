import { fileURLToPath } from 'node:url'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vitest/config'

export default defineConfig({
	plugins: [vue()],
	resolve: {
		alias: [
			// Both of these resolve to a CJS build under the "node" condition, which
			// vitest externalises, so their require('vue') lands on a second copy of
			// Vue - which carries its own reactivity and injection. Absolute paths
			// because neither package exports the dist file by subpath.
			{
				find: /^@vue\/test-utils$/,
				replacement: fileURLToPath(new URL('./node_modules/@vue/test-utils/dist/vue-test-utils.esm-bundler.mjs', import.meta.url)),
			},
			{
				find: /^vee-validate$/,
				replacement: fileURLToPath(new URL('./node_modules/vee-validate/dist/vee-validate.mjs', import.meta.url)),
			},
			// Same story: buefy has no `exports` map at all, so `main` wins. A
			// shallow mount never renders a Buefy slot and survives it; a real one
			// dies in renderSlot with `Cannot read properties of null (reading 'ce')`.
			{
				find: /^buefy$/,
				replacement: fileURLToPath(new URL('./node_modules/buefy/dist/buefy.esm.js', import.meta.url)),
			},
			{ find: '@', replacement: fileURLToPath(new URL('./src', import.meta.url)) },
		],
		// vue-cli resolves extensionless imports of .vue files; vite does not.
		extensions: ['.mjs', '.js', '.ts', '.json', '.vue'],
	},
	test: {
		setupFiles: ['./src/test/setup.js'],
		// resolve.alias only reaches what vite processes. Left externalised, these
		// packages require('vue') through Node and get their own copy - a second Vue
		// carries its own reactivity and injection, so no <Field> finds its <Form>.
		server: { deps: { inline: [/@vue\/test-utils/, /vee-validate/, /buefy/, /vue-dompurify-html/, /vue-i18n/] } },
	},
})
