// The widgets in the sidebar, in the order somebody chose.
//
// The saved list used to be rebuilt in the order the dashboard ships its widgets,
// keeping only each one's visibility, and written back over what was saved: an
// order could never survive a reload. The saved order wins now. A widget the saved
// list does not name, one a newer version added, goes at the end as shipped; one
// this dashboard no longer ships, or a name saved twice, is dropped.
//
// The card of a module is a widget named `module:<name>` that comes and goes with the list of cards (`shipped` holds the ones that the
// list has now). A saved one is kept even while its module is not in `shipped` (the list is slow, or the module is stopped for a while):
// its place and its hidden state are not lost. Nothing shows it, or offers it, until the list has it again (SideBar and Settings only know the ones of the list).
//
// An API widget is a widget named `custom:<id>` (the id the core gives: 8 characters, a-z and 0-9), kept by the same rule.
//
// A card of the new home itself (the load, the storage, what needs attention...) is named `home:<key>`. The classic home draws none of
// them, and keeps them as it keeps the card of a module that is away: the new home's order and hidden cards are in this same list.
export const MODULE_WIDGET = /^(?:module:[a-z][a-z0-9-]{0,31}|custom:[a-z0-9]{8}|home:[a-z]{1,16})$/

// An API widget can be drawn small, as a chip in the top bar of the new home: its entry then has `size: 'compact'`. The key is there
// only when it is set, so that a list without it is equal to what was saved. Nothing else has a size.
export const isCompact = widget => widget?.size === 'compact' && typeof widget.name === 'string' && widget.name.startsWith('custom:')
// Where the new home draws a card when it is not where the card goes by itself: `zone`, kept as saved. Only the new home reads it.
export const ZONES = ['top', 'side', 'below']
// How the card of an app draws the API widgets placed on it, when not in detail (the default, never saved).
export const APP_VIEWS = ['compact', 'off']
const placed = widget => (ZONES.includes(widget?.zone) ? { zone: widget.zone } : {})
// An API widget drawn on the card of a Compose app keeps that app's name in `app`, and how the card shows it in `view` (homeLayout.js).
export function onApp(widget) {
	if (!String(widget?.name).startsWith('custom:') || typeof widget.app !== 'string' || !widget.app)
		return {}
	return { app: widget.app, ...(APP_VIEWS.includes(widget.view) ? { view: widget.view } : {}) }
}
const sized = widget => ({ ...(isCompact(widget) ? { size: 'compact' } : {}), ...placed(widget), ...onApp(widget) })

export function combineWidgetSettings(shipped, saved) {
	const known = new Map(shipped.map(widget => [widget.name, widget]))
	const kept = []
	for (const widget of Array.isArray(saved) ? saved : []) {
		if (!widget || typeof widget.name !== 'string' || (!known.has(widget.name) && !MODULE_WIDGET.test(widget.name)) || kept.some(k => k.name === widget.name))
			continue
		kept.push({ name: widget.name, show: typeof widget.show === 'boolean' ? widget.show : (known.get(widget.name)?.show ?? true), ...sized(widget) })
	}

	const added = shipped
		.filter(widget => !kept.some(k => k.name === widget.name))
		.map(widget => ({ name: widget.name, show: widget.show }))

	return [...kept, ...added]
}

// The list with the widget at `index` moved `offset` places, for the arrow keys on
// a drag handle; the list itself when the move would leave it.
export function moveWidget(list, index, offset) {
	const target = index + offset
	if (target < 0 || target >= list.length)
		return list

	const moved = [...list]
	const [widget] = moved.splice(index, 1)
	moved.splice(target, 0, widget)

	return moved
}

// The list in the order the dashboard ships its widgets (`names`), each one keeping
// its visibility: the reset for an order somebody no longer wants.
export function resetWidgetOrder(list, names) {
	const rank = widget => (names.includes(widget.name) ? names.indexOf(widget.name) : names.length)

	return [...list].sort((a, b) => rank(a) - rank(b))
}

// What Settings hands back is the list of the widgets that exist now; the saved ones that do not (a module that is away, and on each
// home the cards that only the other home draws) go back where they were, so that choosing a place for another widget does not forget
// theirs. Where they were is after the one that came before them: a place counted from the start of the list would move them among
// the widgets of the other home as soon as this one lists a different number of cards.
export function withAbsent(listed, full, names) {
	const result = [...listed]
	let after = -1
	for (const widget of full) {
		const at = result.findIndex(item => item.name === widget.name)
		if (at >= 0)
			after = at
		else if (!names.includes(widget.name))
			result.splice(++after, 0, widget)
	}
	return result
}
