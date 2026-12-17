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

// store: a stand-in for store.js; without one the worker meets an IndexedDB that cannot be opened
async function startWorker(store) {
	const listeners = {}
	vi.stubGlobal('location', new URL('http://demo.test/'))
	vi.stubGlobal('indexedDB', failingIndexedDb())
	vi.doUnmock('./store.js')
	if (store) {
		vi.doMock('./store.js', () => store)
	}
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

describe('the demo worker with a box it keeps', () => {
	afterEach(() => {
		vi.unstubAllGlobals()
		vi.doUnmock('./store.js')
	})

	const keeping = () => ({ loadState: vi.fn(async () => undefined), saveState: vi.fn(async () => {}) })

	it('answers a 204 without a body', async () => {
		const fetch = await startWorker(keeping())
		const out = await fetch('DELETE', '/v1/share/guard/bans/198.51.100.7')
		expect(out.status).toBe(204)
		expect(await out.text()).toBe('')
	})

	it('undoes a save it could not keep, and keeps only the next one', async () => {
		const store = keeping()
		store.saveState.mockRejectedValueOnce(new Error('disk full'))
		const fetch = await startWorker(store)
		const read = async () => (await (await fetch('GET', '/v1/sys/autoupdate')).json()).data
		const before = await read()
		expect((await fetch('PUT', '/v1/sys/autoupdate', { enabled: !before.enabled })).status).toBe(500)
		expect((await read()).enabled).toBe(before.enabled)
		expect((await fetch('PUT', '/v1/sys/autoupdate', { window_start: '01:00' })).status).toBe(200)
		const saved = store.saveState.mock.calls.at(-1)[1]
		const kept = saved.demo.settings.get('/v1/sys/autoupdate')
		expect(kept.enabled).toBe(before.enabled)
		expect(kept.window.start).toBe('01:00')
	})
})
