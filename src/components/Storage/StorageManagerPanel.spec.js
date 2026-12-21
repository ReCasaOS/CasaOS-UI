// @vitest-environment happy-dom

import { config, shallowMount } from '@vue/test-utils'
import Buefy from 'buefy'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import StorageManagerPanel from '@/components/Storage/StorageManagerPanel.vue'

// lottie-web paints into a canvas as soon as it is imported and happy-dom has no
// 2d context, so the import itself throws. shallowMount stubs the tag anyway.
vi.mock('lottie-web-vue', () => ({ default: { name: 'lottie-animation', template: '<div/>' } }))

/**
 * `createStorge()` gates on `checkStep(this.$refs.ob1)`, so whatever that guard
 * returns decides whether an invalid form gets submitted. vee-validate 3
 * resolves `validate()` to a Boolean; vee-validate 4 resolves it to
 * `{ valid, ... }`, which is truthy even when `valid` is false. The guard must
 * reduce BOTH shapes to the right Boolean — the failure it prevents is silent.
 */

// Every $api call returns a promise that never settles; the network is not what
// this test is about.
const apiHandler = {
	get: () => new Proxy(() => {}, apiHandler),
	apply: () => new Promise(() => {}),
}
const $api = new Proxy(() => {}, apiHandler)

const mocks = {
	$t: key => key,
	$api,
	$openAPI: $api,
	$EventBus: { $on: () => {}, $off: () => {}, $emit: () => {} },
	$store: { state: { networkStorage: [] }, commit: () => {}, dispatch: () => Promise.resolve() },
}

beforeAll(() => {
	config.global.plugins = [Buefy]
})

describe('storageManagerPanel checkStep', () => {
	const cases = [
		['vee-validate 3, valid', true, true],
		['vee-validate 3, invalid', false, false],
		['vee-validate 4, valid', { valid: true, errors: {} }, true],
		['vee-validate 4, invalid', { valid: false, errors: { StorageName: 'required' } }, false],
	]

	it.each(cases)('reduces %s to a Boolean', async (_label, resolved, expected) => {
		const wrapper = shallowMount(StorageManagerPanel, { global: { mocks } })
		const answer = await wrapper.vm.checkStep({ validate: () => Promise.resolve(resolved) })
		expect(answer).toBe(expected)
		wrapper.unmount()
	})
})

describe('storageManagerPanel, the files of a drive that becomes a storage', () => {
	async function panel(drive) {
		const create = vi.fn(() => new Promise(() => {}))
		const $t = (key, values = {}) => key.replace(/\{(\w+)\}/g, (_, name) => values[name])
		const wrapper = shallowMount(StorageManagerPanel, { global: { mocks: { ...mocks, $t, $messageBus: () => {}, $api: { ...$api, storage: { create }, disks: $api, local_storage: $api } } } })
		const confirm = vi.fn()
		wrapper.vm.$buefy.dialog.confirm = confirm
		await wrapper.setData({ isLoading: false, unDiskData: [{ name: 'sdb', model: 'WD <Red>', size: 1000, path: '/dev/sdb', ...drive }] })
		wrapper.vm.activeDisk = 0
		wrapper.vm.onDiskChoose(0)
		wrapper.vm.checkStep = () => Promise.resolve(true)
		const submit = async () => {
			wrapper.vm.createStorge(wrapper.vm.erases)
			await Promise.resolve()
			await Promise.resolve()
		}
		return { wrapper, create, confirm, submit }
	}

	it('keeps the files unless told otherwise', async () => {
		const { wrapper, create, confirm, submit } = await panel({ need_format: false })
		expect(wrapper.vm.erases).toBe(false)
		await submit()
		expect(confirm).not.toHaveBeenCalled()
		expect(create).toHaveBeenCalledWith(expect.objectContaining({ path: '/dev/sdb', format: false }))
		wrapper.unmount()
	})

	it.each([['chosen by the person', { need_format: false }], ['the only way', { need_format: true }]])('asks before it erases: %s', async (_label, drive) => {
		const { wrapper, create, confirm, submit } = await panel(drive)
		wrapper.vm.createStorageName = 'Films'
		wrapper.vm.keepFiles = Boolean(drive.need_format) // the choice is not even shown for a blank drive
		expect(wrapper.vm.erases).toBe(true)
		await submit()
		expect(create).not.toHaveBeenCalled()
		expect(confirm.mock.calls[0][0].message).toContain('sdb (WD &lt;Red&gt;')
		wrapper.vm.createStorageName = 'Storage9'
		wrapper.vm.createStoragePath = '/dev/sdc' // the list changed while the question was open
		confirm.mock.calls[0][0].onConfirm()
		expect(create).toHaveBeenCalledWith(expect.objectContaining({ path: '/dev/sdb', name: 'Films', format: true }))
		wrapper.unmount()
	})

	it('goes back to keeping the files when another drive is chosen', async () => {
		const { wrapper } = await panel({ need_format: false })
		wrapper.vm.keepFiles = false
		wrapper.vm.onDiskChoose(0)
		expect(wrapper.vm.erases).toBe(false)
		wrapper.unmount()
	})
})
