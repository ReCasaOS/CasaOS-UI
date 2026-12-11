// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyLayout } from './schema'
import { cacheKey, createSaver, flushLayout, forgetKnown, loadLayout, newerLayout, saveLayout } from './store'

function fakeUsers({ saved, success = 200 } = {}) {
	return {
		getCustomStorage: vi.fn(async () => ({ data: { success, data: saved ?? '' } })),
		setCustomStorage: vi.fn(async (_key, data) => ({ data: { success: 200, data } })),
	}
}

const withTooltips = tooltips => ({ ...emptyLayout(), tooltips })

beforeEach(() => {
	localStorage.clear()
	forgetKnown()
})
afterEach(() => vi.useRealTimers())

describe('loading the desktop of an account', () => {
	it('paints the cached copy first, then the server copy wins', async () => {
		localStorage.setItem(cacheKey('anna'), JSON.stringify(withTooltips(false)))
		const users = fakeUsers({ saved: withTooltips(true) })
		const onCached = vi.fn()
		const { layout, source } = await loadLayout({ users }, 'anna', { onCached })
		expect(onCached).toHaveBeenCalledWith(withTooltips(false))
		expect(layout).toEqual(withTooltips(true))
		expect(source).toBe('server')
		expect(JSON.parse(localStorage.getItem(cacheKey('anna')))).toEqual(withTooltips(true))
		expect(users.getCustomStorage).toHaveBeenCalledWith('desktop')
	})

	it('keeps each account\'s cache apart', async () => {
		localStorage.setItem(cacheKey('anna'), JSON.stringify(withTooltips(false)))
		const onCached = vi.fn()
		await loadLayout({ users: fakeUsers() }, 'omar', { onCached })
		expect(onCached).not.toHaveBeenCalled()
	})

	it('falls back to the cache when the server does not answer with a layout', async () => {
		localStorage.setItem(cacheKey('anna'), JSON.stringify(withTooltips(false)))
		const { layout, source } = await loadLayout({ users: fakeUsers({ success: 500 }) }, 'anna')
		expect(layout).toEqual(withTooltips(false))
		expect(source).toBe('cache')
	})

	it('falls back to an empty layout when the request fails, and never throws', async () => {
		const users = {
			getCustomStorage: vi.fn(async () => {
				throw new Error('offline')
			}),
		}
		await expect(loadLayout({ users }, 'anna')).resolves.toEqual({ layout: emptyLayout(), source: 'empty' })
	})

	it('says the box has no layout for an account that never saved one', async () => {
		const { source } = await loadLayout({ users: fakeUsers() }, 'anna')
		expect(source).toBe('server-empty')
	})

	it('writes nothing just by loading an account that has no layout yet', async () => {
		const users = fakeUsers()
		await loadLayout({ users }, 'anna')
		expect(users.setCustomStorage).not.toHaveBeenCalled()
	})
})

