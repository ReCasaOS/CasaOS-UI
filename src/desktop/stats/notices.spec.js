// @vitest-environment happy-dom

import { beforeEach, describe, expect, it } from 'vitest'
import { createNotices, MAX_NOTICES } from './notices'

beforeEach(() => localStorage.clear())

describe('the notices of an account', () => {
	it('keeps the newest first, unread until seen', () => {
		const notices = createNotices('anna', () => 1000)
		notices.add({ kind: 'app-stopped', subject: 'jellyfin', words: '{app} stopped', params: { app: 'Jellyfin' }, level: 'warn' })
		notices.add({ kind: 'disk-full', subject: 'box', words: 'Storage almost full', params: {}, level: 'warn' })
		expect(notices.list.map(n => n.kind)).toEqual(['disk-full', 'app-stopped'])
		expect(notices.unread).toBe(2)
		notices.markRead()
		expect(notices.unread).toBe(0)
	})

	it('groups the same thing happening again, counting it', () => {
		let t = 1000
		const notices = createNotices('anna', () => t)
		notices.add({ kind: 'app-restarted', subject: 'jellyfin', words: '{app} restarted', params: { app: 'Jellyfin' } })
		t = 2000
		notices.add({ kind: 'app-restarted', subject: 'jellyfin', words: '{app} restarted', params: { app: 'Jellyfin' } })
		expect(notices.list).toHaveLength(1)
		expect(notices.list[0]).toMatchObject({ count: 2, at: 2000 })
	})

	it('takes in the newer version of a notice another tab counted again, and does not write the old one back', () => {
		const first = createNotices('anna', () => 1000)
		first.add({ kind: 'x', subject: 'a', words: 'x', params: {} })
		const second = createNotices('anna', () => 2000)
		second.add({ kind: 'x', subject: 'a', words: 'x', params: {} })
		first.markRead()
		expect(first.list[0]).toMatchObject({ count: 2, at: 2000 })
		expect(JSON.parse(localStorage.getItem('recasaos.desktop.notices.anna')).list[0].count).toBe(2)
		first.stop()
		second.stop()
	})

	it('keeps at most a hundred', () => {
		const notices = createNotices('anna', () => 1)
		for (let i = 0; i < MAX_NOTICES + 20; i++)
			notices.add({ kind: 'x', subject: String(i), words: 'x', params: {} })
		expect(notices.list).toHaveLength(MAX_NOTICES)
		expect(notices.list[0].subject).toBe(String(MAX_NOTICES + 19))
	})

	it('remembers them in this browser for this account only', () => {
		createNotices('anna', () => 1).add({ kind: 'x', subject: 'a', words: 'x', params: {} })
		expect(createNotices('anna', () => 1).list).toHaveLength(1)
		expect(createNotices('omar', () => 1).list).toHaveLength(0)
	})

	it('shows what another tab of this browser added or read', () => {
		const here = createNotices('anna', () => 1000)
		const there = createNotices('anna', () => 2000)
		there.add({ kind: 'app-stopped', subject: 'jellyfin', words: '{app} stopped' })
		window.dispatchEvent(new StorageEvent('storage', { key: 'recasaos.desktop.notices.anna' }))
		expect(here.list.map(notice => notice.id)).toEqual(['app-stopped:jellyfin'])
		there.markRead()
		window.dispatchEvent(new StorageEvent('storage', { key: 'recasaos.desktop.notices.anna' }))
		expect(here.unread).toBe(0)
		here.stop()
		there.stop()
	})

	it('counts a notice taken in from another tab even when the same one is then kept quiet', () => {
		const here = createNotices('anna', () => 3000)
		const there = createNotices('anna', () => 2000)
		there.add({ kind: 'storage-full', subject: 'box', words: 'Storage full' })
		// no storage event reached this tab yet
		here.add({ kind: 'storage-full', subject: 'box', words: 'Storage full' }, { quietFor: 60000 })
		expect(here.list).toHaveLength(1)
		expect(here.unread).toBe(1)
		here.stop()
		there.stop()
	})

	it('does not write over a notice another tab added meanwhile', () => {
		const here = createNotices('anna', () => 1000)
		const there = createNotices('anna', () => 2000)
		there.add({ kind: 'app-stopped', subject: 'jellyfin', words: '{app} stopped' })
		// no storage event reached this tab yet
		here.add({ kind: 'app-started', subject: 'frigate', words: '{app} started' })
		expect(JSON.parse(localStorage.getItem('recasaos.desktop.notices.anna')).list.map(notice => notice.id).sort()).toEqual(['app-started:frigate', 'app-stopped:jellyfin'])
		here.stop()
		there.stop()
	})
})
