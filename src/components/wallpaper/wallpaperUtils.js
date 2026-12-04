// Wallpaper path utilities
// Old builds stored /img/wallpaper01.<hash>.jpg (webpack output with hash)
// New builds serve from /img/wallpaper/wallpaper01.jpg (public/ folder, no hash)

const BUILTIN_WALLPAPERS = [
	{ name: 'Built-in wallpaper 1', path: '/img/wallpaper/wallpaper01.jpg' },
	{ name: 'Built-in wallpaper 2', path: '/img/wallpaper/wallpaper02.jpg' },
]

// Map of old webpack-hashed paths to new stable paths
const OLD_PATH_MAP = {
	'/img/wallpaper01.jpg': '/img/wallpaper/wallpaper01.jpg',
	'/img/wallpaper02.jpg': '/img/wallpaper/wallpaper02.jpg',
}

/**
 * Normalize a wallpaper path to the new stable format.
 * Handles old webpack-hashed paths and absolute URLs with host.
 */
export function normalizeWallpaperPath(path) {
	if (!path)
		return BUILTIN_WALLPAPERS[0].path

	// If it's already a new stable path, return as-is
	if (path.startsWith('/img/wallpaper/'))
		return path

	// Handle old webpack paths: /img/wallpaper01.<hash>.jpg
	for (const [oldPath, newPath] of Object.entries(OLD_PATH_MAP)) {
		if (path.startsWith(oldPath)) {
			return newPath
		}
	}

	// Handle absolute URLs (e.g., http://host/img/wallpaper01.<hash>.jpg)
	// Extract the pathname and normalize
	try {
		const url = new URL(path)
		const pathname = url.pathname
		for (const [oldPath, newPath] of Object.entries(OLD_PATH_MAP)) {
			if (pathname.startsWith(oldPath)) {
				return newPath
			}
		}
	} catch {
		// Not a valid URL, continue
	}

	// Return as-is for uploaded/custom paths
	return path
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