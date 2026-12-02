import { describe, expect, it } from 'vitest'
import { containersByApp, memoryByApp } from './appMemory'

const entry = (id, app, memory_used, kind = 'app-container') => ({ id, kind, app, name: 'app', state: 'running', memory_used })

describe('memoryByApp', () => {
	it('adds up the containers of an app, one entry per app', () => {
		const memory = memoryByApp({ items: [entry('a:1', 'nextcloud', 600), entry('a:2', 'nextcloud', 500), entry('b:1', 'jellyfin', 640)] })

		expect(memory).toEqual({ nextcloud: 1100, jellyfin: 640 })
	})

	it('leaves out what is not an app container, a container at rest, and what the box answers badly', () => {
		expect(memoryByApp({ items: [entry('v', 'vm1', 900, 'vm'), entry('c:1', 'idle', 0)] })).toEqual({})
		expect(memoryByApp(null)).toEqual({})
		expect(memoryByApp({ items: 'x' })).toEqual({})
	})
})

describe('containersByApp', () => {
	it('counts the containers of an app, at rest too, and not one Docker no longer lists', () => {
		const gone = { ...entry('a:3', 'nextcloud', 0), removed: true }
		const containers = containersByApp({ items: [entry('a:1', 'nextcloud', 600), entry('a:2', 'nextcloud', 0), gone, entry('b:1', 'jellyfin', 640), entry('v', 'vm1', 900, 'vm')] })

		expect(containers).toEqual({ nextcloud: 2, jellyfin: 1 })
		expect(containersByApp(null)).toEqual({})
	})
})
