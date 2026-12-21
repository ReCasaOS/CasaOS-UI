import { beforeEach, describe, expect, it, vi } from 'vitest'

const http = { get: vi.fn(), post: vi.fn(), delete: vi.fn() }
vi.mock('@/service/service.js', () => ({ api: http }))

const { default: multipassApi } = await import('./api')

const P = '/v2/multipass'

describe('the Multipass routes', () => {
	beforeEach(() => {
		vi.clearAllMocks()
	})

	it('reads status, images and instances', () => {
		multipassApi.status()
		multipassApi.images()
		multipassApi.instances()
		expect(http.get.mock.calls.map(call => call[0])).toEqual([`${P}/status`, `${P}/images`, `${P}/instances`])
	})

	it('installs, launches, acts and deletes', () => {
		multipassApi.install()
		multipassApi.launch({ name: 'lab', image: 'lts', cpus: 2, memory: '2G', disk: '10G' })
		multipassApi.action('lab', 'stop', true)
		multipassApi.remove('lab')
		expect(http.post).toHaveBeenCalledWith(`${P}/install`)
		expect(http.post).toHaveBeenCalledWith(`${P}/instances`, { name: 'lab', image: 'lts', cpus: 2, memory: '2G', disk: '10G' })
		expect(http.post).toHaveBeenCalledWith(`${P}/instances/lab/stop?force=true`)
		expect(http.delete).toHaveBeenCalledWith(`${P}/instances/lab`)
	})

	it('keeps an odd name out of the route', () => {
		expect(() => multipassApi.remove('lab/../x')).toThrow()
		expect(() => multipassApi.action('lab;id', 'start')).toThrow()
		expect(() => multipassApi.action('lab', 'destroy')).toThrow()
		expect(http.delete).not.toHaveBeenCalled()
	})
})
