// @vitest-environment happy-dom

import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { describe, expect, it, vi } from 'vitest'
import StorageItem from '@/components/Storage/StorageItem.vue'
import i18n from '@/plugins/i18n'

vi.mock('@/assets/lang', async () => ({ default: { en_us: (await import('@/assets/lang/en_US.json')).default } }))
vi.mock('lottie-web-vue', () => ({ default: { name: 'lottie-animation', template: '<div/>' } }))

const array = { name: 'md0', path: '/dev/md0', level: 'raid5', state: 'ok', action: 'idle', progress: -1, remaining: -1, missing: 0, members: [{ name: 'sdb', disk: 'sdb', state: 'active' }, { name: 'sdc', disk: 'sdc', state: 'active' }, { name: 'sdd', disk: 'sdd', state: 'active' }] }
const raidItem = { name: 'test', disk: '/dev/md0', path: '/dev/md0', mount_point: '/media/test', fsType: 'ext4', usePercent: 10, size: 98000000000, availSize: 97000000000, raid: array }
const driveItem = { name: 'Backup', disk: '/dev/sdb', path: '/dev/sdb1', mount_point: '/media/Backup', fsType: 'ext4', usePercent: 10, size: 98000000000, availSize: 97000000000 }

function storageItem(item, api = {}) {
	const wrapper = mount(StorageItem, {
		props: { item },
		global: { plugins: [Buefy, i18n], mocks: { require: () => '', $api: { disks: { deleteRaid: vi.fn(() => Promise.resolve({})), ...api }, storage: { delete: api.deleteStorage || vi.fn(() => Promise.resolve({ data: { success: 200 } })) } } } },
	})
	const prompt = vi.spyOn(wrapper.vm.$buefy.dialog, 'prompt').mockImplementation(() => {})
	const toast = vi.spyOn(wrapper.vm.$buefy.toast, 'open').mockImplementation(() => {})
	const remove = () => wrapper.findAll('button').find(b => b.text() === 'Remove').trigger('click')
	return { wrapper, prompt, toast, remove }
}

describe('removing a storage', () => {
	it('asks an array for its name typed again, as the array is erased and not unmounted', async () => {
		const { prompt, remove } = storageItem(raidItem)
		await remove()
		const dialog = prompt.mock.calls[0][0]
		expect(dialog.title).toBe('Delete md0?')
		expect(dialog.message).toContain('Everything on md0 is erased and its disks are left blank')
		expect(dialog.message).toContain('Type md0 to delete it')
		expect(dialog.inputAttrs.pattern).toBe('^md0$')
	})

	it('deletes the array with the name typed, then reads the list again', async () => {
		const deleteRaid = vi.fn(() => Promise.resolve({}))
		const { wrapper, prompt, toast, remove } = storageItem(raidItem, { deleteRaid })
		await remove()
		await prompt.mock.calls[0][0].onConfirm('md0')
		await flushPromises()
		expect(deleteRaid).toHaveBeenCalledWith('md0', 'md0')
		expect(toast.mock.calls[0][0].message).toBe('md0 is deleted. Its disks are blank.')
		expect(wrapper.emitted('getDiskList')).toHaveLength(1)
		expect(wrapper.vm.isRemoving).toBe(false)
	})

	it('says why when the array is refused, and reads nothing again', async () => {
		const refused = Object.assign(new Error('409'), { response: { data: { message: 'this array is part of the merged storage' } } })
		const deleteRaid = vi.fn(() => Promise.reject(refused))
		const { wrapper, prompt, toast, remove } = storageItem(raidItem, { deleteRaid })
		await remove()
		await prompt.mock.calls[0][0].onConfirm('md0')
		await flushPromises()
		expect(toast.mock.calls[0][0]).toMatchObject({ message: 'this array is part of the merged storage', type: 'is-danger' })
		expect(wrapper.emitted('getDiskList')).toBeUndefined()
		expect(wrapper.vm.isRemoving).toBe(false)
	})

	it('lets the button go when the person gives up', async () => {
		const { wrapper, prompt, remove } = storageItem(raidItem)
		await remove()
		prompt.mock.calls[0][0].onCancel()
		expect(wrapper.vm.isRemoving).toBe(false)
	})

	it('unmounts this storage only, with the password', async () => {
		const deleteStorage = vi.fn(() => Promise.resolve({ data: { success: 200 } }))
		const deleteRaid = vi.fn()
		const { prompt, remove } = storageItem(driveItem, { deleteStorage, deleteRaid })
		await remove()
		const dialog = prompt.mock.calls[0][0]
		expect(dialog.title).toBe('Remove')
		await dialog.onConfirm('secret')
		expect(deleteStorage).toHaveBeenCalledWith({ path: '/dev/sdb1', volume: '/media/Backup', password: 'secret' })
		expect(deleteRaid).not.toHaveBeenCalled()
	})
})

