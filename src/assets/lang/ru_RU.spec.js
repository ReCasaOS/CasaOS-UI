import { describe, expect, it } from 'vitest'
import { createI18n } from 'vue-i18n'
import en from './en_US.json'
import ru from './ru_RU.json'

// The {…} tokens of a message: named placeholders and literal escapes like {'|'}.
const tokens = text => [...text.matchAll(/\{[^{}]*\}/g)].map(m => m[0]).sort()

// Keys of ru_RU that en_US no longer has: nothing shows them, nothing to compare with.
const keys = Object.keys(ru).filter(key => key in en)

describe('the Russian texts', () => {
	it('keep the placeholders of the English text', () => {
		const wrong = keys.filter(key => tokens(ru[key]).join() !== tokens(en[key]).join())

		expect(wrong).toEqual([])
	})

	it('compile and fill every placeholder', () => {
		const i18n = createI18n({ legacy: false, locale: 'ru', messages: { ru }, missingWarn: false, fallbackWarn: false, warnHtmlMessage: false })
		const wrong = keys.filter((key) => {
			const names = [...new Set([...ru[key].matchAll(/\{(\w+)\}/g)].map(m => m[1]))]
			const out = i18n.global.t(key, Object.fromEntries(names.map(n => [n, `‹${n}›`])))

			return names.some(n => !out.includes(`‹${n}›`)) || /\{\w+\}/.test(out)
		})

		expect(wrong).toEqual([])
	})
})
