// How a window that knows an app only by its name has it updated: the app's card does it, as its own
// "Check then update" does, with all it follows of an update it asked for (its toast, the "update
// blocked" window). A card that can update its app says so here while it is mounted; a card the grid
// hides (a filter, a hidden app) is not mounted, and then nobody answers for its app.
const offers = new Map()

// `run` starts the update; `available` says whether the grid knows of one: true, false, or null where
// it cannot know (the update checks of the app are off); `busy` whether this card is asking for one.
// Returns what takes the offer back.
export function offerUpdate(name, offer) {
	offers.set(name, [...(offers.get(name) || []), offer])

	return () => {
		const left = (offers.get(name) || []).filter(other => other !== offer)
		if (left.length) {
			offers.set(name, left)
		} else {
			offers.delete(name)
		}
	}
}

export const canUpdate = name => offers.has(name)

// true when a card of the app knows of an update, null when none does and one cannot know, else false
export function updateAvailable(name) {
	const answers = (offers.get(name) || []).map(offer => offer.available())
	if (answers.includes(true)) {
		return true
	}

	return answers.includes(null) ? null : false
}

// The first card of the app does it: an app may have several cards (a favourite and its place in the
// grid), and one update is enough. None is started while any of them is asking for one. False when no
// card is there to do it.
export function askUpdate(name) {
	const cards = offers.get(name)
	if (!cards) {
		return false
	}
	if (!cards.some(offer => offer.busy())) {
		cards[0].run()
	}

	return true
}
