import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// The menu entry of an app built on the box and the line of its progress card: a file that lacks one would show the bare English key.
const KEYS = ['Rebuild images', 'Building the images']
const folder = join(import.meta.dirname, '../../assets/lang')
const files = readdirSync(folder).filter(f => f.endsWith('.json'))
const read = f => JSON.parse(readFileSync(join(folder, f), 'utf8'))

describe('the language keys of the image rebuild', () => {
	it.each(files)('are all in %s', (file) => {
		const lang = read(file)
		expect(KEYS.filter(k => typeof lang[k] !== 'string' || lang[k] === '')).toEqual([])
	})

	it('are French in fr_FR', () => {
		const fr = read('fr_FR.json')
		expect(KEYS.filter(k => fr[k] === k)).toEqual([])
	})
})
