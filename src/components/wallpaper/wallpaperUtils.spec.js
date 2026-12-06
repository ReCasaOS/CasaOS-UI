import { describe, expect, it } from 'vitest'
import { colourOf, DEFAULT_PLAIN_COLOUR, isBuiltinWallpaper, normalizeWallpaperPath, plainColourWallpaper } from './wallpaperUtils'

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

// CasaOS#258: no picture at all, a plain colour behind the dashboard
describe('a plain-colour wallpaper', () => {
	it('is an SVG of that colour, which normalizing leaves alone', () => {
		const path = plainColourWallpaper('#1a2b3c')
		expect(path.startsWith('data:image/svg+xml,')).toBe(true)
		expect(decodeURIComponent(path)).toContain('fill="#1a2b3c"')
		expect(normalizeWallpaperPath(path)).toBe(path)
		expect(isBuiltinWallpaper(path)).toBe(false)
	})

	it('holds nothing that url() or the parseUrl of the dashboard would cut', () => {
		const path = plainColourWallpaper('#ffffff')
		expect(path).not.toMatch(/[\s'"()\\]/)
		expect(path.slice('data:image/svg+xml,'.length)).not.toContain('/')
	})

	it('gives its colour back, and none for a picture', () => {
		expect(colourOf(plainColourWallpaper('#1A2B3C'))).toBe('#1a2b3c')
		expect(colourOf('/img/wallpaper/wallpaper01.jpg')).toBe('')
		expect(colourOf(undefined)).toBe('')
		expect(colourOf('data:image/svg+xml,%E0%A4%A')).toBe('')
	})

	it('falls back to black for anything that is not a colour', () => {
		expect(colourOf(plainColourWallpaper('red; background:url(x)'))).toBe(DEFAULT_PLAIN_COLOUR)
	})
})