describe('saving the desktop of an account', () => {
	it('saves once for a burst of changes, half a second after the last', async () => {
		vi.useFakeTimers()
		const users = fakeUsers()
		saveLayout({ users }, 'anna', withTooltips(true))
		saveLayout({ users }, 'anna', withTooltips(false))
		const last = saveLayout({ users }, 'anna', withTooltips(true))
		await vi.advanceTimersByTimeAsync(499)
		expect(users.setCustomStorage).not.toHaveBeenCalled()
		await vi.advanceTimersByTimeAsync(1)
		await last
		expect(users.setCustomStorage).toHaveBeenCalledTimes(1)
		// each save counts the layout's rev up
		expect(users.setCustomStorage).toHaveBeenCalledWith('desktop', { ...withTooltips(true), rev: 1 })
		expect(JSON.parse(localStorage.getItem(cacheKey('anna')))).toEqual({ ...withTooltips(true), rev: 1 })
	})
	it('survives a save the box refuses, and leaves the cache as it was', async () => {
		vi.useFakeTimers()
		const users = {
			setCustomStorage: vi.fn(async () => {
				throw new Error('offline')
			}),
		}
		const done = saveLayout({ users }, 'anna', withTooltips(false))
		await vi.advanceTimersByTimeAsync(500)
		await expect(done).resolves.toBe(false)
		expect(localStorage.getItem(cacheKey('anna'))).toBeNull()
	})
	it('counts a save the box answers with an error as not saved', async () => {
		vi.useFakeTimers()
		localStorage.setItem(cacheKey('anna'), JSON.stringify(withTooltips(true)))
		const users = { setCustomStorage: vi.fn(async () => ({ data: { success: 500, message: 'no' } })) }
		const done = saveLayout({ users }, 'anna', withTooltips(false))
		await vi.advanceTimersByTimeAsync(500)
		await done
		expect(JSON.parse(localStorage.getItem(cacheKey('anna')))).toEqual(withTooltips(true))
	})

	it('holds saves until the box has been read', async () => {
		vi.useFakeTimers()
		const users = fakeUsers()
		const saver = createSaver({ users }, 'anna')
		saver.save(withTooltips(true))
		saver.save(withTooltips(false))
		await vi.advanceTimersByTimeAsync(1000)
		expect(users.setCustomStorage).not.toHaveBeenCalled()
		saver.markRead()
		await vi.advanceTimersByTimeAsync(500)
		expect(users.setCustomStorage).toHaveBeenCalledTimes(1)
		expect(users.setCustomStorage).toHaveBeenCalledWith('desktop', { ...withTooltips(false), rev: 1 })
		saver.save(withTooltips(true))
		await vi.advanceTimersByTimeAsync(500)
		expect(users.setCustomStorage).toHaveBeenCalledTimes(2)
	})

	it('drops a held save when the box answers with the account\'s own layout', async () => {
		vi.useFakeTimers()
		const users = fakeUsers()
		const saver = createSaver({ users }, 'anna')
		saver.save(withTooltips(false))
		saver.discardHeld()
		saver.markRead()
		await vi.advanceTimersByTimeAsync(1000)
		expect(users.setCustomStorage).not.toHaveBeenCalled()
	})

	it('says a layout comes from a newer desktop, and never treats it as read', async () => {
		const users = fakeUsers({ saved: { version: 99, desktop: { items: [] } } })
		const { source } = await loadLayout({ users }, 'anna')
		expect(source).toBe('newer')
	})

	it('tells when the box refuses a save', async () => {
		vi.useFakeTimers()
		const refused = vi.fn()
		const users = { setCustomStorage: vi.fn(async () => ({ data: { success: 500 } })) }
		const saver = createSaver({ users }, 'anna', { onRefused: refused })
		saver.markRead()
		saver.save(withTooltips(true))
		await vi.advanceTimersByTimeAsync(600)
		expect(refused).toHaveBeenCalledTimes(1)
	})

	it('reads a version written as text as a version', async () => {
		const users = fakeUsers({ saved: { version: '2', desktop: { items: [] } } })
		expect((await loadLayout({ users }, 'anna')).source).toBe('newer')
	})
})

// a box that keeps what it is given, as the real one does
function box(initial) {
	let kept = initial ?? ''
	return {
		users: {
			getCustomStorage: vi.fn(async () => ({ data: { success: 200, data: kept } })),
			setCustomStorage: vi.fn(async (_key, data) => {
				kept = data
				return { data: { success: 200, data } }
			}),
		},
		put(layout) {
			kept = layout
		},
		get kept() {
			return kept
		},
	}
}

