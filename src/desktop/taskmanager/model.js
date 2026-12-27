// What the Task Manager shows, made from what the box says. Pure: every function here can be
// tested without a box. Shapes follow the Windows Task Manager: groups of rows (Processes), the
// box's parts with their graphs (Performance) and every container and machine (Details).

const STATE_ORDER = ['running', 'paused', 'crashed', 'stopped', 'unknown']
const liveliest = (a, b) => (STATE_ORDER.indexOf(a) <= STATE_ORDER.indexOf(b) ? a : b)
const clampPct = value => Math.max(0, Math.min(100, value))

/**
 * A container's or a machine's CPU as a share of the whole box, as Windows counts it: the box's
 * figure is per core (200 % is two cores busy), the Task Manager's is of all of them.
 * @param {number|null} percent the box's figure
 * @param {number} cores the box's cores (0 when not known)
 * @returns {number|null} percent of the whole box, or null when not known
 */
export function cpuShare(percent, cores) {
	if (!Number.isFinite(percent))
		return null
	return clampPct(cores > 0 ? percent / cores : percent)
}

/**
 * @param {{ items: object[], apps: object[], cores: number, restarting: Set<string>, updating?: Set<string> }} input
 *   items: the stats list's items (Stats/statsData normalizeItems), of every source; apps: the
 *   account's DesktopApps (catalog); restarting/updating: app names the box is busy with
 * @returns {{ id: string, label: string, rows: object[] }[]} the groups of the Processes page, the
 *   empty ones left out. A row: { key, kind: 'app'|'vm'|'container', name, title, app?, state,
 *   busy?, cpu, memory, children: row[] }
 */
export function processGroups({ items, apps, cores, restarting = new Set(), recreating = new Set(), updating = new Set() }) {
	const byApp = new Map()
	for (const app of apps) {
		if (app.kind !== 'app')
			continue
		byApp.set(app.ref, { key: `app:${app.ref}`, kind: 'app', name: app.ref, title: app.title, app, state: app.status === 'running' ? 'running' : 'stopped', cpu: null, memory: null, children: [] })
	}
	// the box names an app's containers by the app's name; a box may write it as the app's title.
	// The name wins over another app's title, and a title two apps share names neither: the row's
	// buttons act on the app it is under, so a container is never put under an app it may not be
	const appOf = (name) => {
		if (!name)
			return null
		const key = name.toLocaleLowerCase()
		const rows = [...byApp.values()]
		const byName = rows.find(row => row.name.toLocaleLowerCase() === key)
		if (byName)
			return byName
		const byTitle = rows.filter(row => row.title.toLocaleLowerCase() === key)
		return byTitle.length === 1 ? byTitle[0] : null
	}
	const vms = []
	const others = []
	for (const item of items) {
		if (item.removed)
			continue
		const cpu = item.state === 'running' ? cpuShare(item.cpu_percent, cores) : null
		const memory = item.state === 'running' && Number.isFinite(item.memory_used) ? item.memory_used : null
		const child = { key: `${item.kind}:${item.id}`, kind: item.kind === 'vm' ? 'vm' : 'container', name: item.name, title: item.name, state: item.state, cpu, memory, started: item.started_at, limit: item.memory_limit, children: [] }
		if (item.kind === 'vm') {
			vms.push(child)
			continue
		}
		const row = item.kind === 'app-container' ? appOf(item.app) : null
		if (row) {
			// a container is shown by its own name under its app
			child.title = item.name.startsWith(`${item.app} / `) ? item.name.slice(item.app.length + 3) : item.name
			row.children.push(child)
			continue
		}
		others.push(child)
	}
	for (const row of byApp.values()) {
		if (row.children.length) {
			row.state = row.children.map(child => child.state).reduce(liveliest)
			const sum = key => row.children.some(child => child[key] !== null) ? row.children.reduce((total, child) => total + (child[key] || 0), 0) : null
			row.cpu = sum('cpu') === null ? null : clampPct(sum('cpu'))
			row.memory = sum('memory')
		}
		if (recreating.has(row.name))
			row.busy = 'recreating'
		else if (restarting.has(row.name))
			row.busy = 'restarting'
		else if (updating.has(row.name))
			row.busy = 'updating'
	}
	return [
		{ id: 'apps', label: 'Apps ({n})', rows: [...byApp.values()] },
		{ id: 'vms', label: 'Virtual machines ({n})', rows: vms },
		{ id: 'other', label: 'Other containers ({n})', rows: others },
	].filter(group => group.rows.length)
}

/**
 * @param {object[]} rows rows of a group
 * @param {{ key: 'name'|'state'|'cpu'|'memory', dir: 1|-1 }} sort the column and the direction
 * @returns {object[]} the rows in that order; a row with no figure goes last whatever the direction
 */
