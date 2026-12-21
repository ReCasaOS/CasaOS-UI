// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import networkAddress from './networkAddress.js'
import { instance } from './service.js'

// service.js wires its 401 interceptor to the router and the store; neither is exercised here.
vi.mock('@/router', () => ({ default: { replace() {} } }))
vi.mock('@/store', () => ({ default: { commit() {} } }))

const adapter = vi.fn(config => Promise.resolve({ data: {}, status: 200, statusText: 'OK', headers: {}, config }))
instance.defaults.adapter = adapter

const sent = () => adapter.mock.calls[0][0]

describe('the address routes of the box', () => {
	beforeEach(() => adapter.mockClear())

	it('reads the cards and the last trial', async () => {
		await networkAddress.list()
		await networkAddress.last()

		expect(adapter.mock.calls.map(([c]) => [c.method, c.url])).toEqual([
			['get', '/v1/sys/network/ipv4'],
			['get', '/v1/sys/network/ipv4/last'],
		])
	})

	it('applies to one card, its name escaped in the path', async () => {
		await networkAddress.apply('eth 0/1', { method: 'dhcp' })

		expect(sent().method).toBe('post')
		expect(sent().url).toBe('/v1/sys/network/ipv4/eth%200%2F1/apply')
		expect(JSON.parse(sent().data)).toEqual({ method: 'dhcp' })
	})

	it('sends the id and the code in the body of the trial routes, never in the address', async () => {
		await networkAddress.status('t-1', 'c0de')
		await networkAddress.keep('t-1', 'c0de')

		for (const [config] of adapter.mock.calls) {
			expect(config.method).toBe('post')
			expect(config.url).not.toContain('c0de')
			expect(JSON.parse(config.data)).toEqual({ id: 't-1', code: 'c0de' })
		}
		expect(adapter.mock.calls.map(([c]) => c.url)).toEqual(['/v1/sys/network/ipv4/trial/status', '/v1/sys/network/ipv4/trial/keep'])
	})

	it('asks to go back to the old setting', async () => {
		await networkAddress.revert()

		expect(sent().method).toBe('post')
		expect(sent().url).toBe('/v1/sys/network/ipv4/revert')
	})
})
