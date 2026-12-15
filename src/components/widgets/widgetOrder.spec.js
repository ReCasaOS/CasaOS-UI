import { describe, expect, it } from 'vitest'
import { combineWidgetSettings, moveWidget, resetWidgetOrder, withAbsent } from './widgetOrder'

const shipped = [
	{ name: 'clock', show: true },
	{ name: 'cpu', show: true },
	{ name: 'disks', show: true },
	{ name: 'network', show: true },
]

describe('the widgets, as saved and as shipped', () => {
	it('keeps the order somebody saved', () => {
		const saved = [
			{ name: 'network', show: true },
			{ name: 'clock', show: false },
			{ name: 'disks', show: true },
			{ name: 'cpu', show: true },
		]
		expect(combineWidgetSettings(shipped, saved)).toEqual(saved)
	})

	it('adds a widget the saved list does not know at the end, as shipped', () => {
		const saved = [{ name: 'disks', show: false }, { name: 'clock', show: true }]
		const combined = combineWidgetSettings(shipped, saved)
		expect(combined.map(w => w.name)).toEqual(['disks', 'clock', 'cpu', 'network'])
		expect(combined[0].show).toBe(false)
	})

	it('drops a widget this dashboard no longer ships, and a name saved twice', () => {
		const saved = [{ name: 'weather', show: true }, { name: 'cpu', show: false }, { name: 'cpu', show: true }]
		expect(combineWidgetSettings(shipped, saved)).toEqual([
			{ name: 'cpu', show: false },
			{ name: 'clock', show: true },
			{ name: 'disks', show: true },
			{ name: 'network', show: true },
		])
	})

	it('keeps the Compose app an API widget is placed on, and how it is shown there, and nothing of the kind on another widget', () => {
		const saved = [
			{ name: 'custom:ab12cd34', show: true, app: 'photos', view: 'off' },
			{ name: 'custom:bbbbbbbb', show: true, app: 'speed', view: 'detail' },
			{ name: 'custom:cccccccc', show: true, app: '', view: 'off' },
			{ name: 'module:scan', show: true, app: 'photos' },
		]
		expect(combineWidgetSettings([], saved)).toEqual([
			{ name: 'custom:ab12cd34', show: true, app: 'photos', view: 'off' },
			{ name: 'custom:bbbbbbbb', show: true, app: 'speed' },
			{ name: 'custom:cccccccc', show: true },
			{ name: 'module:scan', show: true },
		])
	})

	it('starts from what is shipped when nothing usable was saved', () => {
		expect(combineWidgetSettings(shipped, '')).toEqual(shipped)
		expect(combineWidgetSettings(shipped, null)).toEqual(shipped)
		expect(combineWidgetSettings(shipped, [null, { show: true }])).toEqual(shipped)
	})
})

describe('moving a widget with the keyboard', () => {
	it('moves one place up or down', () => {
		expect(moveWidget(shipped, 0, 1).map(w => w.name)).toEqual(['cpu', 'clock', 'disks', 'network'])
		expect(moveWidget(shipped, 3, -1).map(w => w.name)).toEqual(['clock', 'cpu', 'network', 'disks'])
	})

	it('does nothing past either end, and leaves the list it was given alone', () => {
		expect(moveWidget(shipped, 0, -1)).toBe(shipped)
		expect(moveWidget(shipped, 3, 1)).toBe(shipped)
		moveWidget(shipped, 1, 1)
		expect(shipped.map(w => w.name)).toEqual(['clock', 'cpu', 'disks', 'network'])
	})
})

describe('putting the widgets back in the order they ship', () => {
	it('restores the shipped order and keeps what was hidden hidden', () => {
		const chosen = [
			{ name: 'network', show: true },
			{ name: 'clock', show: false },
			{ name: 'disks', show: true },
			{ name: 'cpu', show: true },
		]
		expect(resetWidgetOrder(chosen, shipped.map(w => w.name))).toEqual([
			{ name: 'clock', show: false },
			{ name: 'cpu', show: true },
			{ name: 'disks', show: true },
			{ name: 'network', show: true },
		])
		expect(chosen[0].name).toBe('network')
	})

	it('puts a name the dashboard does not ship at the end rather than losing it', () => {
		const list = [{ name: 'weather', show: true }, { name: 'disks', show: true }, { name: 'clock', show: true }]
		expect(resetWidgetOrder(list, ['clock', 'disks']).map(w => w.name)).toEqual(['clock', 'disks', 'weather'])
	})
})

