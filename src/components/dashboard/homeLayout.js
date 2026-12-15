// Where the cards of the new home go, and in which order: the choice of an account, kept in the list of the widgets (`widgets_config`)
// that the classic home also reads. An entry there is { name, show } with, only when it is not the card's own place, `zone` (or
// `size: 'compact'` for an API widget that is a chip in the top bar).
//
// The zones: 'bar' (the chips of the top bar), 'top' (the row of measures), 'side' (the left column), 'below' (under the apps).
import { APP_VIEWS, isCompact, ZONES } from '@/components/widgets/widgetOrder'

// a panel has no form for the top row yet: only the five measures go there
const PANEL_ZONES = ['side', 'below']

// The home's own cards, in the order and the zone they have while nothing was chosen.
export const HOME_CARDS = [
	{ name: 'home:cpu', zone: 'top', zones: ZONES },
	{ name: 'home:mem', zone: 'top', zones: ZONES },
	{ name: 'home:storage', zone: 'top', zones: ZONES },
	{ name: 'home:net', zone: 'top', zones: ZONES },
	{ name: 'home:gpu', zone: 'top', zones: ZONES },
	{ name: 'home:backup', zone: 'top', zones: ZONES },
	// what needs a person can be moved, never hidden
	{ name: 'home:attention', zone: 'side', zones: PANEL_ZONES, pinned: true },
	{ name: 'home:fleet', zone: 'side', zones: PANEL_ZONES },
	{ name: 'home:monitors', zone: 'side', zones: PANEL_ZONES },
]
const BUILT_IN = Object.fromEntries(HOME_CARDS.map(card => [card.name, card]))

/** Where a card goes by itself (`zone`), where it may go (`zones`) and whether it can be hidden (`pinned`: it cannot). */
export function cardRules(name) {
	return BUILT_IN[name] ?? { name, zone: 'side', zones: String(name).startsWith('custom:') ? ['bar', ...PANEL_ZONES] : PANEL_ZONES }
}

/**
 * The cards named in `names` (the ones the account may read, in the order they have when nothing was chosen) as { name, show, zone },
 * in the order that was saved. A card of the home that the saved list does not name comes first, as it is drawn without a choice;
 * the card of a module or an API widget it does not name goes last. A zone the card may not go to counts as none.
 */
export function homeLayout(saved, names) {
	const list = Array.isArray(saved) ? saved.filter(entry => entry && typeof entry.name === 'string') : []
	const placeOf = name => list.findIndex(entry => entry.name === name)
	const rank = (name) => {
		if (placeOf(name) >= 0)
			return placeOf(name)
		if (!BUILT_IN[name])
			return list.length
		// a card of the home that comes after the choice was saved (a fleet that got its first box, a right just given) goes after
		// the card of the home it follows by itself, not before everything
		const before = HOME_CARDS.slice(0, HOME_CARDS.indexOf(BUILT_IN[name])).reverse().find(card => placeOf(card.name) >= 0)
		return before ? placeOf(before.name) + 0.5 : -1
	}
	return names.map((name, index) => ({ name, index }))
		.sort((a, b) => rank(a.name) - rank(b.name) || a.index - b.index)
		.map(({ name }) => {
			const rules = cardRules(name)
			const entry = list.find(item => item.name === name)
			const chosen = isCompact(entry) ? 'bar' : entry?.zone
			return { name, show: Boolean(rules.pinned) || entry?.show !== false, zone: rules.zones.includes(chosen) ? chosen : rules.zone }
		})
}

/**
 * The layout as it is saved: a key is there only when it says something. An API widget placed on the card of a Compose app has the
 * app's name in `app` (from `targets`, by the widget's name) and, unless it is 'detail', how that card shows it in `view` (from `views`,
 * by the app's name): kept with the account like the rest, so that another browser draws it the same.
 */
export function savedLayout(layout, targets = {}, views = {}) {
	return layout.map(({ name, show, zone }) => {
		const app = String(name).startsWith('custom:') ? targets[name] : ''
		return {
			name,
			show,
			...(zone === 'bar' ? { size: 'compact' } : {}),
			...(zone !== 'bar' && zone !== cardRules(name).zone ? { zone } : {}),
			...(app ? { app, ...(APP_VIEWS.includes(views[app]) ? { view: views[app] } : {}) } : {}),
		}
	})
}