describe('a Btrfs made outside ReCasaOS', () => {
	it('is unmounted, not erased', async () => {
		const deleteStorage = vi.fn(() => Promise.resolve({ data: { success: 200 } }))
		const deleteRaid = vi.fn()
		const { prompt, remove } = storageItem({ ...driveItem, raid: { ...array, engine: 'btrfs', managed: false } }, { deleteStorage, deleteRaid })
		await remove()
		await prompt.mock.calls[0][0].onConfirm('secret')
		expect(deleteStorage).toHaveBeenCalledWith({ path: '/dev/sdb1', volume: '/media/Backup', password: 'secret' })
		expect(deleteRaid).not.toHaveBeenCalled()
	})
})

describe('a removal the box does not answer', () => {
	it('is told, and can be tried again', async () => {
		const deleteStorage = vi.fn(() => Promise.reject(new Error('Network Error')))
		const { wrapper, prompt, toast, remove } = storageItem(driveItem, { deleteStorage })
		await remove()
		prompt.mock.calls[0][0].onConfirm('secret')
		await flushPromises()
		expect(toast).toHaveBeenCalledWith(expect.objectContaining({ message: 'Error: Network Error', type: 'is-danger' }))
		expect(wrapper.vm.isRemoving).toBe(false)
	})
})

describe('a storage SnapRAID holds', () => {
	const buttons = wrapper => wrapper.findAll('button').map(b => b.text())

	it('is tagged and offers neither Format, Rename nor Remove, and says what to do first', () => {
		const { wrapper } = storageItem({ ...driveItem, snapraid: 'parity' })
		expect(wrapper.text()).toContain('SnapRAID parity')
		expect(buttons(wrapper)).toEqual([])
		expect(wrapper.text()).toContain('Remove the SnapRAID protection first to format or remove it.')
	})

	it('is tagged SnapRAID when it is a data disk that is not merged', () => {
		const { wrapper } = storageItem({ ...driveItem, snapraid: 'data' })
		expect(wrapper.text()).toContain('SnapRAID')
		expect(wrapper.text()).not.toContain('SnapRAID parity')
		expect(buttons(wrapper)).toEqual([])
	})

	it('shows only Merged on a merged data disk, as before', () => {
		const { wrapper } = storageItem({ ...driveItem, snapraid: 'data', isMergeSource: true })
		expect(wrapper.text()).toContain('Merged')
		expect(wrapper.text()).not.toContain('SnapRAID')
		expect(wrapper.text()).not.toContain('Remove the SnapRAID protection first')
	})

	it('keeps its three buttons when SnapRAID does not hold it', () => {
		expect(buttons(storageItem(driveItem).wrapper)).toEqual(['Format', 'Rename', 'Remove'])
	})
})

