// @vitest-environment happy-dom

import { mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { describe, expect, it, vi } from 'vitest'
import { raidOfStorage } from '@/components/Storage/raid'
import RaidStatus from '@/components/Storage/RaidStatus.vue'
import StorageManagerPanel from '@/components/Storage/StorageManagerPanel.vue'
import i18n from '@/plugins/i18n'

vi.mock('@/assets/lang', async () => ({ default: { en_us: (await import('@/assets/lang/en_US.json')).default } }))
vi.mock('lottie-web-vue', () => ({ default: { name: 'lottie-animation', template: '<div/>' } }))

describe('the state of an array', () => {
	it('names its level, its disks and what is wrong with them', () => {
		const array = {
			name: 'md1',
			level: 'raid5',
			state: 'rebuilding',
			action: 'recover',
			progress: 42.7,
			remaining: 4800,
			missing: 1,
			members: [{ name: 'sdb1', disk: 'sdb', state: 'active' }, { name: 'sdc1', disk: 'sdc', state: 'faulty' }, { name: 'sdd', disk: 'sdd', state: 'rebuilding' }],
		}
		const wrapper = mount(RaidStatus, { props: { array }, global: { plugins: [Buefy, i18n] } })
		const text = wrapper.text().replace(/\s+/g, ' ')
		expect(text).toContain('Rebuilding 42 %')
		expect(text).toContain('RAID 5 · md1')
		expect(text).toContain('1 h 20 min left')
		expect(text).toContain('sdb')
		expect(text).toContain('sdc (Faulty)')
		expect(text).toContain('sdd (Rebuilding)')
		expect(text).toContain('Missing: 1')
		expect(text).not.toContain('No protection')
	})

	it('says a RAID 0 has no protection, though it runs', () => {
		const array = { name: 'md0', level: 'raid0', state: 'ok', action: 'idle', progress: -1, remaining: -1, missing: 0, members: [{ name: 'sdb', disk: 'sdb', state: 'active' }, { name: 'sdc', disk: 'sdc', state: 'active' }] }
		const wrapper = mount(RaidStatus, { props: { array }, global: { plugins: [Buefy, i18n] } })
		const text = wrapper.text().replace(/\s+/g, ' ')
		expect(text).toContain('Healthy')
		expect(text).toContain('No protection')
		expect(text).toContain('RAID 0 · md0')
	})
})

describe('the storage manager', () => {
	it('lists on their own the arrays no storage is mounted on', () => {
		const mounted = { path: '/dev/md0' }
		const stopped = { path: '/dev/md1' }
		const unmounted = StorageManagerPanel.computed.unmountedArrays.call({ raidArrays: [mounted, stopped], storageData: [{ raid: mounted }, { raid: undefined }] })
		expect(unmounted).toEqual([stopped])
	})
})

describe('a Btrfs mirror', () => {
	const mirror = (over = {}) => ({
		engine: 'btrfs',
		managed: true,
		name: 'btrfs-f7820445',
		path: '/DATA/Data',
		level: 'raid1',
		state: 'ok',
		action: 'idle',
		progress: -1,
		remaining: -1,
		missing: 0,
		disks: 2,
		scrub_hour: 3,
		last_scrub: '2026-11-03T03:00:00Z',
		members: [{ name: 'sdb1', disk: 'sdb', state: 'active', slot: 1, errors: 0 }, { name: 'sdc1', disk: 'sdc', state: 'active', slot: 2, errors: 0 }],
		...over,
	})
	const show = (array, api = {}) => mount(RaidStatus, { props: { array }, global: { plugins: [Buefy, i18n], mocks: { $api: { disks: api } } } })
	const buttons = wrapper => wrapper.findAll('button').map(b => b.text().trim()).filter(Boolean)

	it('is named a Btrfs mirror, with its check of the month, and can grow or be checked', () => {
		const wrapper = show(mirror())
		const text = wrapper.text().replace(/\s+/g, ' ')
		expect(text).toContain('Btrfs mirror · btrfs-f7820445')
		expect(text).toContain('Monthly check at')
		expect(buttons(wrapper)).toEqual(['Add a disk', 'Check now'])
	})

	it('offers to replace the disk that is missing, and to take out the missing one only when two stay', () => {
		const members = [{ name: 'sdb1', disk: 'sdb', state: 'active', slot: 1, errors: 0 }, { name: 'missing', disk: 'sdc', state: 'missing', slot: 2, errors: 0 }]
		const wrapper = show(mirror({ state: 'degraded', missing: 1, members }))
		expect(buttons(wrapper)).toContain('Replace the disk')
		expect(wrapper.text()).toContain('sdc (Missing)')
		expect(wrapper.text()).not.toContain('Take out')
	})

	it('lets a disk of a mirror of three be taken out', () => {
		const members = [1, 2, 3].map(slot => ({ name: `sd${'bcd'[slot - 1]}1`, disk: `sd${'bcd'[slot - 1]}`, state: 'active', slot, errors: 0 }))
		expect(show(mirror({ disks: 3, members })).text()).toContain('Take out')
	})

	it('says the errors of a disk', () => {
		const members = [{ name: 'sdb1', disk: 'sdb', state: 'active', slot: 1, errors: 0 }, { name: 'sdc1', disk: 'sdc', state: 'faulty', slot: 2, errors: 12 }]
		expect(show(mirror({ members })).text()).toContain('12 errors')
	})

	it('offers a resync when every disk is there but the mirror is degraded', async () => {
		const raidResync = vi.fn().mockResolvedValue({})
		const wrapper = show(mirror({ state: 'degraded', reason: 'a disk came back: the mirror needs a resync' }), { raidResync })
		const resync = wrapper.findAll('button').find(b => b.text().includes('Resync'))
		expect(resync).toBeTruthy()
		await resync.trigger('click')
		expect(raidResync).toHaveBeenCalledWith('btrfs-f7820445')
	})

	it('stops a check that runs', async () => {
		const raidStopCheck = vi.fn().mockResolvedValue({})
		const wrapper = show(mirror({ state: 'checking', action: 'scrub', progress: 40 }), { raidStopCheck })
		const stop = wrapper.findAll('button').find(b => b.text().includes('Stop the check'))
		await stop.trigger('click')
		expect(raidStopCheck).toHaveBeenCalledWith('btrfs-f7820445')
	})

	it('only checks a Btrfs made outside ReCasaOS', () => {
		const wrapper = show(mirror({ managed: false, scrub_hour: undefined, last_scrub: undefined, state: 'degraded', missing: 1 }))
		expect(buttons(wrapper)).toEqual(['Check now'])
		expect(wrapper.text()).toContain('Made outside ReCasaOS: manage it by hand.')
	})

	it('never offers a RAID 5 or the room of a reshape', () => {
		const wrapper = mount(RaidStatus, { props: { array: mirror({ size: 9e12 }), fsSize: 1e12 }, global: { plugins: [Buefy, i18n] } })
		expect(buttons(wrapper)).not.toContain('Change to RAID 5')
		expect(buttons(wrapper)).not.toContain('Use the new space')
	})
})

describe('an mdadm array', () => {
	it('keeps its buttons, and can be checked', () => {
		const array = { engine: 'md', managed: true, name: 'md0', level: 'raid1', state: 'ok', action: 'idle', progress: -1, remaining: -1, missing: 0, disks: 2, members: [{ name: 'sdb1', disk: 'sdb', state: 'active', slot: 0 }, { name: 'sdc1', disk: 'sdc', state: 'active', slot: 1 }] }
		const wrapper = mount(RaidStatus, { props: { array }, global: { plugins: [Buefy, i18n] } })
		const labels = wrapper.findAll('button').map(b => b.text().trim()).filter(Boolean)
		expect(labels).toEqual(['Change to RAID 5', 'Check now'])
		expect(wrapper.text()).toContain('RAID 1 · md0')
	})
})

describe('the storage of a Btrfs mirror', () => {
	it('is found by its mount point', () => {
		expect(raidOfStorage({ '/dev/md0': 'md' }, { '/DATA/Data': 'mirror' }, { disk: '/dev/sdb', mount_point: '/DATA/Data' })).toBe('mirror')
		expect(raidOfStorage({ '/dev/md0': 'md' }, {}, { disk: '/dev/md0', mount_point: '/DATA/Pool' })).toBe('md')
	})
})

describe('taking a disk out of a Btrfs mirror', () => {
	it('says its data moves first, and when it may be unplugged', async () => {
		const members = [1, 2, 3].map(slot => ({ name: `sd${'bcd'[slot - 1]}1`, disk: `sd${'bcd'[slot - 1]}`, state: 'active', slot, errors: 0 }))
		const array = { engine: 'btrfs', managed: true, name: 'btrfs-f7820445', path: '/DATA/Data', level: 'raid1', state: 'ok', action: 'idle', progress: -1, remaining: -1, missing: 0, disks: 3, members }
		const wrapper = mount(RaidStatus, { props: { array }, global: { plugins: [Buefy, i18n] } })
		const confirm = vi.spyOn(wrapper.vm.$buefy.dialog, 'confirm').mockImplementation(() => {})
		await wrapper.findAll('a').find(a => a.text() === 'Take out').trigger('click')
		const dialog = confirm.mock.calls[0][0]
		expect(dialog.message).toContain('moves to the other disks first')
		expect(dialog.message).not.toContain('It has failed')
	})
})