/**
 * The list `full` about to be written (`listed`, this page's change, over `stored`, the account's list as just read) with one view per
 * app, given to every widget on it, the ones this page does not list included: a widget left with another would win it back. The
 * view is the one `listed` says for an app named in `chosen` (its view was just chosen); for another app, the one `stored` keeps
 * (a placement adopts it: the page may not know it), or the one `listed` says when `stored` has no widget on that app yet.
 */
export function oneViewPerApp(full, stored, listed, chosen = []) {
	const views = new Map()
	for (const entry of full.filter(item => item.app && !views.has(item.app))) {
		const app = entry.app
		const kept = stored.filter(item => item.app === app)
		const from = chosen.includes(app) || !kept.length ? listed.filter(item => item.app === app) : kept
		views.set(app, from.find(item => APP_VIEWS.includes(item.view))?.view)
	}
	return full.map(({ view, ...entry }) => {
		if (!entry.app)
			return view === undefined ? entry : { ...entry, view }
		return views.get(entry.app) ? { ...entry, view: views.get(entry.app) } : entry
	})
}

/** The layout with the card one place up (-1) or down (1) among the shown cards of its zone; the layout itself when it cannot move. */
export function moveInZone(layout, name, offset, assigned = {}) {
	const card = layout.find(item => item.name === name)
	const peers = layout.filter(item => item.show && !assigned[item.name] && item.zone === card?.zone)
	const target = card?.show && !assigned[name] ? peers[peers.indexOf(card) + offset] : undefined
	if (!target)
		return layout
	const moved = layout.filter(item => item !== card)
	moved.splice(moved.indexOf(target) + (offset > 0 ? 1 : 0), 0, card)
	return moved
}

/** The layout with the card in another zone, last there; the layout itself when the card may not go there. */
export function moveToZone(layout, name, zone) {
	const card = layout.find(item => item.name === name)
	if (!card || card.zone === zone || !cardRules(name).zones.includes(zone))
		return layout
	return [...layout.filter(item => item !== card), { ...card, zone }]
}

/** The layout with the card shown or hidden, where it is; a pinned card stays shown. */
export function setShown(layout, name, show) {
	return layout.map(item => (item.name === name && !cardRules(name).pinned ? { ...item, show } : item))
}

// An earlier build of the API widgets on Compose apps (CasaOS-UI#423) kept its choices in this browser only: which app each widget goes
// on (`dashboard-app-widgets:<account>`, { [widget]: app }) and how an app's card shows them (`app-readings:<account>:<app>`). They are
// read until the account's layout is first saved with them, then removed.
const TARGETS_KEY = account => `dashboard-app-widgets:${account}`
const VIEW_KEY = (account, app) => `app-readings:${account}:${app}`

/** The widgets placed on apps as this browser kept them for `account`: { [widget name]: app name }, empty when none or unreadable. */
export function browserTargets(account) {
	try {
		const kept = JSON.parse(localStorage.getItem(TARGETS_KEY(account)))
		return kept && typeof kept === 'object' && !Array.isArray(kept)
			? Object.fromEntries(Object.entries(kept).filter(([, app]) => typeof app === 'string'))
			: {}
	} catch {
		return {}
	}
}

/** How this browser kept the card of `app` showing its widgets for `account`: 'detail', 'compact', 'off', or undefined. */
export function browserView(account, app) {
	try {
		const view = localStorage.getItem(VIEW_KEY(account, app))
		return ['detail', ...APP_VIEWS].includes(view) ? view : undefined
	} catch {
		return undefined
	}
}

/**
 * Removes what this browser kept for `account` that the layout `saved` (as savedLayout wrote it for that account) now holds: the app of
 * each widget it names, and the view of each app a widget of it is placed on. What it does not name stays.
 */
export function forgetBrowserChoice(account, saved) {
	try {
		const names = new Set(saved.map(entry => entry.name))
		const left = Object.fromEntries(Object.entries(browserTargets(account)).filter(([name]) => !names.has(name)))
		if (Object.keys(left).length)
			localStorage.setItem(TARGETS_KEY(account), JSON.stringify(left))
		else
			localStorage.removeItem(TARGETS_KEY(account))
		for (const app of new Set(saved.map(entry => entry.app).filter(Boolean)))
			localStorage.removeItem(VIEW_KEY(account, app))
	} catch {
		// a browser that refuses its storage keeps nothing to remove
	}
}
