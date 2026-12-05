import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import en from '@/assets/lang/en_US.json'
import fr from '@/assets/lang/fr_FR.json'

// The page's animations need more scaffolding than a mount is worth: the
// template is checked as text.
const source = readFileSync('src/views/Welcome.vue', 'utf8')
const local = 'The first account is created on the device running ReCasaOS. Once it exists, reload this page to sign in.'

describe('welcome, first account made on the machine', () => {
	it('says so instead of offering the form', () => {
		expect(source).toMatch(/v-if="\$store.state.firstAdmin === 'local'"[^>]*>\{\{\s*\$t\('The first account is created on the device running ReCasaOS/)
		expect(source).toMatch(/<template v-else>\s*<h2[^>]*>\{\{\s*\$t\(`Let's create your initial account`\)/)
	})

	it('says it in English and French', () => {
		expect(en[local]).toBe(local)
		expect(fr[local]).toBeTruthy()
		expect(fr[local]).not.toBe(local)
	})
})

describe('welcome, the first steps', () => {
	const firstSteps = 'New here? Read the first steps'

	it('points to the first steps of the documentation, whoever makes the first account', () => {
		const step1 = source.match(/<div v-if="step == 1"[\s\S]*?<div v-if="step == 2">/)[0]
		const link = step1.match(/<a [^>]*href="https:\/\/docs\.recasaos\.org\/get-started\/first-steps"[^>]*>[\s\S]*?<\/a>/)
		expect(link).toBeTruthy()
		expect(link[0]).toContain(`$t('${firstSteps}')`)
		expect(link[0]).toMatch(/target="_blank"/)
		expect(link[0]).toMatch(/rel="noopener[^"]*"/)
		// outside the v-if / v-else on who makes the account: shown in both cases
		expect(step1.slice(step1.lastIndexOf('</template>'))).toContain(firstSteps)
	})

	it('says it in English and French', () => {
		expect(en[firstSteps]).toBe(firstSteps)
		expect(fr[firstSteps]).toBeTruthy()
		expect(fr[firstSteps]).not.toBe(firstSteps)
	})
})
