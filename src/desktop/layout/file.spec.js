import { describe, expect, it } from 'vitest'
import { exportLayout, importLayout } from './file'
import { emptyLayout } from './schema'

const layout = { ...emptyLayout(), desktop: { items: [{ id: 'a', kind: 'app', ref: 'jellyfin', col: 0, row: 0 }, { id: 'b', kind: 'app', ref: 'gone', col: 0, row: 1 }] } }

describe('a desktop as a file', () => {
	it('is saved under the account\'s name, as compact JSON: as long as the box counts it', () => {
		const file = exportLayout(layout, 'anna')
		expect(file.name).toBe('desktop-anna.json')
		expect(file.text).toBe(JSON.stringify(layout))
	})

	it('is read back when it also holds a value too deep to be written out again', () => {
		const deep = `${'['.repeat(20000)}${']'.repeat(20000)}`
		const text = `${JSON.stringify(layout).slice(0, -1)},"junk":${deep}}`
		const result = importLayout(text, null)
		expect(result.ok).toBe(true)
		expect(result.layout.desktop.items).toHaveLength(2)
	})

	it('keeps the apps this box has met out of the file', () => {
		expect(JSON.parse(exportLayout({ ...layout, known: ['jellyfin'] }, 'anna').text).known).toBe(null)
	})

	it('leaves the apps met elsewhere behind: this desktop counts its own', () => {
		const text = exportLayout({ ...layout, known: ['jellyfin', 'frigate'] }, 'anna').text
		expect(importLayout(text, null).layout.known).toBe(null)
	})

	it('is read back without the apps this account does not have', () => {
		const result = importLayout(exportLayout(layout, 'anna').text, new Set(['jellyfin']))
		expect(result.ok).toBe(true)
		expect(result.layout.desktop.items.map(item => item.ref)).toEqual(['jellyfin'])
	})

	it('refuses a file too long to be read, rather than call it an empty desktop', () => {
		const text = JSON.stringify({ ...layout, version: 1, padding: 'x'.repeat(600 * 1024) })
		expect(importLayout(text, null)).toEqual({ ok: false, reason: 'This file is not a desktop.' })
	})

	it('refuses a file that is not a desktop', () => {
		expect(importLayout('not json', new Set())).toEqual({ ok: false, reason: 'This file is not a desktop.' })
		expect(importLayout(JSON.stringify({ version: 99 }), new Set())).toEqual({ ok: false, reason: 'This file is not a desktop.' })
	})

	it('keeps everything when the account\'s app list is not complete', () => {
		const result = importLayout(exportLayout(layout, 'anna').text, null)
		expect(result.layout.desktop.items).toHaveLength(2)
	})

	it('reads a file saved before blocks could move, with every block in its own place', () => {
		const old = JSON.stringify({ version: 1, desktop: { items: [{ id: 'a', kind: 'app', ref: 'jellyfin', col: 0, row: 0 }] }, folders: {}, rev: 3 })
		const result = importLayout(old, null)
		expect(result.ok).toBe(true)
		expect(result.layout.places).toEqual({})
	})

	it('carries where the blocks were moved, still as version 1', () => {
		const moved = { ...layout, places: { clock: { col: 1, row: 0 }, cards: { col: 4, row: 2 } } }
		const { text } = exportLayout(moved, 'anna')
		expect(JSON.parse(text).version).toBe(1)
		expect(importLayout(text, new Set(['jellyfin'])).layout.places).toEqual({ clock: { col: 1, row: 0 }, cards: { col: 4, row: 2 } })
	})
})
