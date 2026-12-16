import { describe, expect, it, vi } from 'vitest'
import { actionPlan, reached, reasonOf, runGroupAction } from './groupActions'

const app = (name, status = 'running', extra = {}) => ({ name, title: { en_us: name }, app_type: 'v2app', status, ...extra })
const link = { name: 'blog', app_type: 'LinkApp' }
const undeployed = app('site', '', { git: { deployed: false } })

describe('the actions on a whole group (CasaOS#327)', () => {
	it('asks the apps in the group\'s order, stops them the other way round, and leaves links out', () => {
		const items = [app('db'), link, app('web'), undeployed]
		expect(actionPlan(items, 'start').apps.map(a => a.name)).toEqual(['db', 'web'])
		expect(actionPlan(items, 'stop').apps.map(a => a.name)).toEqual(['web', 'db'])
		expect(actionPlan(items, 'restart').skipped).toEqual([link, undeployed])
	})

	it('waits for each app before the next, and goes on past one that fails', async () => {
		const asked = []
		const call = vi.fn(async (name) => {
			asked.push(`call ${name}`)
			if (name === 'web') {
				throw Object.assign(new Error('500'), { response: { data: { message: 'port 80 is taken' } } })
			}
		})
		const settled = vi.fn(async name => asked.push(`settled ${name}`))
		const lines = []
		await runGroupAction([app('db', 'exited'), app('web', 'exited'), app('cache', 'exited')], 'start', { call, settled }, lines)

		expect(asked).toEqual(['call db', 'settled db', 'call web', 'call cache', 'settled cache'])
		expect(lines.map(line => [line.name, line.state, line.reason])).toEqual([
			['db', 'done', ''],
			['web', 'failed', 'port 80 is taken'],
			['cache', 'done', ''],
		])
	})

	it('says an app that never got there failed, with why', async () => {
		const settled = vi.fn(() => Promise.reject(new Error('no answer')))
		const lines = await runGroupAction([app('db')], 'restart', { call: async () => {}, settled })
		expect(lines[0]).toMatchObject({ state: 'failed', reason: 'no answer' })
	})

	it('does not ask an app already where the action leads', async () => {
		const call = vi.fn(async () => {})
		const lines = await runGroupAction([app('db', 'running'), app('web', 'exited')], 'start', { call, settled: async () => {} })
		expect(call).toHaveBeenCalledTimes(1)
		expect(call).toHaveBeenCalledWith('web', 'start')
		expect(lines.map(line => line.state)).toEqual(['unchanged', 'done'])
	})

	it('reads the reason the box gave, or the error itself', () => {
		expect(reasonOf({ response: { data: { data: 'busy' } } })).toBe('busy')
		expect(reasonOf(new Error('Network Error'))).toBe('Network Error')
	})

	it('knows when an app got where the action leads', () => {
		expect(reached('stop', 'exited')).toBe(true)
		expect(reached('start', 'running')).toBe(true)
		expect(reached('restart', 'exited')).toBe(false)
	})
})
