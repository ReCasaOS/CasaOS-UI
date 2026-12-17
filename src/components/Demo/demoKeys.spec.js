import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { NOT_IN_DEMO } from '@/demo.js'

// The public demo's sentences (CasaOS#362), in English and in the languages kept by hand; Crowdin brings the others.
const KEYS = ['Demo: nothing here is real, and nothing you do leaves this browser.', 'Install ReCasaOS', NOT_IN_DEMO]
const LANGS = ['en_US', 'fr_FR', 'pt_BR']

describe('the demo sentences', () => {
	it.each(LANGS)('are all in %s', (lang) => {
		const file = JSON.parse(readFileSync(join(import.meta.dirname, '../../assets/lang', `${lang}.json`), 'utf8'))
		for (const key of KEYS) {
			expect(file[key], key).toBeTruthy()
		}
	})
})
