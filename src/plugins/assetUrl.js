// Asset URLs for templates. import.meta is not allowed inside a Vue template
// expression, so templates call $asset('/img/...') / $asset('/background/...')
// instead of new URL(..., import.meta.url). The URLs come from an eager glob;
// this module is registered as a global property by main.js and by the Vitest
// setup (config.global.mocks) so the same templates resolve under tests.
const assetUrls = import.meta.glob('../assets/{img,background}/**/*.{svg,png,jpg,jpeg,gif,webp}', {
	eager: true,
	query: '?url',
	import: 'default',
})

export function assetUrl(path) {
	return assetUrls[`../assets${path}`] || ''
}
