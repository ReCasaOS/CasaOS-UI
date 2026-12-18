// The dashboard owns assignment and visibility. Only presentation belongs to the desktop.
export const options = {
	style: ['Side by side', 'Overhang', 'Side panel', 'Header'],
	size: ['Icon only', 'Badge', 'Wide', 'Large'],
	mode: ['Primary value', 'Summary', 'Rows'],
}
export const initial = { style: 1, size: 2, mode: 1 }

function choices(raw) {
	return Object.fromEntries(Object.entries(options).filter(([key, values]) =>
		Number.isInteger(raw?.[key]) && raw[key] >= 0 && raw[key] < values.length,
	).map(([key]) => [key, raw[key]]))
}

// Store references only, never the readings or URLs. A missing reference uses the recipe order.
export function readPreferences(raw, valid) {
	const apps = {}
	for (const [ref, value] of Object.entries(raw?.apps || {}).slice(0, 500)) {
		if (!valid(ref) || !value || typeof value !== 'object')
			continue
		const app = choices(value)
		for (const key of ['primary', 'left', 'right']) {
			if (typeof value[key] === 'string' && value[key].length <= 320)
				app[key] = value[key]
		}
		for (const key of ['order', 'hidden']) {
			if (Array.isArray(value[key]))
				app[key] = [...new Set(value[key].filter(id => typeof id === 'string' && id.length <= 320))].slice(0, 64)
		}
		apps[ref] = app
	}
	return { defaults: choices(raw?.defaults), apps }
}

export function configuredGroups(groups, prefs) {
	const defaults = { ...initial, ...prefs?.defaults }
	return new Map(Array.from(groups, ([ref, group]) => {
		const own = prefs?.apps?.[ref] || {}
		return [ref, { ...group, defaults, own, settings: { ...defaults, ...own } }]
	}))
}

export function present(widgets, cards, settings) {
	const rows = widgets.flatMap(({ name, title }) => (cards.get(name)?.rows || []).map(row => ({
		...row,
		title,
		id: JSON.stringify([name, row.label]),
	})))
	const counts = new Map()
	for (const row of rows)
		counts.set(row.id, (counts.get(row.id) || 0) + 1)
	const unique = rows.filter(row => row.label && row.id.length <= 320 && counts.get(row.id) === 1)
	const byId = new Map(unique.map(row => [row.id, row]))
	const keys = ['primary', 'left', 'right']
	const stale = [...keys.map(key => settings[key]), ...settings.order || [], ...settings.hidden || []]
		.some(id => id && !byId.has(id))
	const primary = byId.get(settings.primary) || rows[0]
	const others = rows.filter(row => row !== primary)
	const summary = ['left', 'right'].map((key, index) => settings[key] === '' ? null : byId.get(settings[key]) || others[index]).filter((row, i, list) => row && row !== primary && list.indexOf(row) === i)
	const first = stale ? [] : [...new Set(settings.order || [])].map(id => byId.get(id)).filter(Boolean)
	const ordered = [...first, ...rows.filter(row => !first.includes(row))]
	const visible = ordered.filter(row => stale || !settings.hidden?.includes(row.id))
	return { primary, summary, ordered, unique, stale, visible: visible.length ? visible : rows }
}

// Place whole rectangles, never writing a smaller screen's temporary positions back.
// Reserve enough space for every remaining launcher. Retry with smaller footprints if fragmented.
export function fitReadings(items, groups, cols, rows, blocked, packed) {
	if (groups.size && items.length > cols * rows - blocked.size)
		return items.map(item => ({ ...item, span: Math.min(1, groups.get(item.ref)?.settings?.size || 0) }))
	if (!groups.size || !Number.isFinite(cols) || cols < 1 || rows < 1)
		return items
	const free = []
	for (let col = 0; col < cols; col++) {
		for (let row = 0; row < rows; row++) {
			if (!blocked.has(`${col}:${row}`))
				free.push({ col, row })
		}
	}
	const used = new Set(blocked)
	let spare = free.length - items.length
	return items.map((item) => {
		const size = item.kind === 'app' ? groups.get(item.ref)?.settings?.size || 0 : 0
		const spots = packed ? free : [item, ...free]
		for (let span = size; span >= 0; span--) {
			const w = span >= 2 ? 2 : 1
			const h = span === 3 ? 2 : 1
			if (w * h > 1 && spare < w * h - 1)
				continue
			const cells = ({ col, row }) => Array.from({ length: w * h }, (_, k) => `${col + k % w}:${row + Math.floor(k / w)}`)
			const position = spots.find(p => p.col + w <= cols && p.row + h <= rows && cells(p).every(key => !used.has(key)))
			if (position) {
				cells(position).forEach(key => used.add(key))
				spare -= w * h - 1
				return { ...item, col: position.col, row: position.row, span }
			}
		}
		return item
	})
}
