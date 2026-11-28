// @vitest-environment happy-dom
import Buefy from 'buefy'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '@/plugins/i18n'
import SecurityModal from '@/components/Apps/SecurityModal.vue'
import { refresh, vulnScan, vulnScanApi } from '@/service/vulnScan'

vi.mock('@/service/vulnScan', async () => {
	const { reactive } = await import('vue')
	return {
		vulnScan: reactive({ apps: {}, ok: true }),
		refresh: vi.fn(() => Promise.resolve()),
		vulnScanApi: { app: vi.fn(), status: vi.fn(), scan: vi.fn(), scanApp: vi.fn() },
	}
})

// a near-empty table makes $t return its key, which is the English sentence
// (a key with a parameter must be in it: $t leaves a missing key uninterpolated)
vi.mock('@/assets/lang', () => ({
	default: {
		en_us: {
			'Last scan: {date}': 'Last scan: {date}',
			'Vulnerability database of {date}': 'Vulnerability database of {date}',
			'The last scan stopped early: {reason}': 'The last scan stopped early: {reason}',
			'EPSS {percent} %': 'EPSS {percent} %',
			'EPSS < 1 %': 'EPSS < 1 %',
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
	vulnScan.apps = { vaultwarden: { critical: 1, high: 1, actionable: true } }
})
afterEach(() => {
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
		expect(rows[0].text()).toContain('3.0.9')
		expect(rows[0].text()).toContain('Critical')
		expect(rows[1].text()).toContain('High')
		wrapper.unmount()
	})

	it('marks an exploited vulnerability and shows its EPSS', async () => {
		const wrapper = await open({ app: detail([image([
			finding('CVE-2026-1', 'CRITICAL', { exploited: true, epss: 0.8765 }),
			finding('CVE-2026-2', 'HIGH'),
		])]) })
		const rows = wrapper.findAll('[data-finding]')
		expect(rows[0].text()).toContain('Exploited')
		expect(rows[0].text()).toContain('EPSS 88 %')
		expect(rows[1].text()).not.toContain('Exploited')
		expect(rows[1].text()).not.toContain('EPSS')
		expect(rows[1].text()).not.toContain('NaN')
		wrapper.unmount()
	})

	it('says EPSS under 1 % instead of 0 %', async () => {
		const wrapper = await open({ app: detail([image([finding('CVE-2026-1', 'HIGH', { epss: 0.0004 }), finding('CVE-2026-2', 'HIGH', { epss: 0.004 }), finding('CVE-2026-3', 'HIGH', { epss: 0.005 })])]) })
		const row = id => wrapper.findAll('[data-finding]').find(r => r.text().includes(id)).text()
		expect(row('CVE-2026-1')).toContain('EPSS < 1 %')
		expect(row('CVE-2026-2')).toContain('EPSS < 1 %')
		expect(row('CVE-2026-3')).toContain('EPSS 1 %')
		expect(wrapper.text()).not.toContain('EPSS 0 %')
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
		expect(wrapper.findAll('[data-finding]').map(r => r.find('td').text())).toEqual(['E', 'C', 'D', 'B', 'A', 'F'])
		wrapper.unmount()
	})

	it('says to update the app when an update is offered, and that none is when none is', async () => {
		let wrapper = await open()
		expect(wrapper.find('[data-advice]').text()).toBe('An update of this app is offered: install it to fix a critical vulnerability or one that attackers already exploit.')
		wrapper.unmount()

		vulnScan.apps = { vaultwarden: { critical: 1, high: 1, actionable: false } }
		wrapper = await open()
		expect(wrapper.find('[data-advice]').text()).toBe('No update of this app is offered yet. Its publisher has to release an image with the fixes.')
		wrapper.unmount()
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