describe('the room left in an LVM volume group', () => {
	const GiB = 2 ** 30
	const lvmItem = lvm => ({ ...driveItem, name: 'System', isSystem: true, path: '/dev/mapper/ubuntu--vg-ubuntu--lv', lvm: { path: '/dev/mapper/ubuntu--vg-ubuntu--lv', name: 'ubuntu-lv', group: 'ubuntu-vg', group_free: 372 * GiB, room: 372 * GiB, extendable: true, ...lvm } })
	const useIt = wrapper => wrapper.findAll('button').find(b => b.text() === 'Use this space')

	it('says how much and where, with the button, on the system storage too', () => {
		const { wrapper } = storageItem(lvmItem())
		expect(wrapper.find('._lvm').text()).toContain('372 GB unused in the volume group ubuntu-vg')
		expect(useIt(wrapper)).toBeTruthy()
	})

	it('shows nothing for a storage that is no LVM volume, or with less than 1 GiB to take', () => {
		expect(storageItem(driveItem).wrapper.find('._lvm').exists()).toBe(false)
		expect(storageItem(lvmItem({ room: GiB - 1 })).wrapper.find('._lvm').exists()).toBe(false)
		expect(storageItem(lvmItem({ room: 0, extendable: false, refusal: 'nothing_to_use' })).wrapper.find('._lvm').exists()).toBe(false)
	})

	it('says the room and why, without a button, where the box does not extend', () => {
		const { wrapper } = storageItem(lvmItem({ extendable: false, refusal: 'filesystem' }))
		expect(wrapper.find('._lvm').text()).toContain('Only ext2, ext3 and ext4 storages are extended from here.')
		expect(useIt(wrapper)).toBeUndefined()
	})

	it('says the room is in the volume when the group has nothing left: an extension that stopped halfway', () => {
		const { wrapper } = storageItem(lvmItem({ group_free: 0, room: 100 * GiB }))
		expect(wrapper.find('._lvm').text()).toContain('100 GB of its volume not used by the filesystem yet')
		expect(useIt(wrapper)).toBeTruthy()
	})

	it('lets nothing else start on a storage that is being extended, and does not extend one that is being formatted', async () => {
		const { wrapper } = storageItem({ ...lvmItem(), isSystem: false })
		const button = text => wrapper.findAll('button').find(b => b.text() === text)
		await wrapper.setData({ isExtending: true })
		expect(['Format', 'Rename', 'Remove'].map(text => button(text).attributes('disabled'))).toEqual(['', '', ''])
		await wrapper.setData({ isExtending: false, isFormating: true })
		expect(button('Use this space').attributes('disabled')).toBe('')
	})

	it('leaves one button on a logical volume that sits on an array: the group\'s, not the array\'s', () => {
		const onArray = { ...raidItem, size: 100 * GiB, raid: { ...array, size: 1000 * GiB } }
		const buttons = wrapper => wrapper.findAll('button').map(b => b.text())
		expect(buttons(storageItem(onArray).wrapper)).toContain('Use the new space')
		const withLvm = buttons(storageItem({ ...onArray, lvm: lvmItem().lvm }).wrapper)
		expect(withLvm).toContain('Use this space')
		expect(withLvm).not.toContain('Use the new space')
	})

	it('escapes what it is told before it shows it', async () => {
		const html = '<img src=x onerror=alert(1)>'
		const refused = Object.assign(new Error('x'), { response: { data: { message: html } } })
		const { wrapper, toast } = storageItem({ ...lvmItem(), name: html }, { extendLvm: vi.fn(() => Promise.reject(refused)) })
		const confirm = vi.spyOn(wrapper.vm.$buefy.dialog, 'confirm').mockImplementation(() => {})
		wrapper.vm.confirmExtend()
		await wrapper.vm.extendLvm()
		for (const shown of [confirm.mock.calls[0][0].title, confirm.mock.calls[0][0].message, toast.mock.calls[0][0].message]) {
			expect(shown).toContain('&lt;img')
			expect(shown).not.toContain('<img')
		}
	})

	it('asks first, saying it cannot be undone, then extends the volume and reads the list again', async () => {
		const extendLvm = vi.fn(() => Promise.resolve({}))
		const { wrapper, toast } = storageItem(lvmItem(), { extendLvm })
		const confirm = vi.spyOn(wrapper.vm.$buefy.dialog, 'confirm').mockImplementation(() => {})
		await useIt(wrapper).trigger('click')
		expect(extendLvm).not.toHaveBeenCalled()
		const dialog = confirm.mock.calls[0][0]
		expect(dialog.message).toContain('System gains 372 GB, taken from the volume group ubuntu-vg')
		expect(dialog.message).toContain('This cannot be undone')
		await dialog.onConfirm()
		await flushPromises()
		expect(extendLvm).toHaveBeenCalledWith('/dev/mapper/ubuntu--vg-ubuntu--lv')
		expect(toast.mock.calls[0][0].type).toBe('is-success')
		expect(wrapper.emitted('getDiskList')).toHaveLength(1)
		expect(wrapper.vm.isExtending).toBe(false)
	})

	it('says the refusal in words, or what the box said, and reads the list again all the same', async () => {
		const failing = data => vi.fn(() => Promise.reject(Object.assign(new Error('x'), { response: { data } })))
		for (const [data, message] of [
			[{ data: 'busy', message: 'the volume cannot be extended: busy' }, 'An extension is already running.'],
			[{ data: 'resize2fs: no', message: 'the volume ubuntu-vg/ubuntu-lv is extended, but its filesystem could not be grown' }, 'the volume ubuntu-vg/ubuntu-lv is extended, but its filesystem could not be grown'],
		]) {
			const { wrapper, toast } = storageItem(lvmItem(), { extendLvm: failing(data) })
			await wrapper.vm.extendLvm()
			expect(toast.mock.calls[0][0]).toMatchObject({ message, type: 'is-danger' })
			expect(wrapper.emitted('getDiskList')).toHaveLength(1)
		}
	})
})

