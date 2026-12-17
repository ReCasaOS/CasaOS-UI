// The public demo's box (CasaOS#362): the stats stub's handlers plus what only the demo needs, behind the
// closed doors of doors.js. A pure `answer(request, state)`, run by the service worker (sw.js) and by the specs.
//
// request: { method, path, query, body }
// answer:  { status, body, type?, picture?, unknown?, events? }
//   type      the body is sent as is with this Content-Type (a file of the Files app, a compose file)
//   picture   a wallpaper of public/img/wallpaper whose bytes the worker fetches
//   asset     the same, for any file of public/ (its path)
//   unknown   no handler knows the call: the specs and the page walks fail on it
//   events    message bus events the page's fake bus sends: [{ name, properties, delay? }]
import { handleFiles } from '../stats-stub/files.js'
import { handleGrid, newGridState } from '../stats-stub/grid.js'
import { handle } from '../stats-stub/handlers.js'
import { closedDoor, NOT_IN_DEMO } from './doors.js'
import { handleDemo, newDemoRoutes } from './routes.js'

const STATS = /^\/v[12]\/(?:sys|app_management|virt_management)\/stats(?:\/|$)/
const COMPOSE_STATUS = /^\/v2\/app_management\/compose\/([^/]+)\/status$/

export function newDemoState() {
	return {
		grid: cleaned(withFixtures(newGridState(true))),
		stats: { envelope: 'real', alerts: false, down: [], rules: new Map(), fleet: false, fleetCalls: [] },
		demo: cleaned(newDemoRoutes()),
	}
}

// a start, stop or restart the stub took: the event the box's message bus sends when it is over
function statusEvents({ method, path, body }, status) {
	const call = method.toUpperCase() === 'PUT' && status < 400 && path.match(COMPOSE_STATUS)
	if (!call) {
		return undefined
	}
	const action = typeof body === 'string' ? body : body?.status
	const properties = { 'app:name': decodeURIComponent(call[1]) }
	// grid.js brings a restarted app back after 3 s
	return [{ name: `app:${action}-end`, properties, delay: action === 'restart' ? 3100 : 300 }]
}

// The stub's fixtures were written for tests and screenshots; the public sees them through this table: no real
// town, no real account or host, English labels. The unit tests keep the originals (a VM title that tries to run
// a script guards the escaping there).
export const PUBLIC = [
	['<img src=x onerror=1>', 'Test VM'],
	['Vinhedo', 'Lakeview'],
	['São Paulo', 'Hill County'],
	['Brazil', 'Demoland'],
	['"latitude":-23.03', '"latitude":45.5'],
	['"longitude":-46.97', '"longitude":6.5'],
	['inkly', 'example'],
	['relay.recasaos.org', 'relay.example.net'],
	['box.recasaos.org', 'box.example.net'],
	['stagevet-box', 'demo-box'],
	['"anna"', '"alex"'],
	['Site vitrine', 'Showcase site'],
	['Maison', 'Home'],
	['Bureau', 'Office'],
	['Chalet', 'Cabin'],
]

const publicText = text => PUBLIC.reduce((out, [from, to]) => out.replaceAll(from, to), text)
// grid.js also answers some reads from fixed tables (users, weather, journal, VMs, relay): those answers are cleaned
// as they leave. The others answer what the visitor saved, which is never rewritten: the share guard too (its
// fixtures are cleaned with the box, and visitors save people there).
const FIXED = /^\/(?:v1\/users$|v1\/samba\/users$|v1\/sys\/weather\/places|v1\/sys\/modules|v1\/fleet|v1\/share(?!\/guard(?:\/|$))|v2\/virt_management\/vms)/

// A read-only answer (stats, files) is cleaned as it leaves.
function forThePublic(found) {
	if (!found || found.type || found.picture || found.asset || found.body === undefined) {
		return found
	}
	return { ...found, body: JSON.parse(publicText(JSON.stringify(found.body))) }
}

// The box's own fixtures are cleaned once, when the box is made: what a visitor saves later is answered as saved.
function cleaned(value) {
	if (typeof value === 'string') {
		return publicText(value)
	}
	if (value instanceof Map) {
		return new Map([...value].map(([key, item]) => [cleaned(key), cleaned(item)]))
	}
	if (value instanceof Set) {
		return new Set([...value].map(cleaned))
	}
	if (Array.isArray(value)) {
		return value.map(cleaned)
	}
	if (value && Object.getPrototypeOf(value) === Object.prototype) {
		return Object.fromEntries(Object.entries(value).map(([key, item]) => [cleaned(key), cleaned(item)]))
	}
	return value
}

export const answer = route

// grid.js makes some of its fixtures at the first read (the weather, the watched addresses): made now, they are
// cleaned with the rest of the box, and what a visitor saves over them is answered as saved
function withFixtures(grid) {
	for (const path of ['/v1/sys/weather', '/v1/sys/monitors']) {
		handleGrid({ method: 'GET', path, query: {}, body: null }, grid)
	}
	// the place's coordinates are numbers: cleaned in their JSON form
	grid.weather = JSON.parse(publicText(JSON.stringify(grid.weather)))
	return grid
}

function fromGrid(request, grid) {
	const found = handleGrid(request, grid)
	return FIXED.test(request.path ?? '') && (request.method ?? 'GET').toUpperCase() === 'GET' ? forThePublic(found) : found
}

function route(request, state) {
	const { method = 'GET', path = '' } = request
	if (closedDoor(method, path)) {
		return NOT_IN_DEMO
	}
	if (STATS.test(path)) {
		return forThePublic(handle(request, state.stats))
	}
	const found = handleDemo(request, state.demo, state.grid) || forThePublic(handleFiles(request)) || fromGrid(request, state.grid)
	if (found) {
		return { ...found, events: statusEvents(request, found.status) }
	}
	// A GET the demo does not know answers what a box without that route answers, 404: the dashboard already
	// takes a 404 as "an older box, a module not installed" and leaves the part out. A write the demo does not
	// simulate is refused like a closed door.
	return method.toUpperCase() === 'GET'
		? { status: 404, body: { message: 'not_found' }, unknown: true }
		: { ...NOT_IN_DEMO, unknown: true }
}
