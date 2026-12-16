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
// a worker the browser stopped and started again picks up the box where it was
const ready = loadState(KEY).catch(() => undefined).then((saved) => {
	state = saved ?? newDemoState()
})
const keep = () => saveState(KEY, state).catch(() => {})

function broadcast({ name, properties }) {
	globalThis.clients.matchAll({ includeUncontrolled: true }).then(clients => clients.forEach(client => client.postMessage({ demoBus: name, Properties: properties })))
	keep()
}

async function respond(request, url) {
	await ready
	const text = await request.text()
	let body = null
	if (text) {
		try {
			body = JSON.parse(text)
		} catch {
			// a compose file, a .env, a bare status word
			body = text
		}
	}
	const out = answer({ method: request.method, path: url.pathname, query: Object.fromEntries(url.searchParams), body, accept: request.headers.get('accept') ?? '' }, state)
	if (request.method !== 'GET' && out.status < 400) {
		keep()
	}
	for (const event of out.events ?? []) {
		setTimeout(broadcast, event.delay ?? 0, event)
	}
	const headers = { ...HEADERS, ...(out.unknown ? { 'X-Demo-Unknown': '1' } : {}) }
	if (out.picture || out.asset) {
		const picture = await fetch(out.asset ?? `/img/wallpaper/${out.picture}`)
		return new Response(await picture.arrayBuffer(), { status: out.status, headers: { ...headers, 'Content-Type': out.type } })
	}
	if (out.type) {
		return new Response(out.body, { status: out.status, headers: { ...headers, 'Content-Type': out.type } })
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
	event.respondWith(respond(event.request, url).catch(error => new Response(JSON.stringify({ message: `demo: ${error.message}` }), { status: 500, headers: { ...HEADERS, 'Content-Type': 'application/json' } })))
})
