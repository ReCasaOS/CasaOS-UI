import { describe, expect, it } from 'vitest'
import { combineWidgetSettings } from '@/components/widgets/widgetOrder'
import { cardRules, HOME_CARDS, homeLayout, moveInZone, moveToZone, oneViewPerApp, savedLayout, setShown } from './homeLayout'

const home = HOME_CARDS.map(card => card.name)
const names = [...home, 'module:scan', 'custom:ab12cd34']
const zones = layout => Object.fromEntries(['bar', 'top', 'side', 'below'].map(zone => [zone, layout.filter(card => card.show && card.zone === zone).map(card => card.name)]))

describe('the layout of the home, from what was saved', () => {
	it('is the home of today while nothing was chosen', () => {
		for (const saved of [null, false, '', [], [{ name: 'clock', show: true }]]) {
			expect(zones(homeLayout(saved, names))).toEqual({
				bar: [],
				top: ['home:cpu', 'home:mem', 'home:storage', 'home:net', 'home:gpu', 'home:backup'],
				side: ['home:attention', 'home:fleet', 'home:monitors', 'module:scan', 'custom:ab12cd34'],
				below: [],
			})
		}
	})

	it('still shows the graphics card, after the network card, for a saved layout that does not name it', () => {
		const saved = [{ name: 'home:cpu', show: true }, { name: 'home:mem', show: true }, { name: 'home:storage', show: true }, { name: 'home:net', show: true }, { name: 'home:backup', show: true }]
		expect(zones(homeLayout(saved, names)).top).toEqual(['home:cpu', 'home:mem', 'home:storage', 'home:net', 'home:gpu', 'home:backup'])
	})

	it('keeps the home\'s cards first for an account that only ordered its widgets', () => {
		const saved = [{ name: 'custom:ab12cd34', show: true }, { name: 'clock', show: true }, { name: 'module:scan', show: false }]
		const layout = homeLayout(saved, names)
		expect(zones(layout).side).toEqual(['home:attention', 'home:fleet', 'home:monitors', 'custom:ab12cd34'])
		expect(layout.find(card => card.name === 'module:scan')).toEqual({ name: 'module:scan', show: false, zone: 'side' })
	})

	it.each([
		['a saved order', [{ name: 'home:net', show: true }, { name: 'home:cpu', show: true }], l => zones(l).top, ['home:net', 'home:gpu', 'home:backup', 'home:cpu', 'home:mem', 'home:storage']],
		['a hidden card', [{ name: 'home:mem', show: false }], l => zones(l).top, ['home:cpu', 'home:storage', 'home:net', 'home:gpu', 'home:backup']],
		['a card moved to the left column', [{ name: 'home:storage', show: true, zone: 'side' }], l => zones(l).side, ['home:storage', 'home:attention', 'home:fleet', 'home:monitors', 'module:scan', 'custom:ab12cd34']],
		['a card moved under the apps', [{ name: 'home:attention', show: true, zone: 'below' }], l => zones(l).below, ['home:attention']],
		['an API widget made a chip', [{ name: 'custom:ab12cd34', show: true, size: 'compact' }], l => zones(l).bar, ['custom:ab12cd34']],
		['a chip that also has a zone: the chip wins', [{ name: 'custom:ab12cd34', show: true, size: 'compact', zone: 'below' }], l => zones(l).bar, ['custom:ab12cd34']],
		['a zone the card may not go to', [{ name: 'home:fleet', show: true, zone: 'top' }, { name: 'module:scan', show: true, zone: 'bar' }], l => zones(l).side, ['home:attention', 'home:fleet', 'home:monitors', 'module:scan', 'custom:ab12cd34']],
		['a zone that does not exist', [{ name: 'home:cpu', show: true, zone: 'attic' }], l => zones(l).top.includes('home:cpu'), true],
		['what needs attention saved as hidden: it stays shown', [{ name: 'home:attention', show: false }], l => l.find(card => card.name === 'home:attention').show, true],
	])('follows %s', (_, saved, read, expected) => {
		expect(read(homeLayout(saved, names))).toEqual(expected)
	})

	it('puts a card of the home that comes after the choice was saved behind the one it follows by itself, not before everything', () => {
		// saved while the fleet had no box, by an account that could not read the backups
		const saved = [{ name: 'module:scan', show: true }, { name: 'home:attention', show: true }, { name: 'home:net', show: true }, { name: 'home:cpu', show: true }, { name: 'home:mem', show: true }, { name: 'home:storage', show: true }]
		const layout = homeLayout(saved, names)
		expect(zones(layout).side).toEqual(['module:scan', 'home:attention', 'home:fleet', 'home:monitors', 'custom:ab12cd34'])
		expect(zones(layout).top).toEqual(['home:net', 'home:gpu', 'home:backup', 'home:cpu', 'home:mem', 'home:storage'])
	})

	it('lists only the cards it is given: one the account may not read is not placed', () => {
		const saved = [{ name: 'home:fleet', show: true, zone: 'below' }, { name: 'home:cpu', show: true }]
		expect(homeLayout(saved, ['home:attention', 'home:cpu']).map(card => card.name).sort()).toEqual(['home:attention', 'home:cpu'])
	})

	it('says where each kind of card may go', () => {
		expect(cardRules('home:net').zones).toEqual(['top', 'side', 'below'])
		expect(cardRules('home:attention')).toMatchObject({ zone: 'side', zones: ['side', 'below'], pinned: true })
		expect(cardRules('module:scan')).toMatchObject({ zone: 'side', zones: ['side', 'below'] })
		expect(cardRules('custom:ab12cd34').zones).toEqual(['bar', 'side', 'below'])
	})
})

