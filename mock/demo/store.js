// The demo's box lives in the service worker's memory, which the browser drops when it stops an idle worker.
// It is kept in IndexedDB after every change and read back when the worker starts again. The key is the
// build: a new release of the demo starts from a fresh box.
const DB = 'recasaos-demo'
const STORE = 'state'

function openDb() {
	return new Promise((resolve, reject) => {
		const request = indexedDB.open(DB, 1)
		request.onupgradeneeded = () => request.result.createObjectStore(STORE)
		request.onsuccess = () => resolve(request.result)
		request.onerror = () => reject(request.error)
	})
}

function run(mode, act) {
	return openDb().then(db => new Promise((resolve, reject) => {
		const tx = db.transaction(STORE, mode)
		const request = act(tx.objectStore(STORE))
		tx.oncomplete = () => {
			db.close()
			resolve(request.result)
		}
		tx.onerror = () => reject(tx.error)
	}))
}

export const loadState = key => run('readonly', store => store.get(key))
export const saveState = (key, value) => run('readwrite', store => store.put(value, key))
