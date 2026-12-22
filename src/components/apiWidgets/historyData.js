// The labels and displayed row indexes come from the current stored recipe. Dynamic rows, duplicate
// labels and ambiguous generations must not silently associate a trend with the wrong reading.
export function seriesChoices(config) {
	return (config?.series || []).filter(s => !s.closed).map((s) => {
		const field = config.candidates?.find(c => c.fieldRef === s.fieldRef)
		return { ...s, label: field?.label || s.id, field }
	})
}

export function primarySeries(config, choice, card, label) {
	if (!choice.inline || !card?.rows?.length)
		return null
	const fields = config?.candidates || []
	const series = seriesChoices(config).find(s => s.id === choice.primary)
	const field = series?.field
	if (!field?.eligible || field.inline !== true || !Number.isInteger(field.row) || field.label !== card.rows[field.row]?.label)
		return null
	if (label !== undefined && label !== field.label)
		return null
	if (fields.some(c => c.row < field.row && c.reason === 'dynamic') || card.rows.filter(row => row.label === field.label).length !== 1)
		return null
	return series
}

const finite = n => typeof n === 'number' && Number.isFinite(n)

// Explicit breaks delimit segments. Sparse bins without an explicit missing or break remain sparse.
export function chartPoints(data, series) {
	const points = []
	if (!series || !finite(data?.from) || !finite(data?.stepMs) || data.stepMs <= 0)
		return points
	let split = false
	for (const point of series.points || []) {
		if (!Number.isInteger(point.i) || point.i < 0 || point.i >= 360)
			continue
		const x = data.from + (point.i + 0.5) * data.stepMs
		if (!finite(point.v)) {
			points.push({ x, y: null })
			split = false
			continue
		}
		if (split || ['break', 'isolated'].includes(point.q))
			points.push({ x: x - 1, y: null })
		points.push({ x, y: point.v })
		split = point.q === 'isolated'
	}
	return points
}

export function sparkPath(data, series) {
	const points = chartPoints(data, series)
	const values = points.filter(p => finite(p.y)).map(p => p.y)
	if (!values.length || !finite(data.to) || data.to <= data.from)
		return ''
	const min = Math.min(...values)
	const max = Math.max(...values)
	const scale = max === min ? 1 : max - min
	let path = ''
	let open = false
	let lastY = 0
	for (const point of points) {
		if (!finite(point.y)) {
			open = false
			continue
		}
		const x = 2 + 96 * (point.x - data.from) / (data.to - data.from)
		const y = max === min ? 14 : 26 - 24 * (point.y - min) / scale
		if (open && series.kind === 'counter')
			path += ` L${x.toFixed(2)} ${lastY.toFixed(2)}`
		path += ` ${open ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`
		if (!open)
			path += ` l0.01 0`
		open = true
		lastY = y
	}
	return path.trim()
}
