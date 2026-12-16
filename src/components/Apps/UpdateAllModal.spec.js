// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import UpdateAllModal from './UpdateAllModal.vue'

const noRun = () => Promise.reject(new Error('no run since the service started'))

async function open(plan) {
	const wrapper = mount(UpdateAllModal, {
		global: {
			mocks: { $t: k => k, $api: { updates: { run: noRun, plan } }, $EventBus: { $emit() {} } },
			stubs: {
				'b-message': { template: '<div class="message"><slot /></div>' },
				'b-button': { template: '<button><slot /></button>' },
				'b-icon': true,
				'b-checkbox': true,
			},
		},
	})
	await flushPromises()
	return wrapper
}

describe('the update every app dialog, with nothing to confirm', () => {
	it('says the plan failed, not that every app is current, and offers Close', async () => {
		const wrapper = await open(() => Promise.reject(Object.assign(new Error('Request failed'), { response: { data: { message: 'dial tcp: i/o timeout' } } })))

		expect(wrapper.find('.message').text()).toContain('Could not load what an update would do.')
		expect(wrapper.find('.message').text()).toContain('dial tcp: i/o timeout')
		expect(wrapper.text()).not.toContain('Every app is current')
		expect(wrapper.text()).not.toContain('Each app is pulled')
		expect(wrapper.findAll('button').map(b => b.text())).toEqual(['Close'])
		wrapper.unmount()
	})

	it('offers Close, not Cancel, when every app is current', async () => {
		const wrapper = await open(() => Promise.resolve({ data: { data: { apps: [] } } }))

		expect(wrapper.text()).toContain('Every app is current')
		expect(wrapper.findAll('button').map(b => b.text())).toEqual(['Close'])
		wrapper.unmount()
	})
})

describe('a blocked app in a run', () => {
	it('shows its label, its message, a shield icon and the warning class', async () => {
		const run = () => Promise.resolve({ data: { data: { finished_at: null, apps: [{ id: 'seerr', state: 'blocked', message: 'more critical vulnerabilities' }] } } })
		const wrapper = mount(UpdateAllModal, {
			global: {
				mocks: { $t: k => k, $api: { updates: { run, plan: noRun } }, $EventBus: { $emit() {} } },
				stubs: { 'b-message': true, 'b-button': true, 'b-icon': true, 'b-checkbox': true },
			},
		})
		await flushPromises()

		expect(wrapper.text()).toContain('blocked')
		expect(wrapper.text()).toContain('more critical vulnerabilities')
		const icon = wrapper.find('b-icon-stub')
		expect(icon.attributes('icon')).toBe('shield-alert-outline')
		expect(icon.classes()).toContain('has-text-warning-on-scheme')
		wrapper.unmount()
	})
})

describe('the icon of each app in the list', () => {
	const plan = () => Promise.resolve({
		data: {
			data: {
				apps: [
					{ id: 'seerr', title: 'seerr', icon: 'https://cdn.example/moved/seerr.png', kind: 'image', services: [{ name: 'seerr', from: 'x/seerr:develop', to: 'x/seerr:develop' }] },
					{ id: 'bare', title: 'bare', icon: '', kind: 'image', services: [{ name: 'bare', from: 'x/bare:latest', to: 'x/bare:latest' }] },
				],
			},
		},
	})

	it('shows the address the app names, and the default icon when it names none', async () => {
		const wrapper = await open(plan)
		const [named, bare] = wrapper.findAll('img')

		expect(named.attributes('src')).toBe('https://cdn.example/moved/seerr.png')
		expect(bare.attributes('src')).not.toBe(named.attributes('src'))
		expect(bare.attributes('src')).toBeTruthy()
		wrapper.unmount()
	})

	it('falls back to the default icon when the address does not load, for that app only', async () => {
		const wrapper = await open(plan)
		const [named, bare] = wrapper.findAll('img')
		const fallback = bare.attributes('src')

		await named.trigger('error')

		expect(wrapper.findAll('img')[0].attributes('src')).toBe(fallback)
		expect(wrapper.findAll('img')[1].attributes('src')).toBe(fallback)
		wrapper.unmount()
	})

	it('does not change anything when the default icon itself fails', async () => {
		const wrapper = await open(plan)
		const [, bare] = wrapper.findAll('img')
		const fallback = bare.attributes('src')

		await bare.trigger('error')
		await bare.trigger('error')

		expect(wrapper.findAll('img')[1].attributes('src')).toBe(fallback)
		wrapper.unmount()
	})
})

