// Where the cards of the new home go, and in which order: the choice of an account, kept in the list of the widgets (`widgets_config`)
// that the classic home also reads. An entry there is { name, show } with, only when it is not the card's own place, `zone` (or
// `size: 'compact'` for an API widget that is a chip in the top bar).
//
// The zones: 'bar' (the chips of the top bar), 'top' (the row of measures), 'side' (the left column), 'below' (under the apps).
import { isCompact, ZONES } from '@/components/widgets/widgetOrder'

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

/** The layout as it is saved: a key is there only when it says something. */
export function savedLayout(layout) {
	return layout.map(({ name, show, zone }) => ({
		name,
		show,
		...(zone === 'bar' ? { size: 'compact' } : {}),
		...(zone !== 'bar' && zone !== cardRules(name).zone ? { zone } : {}),
	}))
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
