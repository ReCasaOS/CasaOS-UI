import { describe, expect, it } from 'vitest'
import { homeLayout } from '@/components/dashboard/homeLayout'
import { combineWidgetSettings } from '@/components/widgets/widgetOrder'
import { deskWidgets, fitChips, withSize } from './widgets'

const widget = id => ({ name: `custom:${id}`, id, title: id })
const a = widget('aaaaaaaa')
const b = widget('bbbbbbbb')
const c = widget('cccccccc')

describe('the API widgets on the desktop, by the dashboards\' choice', () => {
	it('follows the saved order and leaves the hidden ones out', () => {
		const saved = [{ name: c.name, show: true }, { name: 'module:virt', show: true }, { name: a.name, show: false }, { name: b.name, show: true }]
		expect(deskWidgets([a, b, c], saved).cards.map(item => item.id)).toEqual(['cccccccc', 'bbbbbbbb'])
	})

	it('draws the compact ones as chips, the others as cards', () => {
		const saved = [{ name: a.name, show: true, size: 'compact' }, { name: b.name, show: true }, { name: c.name, show: true, size: 'compact' }]
		const { chips, cards } = deskWidgets([a, b, c], saved)
		expect(chips.map(item => item.id)).toEqual(['aaaaaaaa', 'cccccccc'])
		expect(cards.map(item => item.id)).toEqual(['bbbbbbbb'])
	})

	it('puts a widget the choice does not name last, as a card', () => {
		const saved = [{ name: b.name, show: true }]
		expect(deskWidgets([a, b], saved).cards.map(item => item.id)).toEqual(['bbbbbbbb', 'aaaaaaaa'])
	})

	it('shows nothing while the choice is unknown, or could not be read', () => {
		expect(deskWidgets([a, b], null)).toEqual({ chips: [], cards: [] })
		expect(deskWidgets([a, b], false)).toEqual({ chips: [], cards: [] })
	})

	it('reads a list saved before chips existed: every widget a card', () => {
		const old = [{ name: a.name, show: true }, { name: b.name, show: true }]
		expect(deskWidgets([a, b], old)).toEqual({ chips: [], cards: [a, b] })
	})
})

describe('how many chips the row under the clock draws before "+N"', () => {
	it('draws them all when they fit', () => {
		expect(fitChips([100, 100, 100], 300, 48)).toBe(3)
		expect(fitChips([], 300, 48)).toBe(0)
	})

	it('keeps room for "+N" when they do not', () => {
		// 48 + 100 + 100 = 248 fits in 260; a third would not
		expect(fitChips([100, 100, 100], 260, 48)).toBe(2)
		expect(fitChips([100, 120, 100, 100], 300, 48)).toBe(2)
	})

	it('always draws one chip, however narrow the row', () => {
		expect(fitChips([200, 200], 100, 48)).toBe(1)
	})
})

describe('a chip made a card, and a card a chip', () => {
	it('sets and drops size: compact, keeping the rest', () => {
		const saved = [{ name: 'module:virt', show: false }, { name: a.name, show: true, zone: 'below' }, { name: b.name, show: false, size: 'compact' }]
		const chip = withSize(saved, a.name, true)
		expect(chip).toEqual([{ name: 'module:virt', show: false }, { name: a.name, show: true, size: 'compact' }, saved[2]])
		expect(withSize(chip, b.name, false)).toEqual([{ name: 'module:virt', show: false }, { name: a.name, show: true, size: 'compact' }, { name: b.name, show: false }])
	})

	it('adds a widget the list does not name yet, shown, at the end', () => {
		expect(withSize([{ name: a.name, show: true }], c.name, true)).toEqual([{ name: a.name, show: true }, { name: c.name, show: true, size: 'compact' }])
		expect(withSize(undefined, c.name, false)).toEqual([{ name: c.name, show: true }])
	})

	it('writes what the new dashboard and the classic one read back the same way', () => {
		const saved = withSize([{ name: a.name, show: true }], a.name, true)
		expect(homeLayout(saved, [a.name])).toEqual([{ name: a.name, show: true, zone: 'bar' }])
		expect(combineWidgetSettings([], saved)).toEqual(saved)
	})
})

describe('account placements on the desktop and phone', () => {
	const targets = new Set(['photos'])
	it('groups cards and chips in saved order and ignores hidden and deleted entries', () => {
		const saved = [
			{ name: 'custom:deleted', app: 'photos', view: 'off' },
			{ name: b.name, app: 'photos', size: 'compact', view: 'compact' },
			{ name: a.name, app: 'photos' },
			{ name: c.name, app: 'photos', show: false },
		]
		const result = deskWidgets([a, b, c], saved, targets)
		expect(result.readings.get('photos')).toEqual({ view: 'compact', widgets: [b, a] })
		expect(result.cards).toEqual([])
		expect(result.chips).toEqual([])
		expect(deskWidgets([a, b, c], saved, new Set()).cards).toEqual([a])
	})
	it('respects Hide, explicit detachment and a failed account read', () => {
		const saved = [{ name: a.name, app: 'photos', view: 'off' }, { name: b.name, app: '' }]
		expect(deskWidgets([a, b], saved, targets)).toEqual({ readings: new Map(), cards: [b], chips: [] })
		expect(deskWidgets([a], false, targets)).toEqual({ readings: new Map(), cards: [], chips: [] })
	})
})
