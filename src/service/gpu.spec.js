// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import gpu from './gpu.js'
import { instance } from './service.js'

vi.mock('@/router', () => ({ default: { replace() {} } }))
vi.mock('@/store', () => ({ default: { commit() {} } }))

// A fake adapter sees the request as XHR would.
const adapter = vi.fn(config => Promise.resolve({ data: { data: {} }, status: 200, statusText: 'OK', headers: {}, config }))
instance.defaults.adapter = adapter

const sent = () => adapter.mock.calls[0][0]

describe('gpu client', () => {
	beforeEach(() => adapter.mockClear())

	it('asks AppManagement for the host alone when no app is given', async () => {
		await gpu.get()
		expect(sent().method).toBe('get')
		expect(sent().url).toBe('/v2/app_management/gpu')
		expect(instance.getUri(sent())).toBe('/v2/app_management/gpu')
	})

	it('names the app in the query as `app`, which is what the route reads', async () => {
		await gpu.get('jellyfin')
		expect(sent().params).toEqual({ app: 'jellyfin' })
		expect(instance.getUri(sent())).toBe('/v2/app_management/gpu?app=jellyfin')
	})
})
