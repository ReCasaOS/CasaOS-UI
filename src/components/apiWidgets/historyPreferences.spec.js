// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { historyCapabilities, widgetHistory } from '@/service/widgetHistory'
import { capability, CHART_KEY, clearHistorySession, historyFor, historySession, preference, readPreferences, savePreference } from './historyPreferences'

vi.mock('@/service/widgetHistory', () => ({ historyCapabilities: vi.fn(), historyConfig: vi.fn(), widgetHistory: vi.fn() }))

const store = { state: { user: { username: 'owner' }, roleConfirmed: true }, getters: { isAdmin: true } }
const name = 'custom:ab12cd34'
const id = 'a'.repeat(32)
const reply = data => ({ status: 200, data: { success: 200, data } })
beforeEach(() => {
	clearHistorySession()
	vi.clearAllMocks()
	localStorage.setItem('user', JSON.stringify(store.state.user))
	localStorage.setItem('access_token', 'owner-token')
})
describe('server account chart preferences', () => {
	it('distinguishes unsaved and unreadable preferences', () => {
		expect(readPreferences(reply(''))).toEqual({ version: 1, widgets: {} })
		expect(() => readPreferences(reply({ version: 2, widgets: {} }))).toThrow()
		expect(() => readPreferences({ status: 503 })).toThrow()
		expect(preference({}, name)).toEqual({ range: '24h', series: [], primary: '', inline: false })
	})
	it('writes only the chart key and merges against a fresh server copy', async () => {
		let recorded = { version: 1, other: 'keep', widgets: { 'custom:zz99zz99': { range: '1h' }, [name]: { future: 'keep' } } }
		const users = {
			getCustomStorage: vi.fn(async () => reply(recorded)),
			setCustomStorage: vi.fn(async (_, value) => {
				recorded = value
				return reply(value)
			}),
		}
		const scope = historySession(store)
		await Promise.all([savePreference(scope, users, name, { series: [id], primary: id }), savePreference(scope, users, name, { inline: true, range: '7d' })])
		expect(users.getCustomStorage.mock.calls).toEqual([[CHART_KEY], [CHART_KEY]])
		expect(users.setCustomStorage.mock.calls.every(([key]) => key === CHART_KEY)).toBe(true)
		expect(recorded).toEqual({
			version: 1,
			other: 'keep',
			widgets: { 'custom:zz99zz99': { range: '1h' }, [name]: { future: 'keep', range: '7d', series: [id], primary: id, inline: true } },
		})
	})
	it('never writes if the preference read fails or another account signed in', async () => {
		const users = { getCustomStorage: vi.fn(async () => reply({ version: 2 })), setCustomStorage: vi.fn() }
		const scope = historySession(store)
		await expect(savePreference(scope, users, name, {})).rejects.toThrow()
		localStorage.setItem('access_token', 'other-token')
		await expect(savePreference(scope, users, name, {})).rejects.toThrow()
		expect(users.setCustomStorage).not.toHaveBeenCalled()
	})
	it('releases the deleted widget preference without touching other entries', async () => {
		const other = { 'custom:zz99zz99': { range: '7d' } }
		const users = {
			getCustomStorage: vi.fn(async () => reply({ version: 1, widgets: { ...other, [name]: { range: '1h' } } })),
			setCustomStorage: vi.fn(async (_, value) => reply(value)),
		}
		await savePreference(historySession(store), users, name, null)
		expect(users.setCustomStorage).toHaveBeenCalledWith(CHART_KEY, { version: 1, widgets: other })
	})
	it('shares matching requests and discards results after logout', async () => {
		let done
		widgetHistory.mockImplementation(() => new Promise((resolve) => {
			done = resolve
		}))
		const scope = historySession(store)
		const first = historyFor(scope, 'ab12cd34', 7, [id], '24h', 36)
		const second = historyFor(scope, 'ab12cd34', 7, [id], '24h', 36)
		expect(first).toBe(second)
		await Promise.resolve()
		expect(widgetHistory).toHaveBeenCalledTimes(1)
		clearHistorySession()
		done({ data: {} })
		await expect(first).rejects.toThrow()
	})
	it('hides unsupported core capabilities and forbids unconfirmed users', async () => {
		const scope = historySession(store)
		historyCapabilities.mockRejectedValueOnce({ status: 404 })
		expect(await capability(scope)).toBeNull()
		expect(await capability(scope)).toBeNull()
		expect(historyCapabilities).toHaveBeenCalledTimes(1)
		expect(historySession({ ...store, state: { ...store.state, roleConfirmed: false } })).toBe('')
	})
})
