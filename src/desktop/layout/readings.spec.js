import { describe, expect, it } from 'vitest'
import { configuredGroups, fitReadings, present } from './readings'
import { emptyLayout, migrateLayout } from './schema'

const groups = new Map([['net', {}], ['photos', {}]])
const widgets = [{ name: 'custom:aaaaaaaa' }]
const cards = rows => new Map([[widgets[0].name, { rows: rows.map(label => ({ label, value: '1' })) }]])
const items = ['net', 'photos', 'files'].map((ref, row) => ({ kind: 'app', ref, col: 0, row }))

describe('desktop widget presentation', () => {
	it('inherits individual defaults and discards invalid sizes on reload', () => {
		const layout = emptyLayout()
		layout.readingTiles = { defaults: { style: 3 }, apps: { net: { size: 3, mode: 2 }, photos: { size: 900 } } }
		const loaded = migrateLayout(JSON.stringify(layout))
		const result = configuredGroups(groups, loaded.readingTiles)
		expect(result.get('net').settings).toEqual({ style: 3, size: 3, mode: 2 })
		expect(result.get('photos').settings).toEqual({ style: 3, size: 2, mode: 1 })
	})
	it('keeps the original source order and never binds an ambiguous label', () => {
		const source = cards(['Down', 'Up', 'Ping'])
		const [down, up, ping] = present(widgets, source, {}).unique
		const choice = { primary: ping.id, left: down.id, right: '', order: [ping.id], hidden: [up.id] }
		const result = present(widgets, source, choice)
		expect(result.primary.label).toBe('Ping')
		expect(result.summary).toEqual([down])
		expect(result.visible).toEqual([ping, down])
		expect(present(widgets, cards(['Down', 'Ping', 'Ping']), choice).stale).toBe(true)
		expect(present(widgets, cards(['Down', 'Up']), choice).primary.label).toBe('Down')
		expect(present(widgets, source, {}).visible[0]).toEqual(down)
	})
	it('packs around reserved cells and falls back without changing the saved positions', () => {
		const configured = configuredGroups(groups, { defaults: { size: 3 } })
		for (const packed of [true, false]) {
			for (const cols of [2, 3, 5]) {
				const blocked = new Set(['0:0'])
				const result = fitReadings(items, configured, cols, 3, blocked, packed)
				for (const item of result) {
					for (let x = 0; x <= Number(item.span >= 2); x++) {
						for (let y = 0; y <= Number(item.span === 3); y++) {
							const key = `${item.col + x}:${item.row + y}`
							expect(blocked.has(key)).toBe(false)
							expect(item.col + x).toBeLessThan(cols)
							expect(item.row + y).toBeLessThan(3)
							blocked.add(key)
						}
					}
				}
			}
		}
		expect(items[0]).not.toHaveProperty('span')
	})
})