describe('the cards of the modules among the widgets', () => {
	const withCard = [...shipped, { name: 'module:wake-on-lan', show: true }]

	it('adds a card that the saved list does not know at the end', () => {
		const saved = shipped.map(widget => ({ ...widget }))
		expect(combineWidgetSettings(withCard, saved).at(-1)).toEqual({ name: 'module:wake-on-lan', show: true })
	})

	it('keeps the place and the hidden state of a saved card while the list of cards does not have it yet', () => {
		const saved = [{ name: 'clock', show: true }, { name: 'module:wake-on-lan', show: false }, { name: 'cpu', show: true }]
		expect(combineWidgetSettings(shipped, saved).map(w => [w.name, w.show])).toEqual([['clock', true], ['module:wake-on-lan', false], ['cpu', true], ['disks', true], ['network', true]])
		// and the card keeps them when the list comes
		expect(combineWidgetSettings(withCard, combineWidgetSettings(shipped, saved)).map(w => w.name)).toEqual(['clock', 'module:wake-on-lan', 'cpu', 'disks', 'network'])
	})

	it('still drops what is not a widget nor a card, and a card saved twice', () => {
		const saved = [{ name: 'module:Bad Name', show: true }, { name: 'module:', show: true }, { name: 'modul:x', show: true }, { name: 5, show: true }, { name: 'module:a', show: true }, { name: 'module:a', show: false }]
		expect(combineWidgetSettings(shipped, saved).map(w => w.name)).toEqual(['module:a', 'clock', 'cpu', 'disks', 'network'])
	})

	it('puts back the saved cards that Settings did not list, where they were', () => {
		const full = [{ name: 'clock', show: true }, { name: 'module:gone', show: false }, { name: 'cpu', show: true }]
		// after the widget it came after
		expect(withAbsent([{ name: 'cpu', show: true }, { name: 'clock', show: true }], full, ['clock', 'cpu']).map(w => w.name)).toEqual(['cpu', 'clock', 'module:gone'])
		expect(withAbsent(full, full, ['clock', 'cpu'])).toEqual(full)
	})
})

describe('the API widgets among the widgets', () => {
	it('keeps the place and the hidden state of a saved API widget that the list does not have', () => {
		const saved = [{ name: 'clock', show: true }, { name: 'custom:ab12cd34', show: false }, { name: 'cpu', show: true }]
		expect(combineWidgetSettings(shipped, saved).map(w => [w.name, w.show])).toEqual([['clock', true], ['custom:ab12cd34', false], ['cpu', true], ['disks', true], ['network', true]])
	})

	it('adds a new API widget after the others, shown', () => {
		const saved = [...shipped.map(widget => ({ ...widget })), { name: 'module:wake-on-lan', show: true }]
		expect(combineWidgetSettings([...shipped, { name: 'custom:ab12cd34', show: true }], saved).at(-1)).toEqual({ name: 'custom:ab12cd34', show: true })
	})

	it('drops a key that is not the id of an API widget', () => {
		const saved = [{ name: 'custom:AB', show: true }, { name: 'custom:AB12CD34', show: true }, { name: 'custom:ab12cd345', show: true }, { name: 'custom:ab12-d34', show: true }, { name: 'custom:', show: true }, { name: 'xcustom:ab12cd34', show: true }]
		expect(combineWidgetSettings(shipped, saved).map(w => w.name)).toEqual(['clock', 'cpu', 'disks', 'network'])
	})
})

