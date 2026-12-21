// @vitest-environment happy-dom

import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { offerUpdate } from '@/components/Apps/appUpdaters'
import SecurityModal from '@/components/Apps/SecurityModal.vue'
import i18n from '@/plugins/i18n'
import updates from '@/service/updates'
import { refresh, vulnScan, vulnScanApi } from '@/service/vulnScan'

vi.mock('@/service/vulnScan', async () => {
	const { reactive } = await import('vue')
	return {
		vulnScan: reactive({ apps: {}, ok: true }),
		refresh: vi.fn(() => Promise.resolve()),
		vulnScanApi: { app: vi.fn(), status: vi.fn(), scan: vi.fn(), scanApp: vi.fn() },
	}
})

vi.mock('@/service/updates', () => ({ default: { updateCheck: vi.fn(), startUpdateCheck: vi.fn() } }))

// a near-empty table makes $t return its key, which is the English sentence
// (a key with a parameter must be in it: $t leaves a missing key uninterpolated)
vi.mock('@/assets/lang', () => ({
	default: {
		en_us: {
			'Last scan: {date}': 'Last scan: {date}',
			'Vulnerability database of {date}': 'Vulnerability database of {date}',
			'The last scan stopped early: {reason}': 'The last scan stopped early: {reason}',
			'fixed in {version}': 'fixed in {version}',
			'Update checked: {date}': 'Update checked: {date}',
			'The update fixes {fixed} of the {total} vulnerabilities to fix first.': 'The update fixes {fixed} of the {total} vulnerabilities to fix first.',
			'The update fixes {fixed} of these {total} vulnerabilities.': 'The update fixes {fixed} of these {total} vulnerabilities.',
			'The box could not tell for {count} of them.': 'The box could not tell for {count} of them.',
			'It brings {count} new critical vulnerability.': 'It brings {count} new critical vulnerability.',
			'It brings {count} new critical vulnerabilities.': 'It brings {count} new critical vulnerabilities.',
			'The update could not be checked: {reason}': 'The update could not be checked: {reason}',
			'High (severity)': 'High',
			'{count} exploited': '{count} exploited',
			'{count} exploited (one)': '{count} exploited',
			'{count} critical': '{count} critical',
			'{count} critical (one)': '{count} critical',
			'{count} high': '{count} high',
			'{count} high (one)': '{count} high',
			'Exploitation likely ({percent} %)': 'Exploitation likely ({percent} %)',
			'Exploitation possible ({percent} %)': 'Exploitation possible ({percent} %)',
			'Exploitation unlikely ({percent} %)': 'Exploitation unlikely ({percent} %)',
		},
	},
}))

const body = data => Promise.resolve({ data: { data } })
const finding = (id, severity, extra = {}) => ({ id, package: 'openssl', installed: '3.0.1', fixed: '3.0.9', severity, title: 'a flaw', url: `https://avd.aquasec.com/nvd/${id.toLowerCase()}`, ...extra })
const detail = images => ({ app: 'vaultwarden', images })
const image = (findings, extra = {}) => ({ image_id: 'sha256:aa', os_only: false, skipped: '', scanned_at: '2026-11-24T05:30:00Z', findings, ...extra })

async function open({ app = detail([image([finding('CVE-2026-1', 'CRITICAL'), finding('CVE-2026-2', 'HIGH')])]), status = { running: false, last_error: '', last_run: '2026-11-24T05:31:00Z', db_updated_at: '2026-11-23T19:02:50Z' } } = {}) {
	vulnScanApi.app.mockImplementation(() => body(app))
	vulnScanApi.status.mockImplementation(() => body(status))
	const wrapper = mount(SecurityModal, { props: { app: 'vaultwarden' }, global: { plugins: [Buefy, i18n] }, attachTo: document.body })
	await flushPromises()

	return wrapper
}

beforeEach(() => {
	vi.clearAllMocks()
	// a box that does not know the route
	updates.updateCheck.mockRejectedValue({ response: { status: 400 } })
	vulnScan.apps = { vaultwarden: { critical: 1, high: 1, actionable: true } }
})
// a card of the app, as it offers its update: taken back after each test, whatever the test did
const withdrawn = []
function cardOf(app, more = {}) {
	const offer = { run: vi.fn(), available: () => true, busy: () => false, ...more }
	withdrawn.push(offerUpdate(app, offer))
	return offer
}

afterEach(() => {
	withdrawn.splice(0).forEach(back => back())
	document.body.innerHTML = ''
	vi.useRealTimers()
})

