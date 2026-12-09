/* eslint-disable no-template-curly-in-string -- these tests are about ${KEY} written as text */
import { describe, expect, it } from 'vitest'
import { codeParts } from './codeWords'

const codes = text => codeParts(text).filter((_, i) => i % 2)

describe('codeParts', () => {
	it('picks the literal words of the hints', () => {
		expect(codes('One KEY=VALUE per line; a line starting with # is a comment.')).toEqual(['KEY=VALUE', '#'])
		expect(codes('Reference a key from the Compose file as ${KEY}.')).toEqual(['${KEY}'])
		expect(codes('Keys set by CasaOS (TZ, PUID, PGID) cannot be overridden here.')).toEqual(['TZ', 'PUID', 'PGID'])
		expect(codes('Quote values as in a Docker Compose .env file.')).toEqual(['.env'])
	})

	it('finds them in a translation too', () => {
		expect(codes('Une paire CLÉ=VALEUR par ligne ; une ligne commençant par # est un commentaire.')).toEqual(['CLÉ=VALEUR', '#'])
		expect(codes('Um CHAVE=VALOR por linha')).toEqual(['CHAVE=VALOR'])
	})

	it('gives the text back whole', () => {
		const text = 'Values defined in the app\'s .env are kept as ${VAR}; other values are resolved.'
		expect(codeParts(text).join('')).toBe(text)
		expect(codes('C# and #hashtag stay text, so does file.envelope')).toEqual([])
	})
})
