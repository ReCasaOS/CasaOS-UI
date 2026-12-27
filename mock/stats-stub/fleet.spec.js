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
		// the history of an app's container is refused, as the core's table refuses it
		expect(ask('GET', '/v1/fleet/boxes/b/relay/v2/app_management/stats/app:plex:web:1').status).toBe(403)
		expect(ask('GET', '/v1/fleet/boxes/b/relay/v2/app_management/web/appgrid').body).toEqual({ grid: true })
		const options = { fleetCalls: [] }
		expect(ask('PUT', '/v1/fleet/boxes/b/relay/v1/sys/state/off', options).status).toBe(200)
		expect(options.fleetCalls).toEqual(['b off'])
		expect(ask('GET', '/v1/sys/os')).toBeNull()
	})

	it('gives the backups of the three boxes, one of them with a failed backup', () => {
		const boxes = ask('GET', '/v1/fleet/backups').body.data.boxes
		expect(boxes.map(b => [b.name, b.state, b.stale])).toEqual([['Home', 'ok', false], ['Shop', 'failed', false], ['Cabin', 'ok', true]])
	})
})