describe('the storage of a Btrfs mirror', () => {
	it('is not formatted alone: one disk of the mirror would be lost for ever', () => {
		const mirror = { engine: 'btrfs', managed: true, name: 'btrfs-f7820445', path: '/DATA/Data', level: 'raid1', state: 'ok', action: 'idle', progress: -1, remaining: -1, missing: 0, disks: 2, members: [{ name: 'sdb1', disk: 'sdb', state: 'active', slot: 1 }, { name: 'sdc1', disk: 'sdc', state: 'active', slot: 2 }] }
		const { wrapper } = storageItem({ ...driveItem, raid: mirror })
		const labels = wrapper.findAll('button').map(b => b.text().trim())
		expect(labels).not.toContain('Format')
		expect(labels).toContain('Remove')
	})
})

describe('reserved space of an ext4 storage', () => {
	const sda1 = { ...driveItem, size: 983351103488, usedSize: 8229834752, availSize: 965102444544 }

	it('is said under the free space', () => {
		const { wrapper } = storageItem(sda1)
		expect(wrapper.text()).toMatch(/Reserved for the system: 9\.\d+ GB \(1 %\)/)
	})

	it('is not said for another filesystem, or without the used figure', () => {
		expect(storageItem({ ...sda1, fsType: 'btrfs' }).wrapper.text()).not.toContain('Reserved for the system')
		expect(storageItem({ ...sda1, usedSize: '' }).wrapper.text()).not.toContain('Reserved for the system')
	})
})

