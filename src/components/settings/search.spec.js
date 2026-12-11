import { describe, expect, it } from 'vitest'
import en from '@/assets/lang/en_US.json'
import fr from '@/assets/lang/fr_FR.json'
import pt from '@/assets/lang/pt_BR.json'
import { SETTINGS_CATEGORIES } from './categories'
import { foldForSearch, opensSettingsSearch, SETTINGS_ROWS, settingsRowsMatching } from './search'

const french = key => fr[key] || key
const ids = (query, translate = french) => [...settingsRowsMatching(query, translate)]

describe('the settings search (CasaOS#269)', () => {
	it('lists the 40 rows once, each in a category of the menu', () => {
		expect(SETTINGS_ROWS).toHaveLength(40)
		expect(new Set(SETTINGS_ROWS.map(r => r.id)).size).toBe(40)
		const categories = SETTINGS_CATEGORIES.map(c => c.id)
		for (const row of SETTINGS_ROWS)
			expect(categories, row.id).toContain(row.category)
	})

	it('matches the label shown, without case or accents', () => {
		expect(foldForSearch('Écran Été')).toBe('ecran ete')
		expect(ids('LANGUE')).toEqual(['language'])
		expect(ids('ÉCRAN')).toEqual(['wallpaper', 'terminal'])
		expect(ids('donnees')).toContain('dockerData')
	})

	it('matches the English key and the keywords in any language', () => {
		expect(ids('wallpaper')).toEqual(['wallpaper'])
		expect(ids('smb')).toEqual(['backupDestinations', 'shareAccounts'])
		expect(ids('2fa')).toEqual(['accounts'])
	})

	it('needs every word, in any order', () => {
		expect(ids('docker données')).toEqual(['dockerData'])
		expect(ids('données docker')).toEqual(['dockerData'])
		expect(ids('docker zzz')).toEqual([])
	})

	it('finds every row from a blank query', () => {
		expect(ids('   ')).toHaveLength(40)
	})

	it('has its words in English, French and Brazilian Portuguese', () => {
		for (const key of ['Search settings', 'No setting matches “{query}”.']) {
			for (const lang of [en, fr, pt])
				expect(lang[key], key).toBeTruthy()
		}
		for (const lang of [fr, pt])
			expect(lang['No setting matches “{query}”.']).toContain('{query}')
	})

	it('opens on "/" unless the user is typing in a field', () => {
		const key = (k, target = { tagName: 'BODY' }, more = {}) => opensSettingsSearch({ key: k, target, ...more })
		expect(key('/')).toBe(true)
		expect(key('a')).toBe(false)
		expect(key('/', { tagName: 'INPUT' })).toBe(false)
		expect(key('/', { tagName: 'TEXTAREA' })).toBe(false)
		expect(key('/', { tagName: 'DIV', isContentEditable: true })).toBe(false)
		expect(key('/', undefined, { ctrlKey: true })).toBe(false)
	})
})
