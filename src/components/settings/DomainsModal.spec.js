// @vitest-environment happy-dom

import { readFileSync } from 'node:fs'
import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { afterEach, describe, expect, it, vi } from 'vitest'
import DomainsModal from './DomainsModal.vue'

const answer = data => vi.fn(() => Promise.resolve({ data: { success: 200, data } }))
const refuse = (message, status = 400) => vi.fn(() => Promise.reject(Object.assign(new Error(String(status)), { response: { status, data: { message } } })))

const served = { host: 'jellyfin.example.com', app: 'jellyfin', port: '', cert: 'letsencrypt', state: 'valid', not_after: '2027-03-01T00:00:00Z', issuer: 'R11', error: '', next_try: null }
const waiting = { host: 'cloud.example.com', app: 'nextcloud', port: '8443', cert: 'letsencrypt', state: 'none', not_after: null, issuer: '', error: 'cloud.example.com has no address in DNS yet', next_try: '2026-12-11T09:00:00Z' }
const viewOf = (domains, more = {}) => ({ dashboard_public: false, locked: domains.length > 0, caller_local: true, tos_url: 'https://letsencrypt.org/repository/', domains, ...more })
const dnsOf = (zones = []) => ({ dns: { cloudflare: { set: zones.length > 0, zones } } })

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
						setCloudflareToken: answer(viewOf([served, waiting], dnsOf(['example.com']))),
						removeCloudflareToken: answer(viewOf([served, waiting], dnsOf())),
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
		// checked by DNS: Let's Encrypt never comes to port 80, browsers still go to 443
		const byDNS = answer(viewOf([{ ...served, challenge: 'dns' }], dnsOf(['example.com'])))
		expect((await open({ list: byDNS }, 'https:', { plain: '8080', https: '443' })).find('[data-domains-ports]').exists()).toBe(false)
		expect((await open({ list: byDNS }, 'https:', { plain: '8080', https: '8443' })).find('[data-domains-ports]').text()).toBe('Browsers open a domain on port 443: this box uses 8443. Change it in Settings, Web UI port.')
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

describe('the Cloudflare token', () => {
	const secret = 'cf-secret-0123456789'

	it('is saved once, and never shown again', async () => {
		const setCloudflareToken = answer(viewOf([served], dnsOf(['example.com', 'example.org'])))
		const wrapper = await open({ list: answer(viewOf([served], dnsOf())), setCloudflareToken })
		expect(wrapper.find('[data-domains-cloudflare]').exists()).toBe(true)
		expect(wrapper.find('[data-cloudflare-token]').attributes('type')).toBe('password')
		expect(wrapper.find('[data-cloudflare-save]').attributes('disabled')).toBeDefined()

		await wrapper.find('input[data-cloudflare-token]').setValue(secret)
		await wrapper.find('[data-cloudflare-save]').trigger('click')
		await flushPromises()

		expect(setCloudflareToken).toHaveBeenCalledWith(secret)
		expect(wrapper.find('[data-cloudflare-token]').exists()).toBe(false)
		expect(wrapper.find('[data-cloudflare-zones]').text()).toBe('Token saved. Zones it sees: example.com, example.org')
		// saving checks the zones only: the DNS Edit right is checked when a TXT record is first written
		expect(wrapper.find('[data-cloudflare-rights]').exists()).toBe(true)
		expect(wrapper.html()).not.toContain(secret)

		await wrapper.find('[data-cloudflare-replace]').trigger('click')
		expect(wrapper.find('input[data-cloudflare-token]').element.value).toBe('')
	})

	it('stays in the field when Cloudflare refuses it, and leaves the page when the call gets no answer', async () => {
		const list = answer(viewOf([served], dnsOf()))
		const refused = await open({ list, setCloudflareToken: refuse('Cloudflare refused this token: Invalid API Token') })
		await refused.find('input[data-cloudflare-token]').setValue(secret)
		await refused.find('[data-cloudflare-save]').trigger('click')
		await flushPromises()
		expect(refused.find('[data-domains-error]').text()).toBe('The token was not saved: Cloudflare refused this token: Invalid API Token')
		expect(refused.find('input[data-cloudflare-token]').element.value).toBe(secret)

		const lost = await open({ list, setCloudflareToken: vi.fn(() => Promise.reject(new Error('Network Error'))) })
		await lost.find('input[data-cloudflare-token]').setValue(secret)
		await lost.find('[data-cloudflare-save]').trigger('click')
		await flushPromises()
		expect(lost.find('[data-domains-error]').exists()).toBe(true)
		expect(lost.find('input[data-cloudflare-token]').element.value).toBe('')
	})

	it('is typed over HTTPS only', async () => {
		const wrapper = await open({ list: answer(viewOf([served], dnsOf())) }, 'http:')
		expect(wrapper.find('[data-cloudflare-plain]').exists()).toBe(true)
		expect(wrapper.find('input[data-cloudflare-token]').element.disabled).toBe(true)
	})

	it('is removed once confirmed', async () => {
		const removeCloudflareToken = answer(viewOf([served], dnsOf()))
		const wrapper = await open({ list: answer(viewOf([served], dnsOf(['example.com']))), removeCloudflareToken })
		await wrapper.find('[data-cloudflare-remove]').trigger('click')
		await flushPromises()
		expect(removeCloudflareToken).toHaveBeenCalled()
		expect(wrapper.find('input[data-cloudflare-token]').exists()).toBe(true)
	})

	it('is said missing while a domain is checked through it, as after a restore', async () => {
		const wrapper = await open({ list: answer(viewOf([{ ...served, challenge: 'dns' }], dnsOf())) })
		expect(wrapper.find('[data-cloudflare-missing]').exists()).toBe(true)
		expect(wrapper.find('[data-domain="jellyfin.example.com"] [data-domain-dns]').exists()).toBe(true)

		const http = await open({ list: answer(viewOf([{ ...served, challenge: 'http' }], dnsOf())) })
		expect(http.find('[data-cloudflare-missing]').exists()).toBe(false)
		expect(http.find('[data-domain-dns]').exists()).toBe(false)
	})
})

