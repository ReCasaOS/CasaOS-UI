// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { describe, expect, it, vi } from 'vitest'
import en from '@/assets/lang/en_US.json'
import fr from '@/assets/lang/fr_FR.json'
import i18n from '@/plugins/i18n'
import DocsButton from './DocsButton.vue'

// require.context has no Vite equivalent; an empty table makes $t return its key.
vi.mock('@/assets/lang', () => ({ default: { en_us: {} } }))

describe('the help button of a window', () => {
	it('opens the page of the documentation about that window, in a new tab', () => {
		const wrapper = mount(DocsButton, { props: { page: 'backups/how-backups-work' }, global: { plugins: [Buefy, i18n] } })
		const a = wrapper.find('a')
		expect(a.attributes('href')).toBe('https://docs.recasaos.org/backups/how-backups-work')
		expect(a.attributes('target')).toBe('_blank')
		expect(a.attributes('rel')).toContain('noopener')
		expect(a.attributes('aria-label')).toBe('Help for this window')
		wrapper.unmount()
	})

	it('is in the header of each window the documentation describes', () => {
		const windows = {
			'src/components/settings/BackupDestinations.vue': 'backups/how-backups-work',
			'src/components/Storage/StorageManagerPanel.vue': 'storage/storage-manager',
			'src/components/Apps/AppPanel.vue': 'apps/install-an-app',
			'src/components/settings/FleetModal.vue': 'fleet/fleet',
			'src/components/Fleet/FleetPage.vue': 'fleet/fleet',
			'src/components/settings/AlertsModal.vue': 'alerts/alerts',
		}
		for (const [file, page] of Object.entries(windows)) {
			const head = readFileSync(file, 'utf8').match(/<header[^>]*modal-card-head[\s\S]*?<\/header>/g).join('\n')
			expect(head, file).toContain(`page="${page}"`)
			expect(head, file).toMatch(/<DocsButton\b/)
		}
	})

	it('says what it does in English and French', () => {
		for (const key of ['Help for this window', 'Documentation']) {
			expect(en[key]).toBe(key)
			expect(fr[key]).toBeTruthy()
		}
		expect(fr['Help for this window']).not.toBe('Help for this window')
	})
})