describe('the size of an API widget', () => {
	it('is kept for an API widget, where it is, and for nothing else; no key is added to an entry that has none', () => {
		const saved = [
			{ name: 'clock', show: true, size: 'compact' },
			{ name: 'custom:ab12cd34', show: true, size: 'compact' },
			{ name: 'custom:zz99zz99', show: false, size: 'huge' },
			{ name: 'module:m', show: true, size: 'compact' },
			{ name: 'custom:aaaaaaaa', show: true },
		]
		const combined = combineWidgetSettings([{ name: 'clock', show: true }], saved)
		expect(combined).toEqual([
			{ name: 'clock', show: true },
			{ name: 'custom:ab12cd34', show: true, size: 'compact' },
			{ name: 'custom:zz99zz99', show: false },
			{ name: 'module:m', show: true },
			{ name: 'custom:aaaaaaaa', show: true },
		])
		expect(Object.keys(combined[4])).toEqual(['name', 'show'])
		// a second pass changes nothing: the classic home does not write the choice again at each load
		expect(combineWidgetSettings([{ name: 'clock', show: true }], combined)).toEqual(combined)
	})
})

describe('the cards of the new home among the widgets', () => {
	// what the new home saves: its own cards, the zone a card was moved to, a module's card moved under the apps
	const saved = [
		{ name: 'home:net', show: true },
		{ name: 'clock', show: true },
		{ name: 'home:storage', show: false, zone: 'side' },
		{ name: 'module:wake-on-lan', show: true, zone: 'below' },
		{ name: 'custom:ab12cd34', show: true, size: 'compact' },
		{ name: 'cpu', show: true },
		{ name: 'disks', show: true },
		{ name: 'network', show: true },
	]

	it('keeps them where they are, with their zone: the classic home has nothing to write back', () => {
		expect(combineWidgetSettings(shipped, saved)).toEqual(saved)
	})

	it('keeps a zone it knows and no other, on any entry', () => {
		const combined = combineWidgetSettings(shipped, [{ name: 'home:cpu', show: true, zone: 'attic' }, { name: 'clock', show: true, zone: 'below' }, { name: 'home:mem', show: true, zone: 'top', colour: 'red' }])
		expect(combined.slice(0, 3)).toEqual([{ name: 'home:cpu', show: true }, { name: 'clock', show: true, zone: 'below' }, { name: 'home:mem', show: true, zone: 'top' }])
	})

	it('drops a name that only looks like one of them', () => {
		const names = ['home:', 'home:CPU', 'home:cpu-1', 'home:averyveryverylongname', 'xhome:cpu']
		expect(combineWidgetSettings(shipped, names.map(name => ({ name, show: true }))).map(w => w.name)).toEqual(['clock', 'cpu', 'disks', 'network'])
	})

	it('puts them back where they were when the settings hand back the widgets they list', () => {
		const listed = [{ name: 'cpu', show: true }, { name: 'clock', show: false }, { name: 'disks', show: true }, { name: 'network', show: true }]
		expect(withAbsent(listed, saved, listed.map(w => w.name)).map(w => w.name)).toEqual(['home:net', 'cpu', 'clock', 'home:storage', 'module:wake-on-lan', 'custom:ab12cd34', 'disks', 'network'])
	})
})

describe('one list for two homes that each list their own cards', () => {
	const names = list => list.map(w => w.name)
	const on = name => ({ name, show: true })
	const own = ['home:cpu', 'home:mem', 'home:storage', 'home:net', 'home:backup', 'home:attention']

	it('keeps the order of the classic home when the new home saves its cards for the first time', () => {
		// the classic home has a card of a module between two of its widgets; the new home lists six cards of its own before the modules
		const saved = ['clock', 'module:a', 'weather', 'module:b'].map(on)
		const listed = [...own, 'module:a', 'module:b'].map(on)
		const written = names(withAbsent(listed, saved, names(listed)))
		expect(written.filter(name => !name.startsWith('home:'))).toEqual(['clock', 'module:a', 'weather', 'module:b'])
		// and nothing moves when it saves again
		expect(names(withAbsent(listed, written.map(on), names(listed)))).toEqual(written)
	})

	it('keeps the order of the new home when the classic home moves one of its widgets', () => {
		const saved = [...own.slice(0, 5), 'module:m', 'home:attention', 'clock', 'cpu'].map(on)
		// the classic home lists its widgets and the card, and puts the clock first
		const listed = ['clock', 'module:m', 'cpu'].map(on)
		const written = names(withAbsent(listed, saved, names(listed)))
		expect(written.filter(name => name.startsWith('home:') || name.startsWith('module:'))).toEqual([...own.slice(0, 5), 'module:m', 'home:attention'])
		expect(written.filter(name => !name.includes(':'))).toEqual(['clock', 'cpu'])
	})
})