describe('the layout of the home, as it is saved', () => {
	it('writes no key that says nothing, so that an untouched home saves the plain list', () => {
		expect(savedLayout(homeLayout([], names))).toEqual(names.map(name => ({ name, show: true })))
	})

	it('writes the zone of a card that was moved, and the chip as the size it always was', () => {
		let layout = homeLayout([], names)
		layout = moveToZone(layout, 'home:storage', 'side')
		layout = moveToZone(layout, 'custom:ab12cd34', 'bar')
		layout = moveToZone(layout, 'module:scan', 'below')
		layout = setShown(layout, 'home:mem', false)
		const saved = savedLayout(layout)
		expect(saved.filter(entry => Object.keys(entry).length > 2 || !entry.show)).toEqual([
			{ name: 'home:mem', show: false },
			{ name: 'home:storage', show: true, zone: 'side' },
			{ name: 'custom:ab12cd34', show: true, size: 'compact' },
			{ name: 'module:scan', show: true, zone: 'below' },
		])
		// read again, it is the same layout: and the classic home, which reads the same list, hands it back untouched
		expect(homeLayout(saved, names)).toEqual(layout)
		expect(combineWidgetSettings([], saved)).toEqual(saved)
	})

	it('writes the Compose app an API widget is placed on, and how that app shows it, and the classic home hands them back', () => {
		const layout = moveToZone(homeLayout([], names), 'custom:ab12cd34', 'bar')
		const targets = { 'custom:ab12cd34': 'photos', 'module:scan': 'photos', 'home:cpu': 'photos' }
		const saved = savedLayout(layout, targets, { photos: 'compact' })
		// only an API widget goes on an app
		expect(saved.filter(entry => entry.app)).toEqual([{ name: 'custom:ab12cd34', show: true, size: 'compact', app: 'photos', view: 'compact' }])
		expect(combineWidgetSettings([], saved)).toEqual(saved)
		// detail is the default: not written; an app the widget is not on writes nothing
		expect(savedLayout(layout, targets, { photos: 'detail' }).find(entry => entry.app)).toEqual({ name: 'custom:ab12cd34', show: true, size: 'compact', app: 'photos' })
		expect(savedLayout(layout, { 'custom:ab12cd34': '' }, { photos: 'off' }).find(entry => entry.name === 'custom:ab12cd34')).toEqual({ name: 'custom:ab12cd34', show: true, size: 'compact' })
	})

	it('gives an app\'s view to every widget on it, one this page does not list included', () => {
		const full = [
			{ name: 'custom:aaaaaaaa', show: true, app: 'photos' },
			{ name: 'custom:bbbbbbbb', show: true, app: 'photos', view: 'off' },
			{ name: 'custom:cccccccc', show: true, app: 'speed', view: 'off' },
			{ name: 'clock', show: true },
		]
		// Details chosen for photos on a page that lists only the first widget
		expect(oneViewPerApp(full, full, [full[0]], ['photos'])).toEqual([full[0], { name: 'custom:bbbbbbbb', show: true, app: 'photos' }, full[2], full[3]])
		expect(oneViewPerApp(full, full, [{ ...full[0], view: 'compact' }], ['photos']).filter(entry => entry.app === 'photos').map(entry => entry.view)).toEqual(['compact', 'compact'])
		// a placement on photos, nothing chosen: the view the account keeps for photos stays, and the placed widget takes it
		const placed = { name: 'custom:dddddddd', show: true, app: 'photos' }
		expect(oneViewPerApp([...full, placed], full, [placed]).filter(entry => entry.app === 'photos').map(entry => entry.view)).toEqual(['off', 'off', 'off'])
		// on an app the account has no widget on yet, the page's view goes
		const fresh = { name: 'custom:eeeeeeee', show: true, app: 'new', view: 'compact' }
		expect(oneViewPerApp([...full, fresh], full, [fresh]).at(-1)).toEqual(fresh)
	})

	it('puts a card back in its own zone without a key', () => {
		const layout = moveToZone(moveToZone(homeLayout([], names), 'home:cpu', 'below'), 'home:cpu', 'top')
		expect(savedLayout(layout).find(entry => entry.name === 'home:cpu')).toEqual({ name: 'home:cpu', show: true })
	})
})

