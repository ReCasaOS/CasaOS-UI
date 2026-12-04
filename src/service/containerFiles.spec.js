// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import containerFiles from './containerFiles.js'
import { instance } from './service.js'

// service.js wires its 401 interceptor to the router and the store; neither
// is exercised here.
vi.mock('@/router', () => ({ default: { replace() {} } }))
vi.mock('@/store', () => ({ default: { commit() {} } }))

// A fake adapter sees the config exactly as XHR would: after transformRequest
// and after the headers are flattened.
const adapter = vi.fn(config => Promise.resolve({ data: {}, status: 200, statusText: 'OK', headers: {}, config }))
instance.defaults.adapter = adapter

const sent = () => adapter.mock.calls[0][0]

describe('containerFiles.upload', () => {
	beforeEach(() => adapter.mockClear())

	it('sends the file as a form, not as the JSON {"file":{}} the instance default would make of it', async () => {
		const file = new File(['hello'], 'a.txt')
		await containerFiles.upload('c1', '/a.txt', file, true)
		expect(sent().url).toBe('/v2/app_management/container/c1/files/upload')
		expect(sent().params).toEqual({ path: '/a.txt', replace: true })
		expect(sent().data).toBeInstanceOf(FormData)
		expect(sent().data.get('file')).toBe(file)
		expect(String(sent().headers['Content-Type'])).not.toContain('application/json')
	})
})
