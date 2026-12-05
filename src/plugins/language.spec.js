import { describe, expect, it } from 'vitest'
import { knownLanguage, languageFromBrowser } from './language'

describe('languageFromBrowser', () => {
	it.each([
		['fr', 'fr_fr'],
		['fr-FR', 'fr_fr'],
		['fr-CA', 'fr_fr'],
		['de', 'de_de'],
		['en', 'en_us'],
		['en-GB', 'en_us'],
		['pt', 'pt_pt'],
		['pt-BR', 'pt_br'],
		['zh', 'zh_cn'],
		['zh-CN', 'zh_cn'],
		['zh-HK', 'zh_tw'],
		['zh-Hant-TW', 'zh_tw'],
		['nb-NO', 'no_no'],
		['sv', 'sv_se'],
		['xx', 'en_us'],
		['', 'en_us'],
		[undefined, 'en_us'],
	])('%s gives %s', (browser, listed) => {
		expect(languageFromBrowser(browser)).toBe(listed)
	})
})

describe('knownLanguage', () => {
	it('keeps a listed language and turns any other into English', () => {
		expect(knownLanguage('fr_fr')).toBe('fr_fr')
		expect(knownLanguage('fr')).toBe('en_us')
		expect(knownLanguage('fr_ca')).toBe('en_us')
		expect(knownLanguage(undefined)).toBe('en_us')
	})
})
