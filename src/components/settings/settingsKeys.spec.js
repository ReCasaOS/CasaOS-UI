import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SETTINGS_CATEGORIES } from './categories'

// Every word of the Settings menu (CasaOS#269) in every language: a file that lacks one shows the bare English key.
const source = readFileSync(join(import.meta.dirname, '../TopBar.vue'), 'utf8')
const panel = source.slice(source.indexOf('class="_settings-panel"'), source.indexOf('<!-- Restart or Shutdown Start -->'))
const KEYS = [...new Set([
	...[...panel.matchAll(/\$t\("([^"]+)"\)|\$t\('([^']+)'/g)].map(m => m[1] ?? m[2]),
	...SETTINGS_CATEGORIES.flatMap(c => [c.name, c.hint]),
	'Search settings',
])]
const folder = join(import.meta.dirname, '../../assets/lang')
const files = readdirSync(folder).filter(f => f.endsWith('.json'))
const read = f => JSON.parse(readFileSync(join(folder, f), 'utf8'))

describe('the words of the Settings menu', () => {
	it('are read from the panel', () => {
		expect(KEYS.length).toBeGreaterThan(90)
	})

	it.each(files)('are all in %s', (file) => {
		const lang = read(file)
		expect(KEYS.filter(k => typeof lang[k] !== 'string' || lang[k] === '')).toEqual([])
	})
})
