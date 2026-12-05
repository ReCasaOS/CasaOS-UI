// @vitest-environment happy-dom
import Buefy from 'buefy'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HOST, aVm } from './__fixtures__/vm'
import VmDetail from './VmDetail.vue'
import vmApi from './api'
import i18n from '@/plugins/i18n'
import gpu from '@/service/gpu.js'

vi.mock('@/assets/lang', async () => ({ default: { en_us: (await import('@/assets/lang/en_US.json')).default } }))
vi.mock('./api', () => ({ default: { hostUSB: vi.fn(), setCDROM: vi.fn(), hostGPUs: vi.fn(), reserveGPU: vi.fn(), setGPUs: vi.fn() } }))
vi.mock('@/service/gpu.js', () => ({ default: { get: vi.fn() } }))

const card = fields => ({ address: '0000:01:00.0', vendor: 'nvidia', name: 'RTX 4070', group: 12, boot_display: false, functions: [], strangers: [], reserved: false, ...fields })
function deferred() {
	const d = {}
	d.promise = new Promise((resolve) => {
		d.resolve = resolve
	})
	return d
}
const hostGPUs = (cards, supported = true) => ({ data: { data: { iommu: true, supported, cards } } })

describe('the Graphics card tab of a virtual machine', () => {
	let wrapper
	let apps

	// the apps AppManagement lists: { id: { status, store_info } }, and what GET /gpu?app= says of each
	beforeEach(() => {
		vi.clearAllMocks()
		apps = {
			jellyfin: { status: 'running', store_info: { title: { en_us: 'Jellyfin' } }, services: { jellyfin: { state: 'active' } } },
			notes: { status: 'running', store_info: { title: { en_us: 'Notes' } }, services: { notes: { state: 'off' } } },
			plex: { status: 'exited', store_info: { title: { en_us: 'Plex' } }, services: { plex: { state: 'active' } } },
		}
		gpu.get.mockImplementation(async id => ({ data: { data: { services: apps[id].services } } }))
		vmApi.hostGPUs.mockResolvedValue(hostGPUs([card()]))
	})

	afterEach(() => wrapper?.unmount())

	const open = async (vm = aVm({ state: 'shut-off' }), { listing } = {}) => {
		const myComposeAppList = listing || (async () => ({ data: { data: apps } }))
		wrapper = mount(VmDetail, {
			attachTo: document.body,
			props: { vm, host: HOST },
			global: { plugins: [Buefy, i18n], mocks: { $openAPI: { appManagement: { compose: { myComposeAppList } } } } },
		})
		await flushPromises()
		await wrapper.setData({ tab: 'gpu' })
		await flushPromises()
		return wrapper
	}
	const confirmed = () => vi.spyOn(wrapper.vm.$buefy.dialog, 'confirm').mockImplementation(() => {})

	it('shows only where the module can read the cards, for a managed VM', async () => {
		vmApi.hostGPUs.mockResolvedValue(hostGPUs([card()], false))
		await open()
		expect(wrapper.text()).not.toContain('Graphics card')

		wrapper.unmount()
		vmApi.hostGPUs.mockRejectedValue(new Error('404'))
		await open()
		expect(wrapper.text()).not.toContain('Graphics card')

		wrapper.unmount()
		vmApi.hostGPUs.mockResolvedValue(hostGPUs([card()]))
		await open(aVm({ state: 'shut-off', managed: false }))
		expect(wrapper.text()).not.toContain('Graphics card')

		wrapper.unmount()
		await open()
		expect(wrapper.text()).toContain('Graphics card')
		expect(wrapper.find('[data-gpu-row]').text()).toContain('RTX 4070')
	})

	it('keeps the Reserve button shut, and names the apps, while one that uses the card runs', async () => {
		await open()

		expect(wrapper.find('[data-gpu-reserve]').attributes('disabled')).toBeDefined()
		expect(wrapper.find('[data-gpu-apps]').text()).toBe('Stop these apps first: Jellyfin')
	})

	it('asks to confirm what the apps lose, and the screen that goes dark, before it keeps the card', async () => {
		apps.jellyfin.status = 'exited'
		vmApi.hostGPUs.mockResolvedValue(hostGPUs([card({ boot_display: true })]))
		await open()
		const confirm = confirmed()

		expect(wrapper.find('[data-gpu-reserve]').attributes('disabled')).toBeUndefined()
		await wrapper.find('[data-gpu-reserve]').trigger('click')
		await flushPromises()

		const dialog = confirm.mock.calls[0][0]
		expect(dialog.message).toBe('Apps will no longer see this card until you give it back. The box\'s own screen will go dark.')
		vmApi.reserveGPU.mockResolvedValue(hostGPUs([card({ reserved: true })]))
		vmApi.hostGPUs.mockResolvedValue(hostGPUs([card({ reserved: true })]))
		await dialog.onConfirm()
		await flushPromises()
		expect(vmApi.reserveGPU).toHaveBeenCalledWith('0000:01:00.0', true)
		expect(wrapper.find('[data-gpu-switch]').exists()).toBe(true)
	})

	it('leaves the button usable when AppManagement cannot be asked, and says apps may use the card', async () => {
		apps.jellyfin.status = 'running'
		await open(aVm({ state: 'shut-off' }), { listing: () => Promise.reject(new Error('down')) })
		const confirm = confirmed()

		expect(wrapper.find('[data-gpu-reserve]').attributes('disabled')).toBeUndefined()
		await wrapper.find('[data-gpu-reserve]').trigger('click')
		await flushPromises()
		expect(confirm.mock.calls[0][0].message).toContain('An app that uses this card must be stopped first.')
	})

	it('puts the VM\'s whole list of cards when the switch of a kept card is turned', async () => {
		vmApi.hostGPUs.mockResolvedValue(hostGPUs([card({ reserved: true })]))
		vmApi.setGPUs.mockResolvedValue({ data: { data: aVm({ state: 'shut-off', gpus: [{ address: '0000:01:00.0' }] }) } })
		await open()

		await wrapper.find('[data-gpu-switch] input').setValue(true)
		await flushPromises()

		expect(vmApi.setGPUs).toHaveBeenCalledWith('vm-1', [{ address: '0000:01:00.0' }])
		expect(wrapper.emitted('updated')).toHaveLength(1)
	})

	it('locks the switch, with the reason, while the VM runs', async () => {
		vmApi.hostGPUs.mockResolvedValue(hostGPUs([card({ reserved: true })]))
		await open(aVm({ state: 'running' }))

		expect(wrapper.find('[data-gpu-switch] input').attributes('disabled')).toBeDefined()
		expect(wrapper.find('[data-gpu-off]').text()).toBe('Turn the VM off to change its graphics card.')
	})

	it('locks the switch of a VM that starts with BIOS, with the reason', async () => {
		vmApi.hostGPUs.mockResolvedValue(hostGPUs([card({ reserved: true })]))
		await open(aVm({ state: 'shut-off', firmware: 'bios' }))

		expect(wrapper.find('[data-gpu-switch] input').attributes('disabled')).toBeDefined()
		expect(wrapper.find('[data-gpu-uefi]').text()).toBe('A graphics card needs a UEFI VM.')
	})

	it('says the VM\'s memory is kept for it when it has a card', async () => {
		vmApi.hostGPUs.mockResolvedValue(hostGPUs([card({ reserved: true })]))
		await open(aVm({ state: 'shut-off', gpus: [{ address: '0000:01:00.0' }] }))

		expect(wrapper.find('[data-gpu-memory]').text()).toBe('All of this VM\'s memory is kept for it while it runs.')
		expect(wrapper.find('[data-gpu-switch] input').element.checked).toBe(true)
	})

	it('shows the sentence and the help link of a card that cannot be kept, with no control', async () => {
		vmApi.hostGPUs.mockResolvedValue(hostGPUs([card({ blocker: 'iommu_off' })]))
		await open()

		expect(wrapper.find('[data-gpu-blocked]').text()).toContain('The box\'s IOMMU is off: turn on VT-d or AMD-Vi in the BIOS.')
		expect(wrapper.find('[data-gpu-blocked] a').attributes('href')).toBe('https://github.com/ReCasaOS/CasaOS-Install/blob/main/docs/gpu.md#a-card-for-a-virtual-machine')
		expect(wrapper.find('[data-gpu-reserve]').exists()).toBe(false)
		expect(wrapper.find('[data-gpu-switch]').exists()).toBe(false)
	})

	it('gives a kept card back to the box', async () => {
		vmApi.hostGPUs.mockResolvedValue(hostGPUs([card({ reserved: true })]))
		vmApi.reserveGPU.mockResolvedValue(hostGPUs([card()]))
		await open()
		vmApi.hostGPUs.mockResolvedValue(hostGPUs([card()]))

		await wrapper.find('[data-gpu-give-back]').trigger('click')
		await flushPromises()

		expect(vmApi.reserveGPU).toHaveBeenCalledWith('0000:01:00.0', false)
		expect(wrapper.find('[data-gpu-reserve]').exists()).toBe(true)
	})

	it('shows a refusal of the service as the USB tab does', async () => {
		vmApi.hostGPUs.mockResolvedValue(hostGPUs([card({ reserved: true })]))
		vmApi.setGPUs.mockRejectedValue({ response: { data: { message: 'The card is not kept for virtual machines.' } } })
		await open()

		await wrapper.find('[data-gpu-switch] input').setValue(true)
		await flushPromises()

		expect(wrapper.text()).toContain('The card is not kept for virtual machines.')
	})

	it('shows the refusal of a reservation too', async () => {
		apps.jellyfin.status = 'exited'
		vmApi.reserveGPU.mockRejectedValue({ response: { data: { message: 'detach failed: the card is busy' } } })
		await open()
		const confirm = confirmed()

		await wrapper.find('[data-gpu-reserve]').trigger('click')
		await flushPromises()
		await confirm.mock.calls[0][0].onConfirm()
		await flushPromises()

		expect(wrapper.text()).toContain('detach failed: the card is busy')
	})

	it('keeps the Reserve button shut until the apps are read', async () => {
		apps.jellyfin.status = 'exited'
		const read = deferred()
		await open(aVm({ state: 'shut-off' }), { listing: () => read.promise })

		expect(wrapper.find('[data-gpu-reserve]').attributes('disabled')).toBeDefined()
		read.resolve({ data: { data: apps } })
		await flushPromises()
		expect(wrapper.find('[data-gpu-reserve]').attributes('disabled')).toBeUndefined()
	})

	it('reads the apps again before it asks, and does not ask when one has started since', async () => {
		apps.jellyfin.status = 'exited'
		await open()
		const confirm = confirmed()
		apps.jellyfin.status = 'running'

		await wrapper.find('[data-gpu-reserve]').trigger('click')
		await flushPromises()

		expect(confirm).not.toHaveBeenCalled()
		expect(wrapper.find('[data-gpu-apps]').text()).toBe('Stop these apps first: Jellyfin')
	})

	it('reads the cards again after a refused reservation, and shows what the box says now', async () => {
		apps.jellyfin.status = 'exited'
		vmApi.reserveGPU.mockRejectedValue({ response: { data: { message: 'detach timed out' } } })
		await open()
		const confirm = confirmed()
		vmApi.hostGPUs.mockResolvedValue(hostGPUs([card({ reserved: true, uncertain: true })]))

		await wrapper.find('[data-gpu-reserve]').trigger('click')
		await flushPromises()
		await confirm.mock.calls[0][0].onConfirm()
		await flushPromises()

		expect(wrapper.text()).toContain('detach timed out')
		expect(wrapper.find('[data-gpu-reserve]').exists()).toBe(false)
		expect(wrapper.find('[data-gpu-blocked]').text()).toBe('The box is still letting go of this card.')
	})

	it('sends one request for two clicks on Give back', async () => {
		vmApi.hostGPUs.mockResolvedValue(hostGPUs([card({ reserved: true })]))
		const call = deferred()
		vmApi.reserveGPU.mockReturnValue(call.promise)
		await open()

		await wrapper.find('[data-gpu-give-back]').trigger('click')
		await wrapper.find('[data-gpu-give-back]').trigger('click')
		call.resolve(hostGPUs([card()]))
		await flushPromises()

		expect(vmApi.reserveGPU).toHaveBeenCalledTimes(1)
	})

	it('keeps the tab when a later read of the cards fails', async () => {
		await open()
		vmApi.hostGPUs.mockRejectedValue(new Error('down'))

		await wrapper.find('[data-gpu-refresh]').trigger('click')
		await flushPromises()

		expect(wrapper.find('[data-gpu-row]').exists()).toBe(true)
	})

	it('reads the cards once when the tab opens', async () => {
		await open()
		expect(vmApi.hostGPUs).toHaveBeenCalledTimes(1)

		await wrapper.find('[data-gpu-refresh]').trigger('click')
		await flushPromises()
		expect(vmApi.hostGPUs).toHaveBeenCalledTimes(2)
	})

	it('says so when the machine has no graphics card', async () => {
		vmApi.hostGPUs.mockResolvedValue(hostGPUs([]))
		await open()
		expect(wrapper.find('[data-gpu-none]').text()).toBe('This machine has no graphics card.')

		wrapper.unmount()
		vmApi.hostGPUs.mockResolvedValue(hostGPUs([card()]))
		await open()
		expect(wrapper.find('[data-gpu-none]').exists()).toBe(false)
	})

	it('names the card on the switch, and gives back with a real button', async () => {
		vmApi.hostGPUs.mockResolvedValue(hostGPUs([card({ reserved: true })]))
		await open()
		expect(wrapper.find('[data-gpu-switch]').attributes('aria-label')).toBe('RTX 4070')
		expect(wrapper.find('[data-gpu-give-back]').element.tagName).toBe('BUTTON')
	})

	describe('which apps hold the card', () => {
		it('asks every app whose state is known, and blocks Reserve for an exited app one service of which holds a card', async () => {
			apps.jellyfin.status = 'exited'
			apps.plex.services = { plex: { state: 'off', uses_card: false }, transcoder: { state: 'off', uses_card: true } }
			apps.ghost = { status: 'unknown', store_info: {}, services: {} }
			await open()

			expect(gpu.get.mock.calls.map(c => c[0]).sort()).toEqual(['jellyfin', 'notes', 'plex'])
			expect(wrapper.find('[data-gpu-reserve]').attributes('disabled')).toBeDefined()
			expect(wrapper.find('[data-gpu-apps]').text()).toBe('Stop these apps first: Plex')
		})

		it('does not block for a running app with our switch on that holds no card', async () => {
			apps.jellyfin.services = { jellyfin: { state: 'active', uses_card: false } }
			await open()
			expect(wrapper.find('[data-gpu-reserve]').attributes('disabled')).toBeUndefined()
			expect(wrapper.find('[data-gpu-apps]').exists()).toBe(false)
		})

		it('goes by the switch of a running app when the answer has no uses_card (an older AppManagement)', async () => {
			apps.plex.status = 'running'
			await open()
			expect(wrapper.find('[data-gpu-apps]').text()).toBe('Stop these apps first: Jellyfin, Plex')
		})
	})

	it('opens one confirmation for two quick clicks on Reserve', async () => {
		apps.jellyfin.status = 'exited'
		const slow = deferred()
		let calls = 0
		await open(aVm({ state: 'shut-off' }), { listing: () => (++calls === 1 ? Promise.resolve({ data: { data: apps } }) : slow.promise) })
		const confirm = confirmed()
		const row = wrapper.vm.gpuRows[0]

		const first = wrapper.vm.reserveGPU(row)
		const second = wrapper.vm.reserveGPU(row)
		slow.resolve({ data: { data: apps } })
		await Promise.all([first, second])

		expect(confirm).toHaveBeenCalledTimes(1)
	})

	it('clears the red banner of a refused reservation on Refresh, and before a new action', async () => {
		apps.jellyfin.status = 'exited'
		vmApi.reserveGPU.mockRejectedValue({ response: { data: { message: 'detach failed: the card is busy' } } })
		await open()
		const confirm = confirmed()
		await wrapper.find('[data-gpu-reserve]').trigger('click')
		await flushPromises()
		await confirm.mock.calls[0][0].onConfirm()
		await flushPromises()
		expect(wrapper.text()).toContain('detach failed: the card is busy')

		await wrapper.find('[data-gpu-refresh]').trigger('click')
		await flushPromises()
		expect(wrapper.text()).not.toContain('detach failed: the card is busy')

		wrapper.vm.error = 'old'
		await wrapper.find('[data-gpu-reserve]').trigger('click')
		await flushPromises()
		expect(wrapper.vm.error).toBe('')
	})

	describe('rows that have no control', () => {
		const controls = '[data-gpu-reserve], [data-gpu-switch], [data-gpu-give-back]'

		it.each([
			['a card the box is letting go of', [card({ reserved: true, uncertain: true })], aVm({ state: 'shut-off' })],
			['a card given to another VM', [card({ reserved: true, vm_id: 'other', vm_title: 'HA' })], aVm({ state: 'shut-off' })],
		])('has none for %s', async (_name, cards, vm) => {
			vmApi.hostGPUs.mockResolvedValue(hostGPUs(cards))
			await open(vm)

			const row = wrapper.find('[data-gpu-row]')
			expect(row.exists()).toBe(true)
			expect(row.findAll(controls)).toHaveLength(0)
		})

		it('has only the switch that takes it off the VM for a card the box no longer has', async () => {
			vmApi.hostGPUs.mockResolvedValue(hostGPUs([]))
			await open(aVm({ state: 'shut-off', gpus: [{ address: '0000:09:00.0', name: 'Old', present: false, reserved: false }] }))

			const row = wrapper.find('[data-gpu-row]')
			expect(row.find('[data-gpu-switch]').exists()).toBe(true)
			expect(row.find('[data-gpu-reserve], [data-gpu-give-back]').exists()).toBe(false)
		})

		it('gives a card that moved the way to drop it and nothing else, beside the card now in its slot', async () => {
			vmApi.hostGPUs.mockResolvedValue(hostGPUs([
				{ address: '0000:08:00.0', reserved: true, moved: true, moved_to: '0000:01:00.0', name: 'Gone', vendor: 'nvidia' },
				card({ name: 'Here', functions: ['0000:01:00.0'] }),
			]))
			await open()

			const [stale, here] = wrapper.findAll('[data-gpu-row]')
			expect(stale.find('[data-gpu-give-back]').exists()).toBe(true)
			expect(stale.find('[data-gpu-reserve], [data-gpu-switch]').exists()).toBe(false)
			expect(stale.find('[data-gpu-blocked]').text()).toBe('This card is now in another slot (0000:01:00.0): give it back, then reserve it there.')
			expect(here.find('[data-gpu-reserve]').exists()).toBe(true)
		})

		it('shows a card that is gone as the service says it, and an unknown sentence as it comes', async () => {
			vmApi.hostGPUs.mockResolvedValue(hostGPUs([
				{ address: '0000:08:00.0', reserved: true, pending: 'not in this box now' },
				{ address: '0000:09:00.0', reserved: true, pending: 'something new' },
			]))
			await open()
			const [gone, other] = wrapper.findAll('[data-gpu-blocked]')
			expect(gone.text()).toBe('not in this box now')
			expect(other.text()).toBe('something new')
			expect(wrapper.findAll('[data-gpu-give-back]')).toHaveLength(2)
			expect(wrapper.findAll('[data-gpu-reserve], [data-gpu-switch]')).toHaveLength(0)
		})

		it('keeps the way back for a card whose detach failed at start', async () => {
			vmApi.hostGPUs.mockResolvedValue(hostGPUs([card({ reserved: true, pending: 'detach failed: busy', functions: ['0000:01:00.0'] })]))
			await open()

			expect(wrapper.find('[data-gpu-give-back]').exists()).toBe(true)
			expect(wrapper.find('[data-gpu-reserve], [data-gpu-switch]').exists()).toBe(false)
		})
	})
})
