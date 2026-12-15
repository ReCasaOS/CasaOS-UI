// @vitest-environment happy-dom

import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '@/plugins/i18n'
import { fleetApi } from '@/service/fleet'
import InstallAppDialog from './InstallAppDialog.vue'

vi.mock('@/assets/lang', async () => ({ default: { en_us: (await import('@/assets/lang/en_US.json')).default } }))
vi.mock('@/service/fleet', () => ({ fleetApi: { status: vi.fn(), relay: vi.fn(), storeApps: vi.fn() } }))

const failure = (status, message) => Object.assign(new Error(`Request failed with status code ${status}`), { response: { status, data: { message } } })
const BOXES = [
	{ id: 'a', name: 'Home', self: true, online: true },
	{ id: 'b', name: 'Shop', online: true },
	{ id: 'c', name: 'Cabin', online: false },
	{ id: 'd', name: 'Old', online: true },
]

let wrapper
async function mountDialog() {
	wrapper = mount(InstallAppDialog, { attachTo: document.body, global: { plugins: [Buefy, i18n] } })
	await flushPromises()
	return wrapper
}
const appButton = title => wrapper.findAll('.fleet-install-apps button').find(b => b.text() === title)
const boxLine = name => wrapper.findAll('.fleet-install-box').find(l => l.text().includes(name))
const installButton = () => wrapper.findAll('footer button').find(b => b.text().startsWith('Install on'))
const tick = name => boxLine(name).find('input[type="checkbox"]').setValue(true)

describe('installing an app on several boxes', () => {
	beforeEach(() => {
		document.body.innerHTML = ''
		vi.clearAllMocks()
		fleetApi.status.mockResolvedValue({ data: { data: { role: 'master', master: { boxes: BOXES } } } })
		fleetApi.storeApps.mockResolvedValue({ data: { data: { list: { plex: { title: { en_US: 'Plex' } }, jellyfin: { title: { en_US: 'Jellyfin' } }, bare: {} } } } })
	})
	afterEach(() => {
		wrapper?.unmount()
		wrapper = null
	})

	it('lists the store\'s apps by title and narrows them with the search', async () => {
		await mountDialog()
		expect(wrapper.findAll('.fleet-install-apps button').map(b => b.text())).toEqual(['bare', 'Jellyfin', 'Plex'])
		await wrapper.find('#fleet-install-search').setValue('ple')
		expect(wrapper.findAll('.fleet-install-apps button').map(b => b.text())).toEqual(['Plex'])
		await wrapper.find('#fleet-install-search').setValue('zzz')
		expect(wrapper.text()).toContain('No app matches')
	})

	it('needs an app and a box, and never ticks a box that is offline', async () => {
		await mountDialog()
		expect(installButton().attributes('disabled')).toBeDefined()
		await appButton('Plex').trigger('click')
		expect(installButton().attributes('disabled')).toBeDefined()
		expect(boxLine('Cabin').find('input[type="checkbox"]').attributes('disabled')).toBeDefined()
		expect(boxLine('Cabin').text()).toContain('Offline')
		await tick('Shop')
		expect(installButton().attributes('disabled')).toBeUndefined()
		expect(installButton().text()).toBe('Install on 1 boxes')
	})

	it('sends each ticked box the app\'s name only, and says each box\'s own answer', async () => {
		fleetApi.relay.mockImplementation((boxId) => {
			if (boxId === 'b') {
				return Promise.reject(failure(400, 'there are ports in use'))
			}
			return boxId === 'd' ? Promise.reject(failure(403, 'this route is not relayed')) : Promise.resolve({ status: 200, data: {} })
		})
		await mountDialog()
		await appButton('Plex').trigger('click')
		await tick('Home')
		await tick('Shop')
		await tick('Old')
		await installButton().trigger('click')
		await flushPromises()
		expect(fleetApi.relay.mock.calls.map(c => c.slice(0, 3))).toEqual([
			['a', 'post', '/v2/app_management/apps/plex/install'],
			['b', 'post', '/v2/app_management/apps/plex/install'],
			['d', 'post', '/v2/app_management/apps/plex/install'],
		])
		expect(fleetApi.relay.mock.calls.every(c => c[3] === undefined)).toBe(true)
		expect(boxLine('Home').text()).toContain('Installation started')
		expect(boxLine('Shop').text()).toContain('Failed: there are ports in use')
		expect(boxLine('Old').text()).toContain('Not supported: this box must be updated first')
		expect(wrapper.emitted('installed')).toHaveLength(1)
	})

	it('forgets what the boxes answered once another app is picked', async () => {
		fleetApi.relay.mockResolvedValue({ status: 200, data: {} })
		await mountDialog()
		await appButton('Plex').trigger('click')
		await tick('Home')
		await installButton().trigger('click')
		await flushPromises()
		expect(boxLine('Home').text()).toContain('Installation started')
		await appButton('Plex').trigger('click')
		expect(boxLine('Home').text()).toContain('Installation started')
		await appButton('Jellyfin').trigger('click')
		expect(boxLine('Home').text()).not.toContain('Installation started')
		expect(boxLine('Home').find('input[type="checkbox"]').element.checked).toBe(true)
	})

	it('says when the store cannot be read, and reads it again on Retry', async () => {
		fleetApi.storeApps.mockRejectedValueOnce(failure(500, ''))
		await mountDialog()
		expect(wrapper.text()).toContain('The app store could not be read.')
		await wrapper.findAll('button').find(b => b.text() === 'Retry').trigger('click')
		await flushPromises()
		expect(appButton('Plex')).toBeTruthy()
	})
})
