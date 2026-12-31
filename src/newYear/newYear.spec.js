// @vitest-environment happy-dom

import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import i18n from '@/plugins/i18n'
import { playFireworks } from './fireworks'
import { celebrate, newYearOf, typedNewYear, yearToWish } from './newYear'
import NewYearHint from './NewYearHint.vue'

vi.mock('@/assets/lang', () => ({ default: { en_us: { 'Happy New Year {year}': 'Happy New Year {year}' } } }))

describe('the New Year window', () => {
	it.each([
		[new Date(2026, 11, 30, 23, 59), null],
		[new Date(2026, 11, 31), 2027],
		[new Date(2027, 0, 1), 2027],
		[new Date(2027, 0, 7, 23, 59), 2027],
		[new Date(2027, 0, 8), null],
	])('%s wishes %s', (date, year) => {
		expect(newYearOf(date)).toBe(year)
	})

	it('wishes the coming year from December, the current one otherwise', () => {
		expect(yearToWish(new Date(2026, 11, 1))).toBe(2027)
		expect(yearToWish(new Date(2027, 5, 1))).toBe(2027)
	})

	it('shows a sparkle only inside the window', () => {
		const hint = now => mount(NewYearHint, { props: { now }, global: { plugins: [i18n] } })
		expect(hint(new Date(2026, 11, 31)).find('button').attributes('aria-label')).toBe('Happy New Year 2027')
		expect(hint(new Date(2027, 0, 8)).find('button').exists()).toBe(false)
	})
})

describe('the typed word', () => {
	const type = (handler, word, target) => [...word].forEach(key => handler({ key, target }))

	it('calls back once it is typed on the page', () => {
		const callback = vi.fn()
		type(typedNewYear(callback), 'xxNewYear', document.body)
		expect(callback).toHaveBeenCalledTimes(1)
	})

	it.each(['input', 'textarea', 'div'])('is ignored in a %s that takes text', (tag) => {
		const field = document.createElement(tag)
		if (tag === 'div')
			field.setAttribute('contenteditable', 'true')
		const callback = vi.fn()
		type(typedNewYear(callback), 'newyear', field)
		expect(callback).not.toHaveBeenCalled()
	})
})

describe('a drawing that does not load', () => {
	it('is warned about, not thrown', async () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
		vi.resetModules()
		vi.doMock('./fireworks', () => {
			throw new Error('chunk gone')
		})
		await expect(celebrate('Happy New Year 2027')).resolves.toBeUndefined()
		expect(warn).toHaveBeenCalledTimes(1)
		vi.doUnmock('./fireworks')
		warn.mockRestore()
	})
})

describe('the fireworks', () => {
	afterEach(() => {
		vi.runAllTimers()
		vi.useRealTimers()
		vi.unstubAllGlobals()
	})

	const play = (reduced) => {
		vi.useFakeTimers()
		vi.stubGlobal('matchMedia', () => ({ matches: reduced }))
		playFireworks('Happy New Year 2027')
		return document.querySelector('.new-year-overlay')
	}

	it('draws on a canvas, lets clicks through and leaves nothing behind', () => {
		const overlay = play(false)
		expect(overlay.querySelector('canvas')).not.toBeNull()
		expect(overlay.style.pointerEvents).toBe('none')
		vi.advanceTimersByTime(6000)
		expect(document.querySelector('.new-year-overlay')).toBeNull()
	})

	it('shows only the line under reduced motion', () => {
		const overlay = play(true)
		expect(overlay.querySelector('canvas')).toBeNull()
		expect(overlay.textContent).toBe('Happy New Year 2027')
	})
})
