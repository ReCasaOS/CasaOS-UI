// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { addPodman, listEngines, podmanStatus } from '@/service/engines'
import ContainerEnginesModal from './ContainerEnginesModal.vue'

vi.mock('@/service/engines', () => ({ addPodman: vi.fn(), listEngines: vi.fn(), podmanStatus: vi.fn() }))

const docker = { kind: 'docker', running: true, default: true, version: '29.1.3', api_version: '1.52', lacks: [] }
const podman = { kind: 'podman', running: true, default: false, version: '5.4.2', api_version: '1.41', lacks: ['gpu', 'something_new'] }

async function open() {
	const wrapper = mount(ContainerEnginesModal, {
		global: {
			mocks: { $t: (key, values = {}) => key.replace(/\{(\w+)\}/g, (_, name) => values[name]) },
			stubs: { 'b-message': { template: '<div><slot /></div>' }, 'b-button': { template: '<button><slot /></button>' }, 'b-icon': true, 'b-loading': true },
		},
	})
	await flushPromises()
	return wrapper
}

describe('the container engines window', () => {
	beforeEach(() => {
		listEngines.mockReset()
		addPodman.mockReset()
		podmanStatus.mockReset()
		podmanStatus.mockRejectedValue(new Error('404'))
	})

	it('says nothing of Podman on a box with Docker alone', async () => {
		listEngines.mockResolvedValue([docker])
		const wrapper = await open()

		expect(wrapper.find('[data-engine="docker"]').text()).toContain('Docker 29.1.3')
		expect(wrapper.find('[data-engine="docker"]').text()).toContain('Runs the apps')
		expect(wrapper.find('[data-engine-limits]').exists()).toBe(false)
		expect(wrapper.text()).not.toContain('Podman')
	})

	it('shows Podman with the limits it knows, and where apps go', async () => {
		listEngines.mockResolvedValue([docker, podman])
		const wrapper = await open()
		const card = wrapper.find('[data-engine="podman"]')

		expect(card.text()).toContain('Podman 5.4.2')
		expect(card.text()).not.toContain('Runs the apps')
		expect(card.findAll('li').map(li => li.text())).toEqual(['Give a graphics card to an app: Podman ignores the request.'])
		expect(wrapper.text()).toContain('Apps are installed on Docker, unless you choose Podman')
	})

	it('says an engine that is stopped does not answer', async () => {
		listEngines.mockResolvedValue([{ ...docker, running: false, version: '', api_version: '' }])
		expect((await open()).find('[data-engine="docker"]').text()).toContain('Not answering')
	})

	it('says why the engines could not be read', async () => {
		listEngines.mockRejectedValue(new Error('timeout'))
		expect((await open()).find('[data-engines-error]').text()).toContain('timeout')
	})

	describe('the button that adds Podman', () => {
		const idle = { supported: true, added: false, state: 'idle', error_code: '', log: '' }
		const running = { ...idle, state: 'running', log: 'Installing Podman...' }

		beforeEach(() => {
			vi.useFakeTimers()
			listEngines.mockResolvedValue([docker])
		})
		afterEach(() => {
			vi.useRealTimers()
		})

		it.each([
			['a core without the job', null],
			['a system it is not for', { ...idle, supported: false }],
			['a box that has it', { ...idle, added: true, state: 'succeeded' }],
		])('is not there for %s', async (_, status) => {
			if (status) {
				podmanStatus.mockResolvedValue(status)
			}
			expect((await open()).find('[data-podman]').exists()).toBe(false)
		})

		it('follows the job, through a lost answer, and shows Podman at its end', async () => {
			podmanStatus.mockResolvedValueOnce(idle)
			addPodman.mockResolvedValue(running)
			const wrapper = await open()
			expect(wrapper.find('[data-podman]').text()).toContain('your apps keep running')

			await wrapper.find('[data-podman-add]').trigger('click')
			await flushPromises()
			expect(wrapper.find('[data-podman-add]').exists()).toBe(false)
			expect(wrapper.find('.podman-log').text()).toContain('Installing')

			podmanStatus.mockRejectedValueOnce(new Error('the gateway is busy'))
			await vi.advanceTimersByTimeAsync(2000)
			expect(wrapper.find('[data-podman-running]').exists()).toBe(true)

			listEngines.mockResolvedValue([docker, podman])
			podmanStatus.mockResolvedValue({ ...idle, added: true, state: 'succeeded' })
			await vi.advanceTimersByTimeAsync(2000)
			expect(wrapper.find('[data-engine="podman"]').exists()).toBe(true)
			expect(wrapper.find('[data-podman]').exists()).toBe(false)
		})

		it('says why it was refused, and that it failed, with the log', async () => {
			podmanStatus.mockResolvedValue(idle)
			addPodman.mockRejectedValue({ response: { status: 409, data: { data: { error_code: 'maintenance' } } } })
			const wrapper = await open()
			await wrapper.find('[data-podman-add]').trigger('click')
			await flushPromises()
			expect(wrapper.find('[data-podman-failure]').text()).toContain('Another update is running')

			podmanStatus.mockResolvedValue({ ...idle, state: 'failed', error_code: 'install', log: 'E: no network' })
			const again = await open()
			expect(again.find('[data-podman-failure]').text()).toBe('Podman was not added.')
			expect(again.find('.podman-log').text()).toContain('no network')
			expect(again.find('[data-podman-add]').exists()).toBe(true)
		})
	})
})
