// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import vmApi from './api'
import { instance } from '@/service/service.js'

vi.mock('@/router', () => ({ default: { replace() {} } }))
vi.mock('@/store', () => ({ default: { commit() {} } }))

// A fake adapter sees the request as XHR would: the URI and the body that go out.
const adapter = vi.fn(config => Promise.resolve({ data: { data: {} }, status: 200, statusText: 'OK', headers: {}, config }))
instance.defaults.adapter = adapter

const sent = () => adapter.mock.calls[0][0]
const ADDRESS = '0000:01:00.0'

describe('the graphics card calls of the virtual machine service', () => {
	beforeEach(() => adapter.mockClear())

	it('reads the cards of the box', async () => {
		await vmApi.hostGPUs()
		expect(sent().method).toBe('get')
		expect(instance.getUri(sent())).toBe('/v2/virt_management/host/gpus')
	})

	it('keeps a card for virtual machines at its own segment, with the colons of its address raw', async () => {
		await vmApi.reserveGPU(ADDRESS, true)
		expect(sent().method).toBe('put')
		expect(instance.getUri(sent())).toBe('/v2/virt_management/host/gpus/0000:01:00.0')
		expect(JSON.parse(sent().data)).toEqual({ reserved: true })
	})

	it('gives a card back with reserved false', async () => {
		await vmApi.reserveGPU(ADDRESS, false)
		expect(JSON.parse(sent().data)).toEqual({ reserved: false })
	})

	it.each(['..', '../x', '0000%3A01%3A00.0', '0000:01:00.0/x', '0000:01:00.8', '', undefined])('sends no request for the address %s', (address) => {
		expect(() => vmApi.reserveGPU(address, true)).toThrow()
		expect(adapter).not.toHaveBeenCalled()
	})

	it('puts the whole list of a VM\'s cards', async () => {
		await vmApi.setGPUs('vm-1', [{ address: ADDRESS }])
		expect(sent().method).toBe('put')
		expect(instance.getUri(sent())).toBe('/v2/virt_management/vms/vm-1/gpus')
		expect(JSON.parse(sent().data)).toEqual({ devices: [{ address: ADDRESS }] })
	})
})
