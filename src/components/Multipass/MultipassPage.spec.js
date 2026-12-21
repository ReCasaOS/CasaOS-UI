// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import multipassApi from './api'
import MultipassPage from './MultipassPage.vue'

vi.mock('@/assets/lang', async () => ({ default: { en_us: (await import('@/assets/lang/en_US.json')).default } }))
vi.mock('./api', () => ({
	default: {
		status: vi.fn(),
		install: vi.fn(),
		images: vi.fn(),
		instances: vi.fn(),
		launch: vi.fn(),
		action: vi.fn(),
		remove: vi.fn(),
	},
}))

const ok = data => Promise.resolve({ data: { data } })

function mountPage() {
	return mount(MultipassPage, {
		global: {
			mocks: { $t: (key, vars) => vars ? key.replace(/\{(\w+)\}/g, (_, name) => vars[name]) : key },
			stubs: { 'b-icon': true, 'b-loading': true, 'b-button': { template: '<button @click="$emit(\'click\')"><slot /></button>' }, 'b-field': { template: '<div><slot /></div>' }, 'b-input': true, 'b-select': { template: '<select><slot /></select>' } },
		},
	})
}

describe('the Multipass page', () => {
	beforeEach(() => {
		vi.clearAllMocks()
		vi.useFakeTimers()
	})

	it('offers to install when Multipass is missing', async () => {
		multipassApi.status.mockReturnValue(ok({ supported: true, installed: false, ready: false, reason: 'not_installed', install: { state: 'idle' } }))
		const page = mountPage()
		await flushPromises()
		expect(page.text()).toContain('Multipass is not installed.')
		expect(page.text()).toContain('Install Multipass')
		page.unmount()
	})

	it('lists instances when Multipass is ready', async () => {
		multipassApi.status.mockReturnValue(ok({ supported: true, installed: true, ready: true, version: '1.15.0', install: { state: 'idle' }, launch: { state: 'idle' } }))
		multipassApi.images.mockReturnValue(ok({ images: [{ name: 'lts', description: 'Ubuntu 26.04 LTS' }] }))
		multipassApi.instances.mockReturnValue(ok({ instances: [{ name: 'lab', state: 'Running', ipv4: ['10.0.0.8'], release: 'Ubuntu 26.04 LTS' }] }))
		const page = mountPage()
		await flushPromises()
		expect(page.text()).toContain('lab')
		expect(page.text()).toContain('10.0.0.8')
		page.unmount()
	})

	it('shows the empty list when there is no instance yet', async () => {
		multipassApi.status.mockReturnValue(ok({ supported: true, installed: true, ready: true, install: { state: 'idle' }, launch: { state: 'idle' } }))
		multipassApi.images.mockReturnValue(ok({ images: [] }))
		multipassApi.instances.mockReturnValue(ok({ instances: [] }))
		const page = mountPage()
		await flushPromises()
		expect(page.text()).toContain('No Multipass instances yet')
		page.unmount()
	})
})
