// @vitest-environment happy-dom

import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { describe, expect, it, vi } from 'vitest'
import i18n from '@/plugins/i18n'
import OverrideEditor, { OVERRIDE_EXAMPLE } from './OverrideEditor.vue'

// require.context has no Vite equivalent; an empty table makes $t return its key.
vi.mock('@/assets/lang', () => ({ default: { en_us: {} } }))

const VIEW = { path: 'compose.override.yaml', content: null, tracked: false, upstream: false, ignored: false, sensitive: {}, restarted: false }
const PRIVILEGED = 'services:\n  web:\n    privileged: true\n'

async function setup(view = {}, { checked = {}, confirm = true } = {}) {
	const override = vi.fn().mockResolvedValue({ data: { data: { ...VIEW, ...view } } })
	const setOverride = vi.fn((app, content, dryRun) => Promise.resolve({
		data: { data: { ...VIEW, content, sensitive: checked, restarted: !dryRun } },
	}))
	const dialog = { confirm: vi.fn(options => (confirm ? options.onConfirm() : options.onCancel())) }
	const toast = { open: vi.fn() }
	const wrapper = mount(OverrideEditor, {
		props: { app: 'musikat' },
		global: {
			plugins: [Buefy, i18n],
			mocks: { $api: { gitApps: { override, setOverride } }, $buefy: { dialog, toast } },
		},
	})
	await flushPromises()
	const editor = () => wrapper.findComponent({ name: 'CodeMirrorEditor' }).vm.codemirror
	return { wrapper, override, setOverride, dialog, toast, editor }
}

describe('overrideEditor', () => {
	it('starts from a commented example when there is no override, and applies nothing untouched', async () => {
		const { wrapper, override, setOverride, editor } = await setup()
		expect(override).toHaveBeenCalledWith('musikat')
		expect(editor().getValue()).toBe(OVERRIDE_EXAMPLE)
		expect(OVERRIDE_EXAMPLE.trim().split('\n').every(line => line.startsWith('#'))).toBe(true)

		await wrapper.vm.apply()
		expect(setOverride).not.toHaveBeenCalled()
		wrapper.unmount()
	})

	it('checks first, asks before what reaches beyond the container, then writes', async () => {
		const { wrapper, setOverride, dialog, toast, editor } = await setup({}, { checked: { web: ['privileged'] } })
		editor().setValue(PRIVILEGED)
		await wrapper.vm.$nextTick()

		await wrapper.vm.apply()
		expect(setOverride.mock.calls).toEqual([['musikat', PRIVILEGED, true], ['musikat', PRIVILEGED, false]])
		expect(dialog.confirm.mock.calls[0][0].message).toContain('web: Privileged mode')
		expect(toast.open.mock.calls[0][0].message).toBe('Saved: the app started again with it.')
		expect(wrapper.emitted('applied')).toEqual([[{ dirty: false }]])
		wrapper.unmount()
	})

	it('writes nothing when the owner declines the warning', async () => {
		const { wrapper, setOverride, editor } = await setup({}, { checked: { web: ['privileged'] }, confirm: false })
		editor().setValue(PRIVILEGED)
		await wrapper.vm.$nextTick()

		await wrapper.vm.apply()
		expect(setOverride.mock.calls).toEqual([['musikat', PRIVILEGED, true]])
		wrapper.unmount()
	})

	it('says when the repository tracks it, adds it upstream, or COMPOSE_FILE leaves it out', async () => {
		const { wrapper } = await setup({ content: 'services: {}\n', tracked: true, upstream: true, ignored: true, sensitive: { db: ['devices'] } })
		expect(wrapper.find('[data-override-tracked]').exists()).toBe(true)
		expect(wrapper.find('[data-override-upstream]').exists()).toBe(true)
		expect(wrapper.find('[data-override-ignored]').exists()).toBe(true)
		expect(wrapper.find('[data-override-sensitive]').text()).toContain('db: Host devices')
		expect(wrapper.find('[data-override-readonly]').text()).toBe('services: {}')
		expect(wrapper.emitted('state').at(-1)[0].canApply).toBe(false)
		wrapper.unmount()
	})

	it('writes what was checked, and keeps what is typed meanwhile', async () => {
		const { wrapper, setOverride, editor } = await setup()
		let release
		setOverride.mockImplementationOnce((app, content) => new Promise((resolve) => {
			release = () => resolve({ data: { data: { ...VIEW, content, sensitive: {} } } })
		}))
		editor().setValue(PRIVILEGED)
		await wrapper.vm.$nextTick()

		const applying = wrapper.vm.apply()
		editor().setValue('services: {}\n')
		release()
		await applying
		expect(setOverride.mock.calls.map(call => call[1])).toEqual([PRIVILEGED, PRIVILEGED])
		expect(editor().getValue()).toBe('services: {}\n')
		await wrapper.vm.$nextTick()
		expect(wrapper.emitted('state').at(-1)[0].isDirty).toBe(true)
		// the panel stays open on them
		expect(wrapper.emitted('applied')).toEqual([[{ dirty: true }]])
		wrapper.unmount()
	})

	it('writes nothing once the tab is left during the check', async () => {
		const { wrapper, setOverride, editor } = await setup()
		let release
		setOverride.mockImplementationOnce((app, content) => new Promise((resolve) => {
			release = () => resolve({ data: { data: { ...VIEW, content, sensitive: {} } } })
		}))
		editor().setValue(PRIVILEGED)
		await wrapper.vm.$nextTick()

		const applying = wrapper.vm.apply()
		wrapper.unmount()
		release()
		await applying
		expect(setOverride).toHaveBeenCalledTimes(1)
	})

	it('shows what the server refused', async () => {
		const { wrapper, setOverride, editor } = await setup()
		setOverride.mockRejectedValueOnce({ response: { data: { message: 'the compose files do not load with the override' } } })
		editor().setValue('services: 1\n')
		await wrapper.vm.$nextTick()

		await wrapper.vm.apply()
		await wrapper.vm.$nextTick()
		expect(wrapper.text()).toContain('the compose files do not load with the override')
		wrapper.unmount()
	})
})
