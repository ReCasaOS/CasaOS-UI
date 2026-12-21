// @vitest-environment happy-dom

import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import en from '@/assets/lang/en_US.json'
import fr from '@/assets/lang/fr_FR.json'
import events from '@/events/events'
import { createMonitor, deleteMonitor, listMonitors, updateMonitor } from '@/service/monitors'
import { monitorsStatus, resetMonitorsStatus } from '@/service/monitorsStatus'
import MonitorsModal from './MonitorsModal.vue'
import source from './MonitorsModal.vue?raw'

vi.mock('@/service/monitors', () => ({ listMonitors: vi.fn(), createMonitor: vi.fn(), updateMonitor: vi.fn(), deleteMonitor: vi.fn() }))

const up = { id: 'immich01', name: 'Immich', url: 'http://192.168.1.20:2283', insecure_tls: false, status: 'up', code: 200, ms: 84, checked: '2026-12-04T14:59:00Z' }
const down = { id: 'vault001', name: '<b>Vault</b>', url: 'https://192.168.1.20:8443', insecure_tls: true, status: 'down', error: 'no answer in time', since: '2026-12-04T14:02:00Z', checked: '2026-12-04T14:59:00Z' }

let confirm
let emit
let wrapper
async function open() {
	wrapper = mount(MonitorsModal, {
		global: {
			plugins: [Buefy],
			mocks: {
				$t: (key, params) => (params ? key.replace(/\{(\w+)\}/g, (_, k) => params[k]) : key),
				$buefy: { dialog: { confirm } },
				$EventBus: { $emit: emit },
			},
		},
	})
	await flushPromises()
	return wrapper
}

async function fill(name, url) {
	await wrapper.find('[data-monitors-name]').setValue(name)
	await wrapper.find('[data-monitors-url]').setValue(url)
	await wrapper.find('[data-monitors-form]').trigger('submit')
	await flushPromises()
}

beforeEach(() => {
	confirm = vi.fn()
	emit = vi.fn()
	listMonitors.mockReset().mockResolvedValue([up, down])
	createMonitor.mockReset().mockResolvedValue({})
	updateMonitor.mockReset().mockResolvedValue({})
	deleteMonitor.mockReset().mockResolvedValue({})
})
afterEach(() => wrapper?.unmount())

describe('the address monitoring settings', () => {
	it('lists each address with what its last read said, a name as text', async () => {
		await open()
		expect(wrapper.findAll('[data-monitor-name]').map(n => n.text())).toEqual(['Immich', '<b>Vault</b>'])
		expect(wrapper.find('[data-monitor="immich01"] [data-monitor-reading]').text()).toBe('200 · 84 ms')
		const reading = wrapper.find('[data-monitor="vault001"] [data-monitor-reading]').text()
		expect(reading).toMatch(/^No answer since /)
		expect(reading).toContain('(no answer in time)')
		expect(wrapper.find('b').exists()).toBe(false)
	})

	it('gives what it read to the dots of the links and the home card', async () => {
		resetMonitorsStatus()
		await open()
		expect(monitorsStatus).toMatchObject({ list: [up, down], ok: true })
		resetMonitorsStatus()
	})

	it('refuses a form without a name or with what is not an address, before it asks anything of the box', async () => {
		await open()
		await wrapper.find('[data-monitors-add]').trigger('click')
		await fill('', 'nas.lan')
		expect(wrapper.text()).toContain('Give the address a name.')
		expect(wrapper.text()).toContain('An address starts with http:// or https://')
		expect(createMonitor).not.toHaveBeenCalled()
	})

	it('adds an address, reads the list again and tells the home', async () => {
		await open()
		await wrapper.find('[data-monitors-add]').trigger('click')
		await wrapper.find('[data-monitors-insecure] input').setValue(true)
		listMonitors.mockResolvedValue([up, down, { id: 'nas00001', name: 'NAS', url: 'https://nas.lan', status: 'pending' }])
		await fill('NAS', 'https://nas.lan')
		expect(createMonitor).toHaveBeenCalledWith({ name: 'NAS', url: 'https://nas.lan', insecure_tls: true })
		expect(wrapper.find('[data-monitors-form]').exists()).toBe(false)
		expect(wrapper.find('[data-monitor="nas00001"] [data-monitor-reading]').text()).toBe('Waiting for the first read')
		expect(emit).toHaveBeenCalledWith(events.MONITORS_CHANGED)
	})

	it('changes an address under its id', async () => {
		await open()
		await wrapper.find('[data-monitor="vault001"] [data-monitor-edit]').trigger('click')
		expect(wrapper.find('[data-monitors-url]').element.value).toBe('https://192.168.1.20:8443')
		await fill('Vaultwarden', 'https://192.168.1.20:8443/alive')
		expect(updateMonitor).toHaveBeenCalledWith('vault001', { name: 'Vaultwarden', url: 'https://192.168.1.20:8443/alive', insecure_tls: true })
	})

	it('asks before it stops watching an address, with the name escaped', async () => {
		await open()
		await wrapper.find('[data-monitor="vault001"] [data-monitor-delete]').trigger('click')
		expect(deleteMonitor).not.toHaveBeenCalled()
		expect(confirm.mock.calls[0][0].message).toBe('Stop watching &lt;b&gt;Vault&lt;/b&gt;?')
		await confirm.mock.calls[0][0].onConfirm()
		await flushPromises()
		expect(deleteMonitor).toHaveBeenCalledWith('vault001')
	})

	it('says why the box refused, and keeps the form open', async () => {
		createMonitor.mockRejectedValue(new Error('20 addresses at most'))
		await open()
		await wrapper.find('[data-monitors-add]').trigger('click')
		await fill('NAS', 'http://nas.lan')
		expect(wrapper.find('[data-monitors-error]').text()).toBe('The change could not be saved: 20 addresses at most')
		expect(wrapper.find('[data-monitors-form]').exists()).toBe(true)
		expect(emit).not.toHaveBeenCalled()
	})

	it('offers no more than twenty addresses', async () => {
		listMonitors.mockResolvedValue(Array.from({ length: 20 }, (_, i) => ({ ...up, id: `id${i}` })))
		await open()
		expect(wrapper.find('[data-monitors-add]').exists()).toBe(false)
		expect(wrapper.find('[data-monitors-full]').text()).toBe('20 addresses at most.')
	})

	it('says a list that could not be read, and offers nothing to change', async () => {
		listMonitors.mockRejectedValue(new Error('Network Error'))
		await open()
		expect(wrapper.find('[data-monitors-error]').text()).toBe('The addresses could not be loaded: Network Error')
		expect(wrapper.find('[data-monitors-add]').exists()).toBe(false)
	})

	it('has every sentence in English and in French', () => {
		const keys = [...source.matchAll(/\$t\('((?:[^'\\]|\\.)+)'/g)].map(m => m[1])
		expect(keys.length).toBeGreaterThan(15)
		for (const key of keys) {
			expect(en[key], key).toBe(key)
			expect(fr[key], key).toBeTruthy()
		}
	})
})
