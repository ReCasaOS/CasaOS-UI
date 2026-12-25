// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAppUsage } from './apps'

vi.mock('@/service/stats', () => ({ statsApi: { list: vi.fn() } }))
const { statsApi } = await import('@/service/stats')

const raw = { items: [
	{ id: 'c1', kind: 'app-container', app: 'frigate', name: 'frigate', state: 'running', cpu_percent: 12, memory_used: 1500, memory_limit: 4000 },
	{ id: 'c2', kind: 'app-container', app: 'frigate', name: 'go2rtc', state: 'running', cpu_percent: 6, memory_used: 650, memory_limit: 4000 },
	{ id: 'c3', kind: 'app-container', app: 'jellyfin', name: 'jellyfin', state: 'running', cpu_percent: 4, memory_used: 820, memory_limit: 0 },
	{ id: 'c4', kind: 'app-container', app: 'stremio', name: 'stremio', state: 'stopped', cpu_percent: 0, memory_used: 0, memory_limit: 0 },
] }

function usage({ canWrite = true } = {}) {
	const setComposeAppStatus = vi.fn(async () => ({}))
	const vm = { $t: key => key, $store: { getters: { canWrite } }, $openAPI: { appManagement: { compose: { setComposeAppStatus } } } }
	return { apps: createAppUsage(vm), setComposeAppStatus }
}

beforeEach(() => {
	vi.useFakeTimers()
	statsApi.list.mockReset()
	// as the real client: the body itself, unwrapped (service/stats.js)
	statsApi.list.mockResolvedValue(raw)
})
afterEach(() => vi.useRealTimers())

describe('what each app uses', () => {
	it('adds up the containers of one app, most memory first', async () => {
		const { apps } = usage()
		apps.start(30000)
		await vi.dynamicImportSettled()
		await vi.advanceTimersByTimeAsync(0)
		expect(apps.items.map(item => [item.name, item.memory, item.cpu])).toEqual([
			['frigate', 2150, 18],
			['jellyfin', 820, 4],
			['stremio', 0, 0],
		])
		expect(apps.items[2].state).toBe('stopped')
		apps.stop()
	})

	it('asks nothing for an account that may not manage apps', async () => {
		const { apps } = usage({ canWrite: false })
		apps.start(30000)
		await vi.advanceTimersByTimeAsync(60000)
		expect(statsApi.list).not.toHaveBeenCalled()
		expect(apps.items).toEqual([])
	})
})

describe('restarting an app', () => {
	it('asks the box once however often it is pressed', async () => {
		const { apps, setComposeAppStatus } = usage()
		apps.restart('frigate')
		apps.restart('frigate')
		expect(setComposeAppStatus).toHaveBeenCalledTimes(1)
		expect(setComposeAppStatus).toHaveBeenCalledWith('frigate', 'restart')
		expect(apps.restarting.has('frigate')).toBe(true)
		apps.onRestartEnd('frigate')
		expect(apps.restarting.has('frigate')).toBe(false)
	})

	it('recreates through the same state, asking the box for recreate', () => {
		const { apps, setComposeAppStatus } = usage()
		apps.restart('frigate', 'recreate')
		expect(setComposeAppStatus).toHaveBeenCalledWith('frigate', 'recreate')
		expect(apps.restarting.has('frigate')).toBe(true)
		expect(apps.recreating.has('frigate')).toBe(true)
		apps.onRestartEnd('frigate')
		expect(apps.restarting.has('frigate')).toBe(false)
		expect(apps.recreating.has('frigate')).toBe(false)
	})

	it('says the box needs an update when it does not know recreate', async () => {
		const { apps, setComposeAppStatus } = usage()
		setComposeAppStatus.mockRejectedValue({ response: { status: 400, data: { message: 'invalid compose app status' } } })
		await apps.restart('frigate', 'recreate')
		expect(apps.error.frigate).toBe('This box is too old for Recreate: update the box first.')
	})

	it('says why a restart failed', () => {
		const { apps } = usage()
		apps.restart('frigate')
		apps.onRestartError('frigate', 'port in use')
		expect(apps.restarting.has('frigate')).toBe(false)
		expect(apps.error.frigate).toBe('port in use')
	})

	it('restarts nothing for an account that may not manage apps', () => {
		const { apps, setComposeAppStatus } = usage({ canWrite: false })
		apps.restart('frigate')
		expect(setComposeAppStatus).not.toHaveBeenCalled()
	})

	it('stops saying Restarting after two minutes without word from the box', async () => {
		const { apps } = usage()
		await apps.restart('frigate')
		expect(apps.restarting.has('frigate')).toBe(true)
		await vi.advanceTimersByTimeAsync(120000)
		expect(apps.restarting.has('frigate')).toBe(false)
	})

	it('a first restart that ended does not cut a second one short', async () => {
		const { apps } = usage()
		await apps.restart('frigate')
		await vi.advanceTimersByTimeAsync(10000)
		apps.onRestartEnd('frigate')
		await vi.advanceTimersByTimeAsync(90000)
		await apps.restart('frigate')
		// two minutes after the first restart, twenty seconds into the second
		await vi.advanceTimersByTimeAsync(20000)
		expect(apps.restarting.has('frigate')).toBe(true)
		await vi.advanceTimersByTimeAsync(100000)
		expect(apps.restarting.has('frigate')).toBe(false)
	})
})
