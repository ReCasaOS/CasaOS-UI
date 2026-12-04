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
