// The public demo's service worker (CasaOS#362): it answers every /v1, /v2 and /v3 call of the page from
// backend.js, so no server of ours is reached. `vite build --mode demo` emits it as one classic file at the
// site's root (/sw.js); the dev server serves it as a module.
import { answer, newDemoState } from './backend.js'
import { loadState, saveState } from './store.js'

// eslint-disable-next-line no-undef
const KEY = typeof __DEMO_BUILD__ === 'string' ? __DEMO_BUILD__ : 'dev'
const API = /^\/v[123]\//
const HEADERS = { 'X-Demo': '1' }

let state
// a worker the browser stopped and started again picks up the box where it was; a box it could not read is
// never saved over: that worker answers from a fresh box it keeps in memory only
let saving = true
const ready = loadState(KEY).then(saved => saved, () => {
	saving = false
	return undefined
}).then((saved) => {
	state = saved ?? newDemoState()
})
// a box that is not kept refuses the writes: a save it answered would be gone when the worker stops
const keep = () => saving ? saveState(KEY, state) : Promise.reject(new Error('this browser does not keep the demo\'s box'))

const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
async function broadcast({ name, properties, delay = 0 }) {
	await wait(delay)
	const clients = await globalThis.clients.matchAll({ includeUncontrolled: true })
	clients.forEach(client => client.postMessage({ demoBus: name, Properties: properties }))
	await keep()
}

async function respond(request, url, event) {
	await ready
	const text = await request.text()
	let body = null
	if (text) {
		try {
			// a compose file (YAML) or a .env (text) stays text even when it reads as JSON
			body = /yaml|text\/plain/.test(request.headers.get('content-type') ?? '') ? text : JSON.parse(text)
		} catch {
			// a .env, a bare status word
			body = text
		}
	}
	const write = request.method !== 'GET'
	// shortcut: two writes at once from two tabs may undo each other on a failed save; the demo has one visitor
	const before = write ? structuredClone(state) : null
	const out = answer({ method: request.method, path: url.pathname, query: Object.fromEntries(url.searchParams), body, accept: request.headers.get('accept') ?? '' }, state)
	if (write && out.status < 400) {
		// a save is answered once it is kept; one that could not be kept is undone
		try {
			await keep()
		} catch (error) {
			state = before
			throw error
		}
	}
	// the worker lives until its events are sent
	event.waitUntil(Promise.all((out.events ?? []).map(broadcast)).catch(() => {}))
	const headers = { ...HEADERS, ...(out.unknown ? { 'X-Demo-Unknown': '1' } : {}) }
	if (out.picture || out.asset) {
		const picture = await fetch(out.asset ?? `/img/wallpaper/${out.picture}`)
		return new Response(await picture.arrayBuffer(), { status: out.status, headers: { ...headers, 'Content-Type': out.type } })
	}
	if (out.type) {
		return new Response(out.body, { status: out.status, headers: { ...headers, 'Content-Type': out.type } })
	}
	// these answers carry no body: a Response with one throws
	if ([204, 205, 304].includes(out.status)) {
		return new Response(null, { status: out.status, headers })
	}
	return new Response(JSON.stringify(out.body), { status: out.status, headers: { ...headers, 'Content-Type': 'application/json' } })
}

globalThis.addEventListener('install', () => globalThis.skipWaiting())
globalThis.addEventListener('activate', event => event.waitUntil(globalThis.clients.claim()))
globalThis.addEventListener('fetch', (event) => {
	const url = new URL(event.request.url)
	if (url.origin !== globalThis.location.origin || !API.test(url.pathname)) {
		return
	}
	event.respondWith(respond(event.request, url, event).catch(error => new Response(JSON.stringify({ message: `demo: ${error.message}` }), { status: 500, headers: { ...HEADERS, 'Content-Type': 'application/json' } })))
})
