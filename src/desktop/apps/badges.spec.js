// @vitest-environment happy-dom

import { describe, expect, it } from 'vitest'
import { badgeFor } from './badges'

const app = (extra = {}) => ({ ref: 'jellyfin', title: 'Jellyfin', kind: 'app', status: 'running', raw: { name: 'jellyfin' }, ...extra })
const none = { canWrite: true, updating: new Set(), restarting: new Set() }

describe('the badge on an app\'s icon', () => {
	it('is nothing for a running app that is up to date', () => {
		expect(badgeFor(app(), none)).toBe(null)
	})

	it('says an app is stopped, to everyone', () => {
		expect(badgeFor(app({ status: 'stopped' }), { ...none, canWrite: false })).toEqual({ kind: 'stopped', words: '{app} is stopped' })
	})

	it('says an update is ready, to an owner only, unless its checks are off', () => {
		const ready = app({ raw: { name: 'jellyfin', update_available: true } })
		expect(badgeFor(ready, none)).toEqual({ kind: 'update', words: 'An update is ready for {app}' })
		expect(badgeFor(ready, { ...none, canWrite: false })).toBe(null)
		expect(badgeFor(app({ raw: { name: 'jellyfin', update_available: true, update_checks_off: true } }), none)).toBe(null)
	})

	it('says a recreated app is being recreated, not restarted', () => {
		const both = { ...none, restarting: new Set(['jellyfin']), recreating: new Set(['jellyfin']) }
		expect(badgeFor(app({ status: 'running' }), both)).toEqual({ kind: 'busy', words: '{app} is being recreated' })
	})

	it('says an app is restarting or updating, before anything else', () => {
		expect(badgeFor(app({ status: 'stopped' }), { ...none, restarting: new Set(['jellyfin']) })).toEqual({ kind: 'busy', words: '{app} is restarting' })
		expect(badgeFor(app(), { ...none, updating: new Set(['jellyfin']) })).toEqual({ kind: 'busy', words: '{app} is updating' })
	})

	it('adds the state of the app\'s backups, beside its own', () => {
		const backups = [{ app: 'jellyfin', destination: 'nas', state: 'failed', last_error: 'disk full' }]
		expect(badgeFor(app(), { ...none, backups })).toEqual({ backup: { kind: 'failed', title: 'Backup failed: disk full' } })
		expect(badgeFor(app({ status: 'stopped' }), { ...none, backups })).toMatchObject({ kind: 'stopped', backup: { kind: 'failed' } })
		expect(badgeFor(app({ ref: 'frigate' }), { ...none, backups })).toBe(null)
	})

	it('says whether the address of a watched link answers, to the owner', () => {
		const t = key => key
		const link = { ref: 'link:nas', kind: 'link', title: 'Nas', raw: { name: 'nas', hostname: 'http://NAS:80' } }
		const seen = extra => badgeFor(link, { ...none, t, monitors: [{ id: 'm1', url: 'http://nas/', checked: '2026-12-20T10:00:00Z', ...extra }] })
		expect(seen({ status: 'up', code: 200, ms: 5 })).toEqual({ kind: 'link-ok', said: 'Online' })
		// its own monitor, not an earlier one of the same address made in Settings
		const twice = [{ id: 'other', url: 'http://nas/', checked: '2026-12-20T10:00:00Z', status: 'down' }, { id: 'm1', url: 'http://nas/', checked: '2026-12-20T10:00:00Z', status: 'up', code: 200 }]
		expect(badgeFor({ ...link, raw: { ...link.raw, monitor_id: 'm1' } }, { ...none, t, monitors: twice }).kind).toBe('link-ok')
		expect(seen({ status: 'down', since: '' })).toEqual({ kind: 'link-danger', said: 'Unreachable' })
		expect(seen({ status: 'up', code: 500, error: 'x' })).toEqual({ kind: 'link-warning', said: 'Answered {code}' })
		expect(seen({ status: 'pending', checked: '' })).toEqual({ kind: 'link-none', said: 'Pending' })
		expect(badgeFor(link, { ...none, t, monitors: [] })).toBe(null)
		// an account that is not the owner's gets no list
		expect(badgeFor(link, { ...none, t })).toBe(null)
	})

	it('says an app is stopped for the backup of another, and only while it is stopped', () => {
		const t = (text, values = {}) => text.replace('{app}', values.app)
		const context = { ...none, stoppedFor: { jellyfin: 'redis', frigate: '' }, t }
		expect(badgeFor(app({ status: 'stopped' }), context)).toEqual({ kind: 'stopped', words: '{app} is stopped', said: 'Stopped during the backup of redis' })
		expect(badgeFor(app({ ref: 'frigate', status: 'stopped' }), context).said).toBe('Stopped during the backup of another app')
		expect(badgeFor(app(), context)).toBe(null)
		expect(badgeFor(app({ ref: 'blog', status: 'stopped' }), context).said).toBeUndefined()
	})

	it('puts no badge on links and tools', () => {
		expect(badgeFor({ ref: 'link:wiki', kind: 'link', status: 'stopped', raw: {} }, none)).toBe(null)
		expect(badgeFor({ ref: 'tool:files', kind: 'tool', status: 'running', raw: {} }, none)).toBe(null)
	})
})
