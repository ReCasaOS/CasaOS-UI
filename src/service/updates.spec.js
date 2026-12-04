// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import updates from './updates.js'
import { instance } from './service.js'

vi.mock('@/router', () => ({ default: { replace() {} } }))
vi.mock('@/store', () => ({ default: { commit() {} } }))

// A fake adapter sees the request as XHR would.
const adapter = vi.fn(config => Promise.resolve({ data: { data: {} }, status: 200, statusText: 'OK', headers: {}, config }))
instance.defaults.adapter = adapter

const sent = () => adapter.mock.calls[0][0]

describe('updates client', () => {
	beforeEach(() => adapter.mockClear())

	it('asks for a freshly checked plan as `check=true`, with five minutes to answer', async () => {
		await updates.plan()
		expect(sent().method).toBe('get')
		expect(instance.getUri(sent())).toBe('/v2/app_management/compose/updates?check=true')
		expect(sent().timeout).toBe(5 * 60 * 1000)
	})

	it('reads the copy before an update without measuring the next one', async () => {
		await updates.getBeforeUpdate('jellyfin')
		expect(instance.getUri(sent())).toBe('/v2/app_management/before-update/jellyfin')
	})

	it('asks for the room of the next copy as `room=true`, which is what the route reads', async () => {
		await updates.getBeforeUpdate('jellyfin', true)
		expect(instance.getUri(sent())).toBe('/v2/app_management/before-update/jellyfin?room=true')
	})
})
