// Wallpaper path utilities
// Old builds stored /img/wallpaper01.<hash>.jpg (webpack output with hash)
// New builds serve from /img/wallpaper/wallpaper01.jpg (public/ folder, no hash)

const BUILTIN_WALLPAPERS = [
	{ name: 'Built-in wallpaper 1', path: '/img/wallpaper/wallpaper01.jpg' },
	{ name: 'Built-in wallpaper 2', path: '/img/wallpaper/wallpaper02.jpg' },
]

// A built-in wallpaper as an older build saved it: /img/wallpaper01.<hash>.jpg (webpack),
// or the same file under /assets/, with or without the host in front.
const OLD_BUILTIN = /^(?:https?:\/\/[^/]+)?\/(?:img|assets)\/(wallpaper0[12])(?:\.[\w-]+)?\.jpg$/

/**
 * The path of a wallpaper as this build serves it: an old built-in name becomes
 * the stable one, anything else (an upload, a file of the owner) is left as it is.
 */
export function normalizeWallpaperPath(path) {
	if (!path)
		return BUILTIN_WALLPAPERS[0].path
	const old = OLD_BUILTIN.exec(path)
	return old ? `/img/wallpaper/${old[1]}.jpg` : path
}

/**
 * Get the built-in wallpaper items with stable paths.
 */
export function getBuiltinWallpapers() {
	return BUILTIN_WALLPAPERS.map(w => ({ ...w }))
}

/**
 * Check if a path is a built-in wallpaper.
 */
export function isBuiltinWallpaper(path) {
	const normalized = normalizeWallpaperPath(path)
	return BUILTIN_WALLPAPERS.some(w => w.path === normalized)
}

/**
 * Get the default built-in wallpaper path.
 */
export function getDefaultWallpaperPath() {
	return BUILTIN_WALLPAPERS[0].path
}

// A plain colour (CasaOS#258) is kept where a wallpaper's address goes, as an SVG of that colour in a
// data address: every place that shows a wallpaper shows it as it shows an image. Escaped whole, so it
// holds no quote or space for url() and no slash for a parseUrl that rewrites /ui and /user/.
const SVG_DATA = 'data:image/svg+xml,'
const HEX_COLOUR = /^#[0-9a-f]{6}$/i
export const DEFAULT_PLAIN_COLOUR = '#000000'

export function plainColourWallpaper(colour) {
	const fill = HEX_COLOUR.test(colour) ? colour : DEFAULT_PLAIN_COLOUR
	return SVG_DATA + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="${fill}"/></svg>`)
}

// The colour of a plain-colour wallpaper; '' for any other wallpaper.
export function colourOf(path) {
	if (typeof path !== 'string' || !path.startsWith(SVG_DATA))
		return ''
	try {
		const fill = /fill="(#[0-9a-f]{6})"/i.exec(decodeURIComponent(path.slice(SVG_DATA.length)))
		return fill ? fill[1].toLowerCase() : ''
	} catch {
		return ''
	}
}
