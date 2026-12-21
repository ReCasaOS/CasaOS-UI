// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { forgetDesktop } from '../forget'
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
	// the browser is signed in as the account the tests read and save for
	localStorage.setItem('user', JSON.stringify({ username: 'anna' }))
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
		expect(users.setCustomStorage).toHaveBeenCalledWith('desktop', { ...withTooltips(true), rev: 1, nonce: expect.any(String) })
		expect(JSON.parse(localStorage.getItem(cacheKey('anna')))).toEqual({ ...withTooltips(true), rev: 1, nonce: expect.any(String) })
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
		expect(users.setCustomStorage).toHaveBeenCalledWith('desktop', { ...withTooltips(false), rev: 1, nonce: expect.any(String) })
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
		expect(api.kept).toEqual({ ...withTooltips(true), rev: 6, nonce: expect.any(String) })
	})

	it('says a conflict aloud when a change of the person waits behind a save that went through', async () => {
		vi.useFakeTimers()
		const api = box({ ...withTooltips(true), rev: 4 })
		await loadLayout(api, 'anna')
		const onConflict = vi.fn()
		const saver = createSaver(api, 'anna', { onConflict })
		saver.markRead()
		saver.save(withTooltips(false), { auto: true })
		await vi.advanceTimersByTimeAsync(500)
		api.put({ ...withTooltips(true), wallpaper: 'mine', rev: 9 })
		saver.save({ ...withTooltips(false), theme: 'dark' })
		await vi.advanceTimersByTimeAsync(500)
		expect(onConflict).toHaveBeenCalledWith(expect.any(Object), { quiet: false })
	})

	it('says a conflict quietly when only the desktop tidied itself (an app gone or come)', async () => {
		vi.useFakeTimers()
		const api = box({ ...withTooltips(true), rev: 4 })
		await loadLayout(api, 'anna')
		const phone = { ...withTooltips(true), wallpaper: 'mine', rev: 5 }
		api.put(phone)
		const onConflict = vi.fn()
		const saver = createSaver(api, 'anna', { onConflict })
		saver.markRead()
		saver.save(withTooltips(false), { auto: true })
		await vi.advanceTimersByTimeAsync(500)
		expect(onConflict).toHaveBeenCalledWith(phone, { quiet: true })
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
		expect(onConflict).toHaveBeenCalledWith(phone, { quiet: false })
		expect(onRefused).not.toHaveBeenCalled()
		expect(api.kept).toEqual(phone)
		// from the layout handed over, saving works again
		saver.save({ ...phone, tooltips: false })
		await vi.advanceTimersByTimeAsync(500)
		expect(api.kept).toEqual({ ...phone, tooltips: false, rev: 6, nonce: expect.any(String) })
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

	it('keeps only the look asked last, whichever answers last', async () => {
		const api = box({ ...withTooltips(true), rev: 4 })
		await loadLayout(api, 'anna')
		const answers = []
		api.users.getCustomStorage.mockImplementation(() => new Promise((resolve) => {
			answers.push(resolve)
		}))
		const first = newerLayout(api, 'anna')
		const second = newerLayout(api, 'anna')
		const rev6 = { ...withTooltips(false), rev: 6 }
		answers[1]({ data: { success: 200, data: rev6 } })
		await expect(second).resolves.toEqual(rev6)
		answers[0]({ data: { success: 200, data: { ...withTooltips(true), rev: 5 } } })
		await expect(first).resolves.toBe(null)
		expect(JSON.parse(localStorage.getItem(cacheKey('anna'))).rev).toBe(6)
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
	it('does not send a tidying the desktop made itself, unchecked, but does once the person changed something too', async () => {
		vi.useFakeTimers()
		localStorage.setItem('access_token', 'token-1')
		const api = box({ ...withTooltips(true), rev: 7 })
		await loadLayout(api, 'anna')
		saveLayout(api, 'anna', withTooltips(false), { auto: true })
		const send = vi.fn(async () => ({}))
		expect(flushLayout('anna', send)).toBe(false)
		saveLayout(api, 'anna', withTooltips(true))
		expect(flushLayout('anna', send)).toBe(true)
		await vi.advanceTimersByTimeAsync(1000)
	})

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
		expect(JSON.parse(init.body)).toEqual({ ...withTooltips(false), rev: 8, nonce: expect.any(String) })
		// the half-second save does not follow it
		await vi.advanceTimersByTimeAsync(1000)
		expect(api.users.setCustomStorage).not.toHaveBeenCalled()
	})

	// the half second is over and the save is asking the box, or writing to it: a reload ends that
	// request, so the change goes out again with the page
	it.each(['getCustomStorage', 'setCustomStorage'])('sends a change whose save is still waiting on %s', async (call) => {
		vi.useFakeTimers()
		localStorage.setItem('access_token', 'token-1')
		const api = box({ ...withTooltips(true), rev: 7 })
		await loadLayout(api, 'anna')
		let answer
		api.users[call].mockImplementation(() => new Promise((resolve) => {
			answer = resolve
		}))
		saveLayout(api, 'anna', withTooltips(false))
		await vi.advanceTimersByTimeAsync(600)
		const send = vi.fn(async () => ({ ok: true }))
		expect(flushLayout('anna', send)).toBe(true)
		expect(JSON.parse(send.mock.calls[0][1].body)).toMatchObject({ tooltips: false, rev: 8 })
		// a write already asked for is asked again as it was, so the box keeps one stamp whichever lands last
		if (call === 'setCustomStorage')
			expect(JSON.parse(send.mock.calls[0][1].body)).toEqual(api.users.setCustomStorage.mock.calls[0][1])
		// let the save left behind end, so it does not hold the next test's
		answer({ data: { success: 500 } })
		await vi.advanceTimersByTimeAsync(0)
	})

	it('does not send a change queued behind another once leaving the page sent it', async () => {
		vi.useFakeTimers()
		localStorage.setItem('access_token', 'token-1')
		const api = box({ ...withTooltips(true), rev: 7 })
		await loadLayout(api, 'anna')
		let answer
		api.users.setCustomStorage.mockImplementationOnce(() => new Promise((resolve) => {
			answer = resolve
		}))
		saveLayout(api, 'anna', withTooltips(false))
		await vi.advanceTimersByTimeAsync(600)
		const queued = saveLayout(api, 'anna', withTooltips(true))
		await vi.advanceTimersByTimeAsync(600)
		let left
		const send = vi.fn((url, init) => {
			api.put(JSON.parse(init.body))
			return new Promise((resolve) => {
				left = resolve
			})
		})
		expect(flushLayout('anna', send)).toBe(true)
		answer({ data: { success: 200 } })
		await vi.advanceTimersByTimeAsync(0)
		expect(await queued).toBe('superseded')
		expect(api.users.setCustomStorage).toHaveBeenCalledTimes(1)
		// the older save answered first: a page restored after that still saves on the newer one
		left({ ok: true })
		await vi.advanceTimersByTimeAsync(0)
		const next = saveLayout(api, 'anna', withTooltips(false))
		await vi.advanceTimersByTimeAsync(600)
		expect(await next).toBe(true)
	})

	it('learns the stamp of a save the page left replayed, when the replay fails and the first answers', async () => {
		vi.useFakeTimers()
		localStorage.setItem('access_token', 'token-1')
		const api = box({ ...withTooltips(true), rev: 7 })
		await loadLayout(api, 'anna')
		let answer
		api.users.setCustomStorage.mockImplementationOnce((_key, data) => new Promise((resolve) => {
			answer = () => {
				api.put(data)
				resolve({ data: { success: 200 } })
			}
		}))
		const first = saveLayout(api, 'anna', withTooltips(false))
		await vi.advanceTimersByTimeAsync(600)
		expect(flushLayout('anna', vi.fn(async () => ({ ok: false })))).toBe(true)
		await vi.advanceTimersByTimeAsync(0)
		answer()
		expect(await first).toBe(true)
		// the box keeps that save: the next change is not taken for a conflict
		const next = saveLayout(api, 'anna', withTooltips(true))
		await vi.advanceTimersByTimeAsync(600)
		expect(await next).toBe(true)
	})

	it('keeps what was learnt of the box since, when the replayed save answers late', async () => {
		vi.useFakeTimers()
		localStorage.setItem('access_token', 'token-1')
		const api = box({ ...withTooltips(true), rev: 7 })
		await loadLayout(api, 'anna')
		let answer
		api.users.setCustomStorage.mockImplementationOnce(() => new Promise((resolve) => {
			answer = resolve
		}))
		saveLayout(api, 'anna', withTooltips(false))
		await vi.advanceTimersByTimeAsync(600)
		expect(flushLayout('anna', vi.fn(async () => ({ ok: false })))).toBe(true)
		await vi.advanceTimersByTimeAsync(0)
		// another device saved, and this page read it
		api.put({ ...withTooltips(true), rev: 20, nonce: 'other' })
		await loadLayout(api, 'anna')
		answer({ data: { success: 200 } })
		await vi.advanceTimersByTimeAsync(0)
		expect(JSON.parse(localStorage.getItem(cacheKey('anna')))).toMatchObject({ rev: 20, nonce: 'other' })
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

	it('counts the bytes, not the characters, of a desktop sent at leaving', async () => {
		vi.useFakeTimers()
		localStorage.setItem('access_token', 'token-1')
		const api = box({ ...withTooltips(true), rev: 1 })
		await loadLayout(api, 'anna')
		// 40 000 characters, 120 000 bytes
		saveLayout(api, 'anna', { ...withTooltips(false), folders: { big: { name: '漢'.repeat(40000), items: [] } } })
		const send = vi.fn(async () => ({}))
		expect(flushLayout('anna', send)).toBe(true)
		expect(send.mock.calls[0][1].keepalive).toBe(false)
	})

	it('sends nothing for an account the browser is no longer signed in as', async () => {
		vi.useFakeTimers()
		localStorage.setItem('access_token', 'token-1')
		const api = box({ ...withTooltips(true), rev: 1 })
		await loadLayout(api, 'anna')
		saveLayout(api, 'anna', withTooltips(false))
		// another tab signed in as bob
		localStorage.setItem('user', JSON.stringify({ username: 'bob' }))
		const send = vi.fn(async () => ({}))
		expect(flushLayout('anna', send)).toBe(false)
		await vi.advanceTimersByTimeAsync(1000)
		expect(api.users.setCustomStorage).not.toHaveBeenCalled()
	})

	it('sends nothing while no user is stored, as in a sign-in under way in another tab', async () => {
		vi.useFakeTimers()
		localStorage.setItem('access_token', 'token-2')
		const api = box({ ...withTooltips(true), rev: 1 })
		await loadLayout(api, 'anna')
		saveLayout(api, 'anna', withTooltips(false))
		// the other tab stored its token, not yet its user
		localStorage.removeItem('user')
		const send = vi.fn(async () => ({}))
		expect(flushLayout('anna', send)).toBe(false)
		expect(send).not.toHaveBeenCalled()
		// nor does the half-second save
		await vi.advanceTimersByTimeAsync(1000)
		expect(api.users.setCustomStorage).not.toHaveBeenCalled()
	})

	it('drops a look at the box that a save of this page finished under', async () => {
		vi.useFakeTimers()
		const api = box({ ...withTooltips(true), rev: 1 })
		await loadLayout(api, 'anna')
		let answer
		api.users.getCustomStorage.mockImplementationOnce(() => new Promise((resolve) => {
			answer = resolve
		}))
		// the page is shown again: a look starts, slow
		const look = newerLayout(api, 'anna')
		// meanwhile a change is saved (the save reads the box itself, then writes)
		const saved = saveLayout(api, 'anna', withTooltips(false))
		await vi.advanceTimersByTimeAsync(500)
		await expect(saved).resolves.toBe(true)
		// the look's answer predates that save: it must not bring the older layout back
		answer({ data: { success: 200, data: { ...withTooltips(true), rev: 1, nonce: 'old' } } })
		await expect(look).resolves.toBe(null)
	})

	it('keeps a save already on its way from writing an older layout over the one sent at leaving', async () => {
		vi.useFakeTimers()
		localStorage.setItem('access_token', 'token-1')
		const api = box({ ...withTooltips(true), rev: 1 })
		await loadLayout(api, 'anna')
		let answer
		api.users.getCustomStorage.mockImplementationOnce(() => new Promise((resolve) => {
			answer = resolve
		}))
		const older = saveLayout(api, 'anna', withTooltips(false))
		await vi.advanceTimersByTimeAsync(500)
		// the older save is asking the box; a newer change waits its half second when the page is left
		saveLayout(api, 'anna', { ...withTooltips(false), theme: 'dusk' })
		expect(flushLayout('anna', vi.fn(async () => ({ ok: true })))).toBe(true)
		answer({ data: { success: 200, data: { ...withTooltips(true), rev: 1 } } })
		await expect(older).resolves.toBe('superseded')
		expect(api.users.setCustomStorage).not.toHaveBeenCalled()
	})

	it('sends nothing when nothing waits', () => {
		const send = vi.fn()
		expect(flushLayout('anna', send)).toBe(false)
		expect(send).not.toHaveBeenCalled()
	})
})

describe('what the review of part 1 found', () => {
	const newer = { version: 2, desktop: { items: [] } }

	it('never saves over a newer desktop\'s layout, not at the first save nor at the second', async () => {
		vi.useFakeTimers()
		const api = box(newer)
		await expect(loadLayout(api, 'anna')).resolves.toMatchObject({ source: 'newer' })
		const onConflict = vi.fn()
		for (const tooltips of [false, true]) {
			const done = saveLayout(api, 'anna', withTooltips(tooltips), { onConflict })
			await vi.advanceTimersByTimeAsync(500)
			await expect(done).resolves.toBe('conflict')
		}
		expect(api.users.setCustomStorage).not.toHaveBeenCalled()
		expect(onConflict).toHaveBeenCalledWith(null, { quiet: false })
		expect(api.kept).toEqual(newer)
	})

	it('finds a newer desktop that appears between two saves, and stops saving', async () => {
		vi.useFakeTimers()
		const api = box({ ...withTooltips(true), rev: 3 })
		await loadLayout(api, 'anna')
		api.put(newer)
		for (const tooltips of [false, true]) {
			const done = saveLayout(api, 'anna', withTooltips(tooltips))
			await vi.advanceTimersByTimeAsync(500)
			await expect(done).resolves.toBe('conflict')
		}
		expect(api.users.setCustomStorage).not.toHaveBeenCalled()
	})

	it('sends nothing on leaving the page when the box keeps a newer desktop\'s layout', async () => {
		vi.useFakeTimers()
		localStorage.setItem('access_token', 'token-1')
		const api = box(newer)
		await loadLayout(api, 'anna')
		saveLayout(api, 'anna', withTooltips(false))
		const send = vi.fn(async () => ({ ok: true }))
		expect(flushLayout('anna', send)).toBe(false)
		expect(send).not.toHaveBeenCalled()
		await vi.advanceTimersByTimeAsync(500)
	})

	it('counts a save sent on leaving the page as saved only on a 2xx, and does not move what it knows of the box', async () => {
		vi.useFakeTimers()
		localStorage.setItem('access_token', 'token-1')
		const api = box({ ...withTooltips(true), rev: 7 })
		await loadLayout(api, 'anna')
		const refused = saveLayout(api, 'anna', withTooltips(false))
		flushLayout('anna', vi.fn(async () => ({ ok: false, status: 500 })))
		await expect(refused).resolves.toBe(false)
		// the box still keeps rev 7: the next save is checked against it, and goes through
		const next = saveLayout(api, 'anna', withTooltips(false))
		await vi.advanceTimersByTimeAsync(500)
		await expect(next).resolves.toBe(true)
		expect(api.kept.rev).toBe(8)
	})

	it('knows a save sent on leaving as its own when the page is shown again', async () => {
		vi.useFakeTimers()
		localStorage.setItem('access_token', 'token-1')
		const api = box({ ...withTooltips(true), rev: 7 })
		await loadLayout(api, 'anna')
		const left = saveLayout(api, 'anna', withTooltips(false))
		// the box keeps what the page sent as it left
		const send = vi.fn(async (_url, init) => {
			api.put(JSON.parse(init.body))
			return { ok: true }
		})
		flushLayout('anna', send)
		await expect(left).resolves.toBe(true)
		// the browser restores the page, and the person changes the desktop again
		const onConflict = vi.fn()
		const next = saveLayout(api, 'anna', withTooltips(true), { onConflict })
		await vi.advanceTimersByTimeAsync(500)
		await expect(next).resolves.toBe(true)
		expect(onConflict).not.toHaveBeenCalled()
		expect(api.kept.rev).toBe(9)
	})

	it('tells two saves with the same count apart', async () => {
		vi.useFakeTimers()
		const api = box({ ...withTooltips(true), rev: 4, nonce: 'aaa' })
		await loadLayout(api, 'anna')
		// another device saved its own rev 4 meanwhile
		const other = { ...withTooltips(false), rev: 4, nonce: 'bbb' }
		api.put(other)
		const onConflict = vi.fn()
		const done = saveLayout(api, 'anna', withTooltips(true), { onConflict })
		await vi.advanceTimersByTimeAsync(500)
		await expect(done).resolves.toBe('conflict')
		expect(onConflict).toHaveBeenCalledWith(other, { quiet: false })
	})

	it('drops a save still waiting when the account signs out', async () => {
		vi.useFakeTimers()
		const api = box({ ...withTooltips(true), rev: 1 })
		await loadLayout(api, 'anna')
		const done = saveLayout(api, 'anna', withTooltips(false))
		forgetDesktop()
		await vi.advanceTimersByTimeAsync(1000)
		await expect(done).resolves.toBe(false)
		expect(api.users.setCustomStorage).not.toHaveBeenCalled()
	})

	it('drops a save waiting behind another when the account signs out meanwhile', async () => {
		vi.useFakeTimers()
		const api = box({ ...withTooltips(true), rev: 1 })
		await loadLayout(api, 'anna')
		let answer
		api.users.setCustomStorage.mockImplementationOnce(() => new Promise((resolve) => {
			answer = resolve
		}))
		const first = saveLayout(api, 'anna', withTooltips(false))
		await vi.advanceTimersByTimeAsync(500)
		// the second leaves its half second while the first is still being written
		const second = saveLayout(api, 'anna', withTooltips(true))
		await vi.advanceTimersByTimeAsync(500)
		forgetDesktop()
		answer({ data: { success: 200 } })
		await first
		await expect(second).resolves.toBe(false)
		expect(api.users.setCustomStorage).toHaveBeenCalledTimes(1)
	})

	it('drops a change made on a layout the box no longer keeps, with the save that found out', async () => {
		vi.useFakeTimers()
		const api = box({ ...withTooltips(true), rev: 1 })
		await loadLayout(api, 'anna')
		api.put({ ...withTooltips(false), rev: 2, nonce: 'other' })
		let answer
		api.users.getCustomStorage.mockImplementationOnce(() => new Promise((resolve) => {
			answer = resolve
		}))
		const first = saveLayout(api, 'anna', withTooltips(true))
		await vi.advanceTimersByTimeAsync(500)
		// a second change, made before the box's answer, on the same superseded layout
		const second = saveLayout(api, 'anna', { ...withTooltips(true), theme: 'dusk' })
		answer({ data: { success: 200, data: { ...withTooltips(false), rev: 2, nonce: 'other' } } })
		await expect(first).resolves.toBe('conflict')
		await expect(second).resolves.toBe('conflict')
		await vi.advanceTimersByTimeAsync(1000)
		expect(api.users.setCustomStorage).not.toHaveBeenCalled()
	})

	it('does not call a save dropped at sign-out a refusal', async () => {
		vi.useFakeTimers()
		const api = box({ ...withTooltips(true), rev: 1 })
		await loadLayout(api, 'anna')
		const onRefused = vi.fn()
		const saver = createSaver(api, 'anna', { onRefused })
		saver.markRead()
		saver.save(withTooltips(false))
		forgetDesktop()
		await vi.advanceTimersByTimeAsync(1000)
		expect(onRefused).not.toHaveBeenCalled()
		expect(api.users.setCustomStorage).not.toHaveBeenCalled()
	})

	it('sends nothing for an account that signed out while the box was being asked', async () => {
		vi.useFakeTimers()
		const api = box({ ...withTooltips(true), rev: 1 })
		await loadLayout(api, 'anna')
		let answer
		api.users.getCustomStorage.mockImplementationOnce(() => new Promise((resolve) => {
			answer = resolve
		}))
		const done = saveLayout(api, 'anna', withTooltips(false))
		await vi.advanceTimersByTimeAsync(500)
		forgetDesktop()
		answer({ data: { success: 200, data: { ...withTooltips(true), rev: 1 } } })
		await expect(done).resolves.toBe(false)
		expect(api.users.setCustomStorage).not.toHaveBeenCalled()
	})

	it('goes on saving after the desktop\'s own conflict handler throws', async () => {
		vi.useFakeTimers()
		const api = box({ ...withTooltips(true), rev: 1 })
		await loadLayout(api, 'anna')
		api.put({ ...withTooltips(false), rev: 2 })
		const first = saveLayout(api, 'anna', withTooltips(true), { onConflict: () => {
			throw new Error('boom')
		} })
		await vi.advanceTimersByTimeAsync(500)
		await expect(first).resolves.toBe('conflict')
		const second = saveLayout(api, 'anna', withTooltips(true))
		await vi.advanceTimersByTimeAsync(500)
		await expect(second).resolves.toBe(true)
	})
})

describe('what the second review of part 1 found', () => {
	it('neither reads nor saves over a value too long to be a desktop', async () => {
		vi.useFakeTimers()
		localStorage.setItem('access_token', 'token-1')
		const huge = JSON.stringify({ version: 2, rev: 7, padding: 'x'.repeat(600 * 1024) })
		const api = box(huge)
		await expect(loadLayout(api, 'anna')).resolves.toMatchObject({ source: 'newer' })
		const done = saveLayout(api, 'anna', withTooltips(false))
		await vi.advanceTimersByTimeAsync(500)
		await expect(done).resolves.toBe('conflict')
		saveLayout(api, 'anna', withTooltips(true))
		expect(flushLayout('anna', vi.fn())).toBe(false)
		await vi.advanceTimersByTimeAsync(500)
		expect(api.users.setCustomStorage).not.toHaveBeenCalled()
		expect(api.kept).toBe(huge)
	})

	it('drops a change already waiting behind the save that finds the box changed', async () => {
		vi.useFakeTimers()
		const api = box({ ...withTooltips(true), rev: 1 })
		await loadLayout(api, 'anna')
		const remote = { ...withTooltips(false), rev: 2, nonce: 'other' }
		api.put(remote)
		let answer
		api.users.getCustomStorage.mockImplementationOnce(() => new Promise((resolve) => {
			answer = resolve
		}))
		const first = saveLayout(api, 'anna', withTooltips(true))
		await vi.advanceTimersByTimeAsync(500)
		// the second leaves its half second too, and waits for the first
		const second = saveLayout(api, 'anna', { ...withTooltips(true), theme: 'dusk' })
		await vi.advanceTimersByTimeAsync(500)
		answer({ data: { success: 200, data: remote } })
		await expect(first).resolves.toBe('conflict')
		await expect(second).resolves.toBe('conflict')
		expect(api.users.setCustomStorage).not.toHaveBeenCalled()
		expect(api.kept).toEqual(remote)
		// a change made on the layout handed over saves
		const third = saveLayout(api, 'anna', { ...remote, tooltips: true })
		await vi.advanceTimersByTimeAsync(500)
		await expect(third).resolves.toBe(true)
	})
})
