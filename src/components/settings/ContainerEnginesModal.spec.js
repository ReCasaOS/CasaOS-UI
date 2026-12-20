// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { listEngines } from '@/service/engines'
import ContainerEnginesModal from './ContainerEnginesModal.vue'

vi.mock('@/service/engines', () => ({ listEngines: vi.fn() }))

const docker = { kind: 'docker', running: true, default: true, version: '29.1.3', api_version: '1.52', lacks: [] }
const podman = { kind: 'podman', running: true, default: false, version: '5.4.2', api_version: '1.41', lacks: ['gpu', 'something_new'] }

async function open() {
	const wrapper = mount(ContainerEnginesModal, {
		global: {
			mocks: { $t: (key, values = {}) => key.replace(/\{(\w+)\}/g, (_, name) => values[name]) },
			stubs: { 'b-message': { template: '<div><slot /></div>' }, 'b-button': true, 'b-loading': true },
		},
	})
	await flushPromises()
	return wrapper
}

describe('the container engines window', () => {
	beforeEach(() => {
		listEngines.mockReset()
	})

	it('says nothing of Podman on a box with Docker alone', async () => {
		listEngines.mockResolvedValue([docker])
		const wrapper = await open()

		expect(wrapper.find('[data-engine="docker"]').text()).toContain('Docker 29.1.3')
		expect(wrapper.find('[data-engine="docker"]').text()).toContain('Runs the apps')
		expect(wrapper.find('[data-engine-limits]').exists()).toBe(false)
		expect(wrapper.text()).not.toContain('Podman')
	})

	it('shows Podman with the limits it knows, and that apps stay on Docker', async () => {
		listEngines.mockResolvedValue([docker, podman])
		const wrapper = await open()
		const card = wrapper.find('[data-engine="podman"]')

		expect(card.text()).toContain('Podman 5.4.2')
		expect(card.text()).not.toContain('Runs the apps')
		expect(card.findAll('li').map(li => li.text())).toEqual(['Give a graphics card to an app: Podman ignores the request.'])
		expect(wrapper.text()).toContain('apps are installed on Docker')
	})

	it('says an engine that is stopped does not answer', async () => {
		listEngines.mockResolvedValue([{ ...docker, running: false, version: '', api_version: '' }])
		expect((await open()).find('[data-engine="docker"]').text()).toContain('Not answering')
	})

	it('says why the engines could not be read', async () => {
		listEngines.mockRejectedValue(new Error('timeout'))
		expect((await open()).find('[data-engines-error]').text()).toContain('timeout')
	})
})
