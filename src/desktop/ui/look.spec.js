// @vitest-environment happy-dom

import { beforeEach, describe, expect, it } from 'vitest'
import { accentFrom, contrast, lightMode, readLook, saveLook } from './look'

beforeEach(() => localStorage.clear())

describe('light mode', () => {
	it('is on by hand, off by hand, or decided by the device', () => {
		expect(lightMode({ light: 'on' }, {})).toBe(true)
		expect(lightMode({ light: 'off' }, { deviceMemory: 1 })).toBe(false)
	})

	it('turns itself on for a device with little memory or one that asks for less motion or transparency', () => {
		expect(lightMode({ light: 'auto' }, { deviceMemory: 2 })).toBe(true)
		expect(lightMode({ light: 'auto' }, { reducedMotion: true })).toBe(true)
		expect(lightMode({ light: 'auto' }, { reducedTransparency: true })).toBe(true)
		expect(lightMode({ light: 'auto' }, { deviceMemory: 8 })).toBe(false)
	})
})

describe('the look of this device', () => {
	it('is kept in this browser, with plain defaults', () => {
		expect(readLook()).toEqual({ biggerText: false, highContrast: false, light: 'auto' })
		saveLook({ biggerText: true, highContrast: false, light: 'on' })
		expect(readLook()).toEqual({ biggerText: true, highContrast: false, light: 'on' })
	})
})

describe('the accent colour', () => {
	it('stays the lamplight amber over the night scene', () => {
		expect(accentFrom(null)).toBe('#F2B54A')
	})

	it('comes from a plain-colour wallpaper, light enough to read on the dark glass', () => {
		const accent = accentFrom('#1a3d8f')
		expect(contrast(accent, '#18212F')).toBeGreaterThanOrEqual(4.5)
		const [r, , b] = accent.match(/\w\w/g).map(h => Number.parseInt(h, 16))
		expect(b).toBeGreaterThan(r)
	})

	it('measures contrast as the accessibility guidelines do', () => {
		expect(contrast('#FFFFFF', '#000000')).toBeCloseTo(21, 0)
	})
})

describe('a weak device where the browser does not say its memory', () => {
	it('is told by its cores: two or fewer turn the effects off', () => {
		expect(lightMode({ light: 'auto' }, { cores: 2 })).toBe(true)
		expect(lightMode({ light: 'auto' }, { cores: 8 })).toBe(false)
		// the memory, when the browser gives it, decides
		expect(lightMode({ light: 'auto' }, { deviceMemory: 8, cores: 2 })).toBe(false)
	})
})
