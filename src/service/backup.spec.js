// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import backup from './backup.js'
import { instance } from './service.js'

// service.js wires its 401 interceptor to the router and the store; neither
// is exercised here.
vi.mock('@/router', () => ({ default: { replace() {} } }))
vi.mock('@/store', () => ({ default: { commit() {} } }))

const adapter = vi.fn(config => Promise.resolve({ data: { data: {} }, status: 200, statusText: 'OK', headers: {}, config }))
instance.defaults.adapter = adapter

const body = () => JSON.parse(adapter.mock.calls[0][0].data)

describe('saving a destination', () => {
	beforeEach(() => adapter.mockClear())

	it('sends the root without the spaces around it', async () => {
		await backup.saveDestination('offsite', 's3', {}, false, '', ' my-bucket ')
		expect(body().root).toBe('my-bucket')
	})

	it('sends no root when none was given, so the box keeps its own default', async () => {
		await backup.saveDestination('offsite', 's3', {})
		await backup.saveDestination('nas', 'sftp', {}, false, '', '   ')
		expect(body()).not.toHaveProperty('root')
		expect(JSON.parse(adapter.mock.calls[1][0].data)).not.toHaveProperty('root')
	})
})

describe('checking a restic repository', () => {
	beforeEach(() => adapter.mockClear())

	it('posts to the check of that destination', async () => {
		await backup.checkRestic('my nas')
		const request = adapter.mock.calls[0][0]
		expect(request.method).toBe('post')
		expect(request.url).toBe('/v2/app_management/backup/destinations/my%20nas/restic/check')
	})
})

describe('looking inside a backup, and putting some of it back', () => {
	beforeEach(() => adapter.mockClear())

	it('asks for one level of one backup, the path in the query', async () => {
		await backup.browse('my nas', 'blog', '2026-09-13T02-29-56Z', 'volumes/data')
		const request = adapter.mock.calls[0][0]
		expect(request.method).toBe('get')
		expect(request.url).toBe('/v2/app_management/backup/destinations/my%20nas/runs/blog/2026-09-13T02-29-56Z/files')
		expect(request.params).toEqual({ path: 'volumes/data' })
	})

	it('asks for the top of the backup with no path at all', async () => {
		await backup.browse('nas', 'blog', '2026-09-13T02-29-56Z')
		expect(adapter.mock.calls[0][0].params).toBeUndefined()
	})

	it('sends paths only when some were chosen, so a whole restore stays a whole restore', async () => {
		await backup.restore('nas', 'blog', 'stamp')
		expect(body()).toEqual({ destination: 'nas', app: 'blog', stamp: 'stamp' })

		adapter.mockClear()
		await backup.restore('nas', 'blog', 'stamp', ['volumes/data/a.txt'])
		expect(body()).toEqual({ destination: 'nas', app: 'blog', stamp: 'stamp', paths: ['volumes/data/a.txt'] })
	})

	it('says where chosen files go only when told', async () => {
		await backup.restore('nas', 'casaos-files', 'stamp', ['binds/1'], 'in_place')
		expect(body()).toEqual({ destination: 'nas', app: 'casaos-files', stamp: 'stamp', paths: ['binds/1'], into: 'in_place' })
	})
})

describe('the backups that run', () => {
	beforeEach(() => adapter.mockClear())

	it('reads them from GET /backup/running', async () => {
		await backup.getRunning()
		const config = adapter.mock.calls[0][0]
		expect(config.method).toBe('get')
		expect(config.url).toBe('/v2/app_management/backup/running')
	})

	it('stops one by its id', async () => {
		await backup.stopRunning('b 7')
		const config = adapter.mock.calls[0][0]
		expect(config.method).toBe('post')
		expect(config.url).toBe('/v2/app_management/backup/running/b%207/stop')
	})
})

describe('rebuilding the box', () => {
	beforeEach(() => adapter.mockClear())

	it('asks, starts, follows and closes on its own routes', async () => {
		await backup.checkRebuild('my nas')
		await backup.getRebuild()
		await backup.startRebuild({ destination: 'nas', box_stamp: 's', apps: [], allow_missing: [] })
		await backup.resumeRebuild()
		await backup.abortRebuild()
		await backup.closeRebuild()
		const sent = adapter.mock.calls.map(([request]) => `${request.method} ${request.url}`)
		expect(sent).toEqual([
			'get /v2/app_management/backup/rebuild/check',
			'get /v2/app_management/backup/rebuild',
			'post /v2/app_management/backup/rebuild',
			'post /v2/app_management/backup/rebuild/resume',
			'post /v2/app_management/backup/rebuild/abort',
			'delete /v2/app_management/backup/rebuild',
		])
		expect(adapter.mock.calls[0][0].params).toEqual({ destination: 'my nas' })
		// a manifest is read for each app: longer than the other calls are waited for
		expect(adapter.mock.calls[0][0].timeout).toBeGreaterThanOrEqual(600000)
		expect(JSON.parse(adapter.mock.calls[2][0].data).box_stamp).toBe('s')
	})
})
