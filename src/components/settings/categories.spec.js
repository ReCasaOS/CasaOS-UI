import { describe, expect, it } from 'vitest'
import en from '@/assets/lang/en_US.json'
import fr from '@/assets/lang/fr_FR.json'
import pt from '@/assets/lang/pt_BR.json'
import { pickSettingsCategory, SETTINGS_CATEGORIES, settingsCategoriesFor } from './categories'

describe('the settings categories (CasaOS#269)', () => {
	it('the owner has the seven, an account that may not write only Display', () => {
		expect(settingsCategoriesFor(true).map(c => c.id)).toEqual(['display', 'system', 'storage', 'docker', 'accounts', 'monitoring', 'updates'])
		expect(settingsCategoriesFor(false).map(c => c.id)).toEqual(['display'])
	})

	it('opens the category last opened, or the first one this account has', () => {
		const owner = settingsCategoriesFor(true)
		const account = settingsCategoriesFor(false)
		expect(pickSettingsCategory(owner, 'docker')).toBe('docker')
		expect(pickSettingsCategory(account, 'docker')).toBe('display')
		expect(pickSettingsCategory(owner, null)).toBe('display')
		expect(pickSettingsCategory(owner, 'gone')).toBe('display')
	})

	it('has its names and hints in English, French and Brazilian Portuguese', () => {
		for (const { name, hint } of SETTINGS_CATEGORIES) {
			for (const lang of [en, fr, pt]) {
				expect(lang[name], name).toBeTruthy()
				expect(lang[hint], hint).toBeTruthy()
			}
		}
	})
})
