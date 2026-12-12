// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import cleanup from './cleanup.js'
import { instance } from './service.js'

// service.js wires its 401 interceptor to the router and the store; neither is exercised here.
vi.mock('@/router', () => ({ default: { replace() {} } }))
vi.mock('@/store', () => ({ default: { commit() {} } }))

// A fake adapter sees the request as XHR would.
const adapter = vi.fn(config => Promise.resolve({ data: {}, status: 200, statusText: 'OK', headers: {}, config }))
instance.defaults.adapter = adapter

const sent = () => adapter.mock.calls[0][0]

// The box reads the image to keep from the query of both requests: a DELETE through api.delete
// sends its second argument as a body, which the box never looks at.
describe('keeping an image out of the cleanup', () => {
	beforeEach(() => adapter.mockClear())

	it('puts the id in the query of the request that keeps it', async () => {
		await cleanup.keepImage('sha256:abc')

		expect(sent().method).toBe('put')
		expect(sent().url).toBe('/v2/app_management/cleanup/kept')
		expect(sent().params).toEqual({ id: 'sha256:abc' })
	})

	it('puts the id in the query of the request that stops keeping it, and sends no body', async () => {
		await cleanup.stopKeepingImage('sha256:abc')

		expect(sent().method).toBe('delete')
		expect(sent().url).toBe('/v2/app_management/cleanup/kept?id=sha256%3Aabc')
		expect(sent().data).toBeUndefined()
	})
})