describe('changing the reserved space', () => {
	const sda1 = { ...driveItem, uuid: 'u-1', size: 1000e9, usedSize: 400e9, availSize: 550e9, reservedSettable: true }
	const mountItem = (item, setReserved = vi.fn(() => Promise.resolve({}))) => {
		const { wrapper, toast } = storageItem(item)
		wrapper.vm.$api.storage = { setReserved }
		const confirm = vi.spyOn(wrapper.vm.$buefy.dialog, 'confirm').mockImplementation(() => {})
		return { wrapper, toast, confirm, setReserved }
	}

	it('is offered only where the box says it can be', () => {
		expect(mountItem(sda1).wrapper.find('._reserved .dropdown').exists()).toBe(true)
		expect(mountItem({ ...sda1, reservedSettable: false }).wrapper.find('._reserved .dropdown').exists()).toBe(false)
	})

	it('can be set again from a storage that keeps nothing', () => {
		const { wrapper } = mountItem({ ...sda1, availSize: 600e9 - 16 * 2 ** 20 })
		expect(wrapper.find('._reserved').text()).toContain('Reserved for the system: nothing')
		expect(wrapper.vm.isReservedNow(0)).toBe(true)
		expect(wrapper.find('._reserved .dropdown').exists()).toBe(true)
		// figures missing: nothing is claimed, and nothing is offered on them
		expect(mountItem({ ...sda1, usedSize: '' }).wrapper.find('._reserved').exists()).toBe(false)
	})

	it('changes the disk named in the dialog, whatever the list became meanwhile', async () => {
		const { wrapper, confirm, setReserved, toast } = mountItem(sda1)
		wrapper.vm.confirmReserved(0)
		await wrapper.setProps({ item: { ...sda1, uuid: 'u-2', name: 'Films' } })
		await confirm.mock.calls[0][0].onConfirm()
		expect(setReserved).toHaveBeenCalledWith('u-1', 0)
		expect(toast.mock.calls[0][0].message).toBe('Backup now reserves 0 %.')
	})

	it('marks the value in place, and none on a full storage, whose figure is only a minimum', () => {
		expect([0, 1, 2, 5].filter(mountItem(sda1).wrapper.vm.isReservedNow)).toEqual([5])
		// 0.4 % is not 0 %
		expect([0, 1, 2, 5].filter(mountItem({ ...sda1, fsType: 'ext2', size: 1000e9, usedSize: 400e9, availSize: 596e9 }).wrapper.vm.isReservedNow)).toEqual([])
		expect([0, 1, 2, 5].filter(mountItem({ ...sda1, usedSize: 950e9, availSize: 0 }).wrapper.vm.isReservedNow)).toEqual([])
	})

	it('says what is gained or lost, and changes nothing before the confirmation', async () => {
		const { wrapper, confirm, setReserved, toast } = mountItem(sda1)
		const gain = wrapper.vm.renderSize(40e9 - 16 * 2 ** 20)
		wrapper.vm.confirmReserved(1)
		expect(confirm.mock.calls[0][0].title).toBe('Reserve 1 % on Backup?')
		expect(confirm.mock.calls[0][0].message).toContain(`About ${gain} more will be free`)
		expect(confirm.mock.calls[0][0].message).not.toContain('With 0 %')
		expect(setReserved).not.toHaveBeenCalled()

		await confirm.mock.calls[0][0].onConfirm()
		await flushPromises()
		expect(setReserved).toHaveBeenCalledWith('u-1', 1)
		expect(toast.mock.calls[0][0]).toMatchObject({ message: 'Backup now reserves 1 %.', type: 'is-success' })
		expect(wrapper.emitted('getDiskList')).toHaveLength(1)
		expect(wrapper.vm.isReserving).toBe(false)

		const low = mountItem({ ...sda1, availSize: 590e9 })
		low.wrapper.vm.confirmReserved(5)
		expect(low.confirm.mock.calls[0][0].message).toContain(`About ${low.wrapper.vm.renderSize(40e9 + 16 * 2 ** 20)} less will be free`)
		low.wrapper.vm.confirmReserved(0)
		expect(low.confirm.mock.calls[1][0].message).toContain('With 0 %')
	})

	it('says why the box refuses, its words escaped where they are shown as HTML', async () => {
		const answer = data => vi.fn(() => Promise.reject(Object.assign(new Error('x'), { response: { data } })))
		const known = mountItem(sda1, answer({ data: 'snapraid_job', message: 'raw' }))
		await known.wrapper.vm.setReserved(1, 'u-1', 'Backup')
		expect(known.toast.mock.calls[0][0].message).toContain('SnapRAID is working on this disk')
		expect(known.wrapper.vm.isReserving).toBe(false)

		const other = mountItem({ ...sda1, name: 'R&D' }, answer({ message: 'tune2fs: <i>refused</i>' }))
		await other.wrapper.vm.setReserved(1, 'u-1', 'R&D')
		expect(other.toast.mock.calls[0][0].message).toBe('tune2fs: &lt;i&gt;refused&lt;/i&gt;')
		other.wrapper.vm.confirmReserved(1)
		expect(other.confirm.mock.calls[0][0].title).toBe('Reserve 1 % on R&D?')
	})
})
