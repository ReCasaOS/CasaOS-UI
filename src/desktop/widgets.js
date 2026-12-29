// The owner's API widgets on the desktop (CasaOS#339), by the choice the dashboards keep in `widgets_config`: the same order, the same
// hidden ones, and the same chip or card (`size: 'compact'`, widgetOrder.isCompact). Nothing new is saved.
import { APP_VIEWS, isCompact } from '@/components/widgets/widgetOrder'

/**
 * The widgets in the saved order, the hidden ones left out, split into chips and cards. `saved` is the list as it was read: anything
 * but a list (not read yet, or its reading failed) shows nothing, as on the new home, which does not show a widget it may have hidden.
 * A widget the list does not name (made after the choice was saved) is a card, after the others.
 */
export function deskWidgets(apiWidgets, saved, targets) {
	if (!Array.isArray(saved))
		return targets ? { chips: [], cards: [], readings: new Map() } : { chips: [], cards: [] }
	const entries = saved.filter(entry => entry && typeof entry.name === 'string')
	const entryOf = name => entries.find(entry => entry.name === name)
	const rank = (widget) => {
		const index = entries.indexOf(entryOf(widget.name))
		return index < 0 ? entries.length : index
	}
	const readings = new Map()
	const shown = apiWidgets
		.map((widget, index) => ({ widget, index }))
		.filter(({ widget }) => entryOf(widget.name)?.show !== false)
		.sort((a, b) => rank(a.widget) - rank(b.widget) || a.index - b.index)
		.map(({ widget }) => widget)
	// Use only placements for widgets still listed by the box. One view applies to the whole app.
	const views = new Map()
	for (const entry of entries) {
		if (targets?.has(entry.app) && !views.has(entry.app) && APP_VIEWS.includes(entry.view)
			&& apiWidgets.some(widget => widget.name === entry.name)) {
			views.set(entry.app, entry.view)
		}
	}
	const separate = shown.filter((widget) => {
		const app = entryOf(widget.name)?.app
		if (!targets?.has(app))
			return true
		const view = views.get(app) ?? 'detail'
		if (view !== 'off') {
			if (!readings.has(app))
				readings.set(app, { view, widgets: [] })
			readings.get(app).widgets.push(widget)
		}
		return false
	})
	return {
		...(targets && { readings }),
		chips: separate.filter(widget => isCompact(entryOf(widget.name))),
		cards: separate.filter(widget => !isCompact(entryOf(widget.name))),
	}
}

/**
 * How many chips of a row are drawn before its "+N": all of them when their widths (`widths`, in pixels, gaps included) fit in
 * `room`; otherwise as many as fit beside the "+N" button (`more` pixels wide). At least one, so the row is never only "+N".
 */
export function fitChips(widths, room, more) {
	const total = widths.reduce((sum, width) => sum + width, 0)
	if (total <= room)
		return widths.length
	let used = more
	let count = 0
	while (count < widths.length && used + widths[count] <= room) {
		used += widths[count]
		count++
	}
	return Math.max(1, count)
}

/**
 * The saved list with the widget `name` drawn as a chip (`compact`) or as a card. A widget the list does not name yet is added at the
 * end, shown. A chip has no zone (the new home reads `size: 'compact'` as its top bar); a card goes back to the place it takes by itself.
 * Every other key, and every other entry, is kept as it was saved.
 */
export function withSize(saved, name, compact) {
	const list = Array.isArray(saved) ? saved : []
	const change = (entry) => {
		const next = { ...entry }
		delete next.size
		if (!compact)
			return next
		delete next.zone
		return { ...next, size: 'compact' }
	}
	return list.some(entry => entry?.name === name)
		? list.map(entry => (entry?.name === name ? change(entry) : entry))
		: [...list, change({ name, show: true })]
}
