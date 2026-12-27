// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest'
import { addPodman, listEngines, podmanStatus } from './engines.js'
import { instance } from './service.js'

vi.mock('@/router', () => ({ default: { replace() {} } }))
vi.mock('@/store', () => ({ default: { commit() {} } }))

it('asks each service at its own address', async () => {
	const asked = []
	instance.defaults.adapter = async (config) => {
		asked.push(`${config.method} ${config.url}`)
		return { data: { data: null }, status: 200, statusText: 'OK', headers: {}, config }
	}
	await listEngines()
	await podmanStatus()
	await addPodman()
	expect(asked).toEqual(['get /v2/app_management/engines', 'get /v1/sys/podman/status', 'post /v1/sys/podman/add'])
})
