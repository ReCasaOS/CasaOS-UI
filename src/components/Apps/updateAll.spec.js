import { describe, expect, it } from 'vitest'
import { copyRoomSentence, describeService, runSummary, STATE_LABELS } from './updateAll'

// ReCasaOS/CasaOS#307: a 51.58 MB copy refused with 36 GB free said only "51.58 MB needed"
describe('why the copy before an update has no room', () => {
	it('names the disk, what is free and what must stay free', () => {
		const why = copyRoomSentence({ fits: false, bytes: 54086123, disk: '/DATA', free: 36 * 1024 ** 3, keep: 100 * 1024 ** 3 }, 54086123)
		expect(why.message).toBe('Not enough room on {disk} for the copy before the update: it needs {size}, {free} is free and {keep} must stay free.')
		expect(why.params).toEqual({ disk: '/DATA', size: '51.58 MB', free: '36 GB', keep: '100 GB' })
	})

	it('says the room could not be measured, never that it is short', () => {
		const why = copyRoomSentence({ fits: false, bytes: 0, error: 'statfs /DATA: permission denied' }, 0)
		expect(why.message).toBe('The room for the copy before the update could not be measured: {reason}.')
		expect(why.params).toEqual({ reason: 'statfs /DATA: permission denied' })
	})

	it('says only the size for an older box, which measures nothing more', () => {
		expect(copyRoomSentence({ fits: false, bytes: 2 * 1024 ** 3 }, 2 * 1024 ** 3).params).toEqual({ size: '2 GB' })
		expect(copyRoomSentence(undefined, 5 * 1024 ** 3).message).toBe('No room for the copy before the update ({size} needed).')
	})
})

describe('what an update would do, said per service', () => {
	it('names the image the catalogue moves to', () => {
		const line = describeService({ kind: 'catalogue' }, { name: 'web', from: 'nginx:1.25', to: 'nginx:1.27' })
		expect(line.params).toEqual({ service: 'web', from: 'nginx:1.25', to: 'nginx:1.27' })
		expect(line.message).toContain('{from} → {to}')
	})

	it('says a newer build is waiting when the tag stays the same', () => {
		const line = describeService({ kind: 'image' }, { name: 'app', from: 'x:latest', to: 'x:latest' })
		expect(line.message).toContain('newer build')
		expect(line.params).toEqual({ service: 'app', image: 'x:latest' })
	})
})

describe('where a run stands', () => {
	const apps = [
		{ id: 'a', state: 'updated' },
		{ id: 'b', state: 'current', message: 'is up to date' },
		{ id: 'c', state: 'updating' },
		{ id: 'd', state: 'queued' },
	]

	it('counts what is done while it runs', () => {
		expect(runSummary({ apps })).toEqual({ message: '{done} of {total} done', params: { done: 2, total: 4 } })
	})

	it('tells updated from current from failed once it is over', () => {
		const finished = { finished_at: '2026-09-14T08:00:00Z', apps: [...apps.slice(0, 2), { id: 'c', state: 'failed', message: 'no' }, { id: 'd', state: 'updated' }] }
		expect(runSummary(finished).params).toEqual({ updated: 2, current: 1, failed: 1 })
	})

	it('counts a blocked app as done while it runs', () => {
		expect(runSummary({ apps: [...apps, { id: 'e', state: 'blocked' }] }).params).toEqual({ done: 3, total: 5 })
	})

	it('adds the blocked count once it is over, only when something is blocked', () => {
		const finished = { finished_at: 'x', apps: [{ id: 'a', state: 'updated' }, { id: 'b', state: 'blocked' }] }
		expect(runSummary(finished)).toEqual({
			message: 'Done: {updated} updated, {current} already current, {failed} failed, {blocked} blocked.',
			params: { updated: 1, current: 0, failed: 0, blocked: 1 },
		})
		expect(runSummary({ finished_at: 'x', apps: [{ id: 'a', state: 'updated' }] }).message).toBe('Done: {updated} updated, {current} already current, {failed} failed.')
	})

	it('survives nothing at all', () => {
		expect(runSummary(null).params).toEqual({ done: 0, total: 0 })
	})
})

it('labels the blocked state', () => {
	expect(STATE_LABELS.blocked).toBe('blocked')
})

it('labels the app left as it is for want of room for its copy, and counts it done', () => {
	expect(STATE_LABELS.no_copy_room).toBe('not updated: no room for the copy')
	expect(runSummary({ apps: [{ id: 'a', state: 'no_copy_room' }, { id: 'b', state: 'queued' }] }).params).toEqual({ done: 1, total: 2 })
})
