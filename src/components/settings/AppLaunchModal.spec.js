// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AppLaunchModal from './AppLaunchModal.vue'

const hasVMs = vi.hoisted(() => ({ value: false }))
const isMaster = vi.hoisted(() => ({ value: false }))
const probes = vi.hoisted(() => ({ fleet: 0, vms: 0 }))
vi.mock('@/components/Fleet/entry', async importOriginal => ({
	...await importOriginal(),
	hasFleet: () => {
		probes.fleet++
		return Promise.resolve(isMaster.value)
	},
}))
vi.mock('@/components/VirtualMachines/entry', async importOriginal => ({
	...await importOriginal(),
	hasVirtualMachines: () => {
		probes.vms++
		return Promise.resolve(hasVMs.value)
	},
}))

// getters: the account's, as the store gives them; none is the owner's dialog
async function open(getters) {
	const wrapper = mount(AppLaunchModal, {
		global: {
			mocks: {
				$t: key => key,
				$store: { state: { appLaunchInIframe: true, appLaunchExceptions: [] }, getters: getters || { canWrite: true, canReadModule: () => true } },
				$openAPI: { appManagement: { compose: { myComposeAppList: () => Promise.resolve({ data: { data: {} } }) } } },
			},
			stubs: { 'b-field': true, 'b-switch': true, 'b-loading': true, 'b-message': true, 'b-button': true, 'b-checkbox': { template: '<label><slot /></label>' } },
		},
	})
	await flushPromises()
	return wrapper
}

describe('the built-in apps of the App launching setting', () => {
	beforeEach(() => {
		hasVMs.value = false
		isMaster.value = false
		probes.fleet = 0
		probes.vms = 0
	})

	it('asks nothing of a module an account without rights may not read, and offers it no card it does not have', async () => {
		hasVMs.value = true
		isMaster.value = true
		const wrapper = await open({ canWrite: false, canReadModule: () => false })

		expect(probes).toEqual({ fleet: 0, vms: 0 })
		const titles = wrapper.vm.builtins.map(b => b.title)
		expect(titles).not.toContain('Files')
		expect(titles).not.toContain('App Store')
		expect(titles).not.toContain('Virtual Machines')
		expect(titles).not.toContain('Fleet')
		expect(titles).toContain('Statistics')
		wrapper.unmount()
	})

	it('offers a user with the vm right the Virtual Machines card, and never the Fleet card', async () => {
		hasVMs.value = true
		isMaster.value = true
		const wrapper = await open({ canWrite: false, canReadModule: name => name === 'vm' || name === 'fleet' })

		expect(probes).toEqual({ fleet: 0, vms: 1 })
		expect(wrapper.vm.builtins.map(b => b.title)).toContain('Virtual Machines')
		expect(wrapper.vm.builtins.map(b => b.title)).not.toContain('Fleet')
		wrapper.unmount()
	})

	it('lists Fleet only where the core says master', async () => {
		let wrapper = await open()
		expect(wrapper.vm.builtins.map(b => b.title)).not.toContain('Fleet')
		wrapper.unmount()
		isMaster.value = true
		wrapper = await open()
		expect(wrapper.vm.builtins.map(b => b.id)).toContain('casaos:fleet')
		expect(wrapper.vm.builtins.map(b => b.title)).toContain('Fleet')
		wrapper.unmount()
	})

	it('lists Statistics, and no Virtual Machines without the module', async () => {
		const wrapper = await open()
		const titles = wrapper.vm.builtins.map(b => b.title)
		expect(titles).toContain('Statistics')
		expect(titles).not.toContain('Virtual Machines')
		wrapper.unmount()
	})

	it('lists Virtual Machines too when the module is there', async () => {
		hasVMs.value = true
		const wrapper = await open()
		expect(wrapper.vm.builtins.map(b => b.title)).toEqual(expect.arrayContaining(['Statistics', 'Virtual Machines']))
		wrapper.unmount()
	})
})

// CasaOS#276: the choice is kept on the box for the account, and this browser keeps it even when the box cannot
describe('saving the App launching setting', () => {
	async function openWith(setCustomStorage, state = {}) {
		const commits = []
		const toast = vi.fn()
		const wrapper = mount(AppLaunchModal, {
			global: {
				mocks: {
					$t: key => key,
					$store: { state: { appLaunchInIframe: true, appLaunchExceptions: ['qbittorrent'], ...state }, getters: { canWrite: true, canReadModule: () => false }, commit: (name, val) => commits.push([name, val]) },
					$openAPI: { appManagement: { compose: { myComposeAppList: () => Promise.resolve({ data: { data: { jellyfin: { store_info: { title: { en_us: 'Jellyfin' } } } } } }) } } },
					$api: { users: { setCustomStorage } },
					$i18n: { locale: 'en_us' },
					$buefy: { toast: { open: toast } },
				},
				stubs: { 'b-field': true, 'b-switch': true, 'b-loading': true, 'b-message': true, 'b-button': true, 'b-checkbox': { template: '<label><slot /></label>' } },
			},
		})
		await flushPromises()
		return { wrapper, commits, toast }
	}

	it('keeps it in this browser and for the account', async () => {
		const setCustomStorage = vi.fn(() => Promise.resolve({ data: { success: 200 } }))
		const { wrapper, commits, toast } = await openWith(setCustomStorage)
		wrapper.vm.installedInNewTab = true
		await wrapper.vm.save()

		expect(commits).toEqual([['SET_APP_LAUNCH_IN_IFRAME', true], ['SET_APP_LAUNCH_EXCEPTIONS', ['qbittorrent']], ['SET_APP_LAUNCH_INSTALLED_NEW_TAB', true]])
		expect(setCustomStorage).toHaveBeenCalledWith('app_launch', { in_iframe: true, exceptions: ['qbittorrent'], installed_new_tab: true })
		expect(toast).not.toHaveBeenCalled()
		expect(wrapper.emitted('close')).toHaveLength(1)
		wrapper.unmount()
	})

	it('says so when the box cannot keep it, and still keeps it in this browser', async () => {
		const { wrapper, commits, toast } = await openWith(vi.fn(() => Promise.reject(new Error('offline'))))
		await wrapper.vm.save()

		expect(commits).toHaveLength(3)
		expect(toast).toHaveBeenCalledTimes(1)
		expect(wrapper.emitted('close')).toHaveLength(1)
		wrapper.unmount()
	})

	it('hides the installed apps list once they all open in a tab', async () => {
		const { wrapper } = await openWith(vi.fn(), { appLaunchInstalledNewTab: true })
		expect(wrapper.text()).not.toContain('Jellyfin')
		expect(wrapper.text()).toContain('Statistics')
		wrapper.vm.installedInNewTab = false
		await wrapper.vm.$nextTick()
		expect(wrapper.text()).toContain('Jellyfin')
		wrapper.unmount()
	})
})
