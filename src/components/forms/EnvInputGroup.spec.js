import { describe, expect, it } from 'vitest'
import EnvInputGroup from './EnvInputGroup.vue'

const { match, shows, addItem, removeItem } = EnvInputGroup.methods

// the group as its methods see it, with its rows
function group(rows) {
	const context = { filter: '', matched: null, items: rows }
	context.match = () => match.call(context)
	context.shows = item => shows.call(context, item)
	return context
}

describe('the filter of the environment variables', () => {
	const rows = () => [{ container: 'TMDB_API', host: 'x' }, { container: 'TZ', host: 'America/Sao_Paulo' }, { container: 'LOG_LEVEL', host: 'info' }]

	it('shows the rows whose name or value holds the words, case aside, and all of them without a filter', () => {
		const context = group(rows())
		expect(context.items.every(context.shows)).toBe(true)
		context.filter = ' sao '
		context.match()
		expect(context.items.filter(context.shows).map(row => row.container)).toEqual(['TZ'])
		context.filter = 'api'
		context.match()
		expect(context.items.filter(context.shows).map(row => row.container)).toEqual(['TMDB_API'])
		context.filter = 'nothing'
		context.match()
		expect(context.matched).toEqual([])
		context.filter = ''
		context.match()
		expect(context.matched).toBeNull()
	})

	it('keeps the row being edited in view, whatever it now holds', () => {
		const context = group(rows())
		context.filter = 'api'
		context.match()
		context.items[0].container = 'SOMETHING_ELSE'
		expect(context.shows(context.items[0])).toBe(true)
		expect(context.shows(context.items[1])).toBe(false)
	})

	it('clears the filter on Add, so the new empty row shows', () => {
		const context = group(rows())
		context.filter = 'api'
		context.match()
		addItem.call(context)
		expect(context.filter).toBe('')
		expect(context.items).toHaveLength(4)
	})

	it('removes the row clicked, by its place in the whole list, a filter on or not', () => {
		const context = group(rows())
		context.filter = 'info'
		context.match()
		removeItem.call(context, 2)
		expect(context.items.map(row => row.container)).toEqual(['TMDB_API', 'TZ'])
		// the only match is gone: no row shows, so the empty line says so
		expect(context.matched).not.toBeNull()
		expect(context.items.some(context.shows)).toBe(false)
	})
})
