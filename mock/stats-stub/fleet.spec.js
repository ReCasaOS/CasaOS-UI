import { describe, expect, it, vi } from 'vitest'
import { handleFleet } from './fleet.js'

const stats = vi.fn(() => ({ status: 200, body: { stats: true } }))
const grid = vi.fn(() => ({ status: 200, body: { grid: true } }))
const ask = (method, path, options = { fleetCalls: [] }) => handleFleet({ method, path }, options, { stats, grid })

describe('the stub of a master', () => {
	it('lists three boxes, the last one offline', () => {
		const boxes = ask('GET', '/v1/fleet').body.data.master.boxes
		expect(boxes.map(b => [b.name, b.online])).toEqual([['Home', true], ['Shop', true], ['Cabin', false]])
	})

	it('answers an offline box with 503, a box\'s Statistics from the stats stub and records power calls', () => {
		expect(ask('GET', '/v1/fleet/boxes/c/relay/v1/sys/os').status).toBe(503)
		expect(ask('GET', '/v1/fleet/boxes/b/relay/v1/sys/stats/host').body).toEqual({ stats: true })
		const options = { fleetCalls: [] }
		expect(ask('PUT', '/v1/fleet/boxes/b/relay/v1/sys/state/off', options).status).toBe(200)
		expect(options.fleetCalls).toEqual(['b off'])
		expect(ask('GET', '/v1/sys/os')).toBeNull()
	})
})
