import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// Every word of the menu of an app card (CasaOS#273) in every language: a file that lacks one shows the bare English key.
const source = readFileSync(join(import.meta.dirname, 'AppCard.vue'), 'utf8')
const menu = source.slice(source.indexOf('<!-- Action Button Start -->'), source.indexOf('<!-- Action Button End -->'))
const KEYS = [...new Set([
	...[...menu.matchAll(/\$t\('([^']+)'/g)].map(m => m[1]),
	// the state in the head, from stateWord and appHealthWarning
	'Running',
	'Stopped',
	'Unhealthy',
	'Starting up',
])]
const folder = join(import.meta.dirname, '../../assets/lang')
const files = readdirSync(folder).filter(f => f.endsWith('.json'))
const read = f => JSON.parse(readFileSync(join(folder, f), 'utf8'))

describe('the words of the app menu', () => {
	it('are read from the menu', () => {
		expect(KEYS.length).toBeGreaterThan(30)
	})

	it.each(files)('are all in %s', (file) => {
		const lang = read(file)
		expect(KEYS.filter(k => typeof lang[k] !== 'string' || lang[k] === '')).toEqual([])
	})
})
