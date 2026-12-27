// @vitest-environment happy-dom

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { learnGround } from './ground'

function api({ system, desktop, fails = false, never = false } = {}) {
	return {
		users: {
			getCustomStorage: vi.fn((key) => {
				if (never)
					return new Promise(() => {})
				if (fails)
					return Promise.reject(new Error('offline'))
				return Promise.resolve({ data: { success: 200, data: key === 'system' ? system : desktop } })
			}),
		},
	}
}
const store = () => ({ commit: vi.fn() })

// CasaOS#342: what is under the home, known before its first frame
describe('the ground of an account, learned at sign-in', () => {
	beforeEach(() => localStorage.clear())

	// a sign-in may lead straight to Files: no desktop is mounted there to dress it
	it('dresses the pages in the account\'s look, and undresses them for another dashboard', async () => {
		localStorage.setItem('recasaos.desktop.look', JSON.stringify({ highContrast: true }))
		await learnGround(api({ system: { dashboard_style: 'desktop' }, desktop: { version: 1, theme: 'dusk' } }), store())
		expect(localStorage.getItem('recasaos.desktop.skin')).toBe('dusk+contrast')
		expect(document.documentElement.dataset.desk).toBe('dusk')
		await learnGround(api({ system: { dashboard_style: 'classic' } }), store())
		expect(localStorage.getItem('recasaos.desktop.skin')).toBeNull()
		expect(document.documentElement.dataset.desk).toBeUndefined()
	})

	it('is Desktop mode\'s scene for an account on Desktop mode with the scene', async () => {
		const s = store()
		await learnGround(api({ system: { dashboard_style: 'desktop' }, desktop: { version: 1, wallpaper: 'scene' } }), s)
		expect(s.commit).toHaveBeenCalledWith('SET_DESKTOP_SCENE', true)
	})

	it('is the scene for a desktop never saved, as a new desktop starts on it', async () => {
		const s = store()
		await learnGround(api({ system: { dashboard_style: 'desktop' }, desktop: '' }), s)
		expect(s.commit).toHaveBeenCalledWith('SET_DESKTOP_SCENE', true)
	})

	it('is the wallpaper for a desktop on the account\'s own picture, and for any other dashboard', async () => {
		const own = store()
		await learnGround(api({ system: { dashboard_style: 'desktop' }, desktop: { version: 1, wallpaper: 'mine' } }), own)
		expect(own.commit).toHaveBeenCalledWith('SET_DESKTOP_SCENE', false)
		const classic = store()
		const asked = api({ system: { dashboard_style: 'classic' } })
		await learnGround(asked, classic)
		expect(classic.commit).toHaveBeenCalledWith('SET_DESKTOP_SCENE', false)
		expect(asked.users.getCustomStorage).toHaveBeenCalledTimes(1)
	})

	it('never holds a sign-in up: no answer is waited for past its time, and a failure is silent', async () => {
		const s = store()
		await expect(learnGround(api({ fails: true }), s)).resolves.toBeUndefined()
		expect(s.commit).not.toHaveBeenCalled()
		vi.useFakeTimers()
		const waiting = learnGround(api({ never: true }), s)
		await vi.advanceTimersByTimeAsync(1500)
		await expect(waiting).resolves.toBeUndefined()
		vi.useRealTimers()
	})

	it('commits nothing for an answer that comes after the wait is over', async () => {
		vi.useFakeTimers()
		const s = store()
		let answer
		const late = { users: { getCustomStorage: vi.fn(() => new Promise((resolve) => {
			answer = resolve
		})) } }
		const waiting = learnGround(late, s)
		await vi.advanceTimersByTimeAsync(1500)
		await waiting
		answer({ data: { success: 200, data: { dashboard_style: 'classic' } } })
		await vi.advanceTimersByTimeAsync(0)
		vi.useRealTimers()
		expect(s.commit).not.toHaveBeenCalled()
	})
})
