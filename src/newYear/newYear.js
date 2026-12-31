// A New Year easter egg: a sparkle from 31 December to 7 January, and the word "newyear" all year.
const WORD = 'newyear'

// the year to wish on the days the sparkle shows (browser's local date), else null
export function newYearOf(date) {
	const month = date.getMonth()
	const day = date.getDate()
	if (month === 11 && day === 31)
		return date.getFullYear() + 1
	return month === 0 && day <= 7 ? date.getFullYear() : null
}

// for the typed word, which works outside those days too: December looks ahead
export const yearToWish = (date = new Date()) => date.getFullYear() + (date.getMonth() === 11 ? 1 : 0)

// a keydown handler that calls back once the word has been typed outside any field
export function typedNewYear(callback) {
	let typed = ''
	return (event) => {
		if (typeof event.key !== 'string' || event.key.length !== 1 || event.ctrlKey || event.metaKey || event.altKey)
			return
		if (event.target?.closest?.('input, textarea, [contenteditable]:not([contenteditable="false"])')) {
			typed = ''
			return
		}
		typed = (typed + event.key.toLowerCase()).slice(-WORD.length)
		if (typed === WORD) {
			typed = ''
			callback()
		}
	}
}

// the drawing is loaded only when asked for
// a chunk that does not load (a box just updated, a link down) costs the egg only
export function celebrate(text) {
	return import('./fireworks')
		.then(module => module.playFireworks(text))
		.catch(error => console.warn('New Year animation not loaded', error))
}