describe('a desktop open in two places', () => {
	it('counts each save up from what the box keeps', async () => {
		vi.useFakeTimers()
		const api = box({ ...withTooltips(true), rev: 4 })
		await loadLayout(api, 'anna')
		const first = saveLayout(api, 'anna', withTooltips(false))
		await vi.advanceTimersByTimeAsync(500)
		await expect(first).resolves.toBe(true)
		expect(api.kept.rev).toBe(5)
		const second = saveLayout(api, 'anna', withTooltips(true))
		await vi.advanceTimersByTimeAsync(500)
		await expect(second).resolves.toBe(true)
		expect(api.kept).toEqual({ ...withTooltips(true), rev: 6 })
	})

	it('does not save over a desktop saved elsewhere meanwhile, and hands that one over', async () => {
		vi.useFakeTimers()
		const api = box({ ...withTooltips(true), rev: 4 })
		await loadLayout(api, 'anna')
		// the phone saved in the meantime
		const phone = { ...withTooltips(true), wallpaper: 'mine', rev: 5 }
		api.put(phone)
		const onConflict = vi.fn()
		const onRefused = vi.fn()
		const saver = createSaver(api, 'anna', { onConflict, onRefused })
		saver.markRead()
		saver.save(withTooltips(false))
		await vi.advanceTimersByTimeAsync(500)
		expect(api.users.setCustomStorage).not.toHaveBeenCalled()
		expect(onConflict).toHaveBeenCalledWith(phone)
		expect(onRefused).not.toHaveBeenCalled()
		expect(api.kept).toEqual(phone)
		// from the layout handed over, saving works again
		saver.save({ ...phone, tooltips: false })
		await vi.advanceTimersByTimeAsync(500)
		expect(api.kept).toEqual({ ...phone, tooltips: false, rev: 6 })
	})

	it('does not save when the box cannot be asked what it keeps', async () => {
		vi.useFakeTimers()
		const api = box({ ...withTooltips(true), rev: 1 })
		await loadLayout(api, 'anna')
		api.users.getCustomStorage.mockRejectedValue(new Error('offline'))
		const done = saveLayout(api, 'anna', withTooltips(false))
		await vi.advanceTimersByTimeAsync(500)
		await expect(done).resolves.toBe(false)
		expect(api.users.setCustomStorage).not.toHaveBeenCalled()
	})

	it('finds a desktop saved elsewhere when asked to look, and nothing when it is the same', async () => {
		const api = box({ ...withTooltips(true), rev: 2 })
		await loadLayout(api, 'anna')
		await expect(newerLayout(api, 'anna')).resolves.toBe(null)
		const other = { ...withTooltips(false), rev: 3 }
		api.put(other)
		await expect(newerLayout(api, 'anna')).resolves.toEqual(other)
		await expect(newerLayout(api, 'anna')).resolves.toBe(null)
	})

	it('does not look while a change of its own waits to be saved', async () => {
		vi.useFakeTimers()
		const api = box({ ...withTooltips(true), rev: 2 })
		await loadLayout(api, 'anna')
		saveLayout(api, 'anna', withTooltips(false))
		api.users.getCustomStorage.mockClear()
		await expect(newerLayout(api, 'anna')).resolves.toBe(null)
		expect(api.users.getCustomStorage).not.toHaveBeenCalled()
		await vi.advanceTimersByTimeAsync(500)
	})
})

describe('leaving the page with a change not yet saved', () => {
	it('sends it at once, in a request that outlives the page', async () => {
		vi.useFakeTimers()
		localStorage.setItem('access_token', 'token-1')
		const api = box({ ...withTooltips(true), rev: 7 })
		await loadLayout(api, 'anna')
		saveLayout(api, 'anna', withTooltips(false))
		const send = vi.fn(async () => ({}))
		expect(flushLayout('anna', send)).toBe(true)
		const [url, init] = send.mock.calls[0]
		expect(url).toBe('/v1/users/current/custom/desktop')
		expect(init).toMatchObject({ method: 'POST', keepalive: true, headers: { Authorization: 'token-1' } })
		expect(JSON.parse(init.body)).toEqual({ ...withTooltips(false), rev: 8 })
		// the half-second save does not follow it
		await vi.advanceTimersByTimeAsync(1000)
		expect(api.users.setCustomStorage).not.toHaveBeenCalled()
	})

	it('still sends a desktop too large for a request that outlives the page, without that promise', async () => {
		vi.useFakeTimers()
		localStorage.setItem('access_token', 'token-1')
		const api = box({ ...withTooltips(true), rev: 1 })
		await loadLayout(api, 'anna')
		saveLayout(api, 'anna', { ...withTooltips(false), folders: { big: { name: 'x'.repeat(70000), items: [] } } })
		const send = vi.fn(async () => ({}))
		expect(flushLayout('anna', send)).toBe(true)
		expect(send.mock.calls[0][1].keepalive).toBe(false)
	})

	it('sends nothing when nothing waits', () => {
		const send = vi.fn()
		expect(flushLayout('anna', send)).toBe(false)
		expect(send).not.toHaveBeenCalled()
	})
})
