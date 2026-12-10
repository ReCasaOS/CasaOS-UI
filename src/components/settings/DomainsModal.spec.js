// @vitest-environment happy-dom

import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { afterEach, describe, expect, it, vi } from 'vitest'
import DomainsModal from './DomainsModal.vue'

const answer = data => vi.fn(() => Promise.resolve({ data: { success: 200, data } }))
const refuse = (message, status = 400) => vi.fn(() => Promise.reject(Object.assign(new Error(String(status)), { response: { status, data: { message } } })))

const served = { host: 'jellyfin.example.com', app: 'jellyfin', port: '', cert: 'letsencrypt', state: 'valid', not_after: '2027-03-01T00:00:00Z', issuer: 'R11', error: '', next_try: null }
const waiting = { host: 'cloud.example.com', app: 'nextcloud', port: '8443', cert: 'letsencrypt', state: 'none', not_after: null, issuer: '', error: 'cloud.example.com has no address in DNS yet', next_try: '2026-12-11T09:00:00Z' }
const viewOf = (domains, more = {}) => ({ dashboard_public: false, locked: domains.length > 0, caller_local: true, tos_url: 'https://letsencrypt.org/repository/', domains, ...more })

const grid = { data: { data: [
	{ name: 'nextcloud', title: { en_us: 'Nextcloud' }, app_type: 'v2app' },
	{ name: 'jellyfin', title: { en_us: 'Jellyfin' }, app_type: 'v2app' },
	{ name: 'portainer', app_type: 'container' },
] } }

async function open(domains = {}, protocol = 'https:', ports = { plain: '80', https: '443' }, getAppGrid = vi.fn(() => Promise.resolve(grid))) {
	const wrapper = mount(DomainsModal, {
		global: {
			plugins: [Buefy],
			mocks: {
				$t: (key, params) => (params ? key.replace(/\{(\w+)\}/g, (_, k) => params[k]) : key),
				$protocol: protocol,
				$buefy: { dialog: { confirm: opts => opts.onConfirm() } },
				$openAPI: { appGrid: { getAppGrid } },
				$api: {
					sys: { getServerPort: answer(ports.plain), getHttpsPort: answer(ports.https) },
					domains: {
						list: answer(viewOf([served, waiting])),
						add: answer(viewOf([served, waiting])),
						edit: answer(viewOf([served, waiting])),
						remove: answer(viewOf([served])),
						importCertificate: answer(viewOf([served, waiting])),
						useLetsEncrypt: answer(viewOf([served, waiting])),
						retry: answer(viewOf([served, waiting])),
						setDashboardPublic: answer(viewOf([served, waiting], { dashboard_public: true, locked: false })),
						...domains,
					},
				},
			},
		},
	})
	await flushPromises()
	return wrapper
}

