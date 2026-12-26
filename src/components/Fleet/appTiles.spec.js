import { describe, expect, it } from 'vitest'
import { containerRows } from '@/components/Apps/containerSummary'
import { appTiles } from './appTiles'

const container = (name, over = {}) => ({ ID: `${name}-id`, Name: name, Image: 'img', State: 'running', Status: 'Up 3 days', Labels: { 'com.docker.compose.container-number': '1' }, Publishers: [], ...over })
const port = n => ({ PublishedPort: n, TargetPort: n, Protocol: 'tcp' })

describe('the tiles of an app opened in the fleet', () => {
	const rows = containerRows({ main: 'web', containers: {
		db: [container('db', { Publishers: [port(5432)] })],
		web: [container('web', { Publishers: [port(8096), port(8096), port(8920)] })],
		cron: [],
	} })

	it('adds up its containers, and takes the state and the age of the main one', () => {
		const stats = [
			{ container_id: 'web-id', cpu_percent: 30, memory_used: 400, memory_limit: 1000 },
			{ container_id: 'db-id', cpu_percent: 10, memory_used: 200, memory_limit: 1000 },
			{ container_id: 'another-app', cpu_percent: 900, memory_used: 9, memory_limit: 9 },
		]
		const view = appTiles(rows, stats)
		expect(view.cpu).toBeCloseTo(0.4)
		expect(view.memory).toBe(600)
		expect(view.memoryLimit).toBe(2000)
		expect(view.ports).toEqual([5432, 8096, 8920])
		expect(view.state).toBe('running')
		expect(view.age).toEqual({ since: 3 * 86400 })
	})

	it('has no limit as soon as one container has none', () => {
		const stats = [{ container_id: 'web-id', cpu_percent: 30, memory_used: 400, memory_limit: 0 }, { container_id: 'db-id', cpu_percent: 10, memory_used: 200, memory_limit: 1000 }]
		expect(appTiles(rows, stats).memoryLimit).toBeNull()
	})

	it('says nothing it did not read', () => {
		expect(appTiles(rows, null)).toMatchObject({ cpu: null, memory: null, memoryLimit: null, state: 'running' })
		expect(appTiles(containerRows({ containers: { web: [] } }), [])).toMatchObject({ state: 'absent', age: null, ports: [] })
	})

	it('says the main service has no container, even when another one runs', () => {
		const view = appTiles(containerRows({ main: 'web', containers: { db: [container('db', { Publishers: [port(5432)] })], web: [] } }), [{ container_id: 'db-id', cpu_percent: 10, memory_used: 200, memory_limit: 0 }])
		expect(view).toMatchObject({ state: 'absent', age: null, ports: [5432], memory: 200 })
	})
})
