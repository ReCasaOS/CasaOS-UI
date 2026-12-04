import { describe, expect, it } from 'vitest'
import { isBuiltinWallpaper, normalizeWallpaperPath } from './wallpaperUtils'

// A box keeps the path of the wallpaper its owner chose. The webpack builds wrote the
// name with a hash of the content; these two are the ones every release up to the
// Vite build shipped.
describe('normalizeWallpaperPath', () => {
	it('maps the hashed names of the webpack builds to the stable files', () => {
		expect(normalizeWallpaperPath('/img/wallpaper01.6ea0f284.jpg')).toBe('/img/wallpaper/wallpaper01.jpg')
		expect(normalizeWallpaperPath('/img/wallpaper02.92a6b52e.jpg')).toBe('/img/wallpaper/wallpaper02.jpg')
	})

	it('maps a built-in wallpaper saved with a host in front', () => {
		expect(normalizeWallpaperPath('http://192.168.1.10/img/wallpaper02.92a6b52e.jpg')).toBe('/img/wallpaper/wallpaper02.jpg')
		expect(normalizeWallpaperPath('http://192.168.1.10/assets/wallpaper01.DQqdEKCq.jpg')).toBe('/img/wallpaper/wallpaper01.jpg')
	})

	it('leaves the stable paths and the owner\'s own images alone', () => {
		for (const path of [
			'/img/wallpaper/wallpaper01.jpg',
			'SERVER_URL/v1/users/image?path=/var/lib/casaos/1/wallpaper.jpg&time=1',
			'/v3/file?path=/DATA/Gallery/wallpaper01.jpg',
			'/DATA/Gallery/img/wallpaper01.6ea0f284.jpg.bak',
		]) {
			expect(normalizeWallpaperPath(path)).toBe(path)
		}
	})

	it('falls back to the first built-in one when nothing is saved', () => {
		expect(normalizeWallpaperPath('')).toBe('/img/wallpaper/wallpaper01.jpg')
	})

	it('knows an old name as a built-in wallpaper', () => {
		expect(isBuiltinWallpaper('/img/wallpaper01.6ea0f284.jpg')).toBe(true)
		expect(isBuiltinWallpaper('/v3/file?path=/DATA/a.jpg')).toBe(false)
	})
})