describe('the check of a domain', () => {
	it('is DNS for a name in a zone the token sees, port 80 otherwise, and is sent as picked', async () => {
		const add = answer(viewOf([served], dnsOf(['example.com'])))
		const wrapper = await open({ list: answer(viewOf([served], dnsOf(['example.com']))), add })
		await wrapper.find('input[data-domain-host]').setValue('tv.example.com')
		expect(wrapper.find('[data-domain-method-dns] input').element.checked).toBe(true)
		expect(wrapper.find('[data-domain-method-hint]').exists()).toBe(true)
		await wrapper.find('[data-domain-save]').trigger('click')
		await flushPromises()
		expect(add).toHaveBeenLastCalledWith('tv.example.com', 'jellyfin', '', 'dns')

		await wrapper.find('input[data-domain-host]').setValue('tv.other.org')
		expect(wrapper.find('[data-domain-method-http] input').element.checked).toBe(true)

		await wrapper.find('input[data-domain-host]').setValue('nas.example.com')
		await wrapper.find('[data-domain-method-http] input').setValue(true)
		await wrapper.find('[data-domain-save]').trigger('click')
		await flushPromises()
		expect(add).toHaveBeenLastCalledWith('nas.example.com', 'jellyfin', '', 'http')
	})

	it('goes back to port 80 for a new domain once the token is removed', async () => {
		const add = answer(viewOf([served], dnsOf()))
		const wrapper = await open({ list: answer(viewOf([served], dnsOf(['example.com']))), add, removeCloudflareToken: answer(viewOf([served], dnsOf())) })
		await wrapper.find('input[data-domain-host]').setValue('tv.example.com')
		await wrapper.find('[data-domain-method-dns] input').setValue(true)
		await wrapper.find('[data-cloudflare-remove]').trigger('click')
		await flushPromises()
		expect(wrapper.find('[data-domain-method-http] input').element.checked).toBe(true)
		expect(wrapper.text()).toContain('Save a Cloudflare token first to check it by DNS.')
		await wrapper.find('[data-domain-save]').trigger('click')
		await flushPromises()
		expect(add).toHaveBeenCalledWith('tv.example.com', 'jellyfin', '', 'http')
	})

	it('cannot be DNS before a token is saved', async () => {
		const wrapper = await open({ list: answer(viewOf([served], dnsOf())) })
		await wrapper.find('input[data-domain-host]').setValue('tv.example.com')
		expect(wrapper.find('[data-domain-method-dns] input').element.disabled).toBe(true)
		expect(wrapper.find('[data-domain-method-http] input').element.checked).toBe(true)
		expect(wrapper.text()).toContain('Save a Cloudflare token first to check it by DNS.')
	})

	it('stays as it is when the app of a domain changes', async () => {
		const edit = answer(viewOf([served], dnsOf(['example.com'])))
		const wrapper = await open({ list: answer(viewOf([{ ...served, challenge: 'dns' }], dnsOf(['example.com']))), edit })
		await wrapper.find('[data-domain="jellyfin.example.com"] [data-domain-edit]').trigger('click')
		expect(wrapper.find('[data-domain-method-dns] input').element.checked).toBe(true)
		await wrapper.find('[data-domain-save]').trigger('click')
		await flushPromises()
		expect(edit).toHaveBeenCalledWith('jellyfin.example.com', 'jellyfin', '')
	})

	it('keeps DNS when the app changes while the token is missing, after a restore', async () => {
		const edit = answer(viewOf([{ ...served, challenge: 'dns' }], dnsOf()))
		const wrapper = await open({ list: answer(viewOf([{ ...served, challenge: 'dns' }], dnsOf())), edit })
		await wrapper.find('[data-domain="jellyfin.example.com"] [data-domain-edit]').trigger('click')
		expect(wrapper.find('[data-domain-method-dns] input').element.checked).toBe(true)
		await wrapper.find('[data-domain-save]').trigger('click')
		await flushPromises()
		expect(edit).toHaveBeenCalledWith('jellyfin.example.com', 'jellyfin', '')
	})

	it('is not asked of a core that says nothing of DNS', async () => {
		const wrapper = await open()
		expect(wrapper.find('[data-domains-cloudflare]').exists()).toBe(false)
		expect(wrapper.find('[data-domain-method]').exists()).toBe(false)
	})
})

