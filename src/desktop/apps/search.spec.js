import { describe, expect, it } from 'vitest'
import { search } from './search'

const catalog = ['Home Assistant', 'App Store', 'Frígate', 'Jellyfin', 'Files'].map(title => ({ ref: title.toLowerCase().replace(/ /g, '-'), title }))
const titles = apps => apps.map(app => app.title)

describe('searching the apps', () => {
	it('lists every app by title when there is nothing to search', () => {
		expect(titles(search(catalog, '  '))).toEqual(['App Store', 'Files', 'Frígate', 'Home Assistant', 'Jellyfin'])
	})

	it('puts names that start with the search first, then names with a word that does, then the rest', () => {
		expect(titles(search(catalog, 'a'))).toEqual(['App Store', 'Home Assistant', 'Frígate'])
	})

	it('ignores case and accents', () => {
		expect(titles(search(catalog, 'FRIGATE'))).toEqual(['Frígate'])
	})

	it('finds an app by a word inside its name', () => {
		expect(titles(search(catalog, 'store'))).toEqual(['App Store'])
	})

	it('finds nothing for a search nothing matches', () => {
		expect(search(catalog, 'zzz')).toEqual([])
	})

	it('forgives one wrong letter in a longer word', () => {
		expect(titles(search(catalog, 'jelyfin'))).toEqual(['Jellyfin'])
		expect(titles(search(catalog, 'frigaet'))).toEqual([])
	})

	it('does not match the kind before a ref (tool:, link:), which nobody types', () => {
		const tools = [{ ref: 'tool:files', title: 'Files' }, { ref: 'link:wiki', title: 'Wiki' }, { ref: 'tool:vms', title: 'Virtual Machines' }]
		expect(search(tools, 'too')).toEqual([])
		expect(search(tools, 'link')).toEqual([])
		expect(search(tools, 'vms').map(app => app.title)).toEqual(['Virtual Machines'])
	})

	it('reads several spaces as one', () => {
		expect(search(catalog, 'home  assistant').map(app => app.title)).toEqual(['Home Assistant'])
	})
})
