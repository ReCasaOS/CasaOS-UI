import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// The ten sentences of the GPU switch: a file that lacks one would show the bare English key.
const KEYS = [
	'Use the GPU',
	'{name} — in use',
	'{name} — restart the app to use it',
	'No GPU on this box',
	'{name} — its driver is not loaded. The app runs without the GPU.',
	'NVIDIA — not supported yet',
	'NVIDIA — its driver does not answer. The app runs without it.',
	'NVIDIA — the container toolkit is missing.',
	'NVIDIA — Docker is not set up for it yet.',
	'Help',
]
const folder = join(import.meta.dirname, '../../assets/lang')
const files = readdirSync(folder).filter(f => f.endsWith('.json'))
const read = f => JSON.parse(readFileSync(join(folder, f), 'utf8'))

describe('the language keys of the GPU switch', () => {
	it.each(files)('are all in %s', (file) => {
		const lang = read(file)
		expect(KEYS.filter(k => typeof lang[k] !== 'string' || lang[k] === '')).toEqual([])
	})

	it('are French in fr_FR', () => {
		const fr = read('fr_FR.json')
		expect(KEYS.filter(k => fr[k] === k)).toEqual([])
	})
})