describe('the domains settings', () => {
	afterEach(() => {
		vi.useRealTimers()
	})

	it('lists each domain with its app, its certificate and what is in the way', async () => {
		const wrapper = await open()
		const one = wrapper.find('[data-domain="jellyfin.example.com"]')
		expect(one.text()).toContain('Jellyfin, its web port')
		expect(one.find('[data-domain-state]').text()).toBe('Valid')
		expect(one.find('[data-domain-cert]').text()).toContain('Let\'s Encrypt certificate, valid until')
		expect(one.find('[data-domain-retry]').exists()).toBe(false)

		const two = wrapper.find('[data-domain="cloud.example.com"]')
		expect(two.text()).toContain('Nextcloud, port 8443')
		expect(two.find('[data-domain-error]').text()).toBe('cloud.example.com has no address in DNS yet')
		expect(two.find('[data-domain-next]').exists()).toBe(true)
		expect(two.find('[data-domain-retry]').exists()).toBe(true)
	})

	it('adds a domain for the app chosen, its web port when no port is given', async () => {
		const add = answer(viewOf([served, waiting]))
		const wrapper = await open({ add })
		expect(wrapper.findAll('[data-domain-app] option').map(o => o.text())).toEqual(['Jellyfin', 'Nextcloud'])
		await wrapper.find('input[data-domain-host]').setValue(' tv.example.com ')
		await wrapper.find('select[data-domain-app]').setValue('nextcloud')
		await wrapper.find('[data-domain-save]').trigger('click')
		await flushPromises()

		expect(add).toHaveBeenCalledWith('tv.example.com', 'nextcloud', '')
		expect(wrapper.find('input[data-domain-host]').element.value).toBe('')
	})

	it('says why the core refused a domain, and keeps what was typed', async () => {
		const wrapper = await open({ add: refuse('this name belongs to public sharing: choose a name of your own', 409) })
		await wrapper.find('input[data-domain-host]').setValue('jellyfin.box.recasaos.link')
		await wrapper.find('[data-domain-save]').trigger('click')
		await flushPromises()

		expect(wrapper.find('[data-domains-error]').text()).toBe('The domain was not added: this name belongs to public sharing: choose a name of your own')
		expect(wrapper.find('input[data-domain-host]').element.value).toBe('jellyfin.box.recasaos.link')
	})

	it('changes the app of a domain', async () => {
		const edit = answer(viewOf([served, waiting]))
		const wrapper = await open({ edit })
		await wrapper.find('[data-domain="cloud.example.com"] [data-domain-edit]').trigger('click')
		expect(wrapper.find('input[data-domain-host]').exists()).toBe(false)
		expect(wrapper.find('input[data-domain-port]').element.value).toBe('8443')
		await wrapper.find('input[data-domain-port]').setValue('')
		await wrapper.find('[data-domain-save]').trigger('click')
		await flushPromises()

		expect(edit).toHaveBeenCalledWith('cloud.example.com', 'nextcloud', '')
		expect(wrapper.find('input[data-domain-host]').exists()).toBe(true)
	})

	it('asks again, and removes a domain once confirmed', async () => {
		const retry = answer(viewOf([served, waiting]))
		const remove = answer(viewOf([served]))
		const wrapper = await open({ retry, remove })
		await wrapper.find('[data-domain="cloud.example.com"] [data-domain-retry]').trigger('click')
		await flushPromises()
		expect(retry).toHaveBeenCalledWith('cloud.example.com')

		await wrapper.find('[data-domain="cloud.example.com"] [data-domain-remove]').trigger('click')
		await flushPromises()
		expect(remove).toHaveBeenCalledWith('cloud.example.com')
		expect(wrapper.find('[data-domain="cloud.example.com"]').exists()).toBe(false)
	})

	it('imports a certificate for one domain over HTTPS only', async () => {
		const importCertificate = answer(viewOf([{ ...served, cert: 'imported', issuer: 'Home CA' }, waiting]))
		const wrapper = await open({ importCertificate })
		await wrapper.find('[data-domain="jellyfin.example.com"] [data-domain-import-open]').trigger('click')
		await wrapper.find('textarea[data-domain-chain]').setValue('chain')
		await wrapper.find('textarea[data-domain-key]').setValue('key')
		expect(wrapper.find('textarea[data-domain-key]').attributes('spellcheck')).toBe('false')
		await wrapper.find('[data-domain-import]').trigger('click')
		await flushPromises()

		expect(importCertificate).toHaveBeenCalledWith('jellyfin.example.com', 'chain', 'key')
		expect(wrapper.find('[data-domain-import-form]').exists()).toBe(false)
		expect(wrapper.find('[data-domain="jellyfin.example.com"] [data-domain-cert]').text()).toContain('Your certificate, valid until')
		expect(wrapper.find('[data-domain="jellyfin.example.com"] [data-domain-letsencrypt]').exists()).toBe(true)

		const plain = await open({}, 'http:')
		await plain.find('[data-domain="jellyfin.example.com"] [data-domain-import-open]').trigger('click')
		expect(plain.find('[data-domain-plain]').exists()).toBe(true)
		expect(plain.find('textarea[data-domain-key]').element.disabled).toBe(true)
	})

	it('closes the dashboard to the internet only for a caller at home or on a VPN', async () => {
		const outside = await open({ list: answer(viewOf([served], { dashboard_public: true, locked: false, caller_local: false })) })
		expect(outside.find('[data-domains-lock] input').element.checked).toBe(false)
		expect(outside.find('[data-domains-lock] input').element.disabled).toBe(true)
		expect(outside.find('[data-domains-outside]').exists()).toBe(true)

		const setDashboardPublic = answer(viewOf([served]))
		const home = await open({ setDashboardPublic, list: answer(viewOf([served], { dashboard_public: true, locked: false })) })
		expect(home.find('[data-domains-lock] input').element.disabled).toBe(false)
		await home.find('[data-domains-lock] input').setValue(true)
		await flushPromises()
		expect(setDashboardPublic).toHaveBeenCalledWith(false)
		expect(home.find('[data-domains-lock] input').element.checked).toBe(true)
	})

	it('tells the first domain closes the dashboard, or not from outside', async () => {
		const home = await open({ list: answer(viewOf([])) })
		expect(home.find('[data-domains-access]').exists()).toBe(false)
		expect(home.find('[data-domain-first]').text()).toContain('Once a domain is set')

		const outside = await open({ list: answer(viewOf([], { caller_local: false })) })
		expect(outside.find('[data-domain-first]').text()).toContain('the dashboard stays open to the internet')
	})

	it('says a core without domains is too old', async () => {
		const wrapper = await open({ list: refuse('Not Found', 404) })
		expect(wrapper.find('[data-domains-error]').text()).toBe('This box is too old for domains: update ReCasaOS.')
		expect(wrapper.find('[data-domain-form]').exists()).toBe(false)
	})

	it('says when the ports keep Let\'s Encrypt or browsers away', async () => {
		expect((await open()).find('[data-domains-ports]').exists()).toBe(false)
		expect((await open({}, 'https:', { plain: '80', https: '0' })).find('[data-domains-ports]').text()).toContain('The HTTPS port is off')
		expect((await open({}, 'https:', { plain: '8080', https: '8443' })).find('[data-domains-ports]').text()).toContain('this box uses 8080 and 8443')
		// no domain yet: nothing to warn about
		expect((await open({ list: answer(viewOf([])) }, 'https:', { plain: '8080', https: '443' })).find('[data-domains-ports]').exists()).toBe(false)
	})

	it('reads the list again while a certificate is on its way, and stops once it is issued or closed', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
		const added = { ...served, host: 'tv.example.com', state: 'none', not_after: null }
		const list = vi.fn()
			.mockResolvedValueOnce({ data: { data: viewOf([served, added]) } })
			.mockResolvedValueOnce({ data: { data: viewOf([served, { ...added, state: 'pending' }]) } })
			.mockResolvedValue({ data: { data: viewOf([served, { ...added, state: 'valid', not_after: '2027-03-09T00:00:00Z' }]) } })
		const wrapper = await open({ list })
		expect(list).toHaveBeenCalledTimes(1)

		await vi.advanceTimersByTimeAsync(5000)
		expect(wrapper.find('[data-domain="tv.example.com"] [data-domain-state]').text()).toBe('Asking Let\'s Encrypt')
		await vi.advanceTimersByTimeAsync(5000)
		expect(wrapper.find('[data-domain="tv.example.com"] [data-domain-state]').text()).toBe('Valid')
		await vi.advanceTimersByTimeAsync(20000)
		expect(list).toHaveBeenCalledTimes(3)

		const quiet = answer(viewOf([waiting]))
		const closed = await open({ list: quiet })
		closed.unmount()
		await vi.advanceTimersByTimeAsync(20000)
		expect(quiet).toHaveBeenCalledTimes(1)
	})

	it('says when the list of apps does not come, and asks it again', async () => {
		const getAppGrid = vi.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValue(grid)
		const wrapper = await open({}, 'https:', undefined, getAppGrid)
		expect(wrapper.find('[data-domain-apps-failed]').text()).toContain('The list of apps could not be read.')
		expect(wrapper.find('[data-domain-save]').attributes('disabled')).toBeDefined()

		await wrapper.find('[data-domain-apps-retry]').trigger('click')
		await flushPromises()
		expect(wrapper.find('[data-domain-apps-failed]').exists()).toBe(false)
		expect(wrapper.findAll('[data-domain-app] option').map(o => o.text())).toEqual(['Jellyfin', 'Nextcloud'])
	})

	it('keeps what a write answered over a read started before it', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
		const added = viewOf([waiting, { ...served, host: 'tv.example.com' }])
		let late
		const list = vi.fn()
			.mockResolvedValueOnce({ data: { data: viewOf([waiting]) } })
			.mockImplementationOnce(() => new Promise((resolve) => { late = resolve }))
			.mockResolvedValue({ data: { data: added } })
		const wrapper = await open({ list, add: answer(added) })

		await vi.advanceTimersByTimeAsync(5000) // a read of the list starts, and takes its time
		expect(list).toHaveBeenCalledTimes(2)
		await wrapper.find('input[data-domain-host]').setValue('tv.example.com')
		await wrapper.find('[data-domain-save]').trigger('click')
		await flushPromises()
		late({ data: { data: viewOf([waiting]) } })
		await flushPromises()
		expect(wrapper.find('[data-domain="tv.example.com"]').exists()).toBe(true)
	})

	it('reads the list again when a write gets no answer, until a read says what the box holds', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
		const lost = () => Promise.reject(new Error('Network Error'))
		const list = vi.fn()
			.mockResolvedValueOnce({ data: { data: viewOf([served], { dashboard_public: true, locked: false }) } })
			.mockImplementationOnce(lost) // right after the write
			.mockResolvedValue({ data: { data: viewOf([served]) } }) // the box did close it
		const wrapper = await open({ list, setDashboardPublic: vi.fn(lost) })
		await wrapper.find('[data-domains-lock] input').setValue(true)
		await flushPromises()
		expect(wrapper.find('[data-domains-error]').exists()).toBe(true)
		expect(wrapper.find('[data-domains-lock] input').element.checked).toBe(false)

		await vi.advanceTimersByTimeAsync(5000)
		expect(list).toHaveBeenCalledTimes(3)
		expect(wrapper.find('[data-domains-lock] input').element.checked).toBe(true)
		await vi.advanceTimersByTimeAsync(5000)
		expect(list).toHaveBeenCalledTimes(3) // known again, and no certificate on its way: no more reads
	})

	it('reads the list until a write left running by a dialog closed meanwhile is done', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
		let finish
		const first = await open({
			list: answer(viewOf([served], { dashboard_public: true, locked: false })),
			setDashboardPublic: vi.fn(() => new Promise((resolve) => { finish = resolve })),
		})
		await first.find('[data-domains-lock] input').setValue(true)
		first.unmount()

		const list = vi.fn()
			.mockResolvedValueOnce({ data: { data: viewOf([served], { dashboard_public: true, locked: false }) } }) // before the write lands
			.mockResolvedValue({ data: { data: viewOf([served]) } })
		const second = await open({ list })
		expect(second.find('[data-domains-lock] input').element.checked).toBe(false)
		finish({ data: { data: viewOf([served]) } })
		await flushPromises()
		await vi.advanceTimersByTimeAsync(5000)
		expect(second.find('[data-domains-lock] input').element.checked).toBe(true)
		await vi.advanceTimersByTimeAsync(5000)
		expect(list).toHaveBeenCalledTimes(2) // known again: no more reads
	})
})
