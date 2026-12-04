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
	const url = assetUrls[`../assets${path}`]
	if (!url && import.meta.env.DEV) {
		console.warn(`[assetUrl] Unknown asset path: "${path}". Available: ${Object.keys(assetUrls).map(k => k.replace('../assets', '')).join(', ')}`)
	}
	return url || ''
}