describe('one certificate for every name under a parent', () => {
	const under = { ...served, host: 'jellyfin.home.example.com', challenge: 'dns', wildcard: 'home.example.com' }
	const wildcard = { host: '*.home.example.com', app: '', port: '', cert: 'letsencrypt', challenge: 'dns', state: 'valid', not_after: '2027-03-01T00:00:00Z', issuer: 'R11', error: '', next_try: null, wildcard: '' }
	const kept = { ...wildcard, host: '*.lab.example.com', state: 'none', not_after: null, error: 'the Cloudflare token sees no zone that holds lab.example.com', next_try: '2026-12-12T09:00:00Z' }
	const withWildcards = (wildcards = []) => ({ ...dnsOf(['example.com']), wildcards })

	it('is offered for a new name checked by DNS, and sent when picked', async () => {
		const add = answer(viewOf([served], withWildcards()))
		const wrapper = await open({ list: answer(viewOf([served], withWildcards())), add })
		await wrapper.find('input[data-domain-host]').setValue('tv.home.example.com')
		expect(wrapper.find('[data-domain-method-dns] input').element.checked).toBe(true)
		expect(wrapper.find('[data-domain-wildcard]').text()).toBe('One certificate for every name under home.example.com')
		expect(wrapper.find('[data-domain-wildcard-hint]').text()).toContain('app.home.example.com, not a.b.home.example.com nor home.example.com itself')
		expect(wrapper.find('[data-domain-wildcard] input').element.checked).toBe(false)

		await wrapper.find('[data-domain-wildcard] input').setValue(true)
		await wrapper.find('[data-domain-save]').trigger('click')
		await flushPromises()
		expect(add).toHaveBeenCalledWith('tv.home.example.com', 'jellyfin', '', 'dns', { wildcard: true })
		expect(wrapper.find('input[data-domain-host]').element.value).toBe('')
	})

	it('is not offered by port 80, for a name without a parent of its own, nor by an older core', async () => {
		let wrapper = await open({ list: answer(viewOf([served], withWildcards())) })
		await wrapper.find('input[data-domain-host]').setValue('example.com')
		expect(wrapper.find('[data-domain-wildcard]').exists()).toBe(false)
		await wrapper.find('input[data-domain-host]').setValue('tv.example.com')
		expect(wrapper.find('[data-domain-wildcard]').exists()).toBe(true)
		await wrapper.find('[data-domain-method-http] input').setValue(true)
		expect(wrapper.find('[data-domain-wildcard]').exists()).toBe(false)

		const add = answer(viewOf([served], dnsOf(['example.com'])))
		wrapper = await open({ list: answer(viewOf([served], dnsOf(['example.com']))), add })
		await wrapper.find('input[data-domain-host]').setValue('tv.home.example.com')
		expect(wrapper.find('[data-domain-wildcard]').exists()).toBe(false)
		await wrapper.find('[data-domain-save]').trigger('click')
		await flushPromises()
		expect(add).toHaveBeenCalledWith('tv.home.example.com', 'jellyfin', '', 'dns')
	})

	it('is picked for a name under a wildcard already there', async () => {
		const add = answer(viewOf([under], withWildcards([wildcard])))
		const wrapper = await open({ list: answer(viewOf([under], withWildcards([wildcard]))), add })
		await wrapper.find('input[data-domain-host]').setValue('nas.home.example.com')
		expect(wrapper.find('[data-domain-wildcard] input').element.checked).toBe(true)
		await wrapper.find('[data-domain-save]').trigger('click')
		await flushPromises()
		expect(add).toHaveBeenCalledWith('nas.home.example.com', 'jellyfin', '', 'dns', { wildcard: true })
	})

	it('says which certificate serves each domain, and keeps a wildcard with no domain until it is removed', async () => {
		const removeWildcard = answer(viewOf([under], withWildcards([wildcard])))
		const retry = answer(viewOf([under], withWildcards([wildcard, kept])))
		const wrapper = await open({ list: answer(viewOf([under, served], withWildcards([wildcard, kept]))), removeWildcard, retry })
		expect(wrapper.find('[data-domain="jellyfin.home.example.com"] [data-domain-wildcard-of]').text()).toBe('Served by the certificate of *.home.example.com')
		expect(wrapper.find('[data-domain="jellyfin.example.com"] [data-domain-wildcard-of]').exists()).toBe(false)

		const used = wrapper.find('[data-wildcard="*.home.example.com"]')
		expect(used.find('[data-wildcard-names]').text()).toBe('Serves jellyfin.home.example.com')
		expect(used.find('[data-domain-state]').text()).toBe('Valid')
		expect(used.find('[data-wildcard-remove]').exists()).toBe(false)

		const alone = wrapper.find('[data-wildcard="*.lab.example.com"]')
		expect(alone.find('[data-wildcard-names]').text()).toContain('Serves no domain now')
		expect(alone.find('[data-domain-error]').text()).toContain('sees no zone')
		await alone.find('[data-domain-retry]').trigger('click')
		await flushPromises()
		expect(retry).toHaveBeenCalledWith('*.lab.example.com')
		await wrapper.find('[data-wildcard="*.lab.example.com"] [data-wildcard-remove]').trigger('click')
		await flushPromises()
		expect(removeWildcard).toHaveBeenCalledWith('lab.example.com')
		expect(wrapper.find('[data-wildcard="*.lab.example.com"]').exists()).toBe(false)
	})

	it('is offered for a parent the token sees only, and the choice holds for the parent it was made for', async () => {
		let wrapper = await open({ list: answer(viewOf([served], { ...dnsOf(['example.co.uk']), wildcards: [] })) })
		await wrapper.find('input[data-domain-host]').setValue('example.co.uk')
		expect(wrapper.find('[data-domain-method-dns] input').element.checked).toBe(true)
		expect(wrapper.find('[data-domain-wildcard]').exists()).toBe(false)
		await wrapper.find('input[data-domain-host]').setValue('app.example.co.uk')
		expect(wrapper.find('[data-domain-wildcard]').text()).toBe('One certificate for every name under example.co.uk')

		const add = answer(viewOf([served], withWildcards()))
		wrapper = await open({ list: answer(viewOf([served], withWildcards())), add })
		await wrapper.find('input[data-domain-host]').setValue('tv.home.example.com')
		await wrapper.find('[data-domain-wildcard] input').setValue(true)
		await wrapper.find('input[data-domain-host]').setValue('tv.lab.example.com')
		expect(wrapper.find('[data-domain-wildcard] input').element.checked).toBe(false)
		await wrapper.find('[data-domain-save]').trigger('click')
		await flushPromises()
		expect(add).toHaveBeenCalledWith('tv.lab.example.com', 'jellyfin', '', 'dns')
	})

	it('says the shared certificate stays when a domain under it is removed', async () => {
		const wrapper = await open({ list: answer(viewOf([under, served], withWildcards([wildcard]))) })
		const confirm = vi.spyOn(wrapper.vm.$buefy.dialog, 'confirm')
		await wrapper.find('[data-domain="jellyfin.home.example.com"] [data-domain-remove]').trigger('click')
		expect(confirm.mock.calls[0][0].message).toBe('Remove jellyfin.home.example.com? The box stops serving it. The certificate of *.home.example.com stays, renewed: remove it from its card once no domain uses it.')
		await wrapper.find('[data-domain="jellyfin.example.com"] [data-domain-remove]').trigger('click')
		expect(confirm.mock.calls[1][0].message).toContain('deletes its certificate and private key')
	})

	it('says where an imported domain goes back to, and does not count it as served', async () => {
		const imported = { ...under, cert: 'imported', issuer: 'My CA' }
		const removeWildcard = answer(viewOf([{ ...imported, wildcard: '' }], withWildcards())) // the core lets the import go
		const wrapper = await open({ list: answer(viewOf([imported], withWildcards([wildcard]))), removeWildcard })
		expect(wrapper.find('[data-domain="jellyfin.home.example.com"] [data-domain-wildcard-of]').text()).toBe('Back to Let\'s Encrypt, the certificate of *.home.example.com serves it again')
		const card = wrapper.find('[data-wildcard="*.home.example.com"]')
		expect(card.find('[data-wildcard-names]').text()).toContain('Serves no domain now')
		await card.find('[data-wildcard-remove]').trigger('click')
		await flushPromises()
		expect(removeWildcard).toHaveBeenCalledWith('home.example.com')
		expect(wrapper.find('[data-domain="jellyfin.home.example.com"] [data-domain-wildcard-of]').exists()).toBe(false)

		const confirm = vi.spyOn(wrapper.vm.$buefy.dialog, 'confirm')
		await wrapper.find('[data-domain="jellyfin.home.example.com"] [data-domain-remove]').trigger('click')
		expect(confirm.mock.calls[0][0].message).toContain('deletes its certificate and private key')
	})

	it('asks no check when the app of a domain under a wildcard changes', async () => {
		const edit = answer(viewOf([under], withWildcards([wildcard])))
		const wrapper = await open({ list: answer(viewOf([under], withWildcards([wildcard]))), edit })
		await wrapper.find('[data-domain="jellyfin.home.example.com"] [data-domain-edit]').trigger('click')
		expect(wrapper.find('[data-domain-method]').exists()).toBe(false)
		expect(wrapper.find('[data-domain-wildcard]').exists()).toBe(false)
		await wrapper.find('select[data-domain-app]').setValue('nextcloud')
		await wrapper.find('[data-domain-save]').trigger('click')
		await flushPromises()
		expect(edit).toHaveBeenCalledWith('jellyfin.home.example.com', 'nextcloud', '')
	})
})

