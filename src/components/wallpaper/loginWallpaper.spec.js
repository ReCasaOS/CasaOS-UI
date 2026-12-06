import { describe, expect, it, vi } from 'vitest'
import { findLoginWallpaper, fitWithin, loginWallpaperPath, loginWallpaperURL, plainJPEG } from './loginWallpaper'

describe('the login wallpaper', () => {
	it('lives where the user service serves it without a session', () => {
		expect(loginWallpaperPath()).toBe('/var/lib/casaos/1/login-wallpaper.jpg')
		expect(loginWallpaperURL()).toBe('/v1/users/image?path=/var/lib/casaos/1/login-wallpaper.jpg')
		expect(loginWallpaperURL(42)).toMatch(/&time=42$/)
	})

	it('is used when the file loads, and not when it does not', async () => {
		expect(await findLoginWallpaper('/x', () => Promise.resolve())).toBe('/x')
		expect(await findLoginWallpaper('/x', () => Promise.reject(new Error('404')))).toBe('')
	})

	it('shrinks a large image and leaves a small one as it is', () => {
		expect(fitWithin(6000, 4000, 2560)).toEqual({ width: 2560, height: 1707 })
		expect(fitWithin(3000, 5000, 2560)).toEqual({ width: 1536, height: 2560 })
		expect(fitWithin(1920, 1080, 2560)).toEqual({ width: 1920, height: 1080 })
	})
})

// CasaOS#258: the login screen in a plain colour is a small JPEG of it
describe('a plain colour for the login screen', () => {
	it('is a canvas filled with the colour, exported as a JPEG', async () => {
		const context = { fillStyle: '', fillRect: vi.fn() }
		const toBlob = vi.fn(done => done(new Blob(['jpeg'])))
		const canvas = { getContext: () => context, toBlob }
		const blob = await plainJPEG('#1a2b3c', 0.9, { createElement: () => canvas })
		expect(blob).toBeInstanceOf(Blob)
		expect(context.fillStyle).toBe('#1a2b3c')
		expect(context.fillRect).toHaveBeenCalledWith(0, 0, 16, 16)
		expect(toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/jpeg', 0.9)
	})

	it('fails when the browser gives no file', async () => {
		const canvas = { getContext: () => ({ fillRect() {} }), toBlob: done => done(null) }
		await expect(plainJPEG('#000000', 0.9, { createElement: () => canvas })).rejects.toThrow('could not be converted')
	})
})
