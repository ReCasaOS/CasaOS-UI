// @vitest-environment happy-dom

import { flushPromises, shallowMount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import MergeSettingsPanel, { customBytes, formatBytes } from './MergeSettingsPanel.vue'

const MiB = 1024 ** 2
const GiB = 1024 ** 3

function panel({ admin = true, available = true } = {}) {
	const current = { persisted_bytes: 50 * GiB, effective_bytes: available ? 20 * GiB : null, default_bytes: MiB, runtime_available: available }
	const getMergeSettings = vi.fn(async () => ({ data: current }))
	const setMergeSettings = vi.fn(async (id, value) => ({ data: { ...current, persisted_bytes: value, effective_bytes: value } }))
	const wrapper = shallowMount(MergeSettingsPanel, {
		props: { pool: { id: 21, mount_point: '/media/Pool' } },
		global: {
			mocks: {
				$t: key => key,
				$store: { getters: { isAdmin: admin }, state: { roleConfirmed: true } },
				$api: { local_storage: { getMergeSettings, setMergeSettings } },
			},
			stubs: ['b-button', 'b-icon', 'b-field', 'b-select', 'b-input', 'b-message'],
		},
	})
	return { wrapper, getMergeSettings, setMergeSettings }
}

describe('mergerFS free space', () => {
	it('converts whole binary units without rounding or injection', () => {
		expect(customBytes('50', 'GiB')).toBe(50 * GiB)
		expect(customBytes('1', 'MiB')).toBe(MiB)
		expect(customBytes('0', 'B')).toBe(0)
		for (const text of ['-1', '1.1', '1e3', '1,moveonenospc=false', ' ', 'Infinity', '9007199254740992']) {
			expect(customBytes(text, 'B')).toBeNull()
		}
		expect(customBytes('40', 'GB')).toBeNull()
		expect(formatBytes(50 * GiB)).toBe('50 GiB')
		expect(formatBytes(1025)).toBe('1025 B')
	})

	it('shows both values, applies a preset and can reset', async () => {
		const { wrapper, getMergeSettings, setMergeSettings } = panel()
		await flushPromises()
		expect(getMergeSettings).toHaveBeenCalledWith(21)
		expect(wrapper.text()).toContain('20 GiB')
		expect(wrapper.text()).toContain('50 GiB')
		wrapper.vm.preset = 10 * GiB
		await wrapper.vm.save(wrapper.vm.bytes)
		expect(setMergeSettings).toHaveBeenCalledWith(21, 10 * GiB)
		expect(wrapper.vm.settings.persisted_bytes).toBe(10 * GiB)
		wrapper.vm.reset()
		await wrapper.vm.save(wrapper.vm.bytes)
		expect(setMergeSettings).toHaveBeenLastCalledWith(21, MiB)
	})

	it('blocks writes when runtime is unavailable or the account is not an administrator', async () => {
		const unavailable = panel({ available: false })
		await flushPromises()
		expect(unavailable.wrapper.vm.disabled).toBe(true)
		await unavailable.wrapper.vm.save(MiB)
		expect(unavailable.setMergeSettings).not.toHaveBeenCalled()
		const ordinary = panel({ admin: false })
		await flushPromises()
		expect(ordinary.getMergeSettings).not.toHaveBeenCalled()
		await ordinary.wrapper.vm.save(MiB)
		expect(ordinary.setMergeSettings).not.toHaveBeenCalled()
	})

	it('re-reads after a failed change to show the actual state', async () => {
		const { wrapper, getMergeSettings, setMergeSettings } = panel()
		await flushPromises()
		setMergeSettings.mockRejectedValueOnce(new Error('failure'))
		await wrapper.vm.save(MiB)
		expect(getMergeSettings).toHaveBeenCalledTimes(2)
		expect(wrapper.vm.settings.persisted_bytes).toBe(50 * GiB)
		expect(wrapper.vm.error).toContain('Could not apply')
	})
})