describe('local-only domains and the dashboard\'s own name', () => {
	const lot3 = (domains, more = {}) => viewOf(domains, { dashboard_host: '', ...dnsOf(['example.com']), ...more })
	const local = { ...served, local_only: false, dashboard: false }
	const home = { host: 'box.example.com', app: '', port: '', cert: 'letsencrypt', state: 'valid', not_after: '2027-03-01T00:00:00Z', issuer: 'R11', error: '', next_try: null, local_only: false, dashboard: true }

	it('are not offered by a core without them', async () => {
		const wrapper = await open({ list: answer(viewOf([served], dnsOf(['example.com']))) })
		expect(wrapper.find('[data-domain-local]').exists()).toBe(false)
		expect(wrapper.find('[data-domain-form-local]').exists()).toBe(false)
		expect(wrapper.find('[data-domain-dashboard]').exists()).toBe(false)
		expect(wrapper.find('[data-domains-access-text]').text()).toBe('The dashboard answers on your local network and through a VPN only. Your domains serve their apps, never the dashboard.')
	})

	it('switches a domain to the local network and VPN only, and shows what the box holds', async () => {
		const setLocalOnly = answer(lot3([{ ...local, local_only: true }]))
		const wrapper = await open({ list: answer(lot3([local])), setLocalOnly })
		const input = () => wrapper.find('[data-domain="jellyfin.example.com"] [data-domain-local] input')
		expect(input().element.checked).toBe(false)
		await input().setValue(true)
		await flushPromises()
		expect(setLocalOnly).toHaveBeenCalledWith('jellyfin.example.com', true)
		expect(input().element.checked).toBe(true)

		// refused: back to what the box holds
		const refused = await open({ list: answer(lot3([local])), setLocalOnly: refuse('no') })
		await refused.find('[data-domain-local] input').setValue(true)
		await flushPromises()
		expect(refused.find('[data-domains-error]').text()).toBe('The setting could not be saved: no')
		expect(refused.find('[data-domain-local] input').element.checked).toBe(false)
	})

	it('adds a domain checked by DNS local-only, unless switched off, and one on port 80 as switched', async () => {
		const add = answer(lot3([local]))
		const wrapper = await open({ list: answer(lot3([local])), add })
		const switchInput = () => wrapper.find('[data-domain-form-local] input')
		await wrapper.find('input[data-domain-host]').setValue('tv.example.com')
		expect(switchInput().element.checked).toBe(true)
		await wrapper.find('[data-domain-save]').trigger('click')
		await flushPromises()
		expect(add).toHaveBeenLastCalledWith('tv.example.com', 'jellyfin', '', 'dns', { local_only: true, dashboard: false })

		await wrapper.find('input[data-domain-host]').setValue('tv.example.com')
		await switchInput().setValue(false)
		await wrapper.find('[data-domain-save]').trigger('click')
		await flushPromises()
		expect(add).toHaveBeenLastCalledWith('tv.example.com', 'jellyfin', '', 'dns', { local_only: false, dashboard: false })

		await wrapper.find('input[data-domain-host]').setValue('tv.other.org')
		expect(switchInput().element.checked).toBe(false)
		await switchInput().setValue(true)
		await wrapper.find('[data-domain-save]').trigger('click')
		await flushPromises()
		expect(add).toHaveBeenLastCalledWith('tv.other.org', 'jellyfin', '', 'http', { local_only: true, dashboard: false })
	})

	it('adds the dashboard\'s own name with no app, and says what passkeys do under it', async () => {
		const add = answer(lot3([local, home], { dashboard_host: 'box.example.com' }))
		const wrapper = await open({ list: answer(lot3([local])), add })
		await wrapper.find('input[data-domain-host]').setValue('box.other.org')
		await wrapper.find('[data-domain-dashboard] input').setValue(true)
		expect(wrapper.find('[data-domain-app]').exists()).toBe(false)
		expect(wrapper.find('[data-domain-port]').exists()).toBe(false)
		expect(wrapper.find('[data-domain-dashboard-passkeys]').text()).toContain('A passkey works only under the name it was made under.')
		expect(wrapper.find('[data-domain-dashboard-hint]').text()).toContain('Pick a name no app has used')
		await wrapper.find('[data-domain-save]').trigger('click')
		await flushPromises()
		expect(add).toHaveBeenCalledWith('box.other.org', '', '', 'http', { local_only: false, dashboard: true })
		// one at most: once it has one, the choice is gone
		expect(wrapper.find('[data-domain-dashboard]').exists()).toBe(false)
		expect(wrapper.find('[data-domain-app]').exists()).toBe(true)
	})

	it('never turns a draft for the dashboard into an app\'s domain when the dashboard got a name elsewhere', async () => {
		const list = vi.fn()
			.mockResolvedValueOnce({ data: { data: lot3([local]) } })
			.mockResolvedValue({ data: { data: lot3([local, home], { dashboard_host: 'box.example.com' }) } })
		const add = answer(lot3([local]))
		const wrapper = await open({ list, add })
		await wrapper.find('input[data-domain-host]').setValue('nas.example.com')
		await wrapper.find('[data-domain-dashboard] input').setValue(true)
		await wrapper.find('[data-domain-form-local] input').setValue(false)
		await wrapper.vm.load()
		await flushPromises()
		await wrapper.vm.load()
		await flushPromises()
		expect(wrapper.find('[data-domain-dashboard]').exists()).toBe(false)
		expect(wrapper.find('input[data-domain-host]').element.value).toBe('')
		expect(wrapper.find('[data-domain-save]').element.disabled).toBe(true)
		await wrapper.find('[data-domain-save]').trigger('click')
		await flushPromises()
		expect(add).not.toHaveBeenCalled()
		// the access picked for the dashboard's draft is not the next app domain's
		await wrapper.find('input[data-domain-host]').setValue('tv.example.com')
		expect(wrapper.find('[data-domain-form-local] input').element.checked).toBe(true)
	})

	it('shows the dashboard\'s own name with no app to change, and where the dashboard answers', async () => {
		const wrapper = await open({ list: answer(lot3([local, home], { dashboard_host: 'box.example.com' })) })
		const row = wrapper.find('[data-domain="box.example.com"]')
		expect(row.text()).toContain('The dashboard\'s own name')
		expect(row.find('[data-domain-passkeys]').exists()).toBe(true)
		expect(row.find('[data-domain-edit]').exists()).toBe(false)
		expect(wrapper.find('[data-domain="jellyfin.example.com"] [data-domain-edit]').exists()).toBe(true)
		expect(wrapper.find('[data-domains-access-text]').text()).toBe('The dashboard answers on your local network and through a VPN only, at the box\'s address and at box.example.com. Your other domains serve their apps, never the dashboard.')

		const open_ = await open({ list: answer(lot3([home], { dashboard_host: 'box.example.com', dashboard_public: true, locked: false })) })
		expect(open_.find('[data-domains-access-text]').text()).toContain('at the box\'s address and at box.example.com. Your other domains never serve it.')

		// open at the box's address, the name local-only all the same
		const kept = await open({ list: answer(lot3([{ ...home, local_only: true }], { dashboard_host: 'box.example.com', dashboard_public: true, locked: false })) })
		expect(kept.find('[data-domains-access-text]').text()).toBe('The dashboard answers from the internet too at the box\'s address, and at box.example.com on your local network and through a VPN only. Your other domains never serve it.')
	})

	it('send a wildcard with the switches, and never offer one for the dashboard\'s own name', async () => {
		const add = answer(lot3([local], { wildcards: [] }))
		const wrapper = await open({ list: answer(lot3([local], { wildcards: [] })), add })
		await wrapper.find('input[data-domain-host]').setValue('tv.home.example.com')
		await wrapper.find('[data-domain-wildcard] input').setValue(true)
		await wrapper.find('[data-domain-save]').trigger('click')
		await flushPromises()
		expect(add).toHaveBeenLastCalledWith('tv.home.example.com', 'jellyfin', '', 'dns', { wildcard: true, local_only: true, dashboard: false })

		await wrapper.find('input[data-domain-host]').setValue('box.home.example.com')
		expect(wrapper.find('[data-domain-wildcard]').exists()).toBe(true)
		await wrapper.find('[data-domain-dashboard] input').setValue(true)
		expect(wrapper.find('[data-domain-wildcard]').exists()).toBe(false)
		await wrapper.find('[data-domain-save]').trigger('click')
		await flushPromises()
		expect(add).toHaveBeenLastCalledWith('box.home.example.com', '', '', 'dns', { local_only: true, dashboard: true })
	})

	it('keeps the dashboard\'s own name open to a caller from outside, who may be using it', async () => {
		const wrapper = await open({ list: answer(lot3([local, home], { dashboard_host: 'box.example.com', dashboard_public: true, locked: false, caller_local: false })) })
		expect(wrapper.find('[data-domain="box.example.com"] [data-domain-local] input').element.disabled).toBe(true)
		expect(wrapper.find('[data-domain="jellyfin.example.com"] [data-domain-local] input').element.disabled).toBe(false)
	})

	it('adds the dashboard\'s own name open when the caller is outside, and an app\'s domain by DNS local-only', async () => {
		const add = answer(lot3([local], { dashboard_public: true, locked: false, caller_local: false }))
		const wrapper = await open({ list: answer(lot3([local], { dashboard_public: true, locked: false, caller_local: false })), add })
		const switchInput = () => wrapper.find('[data-domain-form-local] input')
		await wrapper.find('input[data-domain-host]').setValue('box.example.com')
		expect(switchInput().element.checked).toBe(true)
		await wrapper.find('[data-domain-dashboard] input').setValue(true)
		expect(switchInput().element.checked).toBe(false)
		expect(switchInput().element.disabled).toBe(true)
		await wrapper.find('[data-domain-save]').trigger('click')
		await flushPromises()
		expect(add).toHaveBeenLastCalledWith('box.example.com', '', '', 'dns', { local_only: false, dashboard: true })
	})
})

describe('the strings', () => {
	it.each(['en_US', 'fr_FR', 'pt_BR'])('exist in %s', (lang) => {
		const json = JSON.parse(readFileSync(`src/assets/lang/${lang}.json`, 'utf8'))
		const vue = readFileSync('src/components/settings/DomainsModal.vue', 'utf8')
		const keys = [...vue.matchAll(/\$t\('((?:[^'\\]|\\.)*)'/g)].map(m => m[1].replace(/\\'/g, '\''))
		expect(keys.length).toBeGreaterThan(50)
		for (const key of keys)
			expect(json[key], key).toBeTruthy()
	})
})
