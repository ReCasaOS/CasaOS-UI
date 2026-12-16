import { afterEach, describe, expect, it, vi } from 'vitest'
import { saveState } from './store.js'

// a tiny IndexedDB: `fire` runs once the transaction has its handlers
function fakeIndexedDb(fire) {
	const db = { close: vi.fn(), transaction: () => {
		const tx = { objectStore: () => ({ put: () => ({ result: 'ok' }) }) }
		queueMicrotask(() => fire(tx))
		return tx
	} }
	vi.stubGlobal('indexedDB', { open: () => {
		const request = { result: db }
		queueMicrotask(() => request.onsuccess())
		return request
	} })
	return db
}

describe('the demo store', () => {
	afterEach(() => vi.unstubAllGlobals())

	it('rejects and closes the database when the transaction aborts without an error', async () => {
		const db = fakeIndexedDb(tx => tx.onabort())
		await expect(saveState('k', {})).rejects.toThrow('aborted')
		expect(db.close).toHaveBeenCalledTimes(1)
	})

	it('resolves and closes the database when the transaction completes', async () => {
		const db = fakeIndexedDb(tx => tx.oncomplete())
		await expect(saveState('k', {})).resolves.toBe('ok')
		expect(db.close).toHaveBeenCalledTimes(1)
	})
})