describe('the Security window of an app', () => {
	it('lists the vulnerabilities with the version that fixes each, the critical ones first as sent', async () => {
		const wrapper = await open()
		expect(vulnScanApi.app).toHaveBeenCalledWith('vaultwarden')
		const rows = wrapper.findAll('[data-finding]')
		expect(rows).toHaveLength(2)
		expect(rows[0].text()).toContain('CVE-2026-1')
		expect(rows[0].text()).toContain('openssl')
		expect(rows[0].text()).toContain('3.0.1')
		expect(rows[0].text()).toContain('fixed in 3.0.9')
		expect(rows[0].text()).toContain('Critical')
		// what the vulnerability does is said in the line, not in a tooltip
		expect(rows[0].find('.security-modal__title').text()).toBe('a flaw')
		expect(rows[1].text()).toContain('High')
		wrapper.unmount()
	})

	it('names a vulnerability by its id, once, when the scan gives it no title', async () => {
		const wrapper = await open({ app: detail([image([finding('CVE-2026-1', 'HIGH', { title: '' })])]) })
		expect(wrapper.find('[data-finding] .security-modal__title').text()).toBe('CVE-2026-1')
		expect(wrapper.findAll('[data-finding] [data-id]')).toHaveLength(1)
		expect(wrapper.find('[data-finding] .security-modal__title a').attributes('href')).toBe('https://avd.aquasec.com/nvd/cve-2026-1')
		wrapper.unmount()
	})

	it('lists each image under its own digest, with its own groups', async () => {
		const wrapper = await open({ app: detail([
			image([finding('A', 'CRITICAL')], { image_id: 'sha256:1111111111111111111111111111111111111111' }),
			image([finding('B', 'HIGH')], { image_id: 'sha256:2222' }),
		]) })
		// a long digest is cut short, whole in its tooltip
		const images = wrapper.findAll('.security-modal__image')
		expect(images.map(line => line.text())).toEqual(['sha256:111111111111…', 'sha256:2222'])
		expect(images[0].find('[data-image-id]').attributes('title')).toBe('sha256:1111111111111111111111111111111111111111')
		// a module that sends no name: the digest alone
		expect(wrapper.find('[data-image-name]').exists()).toBe(false)
		expect(wrapper.findAll('.fold-card').map(group => `${group.find('._name').text()}: ${group.find('[data-id]').text()}`)).toEqual(['To fix first: A', 'The others: B'])
		expect(wrapper.findAll('.security-modal__verdict ._chip').map(chip => chip.text())).toEqual(['1 critical', '1 high'])
		wrapper.unmount()
	})

	// the scan module says how the app's containers name the image, and as which services
	it('names an image by its services and its reference, the digest after', async () => {
		const wrapper = await open({ app: detail([
			image([finding('A', 'CRITICAL')], { names: [{ services: ['web', 'worker'], image: 'ghcr.io/owner/app:1.2.3' }] }),
			image([finding('B', 'HIGH')], { image_id: 'sha256:bb', names: [{ image: 'redis:7' }] }),
			image([finding('C', 'HIGH')], { image_id: 'sha256:cc', names: [{ services: ['db'] }] }),
			// nothing but strings is said: the answer comes from the box
			image([finding('D', 'HIGH')], { image_id: 'sha256:dd', names: [{ services: [{ name: 'x' }, ''], image: 42 }, null, 'x'] }),
			image([finding('E', 'HIGH')], { image_id: 'sha256:ee', names: 'nginx' }),
		]) })
		const lines = wrapper.findAll('.security-modal__image')
		expect(lines.map(line => line.findAll('[data-image-name]').map(name => name.text()))).toEqual([['web, worker · ghcr.io/owner/app:1.2.3'], ['redis:7'], ['db'], [], []])
		expect(lines.map(line => line.find('[data-image-id]').text())).toEqual(['sha256:aa', 'sha256:bb', 'sha256:cc', 'sha256:dd', 'sha256:ee'])
		expect(lines.some(line => line.classes('is-many'))).toBe(false)
		wrapper.unmount()
	})

	it('says each reference of an image with the services that run it, one per line', async () => {
		const digest = 'a'.repeat(64)
		const wrapper = await open({ app: detail([
			image([finding('A', 'CRITICAL')], { names: [{ services: ['old'] }, { services: ['web'], image: 'site:2' }, { services: ['worker'], image: `site@sha256:${digest}` }] }),
		]) })
		const line = wrapper.find('.security-modal__image')
		const names = line.findAll('[data-image-name]')
		expect(names.map(name => name.text())).toEqual(['old', 'web · site:2', 'worker · site@sha256:aaaaaaaaaaaa…'])
		// a reference by digest is cut as the digest is, whole in its title
		expect(names.map(name => name.attributes('title'))).toEqual([undefined, undefined, `site@sha256:${digest}`])
		expect(line.classes('is-many')).toBe(true)
		wrapper.unmount()
	})

	it('puts what to fix first in one group and the others in a second one', async () => {
		const wrapper = await open({ app: detail([image([
			finding('CRIT', 'CRITICAL'),
			finding('KNOWN', 'HIGH', { exploited: true }),
			finding('LIKELY', 'HIGH', { epss: 0.1 }),
			finding('QUIET', 'HIGH', { epss: 0.09 }),
			finding('PLAIN', 'HIGH'),
		])]) })
		const groups = wrapper.findAll('.fold-card')
		expect(groups.map(group => group.find('._name').text())).toEqual(['To fix first', 'The others'])
		// what makes the module flag the app, and nothing else: the head card and this group say the same
		expect(groups[0].findAll('[data-id]').map(id => id.text())).toEqual(['KNOWN', 'CRIT'])
		expect(groups[1].findAll('[data-id]').map(id => id.text())).toEqual(['LIKELY', 'QUIET', 'PLAIN'])
		expect(groups[1].find('.fold-card__summary').text()).toBe('3 high')
		wrapper.unmount()
	})

	it('leaves out a group that holds nothing', async () => {
		const wrapper = await open({ app: detail([image([finding('PLAIN', 'HIGH')])]) })
		expect(wrapper.findAll('.fold-card').map(group => group.find('._name').text())).toEqual(['The others'])
		expect(wrapper.find('.fold-card__summary').text()).toBe('1 high')
		wrapper.unmount()
	})

	// an image may carry dozens of high ones: they wait folded under what matters
	it('folds the others when they are many under something to fix first, and opens them alone or few', async () => {
		const many = Array.from({ length: 7 }, (_, n) => finding(`H${n}`, 'HIGH'))
		let wrapper = await open({ app: detail([image([finding('CRIT', 'CRITICAL'), ...many])]) })
		const expanded = () => wrapper.findAll('.fold-card__toggle').map(button => button.attributes('aria-expanded'))
		expect(expanded()).toEqual(['true', 'false'])
		await wrapper.findAll('.fold-card__toggle')[1].trigger('click')
		expect(expanded()).toEqual(['true', 'true'])
		wrapper.unmount()

		wrapper = await open({ app: detail([image([finding('CRIT', 'CRITICAL'), ...many.slice(0, 6)])]) })
		expect(wrapper.findAll('.fold-card__toggle').map(button => button.attributes('aria-expanded'))).toEqual(['true', 'true'])
		wrapper.unmount()

		wrapper = await open({ app: detail([image(many)]) })
		expect(wrapper.findAll('.fold-card__toggle').map(button => button.attributes('aria-expanded'))).toEqual(['true'])
		wrapper.unmount()
	})

	// libcrypto3 and libssl3 are one OpenSSL: the same vulnerability on two lines said nothing more
	it('says once a vulnerability found in two packages with the same versions, and counts it once', async () => {
		const wrapper = await open({ app: detail([image([
			finding('CVE-2026-1', 'HIGH', { package: 'libcrypto3' }),
			finding('CVE-2026-1', 'HIGH', { package: 'libssl3' }),
			finding('CVE-2026-1', 'HIGH', { package: 'other', installed: '1.0', fixed: '1.1' }),
		])]) })
		const rows = wrapper.findAll('[data-finding]')
		expect(rows).toHaveLength(2)
		expect(rows[0].text()).toContain('libcrypto3, libssl3 3.0.1')
		expect(rows[1].text()).toContain('other 1.0')
		expect(wrapper.findAll('.security-modal__verdict ._chip').map(chip => chip.text())).toEqual(['2 high'])
		wrapper.unmount()
	})

	it('counts in the head what the window lists, the exploited ones first', async () => {
		const wrapper = await open({ app: detail([image([
			finding('A', 'CRITICAL', { exploited: true }),
			finding('B', 'CRITICAL'),
			finding('C', 'HIGH'),
		])]) })
		expect(wrapper.findAll('.security-modal__verdict ._chip').map(chip => chip.text())).toEqual(['1 exploited', '2 critical', '1 high'])
		wrapper.unmount()
	})

	it('marks an exploited vulnerability and shows its EPSS', async () => {
		const wrapper = await open({ app: detail([image([
			finding('CVE-2026-1', 'CRITICAL', { exploited: true, epss: 0.8765 }),
			finding('CVE-2026-2', 'HIGH'),
		])]) })
		const rows = wrapper.findAll('[data-finding]')
		expect(rows[0].text()).toContain('Exploited')
		expect(rows[0].find('[data-risk]').text()).toBe('Exploitation likely (88 %)')
		expect(rows[1].text()).not.toContain('Exploited')
		expect(rows[1].find('[data-risk]').text()).toBe('No figure')
		expect(rows[1].text()).not.toContain('NaN')
		wrapper.unmount()
	})

	it('says the likelihood of an exploitation in words, with its figure', async () => {
		const wrapper = await open({ app: detail([image([finding('A', 'HIGH', { epss: 0.5 }), finding('B', 'HIGH', { epss: 0.49 }), finding('C', 'HIGH', { epss: 0.1 }), finding('D', 'HIGH', { epss: 0.09 })])]) })
		expect(wrapper.findAll('[data-risk]').map(risk => risk.text())).toEqual(['Exploitation likely (50 %)', 'Exploitation possible (49 %)', 'Exploitation possible (10 %)', 'Exploitation unlikely (9 %)'])
		// the scale is named for who points at it
		expect(wrapper.find('[data-risk]').attributes('title')).toContain('EPSS')
		wrapper.unmount()
	})

	it('says under 1 % instead of 0 %', async () => {
		const wrapper = await open({ app: detail([image([finding('CVE-2026-1', 'HIGH', { epss: 0.0004 }), finding('CVE-2026-2', 'HIGH', { epss: 0.004 }), finding('CVE-2026-3', 'HIGH', { epss: 0.005 })])]) })
		const row = id => wrapper.findAll('[data-finding]').find(r => r.text().includes(id)).text()
		expect(row('CVE-2026-1')).toContain('Exploitation unlikely (under 1 %)')
		expect(row('CVE-2026-2')).toContain('Exploitation unlikely (under 1 %)')
		expect(row('CVE-2026-3')).toContain('Exploitation unlikely (1 %)')
		expect(wrapper.text()).not.toContain('(0 %)')
		wrapper.unmount()
	})

	it('reads an EPSS of 0 as under 1 %, and one of 1 as 100 %', async () => {
		const wrapper = await open({ app: detail([image([finding('A', 'HIGH', { epss: 1 }), finding('B', 'HIGH', { epss: 0 })])]) })
		expect(wrapper.findAll('[data-risk]').map(risk => risk.text())).toEqual(['Exploitation likely (100 %)', 'Exploitation unlikely (under 1 %)'])
		wrapper.unmount()
	})

	it('sorts the vulnerabilities by real risk', async () => {
		const wrapper = await open({ app: detail([image([
			finding('A', 'CRITICAL'),
			finding('B', 'HIGH', { epss: 0.1 }),
			finding('C', 'HIGH', { exploited: true, epss: 0.1 }),
			finding('D', 'HIGH', { epss: 0.7 }),
			finding('E', 'HIGH', { exploited: true, epss: 0.6 }),
			finding('F', 'HIGH'),
		])]) })
		// within each group: the exploited and the critical ones first, then the others
		expect(wrapper.findAll('[data-finding]').map(r => r.find('[data-id]').text())).toEqual(['E', 'C', 'A', 'D', 'B', 'F'])
		wrapper.unmount()
	})

	it('says an update is offered without saying it fixes anything, and that none is when none is', async () => {
		let wrapper = await open()
		expect(wrapper.find('[data-advice]').text()).toBe('An update of this app is offered. Whether it fixes these vulnerabilities is not known until its image is checked.')
		wrapper.unmount()

		// "none is offered" is the word of the app's card: the module alone cannot tell it from "nobody looked"
		cardOf('vaultwarden', { available: () => false })
		vulnScan.apps = { vaultwarden: { critical: 1, high: 1, actionable: false } }
		wrapper = await open()
		expect(wrapper.find('[data-advice]').text()).toBe('No update of this app is offered yet. Its publisher has to release an image with the fixes.')
		wrapper.unmount()
	})

	it('sums the state up in a word over the sentence, in the colour of what there is to do', async () => {
		const head = wrapper => [wrapper.find('[data-verdict]').text(), wrapper.find('.security-modal__verdict ._tile').classes().find(name => name.startsWith('is-'))]
		let wrapper = await open()
		expect(head(wrapper)).toEqual(['An update is offered', 'is-bad'])
		wrapper.unmount()

		cardOf('vaultwarden', { available: () => false })
		vulnScan.apps = { vaultwarden: { critical: 1, high: 1, actionable: false } }
		wrapper = await open()
		expect(head(wrapper)).toEqual(['Nothing to do for now', 'is-warn'])
		wrapper.unmount()

		wrapper = await open({ app: detail([image([])]) })
		expect(head(wrapper)).toEqual(['No vulnerability to fix', 'is-ok'])
		wrapper.unmount()

		// an image that was not scanned is not an image without a vulnerability
		wrapper = await open({ app: detail([image([], { skipped: 'not enough room' })]) })
		expect(head(wrapper)).toEqual(['This app was not checked', 'is-plain'])
		expect(wrapper.find('[data-advice]').text()).toBe('This image was not scanned: there is not enough room on the disk.')
		// said once: the head card says it of the app's only image
		expect(wrapper.find('[data-note]').exists()).toBe(false)
		wrapper.unmount()

		wrapper = await open({ app: detail([image([]), image([], { image_id: 'sha256:bb', skipped: 'scan failed' })]) })
		expect(head(wrapper)).toEqual(['This app was not fully checked', 'is-plain'])
		// with several images, the one it is about says it
		expect(wrapper.findAll('[data-note]').map(note => note.text())).toEqual(['This image was not scanned: the scan failed.'])
		wrapper.unmount()
	})

	describe('its Update button', () => {
		it('has the card of the app update it, and closes', async () => {
			const card = cardOf('vaultwarden')
			const wrapper = await open()

			await wrapper.find('[data-action="update"]').trigger('click')
			expect(card.run).toHaveBeenCalledTimes(1)
			expect(wrapper.emitted('close')).toHaveLength(1)
			expect(wrapper.find('[data-no-card]').exists()).toBe(false)
			wrapper.unmount()
		})

		// a filter of the grid, or the hidden apps, keep the card off the screen: nothing would follow the update, nor say it was blocked
		it('is left out when no card of the app is on screen, and the window says why', async () => {
			const wrapper = await open()
			expect(wrapper.find('[data-verdict]').text()).toBe('An update is offered')
			expect(wrapper.find('[data-action="update"]').exists()).toBe(false)
			expect(wrapper.find('[data-no-card]').text()).toContain('not on screen')
			wrapper.unmount()
		})

		// the list could not be read again under the window, and the cards went with it
		it('gives way to that sentence when the card left under the window, without closing', async () => {
			vulnScan.apps = { vaultwarden: { critical: 0, high: 1, actionable: false } }
			const wrapper = await open({ app: detail([image([finding('CVE-2026-2', 'HIGH')])]) })
			await wrapper.setData({ updatable: true, available: true })
			expect(wrapper.find('[data-verdict]').text()).toBe('An update is offered')
			await wrapper.find('[data-action="update"]').trigger('click')

			expect(wrapper.emitted('close')).toBeUndefined()
			expect(wrapper.find('[data-action="update"]').exists()).toBe(false)
			// why the button went is said, even where nothing is urgent
			expect(wrapper.find('[data-no-card]').exists()).toBe(true)
			expect(wrapper.find('[data-advice]').text()).not.toContain('No update of this app is offered')
			wrapper.unmount()
		})

		// the module learns of an update after the grid, and forgets one five minutes late: with a card there,
		// the card says whether an update is there and the lines say whether it matters
		it('calls urgent an update the card knows of when a line is critical, whatever the module says', async () => {
			cardOf('vaultwarden')
			vulnScan.apps = {}
			const wrapper = await open()

			expect(wrapper.find('[data-verdict]').text()).toBe('An update is offered')
			expect(wrapper.find('[data-action="update"]').exists()).toBe(true)
			expect(wrapper.findAll('.fold-card ._name')[0].text()).toBe('To fix first')
			wrapper.unmount()
		})

		// nobody knows whether an update is there: the module names one only for an app it flags
		it('does not say that no update is offered when no card is there to know, and nothing is urgent', async () => {
			vulnScan.apps = { vaultwarden: { critical: 0, high: 1, actionable: false } }
			const wrapper = await open({ app: detail([image([finding('CVE-2026-2', 'HIGH')])]) })

			expect(wrapper.find('[data-verdict]').text()).toBe('Nothing urgent')
			expect(wrapper.find('[data-advice]').text()).toBe('None of these vulnerabilities is critical or already exploited.')
			expect(wrapper.find('[data-action="update"]').exists()).toBe(false)
			expect(wrapper.find('[data-no-card]').exists()).toBe(false)
			wrapper.unmount()
		})

		// the module did not answer, or does not know the app: a "no" would be a guess
		it('says it is not known whether an update is offered, and where to look, when nobody knows', async () => {
			vulnScan.apps = {}
			let wrapper = await open()
			expect(wrapper.find('[data-verdict]').text()).toBe('Vulnerabilities to fix')
			expect(wrapper.find('[data-advice]').text()).toContain('menu of its card')
			expect(wrapper.find('[data-action="update"]').exists()).toBe(false)
			expect(wrapper.find('[data-no-card]').exists()).toBe(false)
			wrapper.unmount()

			// a card that cannot know: the update checks of the app are off
			cardOf('vaultwarden', { available: () => null })
			vulnScan.apps = { vaultwarden: { critical: 1, high: 1, actionable: true } }
			wrapper = await open()
			expect(wrapper.find('[data-verdict]').text()).toBe('Vulnerabilities to fix')
			expect(wrapper.find('[data-action="update"]').exists()).toBe(false)
			wrapper.unmount()
		})

		// the module does not flag an app whose update checks are off, nor any app when it could not read the
		// updates: without a card, "not flagged" is not "no update"
		it('does not take the silence of the module for a no', async () => {
			vulnScan.apps = { vaultwarden: { critical: 1, high: 1, actionable: false } }
			const wrapper = await open()
			expect(wrapper.find('[data-verdict]').text()).toBe('Vulnerabilities to fix')
			expect(wrapper.find('[data-advice]').text()).not.toContain('No update of this app is offered')
			wrapper.unmount()
		})

		// a scan asked from the window found nothing left: the sentence about the card has nothing to say
		it('says nothing of the card once nothing is found', async () => {
			const wrapper = await open({ app: detail([image([])]) })
			expect(wrapper.find('[data-verdict]').text()).toBe('No vulnerability to fix')
			expect(wrapper.find('[data-no-card]').exists()).toBe(false)
			wrapper.unmount()
		})

		// the card had said an update is there: the window does not turn round and say there is none
		it('keeps the last word of a card that left under the window', async () => {
			vulnScan.apps = {}
			const wrapper = await open()
			await wrapper.setData({ updatable: true, available: true })
			expect(wrapper.find('[data-verdict]').text()).toBe('An update is offered')
			await wrapper.find('[data-action="update"]').trigger('click')

			expect(wrapper.find('[data-verdict]').text()).toBe('An update is offered')
			expect(wrapper.find('[data-action="update"]').exists()).toBe(false)
			expect(wrapper.find('[data-no-card]').exists()).toBe(true)
			wrapper.unmount()
		})

		it('is left out when no update is there', async () => {
			cardOf('vaultwarden', { available: () => false })
			vulnScan.apps = { vaultwarden: { critical: 1, high: 1, actionable: false } }
			const wrapper = await open()
			expect(wrapper.find('[data-action="update"]').exists()).toBe(false)
			expect(wrapper.find('[data-no-card]').exists()).toBe(false)
			wrapper.unmount()
		})

		// the scan module keeps the offers five minutes: right after an update it still says one is there
		it('believes the card, not the module, on whether an update is still there', async () => {
			cardOf('vaultwarden', { available: () => false })
			const wrapper = await open()
			expect(wrapper.find('[data-verdict]').text()).toBe('Nothing to do for now')
			expect(wrapper.find('[data-action="update"]').exists()).toBe(false)
			expect(wrapper.find('[data-no-card]').exists()).toBe(false)
			wrapper.unmount()
		})

		// an update the module does not call urgent: nothing critical, nothing exploited
		it('offers an update that is there even when nothing is urgent, and says it is not', async () => {
			cardOf('vaultwarden')
			vulnScan.apps = { vaultwarden: { critical: 0, high: 1, actionable: false } }
			const wrapper = await open({ app: detail([image([finding('CVE-2026-2', 'HIGH', { epss: 0.3 })])]) })

			expect(wrapper.find('[data-verdict]').text()).toBe('An update is offered')
			expect(wrapper.find('[data-advice]').text()).toBe('An update of this app is offered. None of these vulnerabilities is critical or already exploited.')
			expect(wrapper.find('.security-modal__verdict ._tile').classes()).toContain('is-warn')
			expect(wrapper.find('[data-action="update"]').exists()).toBe(true)
			// and the one group says the same: nothing to fix first
			expect(wrapper.findAll('.fold-card').map(group => group.find('._name').text())).toEqual(['The others'])
			wrapper.unmount()
		})
	})

	describe('its check of the update', () => {
		const pair = (more = {}) => ({ service: 'app', image: 'app:2', current_id: 'sha256:aa', candidate_id: 'sha256:new', verdict: 'not_worse', fixed_ids: [], remaining_ids: [], added: [], ...more })
		const answers = (state, images = [], more = {}) => updates.updateCheck.mockImplementation(() => body({ state, images, unchanged_ids: [], ...more }))
		const three = () => detail([image([finding('A', 'CRITICAL'), finding('B', 'HIGH', { exploited: true }), finding('C', 'HIGH')])])
		const says = wrapper => [wrapper.find('[data-verdict]').text(), wrapper.find('[data-advice]').text()]
		const button = wrapper => wrapper.find('[data-action="check-update"]')

		beforeEach(() => cardOf('vaultwarden'))

		// it asks the box by the app's name: a filter of the grid takes nothing from it
		it('is offered with no card of the app on screen', async () => {
			withdrawn.splice(0).forEach(back => back())
			answers('none')
			const wrapper = await open()
			expect(button(wrapper).exists()).toBe(true)
			expect(wrapper.find('[data-action="update"]').exists()).toBe(false)
			wrapper.unmount()
		})

		// a box that was slow to answer once can still check: it is asked again
		it('is asked again after an answer that failed', async () => {
			vi.useFakeTimers()
			updates.updateCheck.mockRejectedValueOnce({ response: { status: 503 } })
			answers('none')
			const wrapper = await open()
			expect(button(wrapper).exists()).toBe(false)
			await vi.advanceTimersByTimeAsync(5000)
			await flushPromises()
			expect(button(wrapper).exists()).toBe(true)
			wrapper.unmount()
		})

		it('is not offered by a box that cannot do it', async () => {
			const wrapper = await open()
			expect(button(wrapper).exists()).toBe(false)
			expect(wrapper.find('[data-action="update"]').exists()).toBe(true)
			wrapper.unmount()
		})

		it('runs when asked, is followed to its end, and says how many are fixed', async () => {
			vi.useFakeTimers()
			answers('none')
			updates.startUpdateCheck.mockImplementation(() => body(null))
			const wrapper = await open({ app: three() })
			expect(wrapper.findAll('[data-after]')).toHaveLength(0)

			answers('running')
			await button(wrapper).trigger('click')
			await flushPromises()
			expect(updates.startUpdateCheck).toHaveBeenCalledWith('vaultwarden')
			expect(says(wrapper)[0]).toBe('Checking the update…')
			expect(wrapper.find('[data-action="update"]').attributes('disabled')).toBeDefined()

			answers('done', [pair({ fixed_ids: ['A', 'C'], remaining_ids: ['B'] })], { finished_at: '2026-12-17T10:00:00Z' })
			await vi.advanceTimersByTimeAsync(5000)
			await flushPromises()
			expect(says(wrapper)).toEqual(['Update this app', 'The update fixes 1 of the 2 vulnerabilities to fix first.'])
			expect(wrapper.findAll('[data-finding]').map(row => [row.find('[data-id]').text(), row.find('[data-after]').text()])).toEqual([
				['B', 'Still in the update'],
				['A', 'Fixed by the update'],
				['C', 'Fixed by the update'],
			])
			expect(wrapper.find('[data-dates]').text()).toContain('Update checked')
			wrapper.unmount()
		})

		it('says plainly that the update fixes none of them', async () => {
			answers('done', [pair({ remaining_ids: ['A', 'B', 'C'] })])
			const wrapper = await open({ app: three() })
			expect(says(wrapper)).toEqual(['The update does not fix this', 'The new image still has the vulnerabilities to fix first. Its publisher has to release one with the fixes.'])
			wrapper.unmount()
		})

		it('does not call the images the same when only lesser vulnerabilities are fixed', async () => {
			answers('done', [pair({ fixed_ids: ['C'], remaining_ids: ['A', 'B'] })])
			const wrapper = await open({ app: three() })
			expect(says(wrapper)[1]).toContain('still has the vulnerabilities to fix first')
			expect(wrapper.findAll('[data-after]').map(chip => chip.text())).toContain('Fixed by the update')
			wrapper.unmount()
		})

		it('says how many it could not tell beside those it fixes', async () => {
			answers('done', [pair({ fixed_ids: ['A'], remaining_ids: [] })])
			const wrapper = await open({ app: three() })
			expect(says(wrapper)[1]).toBe('The update fixes 1 of the 2 vulnerabilities to fix first.')
			expect(wrapper.find('[data-untold]').text()).toBe('The box could not tell for 1 of them.')
			wrapper.unmount()
		})

		// the image is the same after the update
		it('counts an image the update leaves as it is as not fixed', async () => {
			answers('done', [], { unchanged_ids: ['sha256:aa'] })
			const wrapper = await open({ app: three() })
			expect(says(wrapper)[0]).toBe('The update does not fix this')
			wrapper.unmount()
		})

		it('never takes "not known" for "fixes nothing"', async () => {
			for (const images of [[], [pair({ verdict: 'unknown', reason: 'scan failed' })], [pair({ remaining_ids: ['A'] })], [pair({ current_id: 'sha256:old', remaining_ids: ['A', 'B', 'C'] })]]) {
				answers('done', images)
				const wrapper = await open({ app: three() })
				expect(says(wrapper)).toEqual(['An update is offered', 'The box could not tell whether the update fixes these vulnerabilities.'])
				wrapper.unmount()
			}
			answers('done', [pair({ verdict: 'unknown', reason: 'not enough room' })])
			const wrapper = await open({ app: three() })
			expect(says(wrapper)[1]).toBe('The update could not be compared: there is not enough room on the disk.')
			wrapper.unmount()
		})

		it('calls a vulnerability fixed only when every service that runs the image gets one without it', async () => {
			answers('done', [pair({ fixed_ids: ['A', 'B', 'C'] }), pair({ service: 'worker', fixed_ids: ['B', 'C'], remaining_ids: ['A'] })])
			const wrapper = await open({ app: three() })
			expect(says(wrapper)[1]).toBe('The update fixes 1 of the 2 vulnerabilities to fix first.')
			wrapper.unmount()
		})

		it('counts them all when none is to fix first', async () => {
			answers('done', [pair({ fixed_ids: ['C'], remaining_ids: ['D'] })])
			const wrapper = await open({ app: detail([image([finding('C', 'HIGH'), finding('D', 'HIGH')])]) })
			expect(says(wrapper)).toEqual(['Update this app', 'The update fixes 1 of these 2 vulnerabilities.'])
			wrapper.unmount()
		})

		it('says what the update brings, and does not recommend a worse one', async () => {
			answers('done', [pair({ verdict: 'worse', fixed_ids: ['A'], remaining_ids: ['B', 'C'], added: [{ id: 'X' }, { id: 'Y' }] })])
			const wrapper = await open({ app: three() })
			expect(says(wrapper)[0]).toBe('An update is offered')
			expect(wrapper.find('[data-added]').text()).toBe('It brings 2 new critical vulnerabilities.')
			wrapper.unmount()
		})

		it('says why a check failed or was refused', async () => {
			answers('failed', [], { message: 'app:2 could not be downloaded' })
			const wrapper = await open()
			expect(wrapper.find('[data-check-error]').text()).toBe('The update could not be checked: app:2 could not be downloaded')
			updates.startUpdateCheck.mockRejectedValue({ response: { status: 409 } })
			await button(wrapper).trigger('click')
			await flushPromises()
			expect(wrapper.find('[data-check-error]').text()).toBe('The app is busy. Try again in a moment.')
			expect(button(wrapper).attributes('disabled')).toBeUndefined()
			wrapper.unmount()
		})
	})

	it('says so when nothing was found', async () => {
		vulnScan.apps = { vaultwarden: { critical: 0, high: 0, actionable: false } }
		const wrapper = await open({ app: detail([image([])]) })
		expect(wrapper.findAll('[data-finding]')).toHaveLength(0)
		expect(wrapper.find('[data-advice]').text()).toBe('No critical or high vulnerability with a fix was found.')
		wrapper.unmount()
	})

	it('says why an image was not scanned, and when Java libraries were not checked', async () => {
		const wrapper = await open({ app: detail([image([], { skipped: 'not enough room' }), image([], { image_id: 'sha256:bb', os_only: true })]) })
		const notes = wrapper.findAll('[data-note]').map(n => n.text())
		expect(notes).toEqual([
			'This image was not scanned: there is not enough room on the disk.',
			'The Java libraries of this image were not checked.',
		])
		wrapper.unmount()
	})

	it('links a vulnerability to its page only over https', async () => {
		const wrapper = await open({ app: detail([image([
			finding('CVE-2026-1', 'CRITICAL'),
			finding('CVE-2026-2', 'HIGH', { url: 'javascript:alert(1)' }),
			finding('CVE-2026-3', 'HIGH', { url: '' }),
		])]) })
		const links = wrapper.findAll('[data-finding] a')
		expect(links).toHaveLength(1)
		expect(links[0].attributes()).toMatchObject({ href: 'https://avd.aquasec.com/nvd/cve-2026-1', target: '_blank', rel: 'noopener noreferrer' })
		wrapper.unmount()
	})

	// the scans could not be read: asking for one is still within reach
	it('keeps Scan now when the scans cannot be read', async () => {
		vulnScanApi.app.mockImplementation(() => Promise.reject(new Error('502')))
		vulnScanApi.status.mockImplementation(() => Promise.reject(new Error('502')))
		const wrapper = mount(SecurityModal, { props: { app: 'vaultwarden' }, global: { plugins: [Buefy, i18n] }, attachTo: document.body })
		await flushPromises()

		expect(wrapper.find('[data-error]').exists()).toBe(true)
		expect(wrapper.find('[data-action="scan"]').exists()).toBe(true)
		wrapper.unmount()
	})

	it('shows the date of the last scan of the app and of the database', async () => {
		let wrapper = await open({ app: detail([image([]), image([], { image_id: 'sha256:bb', scanned_at: '2026-11-24T09:00:00Z' })]) })
		expect(wrapper.find('[data-dates]').text()).toContain(new Date('2026-11-24T09:00:00Z').toLocaleString())
		expect(wrapper.find('[data-dates]').text()).toContain(new Date('2026-11-23T19:02:50Z').toLocaleDateString())
		wrapper.unmount()

		// no image scanned yet: the box's last run
		wrapper = await open({ app: detail([image([], { scanned_at: undefined })]) })
		expect(wrapper.find('[data-dates]').text()).toContain(new Date('2026-11-24T05:31:00Z').toLocaleString())
		wrapper.unmount()
	})

	it('starts a scan of this app only, waits for its end and reads the results again', async () => {
		const wrapper = await open()
		vi.useFakeTimers()
		vulnScanApi.scanApp.mockImplementation(() => body(null))
		vulnScanApi.status.mockImplementation(() => body({ running: true, last_error: '' }))

		await wrapper.find('[data-action="scan"]').trigger('click')
		await flushPromises()
		expect(vulnScanApi.scanApp).toHaveBeenCalledWith('vaultwarden')
		expect(vulnScanApi.scan).not.toHaveBeenCalled()
		expect(wrapper.find('[data-action="scan"]').attributes('disabled')).toBeDefined()

		vulnScanApi.status.mockImplementation(() => body({ running: false, last_error: '', last_run: '2026-11-24T06:10:00Z' }))
		vulnScanApi.app.mockImplementation(() => body(detail([image([])])))
		await vi.advanceTimersByTimeAsync(5000)
		await flushPromises()

		expect(wrapper.find('[data-action="scan"]').attributes('disabled')).toBeUndefined()
		expect(wrapper.findAll('[data-finding]')).toHaveLength(0)
		expect(refresh).toHaveBeenCalledWith({ force: true })
		wrapper.unmount()
	})

	it('scans every image with a module that cannot scan one app', async () => {
		const wrapper = await open()
		vulnScanApi.scanApp.mockImplementation(() => Promise.reject(Object.assign(new Error('not found'), { response: { status: 404 } })))
		vulnScanApi.scan.mockImplementation(() => body(null))
		vulnScanApi.status.mockImplementation(() => body({ running: true, last_error: '' }))
		await wrapper.find('[data-action="scan"]').trigger('click')
		await flushPromises()
		expect(vulnScanApi.scan).toHaveBeenCalledTimes(1)
		expect(wrapper.find('[data-error]').exists()).toBe(false)
		wrapper.unmount()
	})

	// what the modules up to v0.2.2 really answer: their request validator knows no such route
	it('scans every image with a module whose request validator answers 400 to that route', async () => {
		const wrapper = await open()
		vulnScanApi.scanApp.mockImplementation(() => Promise.reject(Object.assign(new Error('bad request'), { response: { status: 400, data: { message: 'no matching operation was found' } } })))
		vulnScanApi.scan.mockImplementation(() => body(null))
		vulnScanApi.status.mockImplementation(() => body({ running: true, last_error: '' }))
		await wrapper.find('[data-action="scan"]').trigger('click')
		await flushPromises()
		expect(vulnScanApi.scan).toHaveBeenCalledTimes(1)
		expect(wrapper.find('[data-error]').exists()).toBe(false)
		wrapper.unmount()
	})

	it('shows an error, and scans nothing else, when the module refuses the scan of this app', async () => {
		const wrapper = await open()
		vulnScanApi.scanApp.mockImplementation(() => Promise.reject(Object.assign(new Error('bad request'), { response: { status: 400, data: { message: 'parameter "app" in path has an error: maximum string length is 255' } } })))
		await wrapper.find('[data-action="scan"]').trigger('click')
		await flushPromises()
		expect(vulnScanApi.scan).not.toHaveBeenCalled()
		expect(wrapper.find('[data-error]').exists()).toBe(true)
		wrapper.unmount()
	})

	it('joins a scan that already runs instead of failing', async () => {
		const wrapper = await open()
		vulnScanApi.scanApp.mockImplementation(() => Promise.reject(Object.assign(new Error('conflict'), { response: { status: 409 } })))
		vulnScanApi.status.mockImplementation(() => body({ running: true, last_error: '' }))
		await wrapper.find('[data-action="scan"]').trigger('click')
		await flushPromises()
		expect(wrapper.find('[data-error]').exists()).toBe(false)
		expect(wrapper.find('[data-action="scan"]').attributes('disabled')).toBeDefined()
		wrapper.unmount()
	})

	it('shows why the last scan stopped early, and an error of its own when the module does not answer', async () => {
		let wrapper = await open({ status: { running: false, last_error: 'the box stayed busy' } })
		expect(wrapper.find('[data-last-error]').text()).toContain('the box stayed busy')
		wrapper.unmount()

		vulnScanApi.app.mockImplementation(() => Promise.reject(new Error('Network Error')))
		wrapper = mount(SecurityModal, { props: { app: 'vaultwarden' }, global: { plugins: [Buefy, i18n] }, attachTo: document.body })
		await flushPromises()
		expect(wrapper.find('[data-error]').exists()).toBe(true)
		wrapper.unmount()
	})
})