describe('an app with no room for the copy before its update', () => {
	const plan = () => Promise.resolve({
		data: {
			data: {
				apps: [
					{ id: 'seerr', title: 'Seerr', icon: '', kind: 'image', services: [], copy_room: true, copy_bytes: 10 },
					{ id: 'immich', title: 'Immich', icon: '', kind: 'image', services: [], copy_room: false, copy_bytes: 5 * 1024 ** 3 },
					{ id: 'npm', title: 'NPM', icon: '', kind: 'image', services: [], copy_room: false, copy_bytes: 9, room: { fits: false, bytes: 9, disk: '/DATA', free: 1024 ** 3, keep: 2 * 1024 ** 3 } },
					{ id: 'pihole', title: 'Pi-hole', icon: '', kind: 'image', services: [], copy_room: false, copy_bytes: 0, room: { fits: false, bytes: 0, error: 'permission denied' } },
				],
			},
		},
	})

	// $t fills the params in, so a sentence that lost them shows its braces
	const $t = (key, params = {}) => key.replace(/\{(\w+)\}/g, (all, name) => params[name] ?? all)

	async function openWith(start, props = {}) {
		const wrapper = mount(UpdateAllModal, {
			props,
			global: {
				mocks: { $t, $api: { updates: { run: noRun, plan, start } }, $EventBus: { $emit() {} } },
				stubs: {
					'b-message': true,
					'b-button': { template: '<button @click="$emit(\'click\')"><slot /></button>' },
					'b-icon': true,
					'b-checkbox': { props: ['modelValue', 'nativeValue'], emits: ['update:modelValue'], template: '<label><input type="checkbox" :value="nativeValue" :checked="modelValue.includes(nativeValue)" @change="$emit(\'update:modelValue\', $event.target.checked ? [...modelValue, nativeValue] : modelValue.filter(v => v !== nativeValue))"><slot /></label>' },
				},
			},
		})
		await flushPromises()
		return wrapper
	}

	const startButton = wrapper => wrapper.findAll('button').at(-1)

	it('names it before the start, with an unticked choice to update it without a copy', async () => {
		const wrapper = await openWith(vi.fn())
		const row = wrapper.find('[data-no-room="immich"]')
		expect(row.exists()).toBe(true)
		expect(row.text()).toContain('update without a copy')
		expect(row.find('input').element.checked).toBe(false)
		expect(wrapper.find('[data-no-room="seerr"]').exists()).toBe(false)
		wrapper.unmount()
	})

	it('says why: an older box the size, a newer one the disk, or that the room could not be measured', async () => {
		const wrapper = await openWith(vi.fn())
		expect(wrapper.find('[data-no-room="immich"]').text()).toContain('No room for the copy before the update (5 GB needed).')
		expect(wrapper.find('[data-no-room="npm"]').text()).toContain('Not enough room on /DATA for the copy before the update: it needs 9 Bytes, 1 GB is free and 2 GB must stay free.')
		expect(wrapper.find('[data-no-room="pihole"]').text()).toContain('The room for the copy before the update could not be measured: permission denied.')
		expect(wrapper.find('[data-no-room="pihole"]').text()).not.toContain('Not enough room')
		wrapper.unmount()
	})

	it('skips it when its box is not ticked', async () => {
		const start = vi.fn(() => Promise.resolve({ data: { data: { apps: [] } } }))
		const wrapper = await openWith(start)
		await startButton(wrapper).trigger('click')
		await flushPromises()
		expect(start).toHaveBeenCalledWith(['seerr'], [])
		wrapper.unmount()
	})

	it('ticks only the apps of a dashboard group when opened for one (CasaOS#327)', async () => {
		const start = vi.fn(() => Promise.resolve({ data: { data: { apps: [] } } }))
		const wrapper = await openWith(start, { only: ['seerr', 'npm', 'gone'] })
		await startButton(wrapper).trigger('click')
		await flushPromises()
		// npm has no room for its copy: unticked as ever unless let go without one
		expect(start).toHaveBeenCalledWith(['seerr'], [])
		expect(wrapper.vm.selected).toEqual(['seerr', 'npm'])
		wrapper.unmount()
	})

	it('sends it in without_copy when ticked', async () => {
		const start = vi.fn(() => Promise.resolve({ data: { data: { apps: [] } } }))
		const wrapper = await openWith(start)
		await wrapper.find('[data-no-room="immich"] input').setValue(true)
		await startButton(wrapper).trigger('click')
		await flushPromises()
		expect(start).toHaveBeenCalledWith(['seerr', 'immich'], ['immich'])
		wrapper.unmount()
	})
})
