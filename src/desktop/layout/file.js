// A desktop as a file: an account saves its layout and another account (or this one on another
// box) reads it back. What the reader cannot open is left out.
import { MAX_LAYOUT_CHARS, migrateLayout, pruneLayout } from './schema'

/**
 * @param {object} layout the account's layout
 * @param {string} username the account
 * @returns {{ name: string, text: string }} the file's name and its JSON, compact: measured as the box measures it
 */
export function exportLayout(layout, username) {
	// the apps this box has met stay here (placeNew): they are not the desktop's to share
	return { name: `desktop-${username || 'account'}.json`, text: JSON.stringify({ ...layout, known: null }) }
}

/**
 * @param {string} text the file's content
 * @param {Set<string>|null} knownRefs what this account may open; null while its app list is incomplete (nothing is dropped)
 * @returns {{ ok: true, layout: object }|{ ok: false, reason: string }} the layout to use, or why not
 */
export function importLayout(text, knownRefs) {
	// too long to be a desktop: refused here rather than read as an empty one
	if (typeof text !== 'string' || text.length > MAX_LAYOUT_CHARS)
		return { ok: false, reason: 'This file is not a desktop.' }
	let value
	try {
		value = JSON.parse(text)
	} catch {
		// reason: an i18n key, translated where it is shown
		return { ok: false, reason: 'This file is not a desktop.' }
	}
	if (!value || typeof value !== 'object' || value.version !== 1)
		return { ok: false, reason: 'This file is not a desktop.' }
	// the text, not the value: its length was checked, and a value too deep to be written back
	// out would be read as an empty desktop
	// the apps met on another box or account are not ours: this desktop counts its own (placeNew)
	const layout = { ...migrateLayout(text), known: null }
	return { ok: true, layout: knownRefs ? pruneLayout(layout, knownRefs) : layout }
}