export function sortRows(rows, { key, dir }) {
	const text = row => (key === 'state' ? row.state : row.title).toLocaleLowerCase()
	return [...rows].sort((a, b) => {
		if (key === 'cpu' || key === 'memory') {
			const x = a[key]
			const y = b[key]
			if (x === null && y === null)
				return text(a).localeCompare(text(b))
			if (x === null)
				return 1
			if (y === null)
				return -1
			return (x - y) * dir || a.title.localeCompare(b.title)
		}
		return text(a).localeCompare(text(b), undefined, { numeric: true }) * dir
	})
}

/**
 * @param {object[]} rows rows to search
 * @param {string} query what was typed
 * @returns {object[]} the rows whose name, or one of whose containers' names, holds it
 */
export function filterRows(rows, query) {
	const q = query.trim().toLocaleLowerCase()
	if (!q)
		return rows
	const has = row => row.title.toLocaleLowerCase().includes(q) || row.name.toLocaleLowerCase().includes(q)
	return rows.filter(row => has(row) || row.children.some(has))
}

/**
 * How strongly a figure is shaded, as Windows shades its busiest cells.
 * @param {number|null} share 0–100
 * @returns {number} the shade's strength, 0 (none) to 1
 */
export function heat(share) {
	if (!Number.isFinite(share) || share <= 0.5)
		return 0
	return Math.min(1, 0.15 + share / 100 * 0.85)
}

/**
 * @param {string|null} startedAt an ISO time
 * @param {number} now the time now (ms)
 * @returns {{ d: number, h: number, m: number }|null} how long it has run, or null when not known
 */
export function upFor(startedAt, now) {
	const at = startedAt ? Date.parse(startedAt) : Number.NaN
	if (!Number.isFinite(at) || at > now)
		return null
	const minutes = Math.floor((now - at) / 60000)
	return { d: Math.floor(minutes / 1440), h: Math.floor(minutes % 1440 / 60), m: minutes % 60 }
}

/**
 * Every container and machine, flat, as the Details page lists them.
 * @param {object[]} items the stats list's items
 * @param {number} cores the box's cores
 * @returns {object[]} { key, name, app, kind, state, cpu, memory, limit, started }
 */
export function detailRows(items, cores) {
	return items.filter(item => !item.removed).map(item => ({
		key: `${item.kind}:${item.id}`,
		name: item.name,
		app: item.app || '',
		kind: item.kind,
		state: item.state,
		cpu: item.state === 'running' ? cpuShare(item.cpu_percent, cores) : null,
		memory: item.state === 'running' && Number.isFinite(item.memory_used) ? item.memory_used : null,
		limit: Number.isFinite(item.memory_limit) && item.memory_limit > 0 ? item.memory_limit : null,
		started: item.started_at,
	}))
}

/**
 * Keeps the last points of a figure for a graph.
 * @param {number[]} points what was kept
 * @param {number|null} value the new figure (null: a gap)
 * @param {number} [keep] how many points a graph shows
 * @returns {number[]} the new points
 */
export function pushPoint(points, value, keep = 60) {
	return [...points, Number.isFinite(value) ? value : null].slice(-keep)
}

/**
 * An SVG path of a graph: a line and the area under it, on a 100 × 100 box, newest on the right.
 * @param {(number|null)[]} points the figures, oldest first
 * @param {number} max the top of the graph
 * @param {number} [slots] how many points fill the width
 * @returns {{ line: string, area: string }} the two paths ('' when there is nothing to draw)
 */
export function graphPath(points, max, slots = 60) {
	const top = max > 0 ? max : 1
	const step = 100 / Math.max(1, slots - 1)
	const start = slots - points.length
	let line = ''
	let area = ''
	let run = []
	const flush = () => {
		if (run.length > 1) {
			line += `M${run.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join('L')}`
			area += `M${run[0][0].toFixed(2)},100L${run.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join('L')}L${run.at(-1)[0].toFixed(2)},100Z`
		}
		run = []
	}
	points.forEach((value, index) => {
		if (value === null || !Number.isFinite(value)) {
			flush()
			return
		}
		run.push([(start + index) * step, 100 - Math.min(value, top) / top * 100])
	})
	flush()
	return { line, area }
}

/**
 * The top of a graph of a figure with no fixed top (a speed): a round number above its highest point.
 * @param {(number|null)[]} points the figures
 * @returns {number} the top
 */
export function niceTop(points) {
	const most = Math.max(0, ...points.filter(Number.isFinite))
	if (most <= 0)
		return 1
	const power = 10 ** Math.floor(Math.log10(most))
	for (const step of [1, 2, 5, 10]) {
		if (most <= step * power)
			return step * power
	}
	return 10 * power
}