describe('moving a card', () => {
	const start = homeLayout([{ name: 'home:mem', show: false }], names)

	it('goes up and down among the shown cards of its zone, over a hidden one', () => {
		expect(zones(moveInZone(start, 'home:storage', -1)).top).toEqual(['home:storage', 'home:cpu', 'home:net', 'home:gpu', 'home:backup'])
		expect(zones(moveInZone(start, 'home:cpu', 1)).top).toEqual(['home:storage', 'home:cpu', 'home:net', 'home:gpu', 'home:backup'])
		expect(zones(moveInZone(start, 'module:scan', -1)).side).toEqual(['home:attention', 'home:fleet', 'module:scan', 'home:monitors', 'custom:ab12cd34'])
	})

	it('stays where it is at the end of its zone, when it is hidden, or when it is not there', () => {
		expect(moveInZone(start, 'home:cpu', -1)).toBe(start)
		expect(moveInZone(start, 'home:backup', 1)).toBe(start)
		expect(moveInZone(start, 'home:mem', 1)).toBe(start)
		expect(moveInZone(start, 'home:nothing', 1)).toBe(start)
	})

	it('goes last in the zone it is moved to, and nowhere it may not go', () => {
		expect(zones(moveToZone(start, 'home:net', 'side')).side).toEqual(['home:attention', 'home:fleet', 'home:monitors', 'module:scan', 'custom:ab12cd34', 'home:net'])
		expect(moveToZone(start, 'home:fleet', 'home:monitors', 'top')).toBe(start)
		expect(moveToZone(start, 'module:scan', 'bar')).toBe(start)
		expect(moveToZone(start, 'home:net', 'top')).toBe(start)
	})

	it('hides and shows a card where it is, but never what needs attention', () => {
		const hidden = setShown(start, 'home:net', false)
		expect(zones(hidden).top).toEqual(['home:cpu', 'home:storage', 'home:gpu', 'home:backup'])
		expect(zones(setShown(hidden, 'home:net', true)).top).toEqual(['home:cpu', 'home:storage', 'home:net', 'home:gpu', 'home:backup'])
		expect(setShown(start, 'home:attention', false).find(card => card.name === 'home:attention').show).toBe(true)
	})
})
