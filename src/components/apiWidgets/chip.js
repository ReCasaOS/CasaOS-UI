// What an API widget says when it is drawn small, as a chip: the new home's top bar and the desktop's row under the clock.
// `card` is what ModuleCard gives its slot (null while it is read or when its reading failed), `item` the widget of apiWidgetsMixin.

// A chip says one thing: the first value of the card, or its status when it has no row. A card that cannot be read says so with a dash.
export function chipValue(card) {
	return card ? (card.rows[0]?.value || card.status?.text || '') : '—'
}

export function chipLevel(card) {
	return (card?.rows[0]?.value ? card.rows[0].level : card?.status?.level) || 'none'
}

// a bare figure says nothing: the name of the widget comes with it
export function chipName(card, item) {
	return card?.title || item.title || item.id
}

export function chipTitle(card, item) {
	const title = chipName(card, item)
	const label = card?.rows[0]?.value ? card.rows[0].label : ''
	return label && label !== title ? `${title}: ${label}` : title
}
