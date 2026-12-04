// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { instance } from './service.js'
import webFrame from './webFrame.js'

vi.mock('@/router', () => ({ default: { replace() {} } }))
vi.mock('@/store', () => ({ default: { commit() {} } }))

// A fake adapter sees the request as XHR would.
const adapter = vi.fn(config => Promise.resolve({ data: { data: {} }, status: 200, statusText: 'OK', headers: {}, config }))
instance.defaults.adapter = adapter

const sent = () => adapter.mock.calls[0][0]

describe('web frame client', () => {
	beforeEach(() => adapter.mockClear())

	it('names the address and the dashboard\'s origin in the query as `url` and `origin`, both required by the route', async () => {
		await webFrame.check('https://box.local:8443/nifi', 'http://box.local')
		expect(sent().method).toBe('get')
		expect(sent().params).toEqual({ url: 'https://box.local:8443/nifi', origin: 'http://box.local' })
		expect(instance.getUri(sent())).toBe('/v2/app_management/web/frame-check?url=https:%2F%2Fbox.local:8443%2Fnifi&origin=http:%2F%2Fbox.local')
	})
})
