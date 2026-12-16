import { afterEach, describe, expect, it, vi } from 'vitest'

// The worker in a browser that cannot open its IndexedDB: it answers reads, and refuses the writes it could not keep.
function failingIndexedDb() {
	return {
		open() {
			const request = {}
			queueMicrotask(() => {
				request.error = new Error('no IndexedDB here')
				request.onerror?.()
			})
			return request
		},
	}
}

async function startWorker() {
	const listeners = {}
	vi.stubGlobal('location', new URL('http://demo.test/'))
	vi.stubGlobal('indexedDB', failingIndexedDb())
	vi.stubGlobal('addEventListener', (name, listener) => {
		listeners[name] = listener
	})
	vi.stubGlobal('clients', { matchAll: async () => [], claim: async () => {} })
	vi.stubGlobal('skipWaiting', () => {})
	vi.resetModules()
	await import('./sw.js')
	return async (method, path, body) => {
		let answered
		listeners.fetch({
			request: new Request(`${globalThis.location.origin}${path}`, { method, body: body && JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }),
			respondWith: (promise) => {
				answered = promise
			},
			waitUntil: () => {},
		})
		return answered
	}
}

describe('the demo worker without IndexedDB', () => {
	afterEach(() => {
		vi.unstubAllGlobals()
	})

	it('answers a read', async () => {
		const fetch = await startWorker()
		expect((await fetch('GET', '/v1/sys/autoupdate')).status).toBe(200)
	})

	it('refuses a save it cannot keep', async () => {
		const fetch = await startWorker()
		const out = await fetch('PUT', '/v1/sys/autoupdate', { enabled: true })
		expect(out.status).toBe(500)
		expect((await out.json()).message).toContain('does not keep')
	})
})
