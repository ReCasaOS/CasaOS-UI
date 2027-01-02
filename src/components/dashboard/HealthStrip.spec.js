import { flushPromises, mount } from '@vue/test-utils'
// @vitest-environment happy-dom
import Buefy from 'buefy'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { h, reactive } from 'vue'
import AppReadings from '@/components/Apps/AppReadings.vue'
import { openFleet } from '@/components/Fleet/entry'
import { openStatistics } from '@/components/Stats/entry'
import { listWidgets, widgetCard } from '@/service/apiWidgets'
import { actUrl as act, getCard, getCards } from '@/service/moduleCards'
import { resetMonitorsStatus } from '@/service/monitorsStatus'
import { refreshGuard, shareGuard } from '@/service/shareGuard'
import { statsApi } from '@/service/stats'

import HealthStrip from './HealthStrip.vue'

vi.mock('@/service/moduleCards', async importOriginal => ({ ...(await importOriginal()), getCards: vi.fn(), getCard: vi.fn(), actUrl: vi.fn() }))
// require.context has no Vite equivalent: the new home lists no shipped widget anyway
vi.mock('@/components/widgets/shippedWidgets', () => ({ default: [] }))
vi.mock('@/service/apiWidgets', () => ({ listWidgets: vi.fn(), widgetCard: vi.fn() }))
vi.mock('@/components/Fleet/entry', () => ({ openFleet: vi.fn() }))
// the rich cards read the box's history: no box here
vi.mock('@/service/stats', () => ({ statsApi: { series: vi.fn(() => Promise.reject(new Error('404'))) } }))
vi.mock('@/components/Stats/entry', () => ({ openStatistics: vi.fn() }))
// the store the strip reads, and the read it asks for once a minute
vi.mock('@/service/shareGuard', async () => {
	const { reactive } = await import('vue')
	return { shareGuard: reactive({ view: null, ok: false }), refreshGuard: vi.fn(() => Promise.resolve()) }
})
vi.mock('@/components/settings/RemoteAccessModal.vue', () => ({ default: { name: 'RemoteAccessModal', render: () => null } }))
vi.mock('@/components/settings/MonitorsModal.vue', () => ({ default: { name: 'MonitorsModal', render: () => null } }))
vi.mock('@/service/monitors', () => ({ listMonitors: vi.fn(() => Promise.resolve([])) }))

// the owner reads every module and opens what a click opens; the store's getters as the strip asks them
const owner = { canWrite: true, canReadModule: () => true }
const hardwareInfo = {
	cpu: { percent: 12.4, temperature: 46, num: 4 },
	mem: { usedPercent: 49, used: 2 * 1024 ** 3, total: 4 * 1024 ** 3 },
	sys_disk: { size: 100, used: 40, smart_status: 'passed' },
	net: [{ name: 'eth0', bytesSent: 0, bytesRecv: 0, time: 100 }],
}

// the tests of the tiles mount the compact option; the rich cards have their own
function strip({ store, getters = owner, runs = [], getRuns, getSchedules, getRunning, operations, snapraid, unreadable, fleet, rebuildJob, emit = vi.fn(), buefy = {}, destinations, backupSystem = vi.fn(), users, compactTiles = true, plugins = [], slots, grid } = {}) {
	return mount(HealthStrip, {
		props: { compactTiles },
		slots,
		global: {
			plugins,
			mocks: {
				$t: (key, params) => (params ? key.replace(/\{(\w+)\}/g, (_, name) => params[name]) : key),
				$store: store || { getters, state: { hardwareInfo } },
				$buefy: buefy,
				$EventBus: { $emit: emit },
				$openAPI: { appGrid: { getAppGrid: grid || (() => Promise.reject(new Error('404'))) } },
				$api: {
					...(users ? { users } : {}),
					backup: {
						getRuns: getRuns || (() => Promise.resolve({ data: { data: runs } })),
						...(getSchedules ? { getSchedules } : {}),
						// absent on an AM that predates it: the card is then as it was
						...(getRunning ? { getRunning } : {}),
						// /operations has no envelope
						...(rebuildJob ? { getRebuild: () => Promise.resolve({ data: { data: rebuildJob } }) } : {}),
						...(operations ? { getOperations: () => Promise.resolve({ data: { operations, os_upgrade_open: false } }) } : {}),
						// absent on a core that predates the call: the button is then left out
						...(destinations ? { getDestinations: () => Promise.resolve({ data: { data: destinations } }) } : {}),
						backupSystem,
					},
					disks: { snapraid: snapraid || (() => Promise.reject(new Error('404'))), ...(unreadable ? { unreadable } : {}) },
					// absent on a core that predates the fleet: the panel then has nothing to ask
					...(fleet ? { fleet: { status: fleet } } : {}),
				},
			},
		},
	})
}

const settle = () => new Promise(resolve => setTimeout(resolve))

afterEach(() => {
	vi.useRealTimers()
})

describe('health strip', () => {
	it('says what the box is doing from the utilization the home page already read', () => {
		const wrapper = strip()

		const text = wrapper.text()
		expect(text).toContain('12 %')
		expect(text).toContain('49 %')
		expect(text).toContain('40 %')
		expect(text).toContain('46°C')
		expect(text).toContain('4 cores')
		expect(text).toContain('2 GB / 4 GB')
		// no second sample yet: no speed claimed
		expect(wrapper.findAll('.tile')).toHaveLength(5)
		expect(text).toContain('—')
	})

	it('follows the socket and works the network speed out of two samples', async () => {
		const wrapper = strip()
		const onUtilization = wrapper.vm.$options.sockets['casaos:system:utilization']
		const payload = (sent, recv, time, cpu) => ({
			Properties: {
				sys_cpu: JSON.stringify({ percent: cpu, num: 8, freq: 3400, power: { timestamp: String(time), value: String(time * 1e6 * 7.5) } }),
				sys_mem: JSON.stringify({ usedPercent: 50, total: 1024 }),
				sys_disk: JSON.stringify({ size: 100, used: 41, smart_status: 'passed' }),
				sys_net: JSON.stringify([{ name: 'eth0', bytesSent: sent, bytesRecv: recv, time }]),
			},
		})

		onUtilization.call(wrapper.vm, payload(0, 0, 100, 20))
		onUtilization.call(wrapper.vm, payload(2048, 4096, 102, 30))
		await wrapper.vm.$nextTick()

		expect(wrapper.text()).toContain('30 %')
		expect(wrapper.text()).toContain('↓ 2 KB/s')
		expect(wrapper.text()).toContain('↑ 1 KB/s')
		// 15 J over the 2 s between the samples
		expect(wrapper.text()).toContain('8 cores · 3.4 GHz · 7.5 W')
	})

	it('leaves SnapRAID out on a box that has none, and says so when it is late', async () => {
		const without = strip()
		await settle()
		expect(without.findAll('.tile')).toHaveLength(5)
		expect(without.findAll('.attention li')).toHaveLength(0)
		expect(without.find('.attention').text()).toContain('All good')

		const late = strip({ snapraid: () => Promise.resolve({ data: { data: { configured: true, last: {} } } }) })
		await settle()
		expect(late.findAll('.tile')).toHaveLength(6)
		expect(late.find('.attention').text()).toContain('SnapRAID: Not synced yet')
	})

	it('puts a failed last backup in the attention list, and still dates the last good one', async () => {
		const wrapper = strip({
			// long enough ago to be said as a date, whatever today is
			runs: [
				{ started_at: '2026-01-03T03:00:00Z', error: 'no route to host' },
				{ started_at: '2026-01-02T03:00:00Z' },
			],
		})
		await settle()

		expect(wrapper.find('.attention').text()).toContain('The last backup failed')
		expect(wrapper.text()).toContain(new Date('2026-01-02T03:00:00Z').toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }))
	})

	it('gives the graphics card a compact tile, as a phone shows no rich card', () => {
		const gpuCard = { index: 0, address: '0000:08:00.0', vendor: 'nvidia', name: 'NVIDIA GeForce RTX 3080', state: 'ok', load: 29, memory_used: 1024 ** 3, memory_total: 10 * 1024 ** 3 }
		const wrapper = strip({ store: { getters: owner, state: { hardwareInfo: { ...hardwareInfo, gpu: [gpuCard] } } } })
		expect(wrapper.vm.tiles.map(tile => tile.key)).toContain('gpu')
		const tile = wrapper.vm.tiles.find(t => t.key === 'gpu')
		expect(tile).toMatchObject({ value: '29 %', bar: 29 })
		expect(tile.detail).toMatch(/^GeForce RTX 3080 · .+ \/ .+$/)
	})

	it('says the state of a graphics card with no reading on its tile', () => {
		const gpuCard = { index: 0, name: 'NVIDIA GeForce RTX 3080', state: 'reserved' }
		const wrapper = strip({ store: { getters: owner, state: { hardwareInfo: { ...hardwareInfo, gpu: [gpuCard] } } } })
		expect(wrapper.vm.tiles.find(t => t.key === 'gpu')).toMatchObject({ value: 'Reserved for virtual machines', bar: null, detail: 'GeForce RTX 3080' })
	})

	it('lists the system drive and the USB disks in the storage panel, and the apps go in the main column', () => {
		const wrapper = mount(HealthStrip, {
			// the left Storage and Backups sections are those of the compact tiles
			props: { compactTiles: true },
			slots: { default: '<p class="apps-here">apps</p>' },
			global: {
				mocks: {
					$t: key => key,
					$store: { getters: owner, state: { hardwareInfo: { ...hardwareInfo, sys_usb: [{ name: 'sdb', model: 'Backup stick', size: 1000, avail: 250 }] } } },
					$EventBus: { $emit: vi.fn() },
					$api: { backup: { getRuns: () => Promise.resolve({ data: { data: [] } }) }, disks: { snapraid: () => Promise.reject(new Error('404')) } },
				},
			},
		})

		const drives = wrapper.findAll('.storage .drive')
		expect(drives).toHaveLength(2)
		expect(drives[0].text()).toContain('System drive')
		expect(drives[0].text()).toContain('Healthy')
		expect(drives[1].text()).toContain('Backup stick')
		expect(drives[1].text()).toContain('75 %')
		expect(wrapper.find('.beta-main .apps-here').exists()).toBe(true)
	})

	// their disks hold no mounted volume: GET /v1/storage never lists them, here it even fails (a 502)
	it('adds a row per ZFS pool, with the state of the pool when it is not online', async () => {
		const zfs = () => Promise.resolve({ data: { data: { pools: [
			{ name: 'pool1', known: true, state: 'ONLINE', size: 2000, allocated: 1340 },
			{ name: 'tank', known: true, state: 'DEGRADED', size: 1000, allocated: 500 },
			{ name: 'cold', known: false, state: '', size: -1, allocated: -1 },
		] } } })
		const wrapper = mount(HealthStrip, {
			// the left Storage and Backups sections are those of the compact tiles
			props: { compactTiles: true },
			global: {
				mocks: {
					$t: key => key,
					$store: { getters: owner, state: { hardwareInfo } },
					$EventBus: { $emit: vi.fn() },
					$api: {
						backup: { getRuns: () => Promise.resolve({ data: { data: [] } }) },
						disks: { snapraid: () => Promise.reject(new Error('404')), zfs, unreadable: () => Promise.resolve({ data: { data: [{ mount_point: '/media/ser/fotos', error: 'Stale file handle' }] } }) },
						storage: { list: () => Promise.reject(new Error('502')) },
					},
				},
			},
		})
		await settle()

		const drives = wrapper.findAll('.storage .drive')
		expect(drives).toHaveLength(4)
		expect(drives[0].text()).toContain('System drive')
		expect(drives[1].text()).toContain('pool1')
		expect(drives[1].text()).toContain('ZFS')
		expect(drives[1].text()).toContain('67 %')
		expect(drives[1].find('.panel-dot').classes()).toContain('is-passed')
		expect(drives[2].text()).toContain('Degraded')
		expect(drives[2].text()).not.toContain('Damage')
		expect(drives[2].find('.tile-bar div').classes()).toContain('danger')
		// a state that could not be read says nothing, and no size is no figure
		expect(drives[3].text()).toContain('cold')
		expect(drives[3].text()).toContain('0 %')
		expect(drives[3].find('.panel-dot').classes()).toContain('is-none')
		expect(drives[3].find('.tile-detail').text()).toBe('')
		expect(wrapper.find('.storage .panel-chip').text()).toContain('failing')
		// the dead mount the storage list stumbled on is named in Needs attention
		expect(wrapper.find('.attention').text()).toContain('The mount {path} cannot be read')
	})

	it('lists the disks the box reports with their role, SMART state and temperature', async () => {
		const wrapper = mount(HealthStrip, {
			// the left Storage and Backups sections are those of the compact tiles
			props: { compactTiles: true },
			global: {
				mocks: {
					$t: key => key,
					$store: { getters: owner, state: { hardwareInfo } },
					$EventBus: { $emit: vi.fn() },
					$api: {
						backup: { getRuns: () => Promise.resolve({ data: { data: [] } }) },
						disks: {
							snapraid: () => Promise.resolve({ data: { data: { configured: true, last: {}, config: { data: [{ path: '/media/a' }], parity: ['/media/p'] } } } }),
							getDiskList: () => Promise.resolve({ data: { data: { disks: [{ path: '/dev/sdb', temperature: 38, smart_status: 'passed' }, { path: '/dev/sdc', temperature: 0, smart_status: 'failed' }] } } }),
						},
						storage: {
							list: () => Promise.resolve({ data: { data: [
								{ path: '/dev/sda', disk_name: 'System', disk_model: 'Samsung SSD', children: [{ mount_point: '/', size: '100', used: '40' }] },
								{ path: '/dev/sdb', disk_name: 'Disk1', disk_model: 'WD Red', children: [{ mount_point: '/media/a', size: '1000', used: '250' }] },
								{ path: '/dev/sdc', disk_name: 'Disk2', disk_model: 'Parity one', children: [{ mount_point: '/media/p', size: '2000', used: '0' }] },
							] } }),
						},
					},
				},
			},
		})
		await settle()

		const drives = wrapper.findAll('.storage .drive')
		expect(drives).toHaveLength(3)
		expect(drives[0].text()).toContain('Samsung SSD')
		expect(drives[0].text()).toContain('System')
		// the system disk is no drive of the list: its SMART is the utilization's
		expect(drives[0].text()).toContain('Healthy')
		expect(drives[1].text()).toContain('Data disk')
		expect(drives[1].text()).toContain('25 %')
		expect(drives[1].text()).toContain('38°C')
		expect(drives[2].text()).toContain('Parity disk')
		expect(drives[2].text()).toContain('Damage')
		expect(drives[2].text()).not.toContain('°C')
		// the chip of the head: a failing disk comes first
		expect(wrapper.find('.storage .panel-chip').text()).toContain('failing')
	})

	it('says how long the longest run of the last go took, how much it read and where it went, and when the next one comes', async () => {
		// hours past the daily 03:00 slot: on the real clock, a run just after 03:00 read 'within a minute'
		vi.useFakeTimers({ toFake: ['Date'] })
		vi.setSystemTime(new Date('2026-11-07T05:00:00Z'))
		const wrapper = mount(HealthStrip, {
			// the left Storage and Backups sections are those of the compact tiles
			props: { compactTiles: true },
			global: {
				mocks: {
					$t: (key, params) => (params ? key.replace(/\{(\w+)\}/g, (_, name) => params[name]) : key),
					$store: { getters: owner, state: { hardwareInfo } },
					$EventBus: { $emit: vi.fn() },
					$api: {
						backup: {
							getRuns: () => Promise.resolve({ data: { data: [
								{ app: 'blog', destination: 'nas', scheduled: true, started_at: '2026-11-02T03:03:00Z', finished_at: '2026-11-02T03:04:00Z', bytes: 1024 ** 2 },
								{ app: 'casaos-system', destination: 'nas', scheduled: true, started_at: '2026-11-02T03:00:00Z', finished_at: '2026-11-02T03:02:30Z', bytes: 2 * 1024 ** 2 },
							] } }),
							// a slot long gone, and nothing says the box is about to run it
							getSchedules: () => Promise.resolve({ data: { data: [{ app: 'blog', destination: 'nas', every: 'daily', at: '03:00', enabled: true, last_run: '2026-11-02T03:00:00Z' }] } }),
						},
						disks: { snapraid: () => Promise.reject(new Error('404')) },
					},
				},
			},
		})
		await settle()

		const panel = wrapper.find('.backups')
		expect(panel.find('.panel-chip').text()).toBe('Succeeded')
		// 2 min 30 s and 1 min, a wait between them that is not work: the longest one
		expect(panel.text()).toContain('3 min · 3 MB · to nas')
		expect(panel.text()).toContain('Next: Overdue since')
		expect(panel.text()).not.toContain('within a minute')
	})

	it('does not stretch a go over the hours between its runs', async () => {
		const wrapper = strip({ runs: [
			{ app: 'photos', destination: 'nas', scheduled: true, started_at: '2026-11-02T03:00:00Z', finished_at: '2026-11-02T03:04:00Z', bytes: 1024 ** 2 },
			{ app: 'blog', destination: 'nas', scheduled: true, started_at: '2026-11-01T23:00:00Z', finished_at: '2026-11-01T23:01:00Z', bytes: 1024 ** 2 },
		] })
		await settle()

		const text = wrapper.find('.backups').text()
		expect(text).toContain('4 min · 2 MB')
		expect(text).not.toContain('4 h 04')
	})

	// the box's own slots: due for two minutes is the minute the scheduler takes, due for hours is not
	describe.each([
		['two minutes', '2026-11-07T02:02:00Z', 'Next: within a minute'],
		['three hours', '2026-11-07T05:00:00Z', 'Next: Overdue since'],
	])('a slot due for %s', (_, now, expected) => {
		it('is told as it is', async () => {
			vi.useFakeTimers({ toFake: ['Date'] })
			vi.setSystemTime(new Date(now))
			const schedule = { app: 'blog', destination: 'nas', every: 'daily', at: '03:00', enabled: true, last_run: '2026-11-06T02:00:00Z', last_slot: '2026-11-07T03:00:00+01:00', next_slot: '2026-11-08T03:00:00+01:00' }
			const wrapper = strip({ getSchedules: () => Promise.resolve({ data: { data: [schedule] } }) })
			await settle()

			const text = wrapper.find('.backups').text()
			expect(text).toContain(expected)
			if (expected.includes('Overdue')) {
				expect(text).not.toContain('within a minute')
			}
			// the amber dot goes with the overdue words, and with them alone
			expect(wrapper.find('.backups .panel-dot.is-warning').exists()).toBe(expected.includes('Overdue'))
		})
	})

	// a box copying one app for hours: its other slots wait behind it, they are neither overdue nor about to go off,
	// and a page opened mid-copy has had no socket event to say it runs
	it('says a slot due for hours waits behind the backup that runs', async () => {
		vi.useFakeTimers({ toFake: ['Date'] })
		vi.setSystemTime(new Date('2026-11-07T05:00:00Z'))
		const schedule = { app: 'blog', destination: 'nas', every: 'daily', at: '03:00', enabled: true, last_run: '2026-11-06T02:00:00Z', last_slot: '2026-11-07T03:00:00+01:00', next_slot: '2026-11-08T03:00:00+01:00' }
		const wrapper = strip({
			runs: [{ app: 'blog', destination: 'nas', started_at: '2026-11-06T02:00:00Z', finished_at: '2026-11-06T02:01:00Z' }],
			getSchedules: () => Promise.resolve({ data: { data: [schedule] } }),
			operations: [{ app: 'seerr', kind: 'backup' }],
		})
		await settle()

		const panel = wrapper.find('.backups')
		expect(panel.text()).toContain('Next: after the backup running now')
		expect(panel.text()).not.toContain('Overdue')
		expect(panel.find('.panel-dot.is-warning').exists()).toBe(false)
		expect(panel.find('.panel-chip').text()).toBe('Running')
	})

	it('does not take another kind of operation for a backup that runs', async () => {
		vi.useFakeTimers({ toFake: ['Date'] })
		vi.setSystemTime(new Date('2026-11-07T05:00:00Z'))
		const schedule = { app: 'blog', destination: 'nas', every: 'daily', at: '03:00', enabled: true, last_run: '2026-11-06T02:00:00Z', last_slot: '2026-11-07T03:00:00+01:00', next_slot: '2026-11-08T03:00:00+01:00' }
		const wrapper = strip({ getSchedules: () => Promise.resolve({ data: { data: [schedule] } }), operations: [{ app: 'seerr', kind: 'restore' }] })
		await settle()

		expect(wrapper.find('.backups').text()).toContain('Next: Overdue since')
	})

	// the last finished run said Succeeded while the next app was still being copied
	it('says a backup is running until the socket says it ended, then reads the log again', async () => {
		const getRuns = vi.fn(() => Promise.resolve({ data: { data: [] } }))
		const wrapper = strip({ runs: [{ app: 'blog', destination: 'nas', started_at: '2026-11-02T03:00:00Z', finished_at: '2026-11-02T03:01:00Z' }] })
		await settle()
		const panel = () => wrapper.find('.backups')
		expect(panel().find('.panel-chip').text()).toBe('Succeeded')

		const sockets = wrapper.vm.$options.sockets
		const seerr = { 'app:name': 'seerr', 'app:title': '{"en_us":"Seerr"}', 'backup:kind': 'backup' }
		sockets['backup:begin'].call(wrapper.vm, { Properties: seerr })
		sockets['backup:progress'].call(wrapper.vm, { Properties: { ...seerr, 'app:progress': '33' } })
		await wrapper.vm.$nextTick()
		expect(panel().find('.panel-chip').text()).toBe('Running')
		expect(panel().text()).toContain('Backing up Seerr · 33% done')

		wrapper.vm.$api.backup.getRuns = getRuns
		sockets['backup:end'].call(wrapper.vm, { Properties: seerr })
		await settle()
		expect(getRuns).toHaveBeenCalled()
		expect(panel().text()).not.toContain('Backing up')
	})

	it('opens the storage manager from the storage tile', async () => {
		const emit = vi.fn()
		const wrapper = strip({ emit })

		await wrapper.find('.tile.is-clickable').trigger('click')

		expect(emit).toHaveBeenCalledWith('casaUI:openStorageManager')
	})

	it('opens it from the keyboard too, since the tile is a div acting as a button', async () => {
		const emit = vi.fn()
		const wrapper = strip({ emit })
		const tile = wrapper.find('.tile.is-clickable')

		expect(tile.attributes('role')).toBe('button')
		expect(tile.attributes('tabindex')).toBe('0')
		await tile.trigger('keydown', { key: 'Enter' })
		await tile.trigger('keydown', { key: ' ' })

		expect(emit).toHaveBeenCalledTimes(2)
	})

	it('reads the backup runs and SnapRAID again now and then, and stops with the page', async () => {
		vi.useFakeTimers()
		const getRuns = vi.fn(() => Promise.resolve({ data: { data: [] } }))
		const wrapper = mount(HealthStrip, {
			global: {
				mocks: {
					$t: key => key,
					$store: { getters: owner, state: { hardwareInfo } },
					$EventBus: { $emit: vi.fn() },
					$api: { backup: { getRuns }, disks: { snapraid: () => Promise.reject(new Error('404')) } },
				},
			},
		})
		expect(getRuns).toHaveBeenCalledTimes(1)

		vi.advanceTimersByTime(60 * 1000)
		expect(getRuns).toHaveBeenCalledTimes(2)

		wrapper.unmount()
		vi.advanceTimersByTime(5 * 60 * 1000)
		expect(getRuns).toHaveBeenCalledTimes(2)
	})
})

describe('health strip backup that runs', () => {
	// what the owner's box said of seerr on 2026-11-09
	const seerr = {
		id: 'b7',
		app: 'happy_rik',
		destination: 'GDrive',
		origin: 'scheduled',
		started_at: '2026-11-08T17:55:18+01:00',
		operation: 1,
		operations: 2,
		source: '/DATA/AppData/overseerr/config',
		stats: { bytes: 1182844747, total_bytes: 1926565931, files: 9812, total_files: 25488, speed: 219371, eta: 3390 },
	}
	const runs = list => () => Promise.resolve({ data: { backups: list, passes: [] } })

	it('says what is copied and how far it has got, with a way to the details', async () => {
		const open = vi.fn()
		const wrapper = strip({ getRunning: runs([seerr]), buefy: { modal: { open } } })
		await settle()

		const panel = wrapper.find('.backups')
		expect(panel.find('.panel-chip').text()).toBe('Running')
		expect(panel.text()).toContain('happy_rik → GDrive · 61 %')
		expect(panel.text()).toContain('See details')

		await panel.find('.live-details').trigger('click')
		expect(open).toHaveBeenCalledTimes(1)
		expect(open.mock.calls[0][0].props).toEqual({ initialTab: 'running' })
	})

	// the log is empty then: the card said "Last: Invalid Date" under the bar
	it('tells no last backup while the first one runs', async () => {
		const wrapper = strip({ getRunning: runs([seerr]) })
		await settle()

		const text = wrapper.find('.backups').text()
		expect(text).toContain('happy_rik → GDrive')
		expect(text).not.toContain('Last:')
		expect(text).not.toContain('No backup yet')
		expect(wrapper.findAll('.backups .thread-node')).toHaveLength(1)
	})

	it('names a running sync by its task, not as a backup of an app', async () => {
		const wrapper = strip({ getRunning: runs([{ ...seerr, kind: 'sync', app: 'Photos', destination: 'Dropbox' }]) })
		await settle()

		expect(wrapper.find('.backups .live-title').text()).toContain('Sync: Photos → Dropbox')
	})

	it('reads it every five seconds while it runs, then reads the log once it ended', async () => {
		vi.useFakeTimers()
		try {
			const getRunning = vi.fn(runs([seerr]))
			const getRuns = vi.fn(() => Promise.resolve({ data: { data: [] } }))
			const wrapper = strip({ getRunning, getRuns })
			await vi.advanceTimersByTimeAsync(0)
			const asked = getRunning.mock.calls.length
			const read = getRuns.mock.calls.length

			await vi.advanceTimersByTimeAsync(5000)
			expect(getRunning.mock.calls.length).toBe(asked + 1)

			getRunning.mockImplementation(runs([]))
			await vi.advanceTimersByTimeAsync(5000)
			expect(getRuns.mock.calls.length).toBeGreaterThan(read)
			const after = getRunning.mock.calls.length

			await vi.advanceTimersByTimeAsync(20000)
			expect(getRunning.mock.calls.length).toBe(after)
			wrapper.unmount()
		} finally {
			vi.useRealTimers()
		}
	})

	it('reads no more once the dashboard is gone, even when an answer comes after', async () => {
		vi.useFakeTimers()
		try {
			let answer
			const getRunning = vi.fn(() => new Promise((resolve) => {
				answer = resolve
			}))
			const wrapper = strip({ getRunning })
			await vi.advanceTimersByTimeAsync(0)
			const asked = getRunning.mock.calls.length

			wrapper.unmount()
			answer({ data: { backups: [seerr], passes: [] } })
			await vi.advanceTimersByTimeAsync(30000)

			expect(getRunning.mock.calls.length).toBe(asked)
		} finally {
			vi.useRealTimers()
		}
	})

	it('stays as it was on an AM that cannot say what runs', async () => {
		const wrapper = strip({ getRunning: () => Promise.reject(new Error('404')) })
		await settle()

		expect(wrapper.find('.backups').text()).not.toContain('See details')
		expect(wrapper.find('.live-details').exists()).toBe(false)
	})
})

describe('the backups card as a thread', () => {
	const seerr = { 'app:name': 'seerr', 'app:title': '{"en_us":"Seerr"}', 'backup:kind': 'backup' }

	it('goes in the order of time: the last backup, the one that runs, the next one', async () => {
		vi.useFakeTimers({ toFake: ['Date'] })
		vi.setSystemTime(new Date('2026-11-07T02:02:00Z'))
		const schedule = { app: 'blog', destination: 'nas', every: 'daily', at: '03:00', enabled: true, last_run: '2026-11-06T02:00:00Z', last_slot: '2026-11-07T03:00:00+01:00', next_slot: '2026-11-08T03:00:00+01:00' }
		const wrapper = strip({
			runs: [{ app: 'blog', destination: 'nas', started_at: '2026-11-06T02:00:00Z', finished_at: '2026-11-06T02:01:00Z' }],
			getSchedules: () => Promise.resolve({ data: { data: [schedule] } }),
			getRunning: () => Promise.resolve({ data: { backups: [{ app: 'happy_rik', destination: 'GDrive', stats: { bytes: 1, total_bytes: 2 } }], passes: [] } }),
		})
		await settle()

		const nodes = wrapper.findAll('.backups .thread-node').map(node => node.text())
		expect(nodes).toHaveLength(3)
		expect(nodes[0]).toContain('Last:')
		expect(nodes[1]).toContain('happy_rik → GDrive')
		expect(nodes[2]).toContain('Next: within a minute')
	})

	it('tells no last backup when the first one is only announced by the socket', async () => {
		const wrapper = strip()
		await settle()
		wrapper.vm.$options.sockets['backup:progress'].call(wrapper.vm, { Properties: { ...seerr, 'app:progress': '33' } })
		await wrapper.vm.$nextTick()

		const text = wrapper.find('.backups').text()
		expect(text).toContain('Backing up Seerr · 33% done')
		expect(text).not.toContain('Last:')
		expect(text).not.toContain('No backup yet')
	})

	// the list of operations knows of a backup before the box gives its figures and before the socket speaks:
	// the chip said "Running" over "No backup yet"
	it('names the backup that only the list of operations knows of', async () => {
		const wrapper = strip({ operations: [{ app: 'seerr', kind: 'backup' }] })
		await settle()

		const panel = wrapper.find('.backups')
		expect(panel.find('.panel-chip').text()).toBe('Running')
		expect(panel.findAll('.thread-node').map(node => node.text())).toEqual(['Backing up seerr'])
	})

	it('names it once: not beside the figures of the box, nor beside what the socket announced', async () => {
		const live = strip({ operations: [{ app: 'happy_rik', kind: 'backup' }], getRunning: () => Promise.resolve({ data: { backups: [{ app: 'happy_rik', destination: 'GDrive', stats: { bytes: 1, total_bytes: 2 } }], passes: [] } }) })
		const told = strip({ operations: [{ app: 'seerr', kind: 'backup' }] })
		await settle()
		told.vm.$options.sockets['backup:progress'].call(told.vm, { Properties: { ...seerr, 'app:progress': '33' } })
		await told.vm.$nextTick()

		expect(live.findAll('.backups .thread-node')).toHaveLength(1)
		expect(live.find('.backups').text()).not.toContain('Backing up')
		expect(told.findAll('.backups .thread-node').map(node => node.text())).toEqual(['Backing up Seerr · 33% done'])
	})

	// one line for what the socket announced: it told the restore that came first, and the backup nowhere
	it('tells the backup announced after a restore, rather than the restore', async () => {
		const wrapper = strip({ operations: [{ app: 'seerr', kind: 'backup' }] })
		await settle()
		const sockets = wrapper.vm.$options.sockets
		sockets['backup:progress'].call(wrapper.vm, { Properties: { 'app:name': 'blog', 'app:title': '{"en_us":"Blog"}', 'backup:kind': 'restore', 'app:progress': '10' } })
		sockets['backup:progress'].call(wrapper.vm, { Properties: { ...seerr, 'app:progress': '33' } })
		await wrapper.vm.$nextTick()

		expect(wrapper.findAll('.backups .thread-node').map(node => node.text())).toEqual(['Backing up Seerr · 33% done'])
	})

	it('tells the backup of the box rather than a sync listed before it, and an announced backup beside a sync', async () => {
		const sync = { kind: 'sync', app: 'Photos', destination: 'Dropbox', stats: { bytes: 1, total_bytes: 2 } }
		const both = strip({ getRunning: () => Promise.resolve({ data: { backups: [sync, { app: 'happy_rik', destination: 'GDrive', stats: { bytes: 1, total_bytes: 2 } }], passes: [] } }) })
		const beside = strip({ getRunning: () => Promise.resolve({ data: { backups: [sync], passes: [] } }) })
		await settle()
		// the socket's begin reads the list again: the progress alone leaves the mount's reading in place
		beside.vm.$options.sockets['backup:progress'].call(beside.vm, { Properties: { ...seerr, 'app:progress': '33' } })
		await beside.vm.$nextTick()

		expect(both.findAll('.backups .thread-node')).toHaveLength(1)
		expect(both.find('.backups .live-title').text()).toContain('happy_rik → GDrive')
		const nodes = beside.findAll('.backups .thread-node').map(node => node.text())
		expect(nodes).toHaveLength(2)
		expect(nodes[0]).toContain('Sync: Photos → Dropbox')
		expect(nodes[1]).toBe('Backing up Seerr · 33% done')
	})

	it('tells a restore beside a backup that runs with its figures, and that backup once', async () => {
		const wrapper = strip({ getRunning: () => Promise.resolve({ data: { backups: [{ app: 'seerr', destination: 'GDrive', stats: { bytes: 1, total_bytes: 2 } }], passes: [] } }) })
		await settle()
		const sockets = wrapper.vm.$options.sockets
		sockets['backup:progress'].call(wrapper.vm, { Properties: { ...seerr, 'app:progress': '33' } })
		sockets['backup:progress'].call(wrapper.vm, { Properties: { 'app:name': 'blog', 'app:title': '{"en_us":"Blog"}', 'backup:kind': 'restore', 'app:progress': '10' } })
		await wrapper.vm.$nextTick()

		const nodes = wrapper.findAll('.backups .thread-node').map(node => node.text())
		expect(nodes).toHaveLength(2)
		expect(nodes[0]).toContain('→ GDrive')
		expect(nodes[1]).toBe('Restoring Blog · 10% done')
	})

	it('calls the box "this box" in the middle of the sentence', async () => {
		const wrapper = strip({ operations: [{ app: 'casaos-system', kind: 'backup' }] })
		await settle()

		expect(wrapper.find('.backups .thread-node').text()).toBe('Backing up this box')
	})

	it('tells a failure, then the backup that runs, then the next one', async () => {
		vi.useFakeTimers({ toFake: ['Date'] })
		vi.setSystemTime(new Date('2026-11-07T02:02:00Z'))
		const schedule = { app: 'blog', destination: 'nas', every: 'daily', at: '03:00', enabled: true, last_run: '2026-11-06T02:00:00Z', last_slot: '2026-11-07T03:00:00+01:00', next_slot: '2026-11-08T03:00:00+01:00' }
		const wrapper = strip({
			runs: [
				{ app: 'blog', destination: 'nas', started_at: '2026-11-06T02:00:00Z', finished_at: '2026-11-06T02:01:00Z', error: 'boom' },
				{ app: 'blog', destination: 'nas', started_at: '2026-11-05T02:00:00Z', finished_at: '2026-11-05T02:01:00Z' },
			],
			getSchedules: () => Promise.resolve({ data: { data: [schedule] } }),
			getRunning: () => Promise.resolve({ data: { backups: [{ app: 'happy_rik', destination: 'GDrive', stats: { bytes: 1, total_bytes: 2 } }], passes: [] } }),
		})
		await settle()

		const nodes = wrapper.findAll('.backups .thread-node').map(node => node.text())
		expect(nodes).toHaveLength(4)
		expect(nodes[0]).toContain('Last:')
		expect(nodes[1]).toContain('Failed:')
		expect(nodes[2]).toContain('happy_rik → GDrive')
		expect(nodes[3]).toContain('Next:')
		// the bar says what it measures
		expect(wrapper.find('.backups progress').attributes('aria-label')).toBe('happy_rik')
	})

	// the box lists a sync among what runs: it copies files, it is no backup of the box
	it('still says no backup was made yet while a sync runs', async () => {
		const wrapper = strip({ getRunning: () => Promise.resolve({ data: { backups: [{ kind: 'sync', app: 'Photos', destination: 'Dropbox', stats: { bytes: 1, total_bytes: 2 } }], passes: [] } }) })
		await settle()

		const nodes = wrapper.findAll('.backups .thread-node').map(node => node.text())
		expect(nodes).toHaveLength(2)
		expect(nodes[0]).toBe('No backup yet')
		expect(nodes[1]).toContain('Sync: Photos → Dropbox')
	})

	// a box that was rebuilt restores with an empty log: no backup was made yet, and that stays said
	it('still says no backup was made yet while a restore runs', async () => {
		const wrapper = strip()
		await settle()
		wrapper.vm.$options.sockets['backup:progress'].call(wrapper.vm, { Properties: { ...seerr, 'backup:kind': 'restore', 'app:progress': '40' } })
		await wrapper.vm.$nextTick()

		const nodes = wrapper.findAll('.backups .thread-node').map(node => node.text())
		expect(nodes).toEqual(['No backup yet', 'Restoring Seerr · 40% done'])
	})
})

describe('health strip backup somebody stopped', () => {
	it('wears no failure', async () => {
		const wrapper = strip({ runs: [{ app: 'happy_rik', destination: 'GDrive', started_at: '2026-11-09T07:00:00Z', error: 'stopped from the interface: copying /DATA/AppData/overseerr/config: context canceled' }] })
		await settle()

		const panel = wrapper.find('.backups')
		expect(panel.find('.panel-chip').text()).toBe('Stopped from the interface')
		expect(panel.find('.panel-error').exists()).toBe(false)
		expect(panel.find('.thread-node .panel-dot').classes()).toContain('is-none')
		expect(panel.find('.thread-node').text()).toContain('Stopped:')
	})
})

describe('health strip backup that failed after one that went well', () => {
	const good = { app: 'blog', destination: 'nas', started_at: '2026-11-08T07:00:00Z', finished_at: '2026-11-08T07:02:00Z', bytes: 1024 ** 2 }
	const failed = { app: 'blog', destination: 'usb', started_at: '2026-11-09T07:00:00Z', finished_at: '2026-11-09T07:01:00Z', error: 'boom' }

	// one node said "Last:" with the date and the figures of the good backup, in red, over the error of another day
	it('keeps the last good backup green and tells the failure under it, with its own date', async () => {
		vi.useFakeTimers({ toFake: ['Date'] })
		vi.setSystemTime(new Date('2026-11-09T12:00:00Z'))
		const wrapper = strip({ runs: [failed, good] })
		await settle()

		const panel = wrapper.find('.backups')
		expect(panel.find('.panel-chip').text()).toBe('Failed')
		const nodes = panel.findAll('.thread-node')
		expect(nodes).toHaveLength(2)
		expect(nodes[0].find('.panel-dot').classes()).toContain('is-ok')
		// each node has its own day: the good backup is of the 8th, the failure of the 9th
		expect(nodes[0].text()).toContain('Last: yesterday at')
		expect(nodes[0].text()).toContain('2 min · 1 MB · to nas')
		expect(nodes[0].find('.panel-error').exists()).toBe(false)
		expect(nodes[1].find('.panel-dot').classes()).toContain('is-danger')
		expect(nodes[1].text()).toContain('Failed: today at')
		expect(nodes[1].text()).not.toContain('to nas')
		expect(nodes[1].find('.panel-error').text()).toBe('boom')
	})

	it('tells a failure alone, with its own figures, when no backup ever went well', async () => {
		const wrapper = strip({ runs: [failed] })
		await settle()

		const nodes = wrapper.findAll('.backups .thread-node')
		expect(nodes).toHaveLength(1)
		expect(nodes[0].find('.panel-dot').classes()).toContain('is-danger')
		expect(nodes[0].text()).toContain('Failed:')
		expect(nodes[0].text()).toContain('1 min · to usb')
		expect(nodes[0].text()).not.toContain('Last:')
		expect(nodes[0].text()).not.toContain('No backup yet')
	})

	it('shows a reader both nodes, without the words of the engine', async () => {
		const wrapper = strip({ getters: { canWrite: false, canReadModule: () => true }, runs: [failed, good] })
		await settle()

		const nodes = wrapper.findAll('.backups .thread-node')
		expect(nodes).toHaveLength(2)
		expect(nodes[1].text()).toContain('Failed:')
		expect(wrapper.find('.backups .panel-error').exists()).toBe(false)
	})

	it('tells a stopped backup alone, with its own figures, when no backup ever went well', async () => {
		const wrapper = strip({ runs: [{ ...failed, error: 'stopped from the interface: context canceled' }] })
		await settle()

		const nodes = wrapper.findAll('.backups .thread-node')
		expect(nodes).toHaveLength(1)
		expect(nodes[0].text()).toContain('Stopped:')
		expect(nodes[0].text()).toContain('1 min · to usb')
		expect(nodes[0].find('.panel-error').exists()).toBe(false)
	})

	it('tells a stopped backup under the last good one, in grey and without an error', async () => {
		const wrapper = strip({ runs: [{ ...failed, error: 'stopped from the interface: context canceled' }, good] })
		await settle()

		const nodes = wrapper.findAll('.backups .thread-node')
		expect(nodes.map(node => node.find('.panel-dot').classes().find(name => name.startsWith('is-')))).toEqual(['is-ok', 'is-none'])
		expect(nodes[1].text()).toContain('Stopped:')
		expect(nodes[1].find('.panel-error').exists()).toBe(false)
	})

	it('wears green when the last one went well, and a hollow dot when there is none yet', async () => {
		const good = strip({ runs: [{ app: 'blog', destination: 'nas', started_at: '2026-11-08T07:00:00Z', finished_at: '2026-11-08T07:02:00Z' }] })
		const none = strip()
		await settle()

		expect(good.find('.backups .thread-node .panel-dot').classes()).toContain('is-ok')
		expect(none.find('.backups .thread-node').text()).toBe('No backup yet')
		expect(none.find('.backups .thread-node .panel-dot').classes()).toContain('is-next')
	})
})

describe('health strip backup that failed, for a user', () => {
	it('says it failed, without the words of the engine (the box gives a user none)', async () => {
		const wrapper = strip({ getters: { canWrite: false, canReadModule: () => true }, runs: [{ app: 'happy_rik', destination: 'GDrive', started_at: '2026-11-09T07:00:00Z', error: 'failed' }] })
		await settle()

		expect(wrapper.find('.backups .panel-error').exists()).toBe(false)
		expect(wrapper.find('.backups .thread-node').text()).toContain('Failed:')
	})
})

describe('health strip fleet panel', () => {
	const answer = data => () => Promise.resolve({ data: { data } })
	const master = boxes => answer({ role: 'master', master: { address: 'https://home.example', boxes } })
	const home = { id: 'a', name: 'Home', online: true, last_seen: '2026-11-03T10:00:00Z' }
	const cabin = { id: 'b', name: 'Cabin', online: false, last_seen: '2020-01-01T00:00:00Z' }
	const fresh = { id: 'c', name: 'Shed', online: false, last_seen: new Date().toISOString() }
	const nobody = { id: 'd', name: 'New', online: false }

	it('counts the boxes of a master that are online and says where each one stands', async () => {
		const wrapper = strip({ fleet: master([home, cabin, nobody]) })
		await settle()

		const panel = wrapper.find('.fleet')
		expect(panel.text()).toContain('1 of 3 boxes online')
		const rows = panel.findAll('li').map(li => li.text())
		expect(rows).toEqual(['HomeOnline', 'CabinOffline', 'NewNever connected'])
	})

	it('shows no panel on a box that is not a master, on an old core, or when the call fails', async () => {
		for (const fleet of [answer({ role: 'none' }), answer({ role: 'member', member: { connected: true } }), master([]), () => Promise.reject(new Error('404')), undefined]) {
			const wrapper = strip({ fleet })
			await settle()
			expect(wrapper.find('.fleet').exists()).toBe(false)
		}
	})

	it('puts a box that has been gone for a while in the attention list, not one that just dropped or never came', async () => {
		const wrapper = strip({ fleet: master([home, cabin, fresh, nobody]) })
		await settle()

		const lines = wrapper.findAll('.attention li').map(li => li.text())
		expect(lines).toEqual(['The box Cabin is offline'])
	})
})

describe('health strip fleet link', () => {
	const master = () => Promise.resolve({ data: { data: { role: 'master', master: { boxes: [{ id: 'a', name: 'Home', online: true }] } } } })

	it('opens the Fleet page from a Beta strip at the foot of the panel', async () => {
		const buefy = { modal: {} }
		const wrapper = strip({ fleet: master, buefy })
		await settle()

		const link = wrapper.find('.fleet button.fleet-open')
		expect(link.text()).toContain('Beta')
		expect(link.text()).toContain('Open the Fleet page')

		await link.trigger('click')

		// the page opens as the app card and the settings open it: with this box's modal service and store state
		expect(openFleet).toHaveBeenCalledWith(buefy, wrapper.vm.$store.state)
	})
})

describe('health strip opens the dialogs behind its panels', () => {
	const failed = [{ started_at: '2026-11-03T03:00:00Z', error: 'no route to host' }]

	it('opens the Storage manager from the storage panel and the SnapRAID tile', async () => {
		const emit = vi.fn()
		const wrapper = strip({ emit, snapraid: () => Promise.resolve({ data: { data: { configured: true, last: {} } } }) })
		await settle()

		await wrapper.find('.storage .panel-action').trigger('click')
		await wrapper.findAll('.tile').find(tile => tile.text().includes('SnapRAID')).trigger('click')

		expect(emit).toHaveBeenCalledTimes(2)
		expect(emit).toHaveBeenCalledWith('casaUI:openStorageManager')
	})

	it('opens the backups dialog, with the restore, from the backups panel and tile', async () => {
		const open = vi.fn()
		const wrapper = strip({ buefy: { modal: { open } } })
		await settle()

		await wrapper.find('.backups .panel-action').trigger('click')
		await wrapper.findAll('.tile').find(tile => tile.text().includes('Backups')).trigger('click')

		expect(open).toHaveBeenCalledTimes(2)
		expect(open.mock.calls[0][0]).toMatchObject({ customClass: 'backup-modal', hasModalCard: true })
	})

	it('opens what a failure is about: a failed backup opens the backups dialog', async () => {
		const open = vi.fn()
		const wrapper = strip({ runs: failed, buefy: { modal: { open } } })
		await settle()

		await wrapper.find('.attention .attention-item').trigger('click')

		expect(open).toHaveBeenCalledTimes(1)
	})
})

describe('health strip and the protection of shared apps', () => {
	afterEach(() => {
		shareGuard.view = null
	})

	it('reads the guard with its other sources and lists a wave and a reset, which open the Remote access window', async () => {
		shareGuard.view = { reset: true, apps: { jellyfin: { effective: { countries: { mode: 'none' } } } }, waves: [{ app: 'jellyfin', bans: 23 }] }
		const open = vi.fn()
		const wrapper = strip({ buefy: { modal: { open } } })
		await settle()

		expect(refreshGuard).toHaveBeenCalled()
		const rows = wrapper.findAll('.attention .attention-item')
		expect(rows.map(row => row.text())).toEqual([expect.stringContaining('were reset'), 'jellyfin: 23 addresses banned in 10 minutes'])

		await rows[1].trigger('click')
		await settle()

		expect(open).toHaveBeenCalledWith(expect.objectContaining({ hasModalCard: true, component: expect.objectContaining({ name: 'RemoteAccessModal' }) }))
	})

	it('lists nothing on a core without the route', async () => {
		const wrapper = strip()
		await settle()

		expect(wrapper.findAll('.attention .attention-item')).toHaveLength(0)
	})
})

describe('health strip and the bell of the beta bar', () => {
	it('says how many things need a person, again when that changes', async () => {
		const wrapper = strip({ runs: [{ started_at: '2026-11-03T03:00:00Z', error: 'no route to host' }] })
		await settle()

		expect(wrapper.emitted('attention').map(args => args[0])).toEqual([0, 1])
	})

	it('brings the attention panel into view and focuses it', () => {
		const wrapper = strip()
		const panel = wrapper.find('.attention').element
		panel.scrollIntoView = vi.fn()

		wrapper.vm.showAttention()

		expect(panel.scrollIntoView).toHaveBeenCalledTimes(1)
		expect(document.activeElement === panel || panel.tabIndex === -1).toBe(true)
	})
})

describe('health strip back up now', () => {
	const toast = vi.fn()
	const confirmed = () => ({ dialog: { confirm: vi.fn(options => options.onConfirm()) }, toast: { open: toast } })

	it('has no button on a box with no destination, or one that cannot list them', async () => {
		const only = (await settled(strip({ destinations: [] }))).find('.backups .panel-action')
		// the word on the button begins its whole name, which is read out and shown on hover
		expect(only.text()).toBe('Manage')
		expect(only.attributes('aria-label')).toBe('Manage backups and restore')
		expect(only.attributes('title')).toBe('Manage backups and restore')
		expect((await settled(strip())).findAll('.backups .panel-action')).toHaveLength(1)
	})

	async function settled(wrapper) {
		await settle()
		return wrapper
	}

	it('backs the box up to where the last backup went, once the dialog that warns of the stop is confirmed', async () => {
		const backupSystem = vi.fn(() => Promise.resolve())
		const buefy = confirmed()
		const wrapper = await settled(strip({ destinations: ['usb', 'nas'], runs: [{ started_at: '2026-11-03T03:00:00Z', destination: 'nas' }], buefy, backupSystem }))

		await wrapper.findAll('.backups .panel-action')[0].trigger('click')
		await settle()

		expect(buefy.dialog.confirm.mock.calls[0][0].message).toContain('unreachable for a few seconds')
		expect(backupSystem).toHaveBeenCalledWith('nas', true)
		expect(toast.mock.calls.at(-1)[0].type).toBe('is-success')
	})

	it('falls back to the first destination, and says what the box answered when it refuses', async () => {
		const backupSystem = vi.fn(() => Promise.reject(Object.assign(new Error('refused'), { response: { data: { message: 'a backup is already running' } } })))
		const wrapper = await settled(strip({ destinations: ['usb', 'nas'], buefy: confirmed(), backupSystem }))

		await wrapper.findAll('.backups .panel-action')[0].trigger('click')
		await settle()

		expect(backupSystem).toHaveBeenCalledWith('usb', true)
		expect(toast.mock.calls.at(-1)[0]).toMatchObject({ message: 'a backup is already running', type: 'is-danger' })
	})
})

describe('the health strip of an account of role user', () => {
	// a user: what it reads is the modules of its rights, and a click opens nothing of the owner's
	const user = rights => ({ canWrite: false, canReadModule: name => rights.includes(name) })

	it('without rights, reads and shows no module, and has no tile', async () => {
		const getRuns = vi.fn(() => Promise.resolve({ data: { data: [] } }))
		const snapraid = vi.fn(() => Promise.resolve({ data: { data: null } }))
		const fleet = vi.fn(() => Promise.resolve({ data: { data: { role: 'none' } } }))
		const emit = vi.fn()
		refreshGuard.mockClear()
		const wrapper = strip({ getters: user([]), getRuns, snapraid, fleet, emit })
		await settle()

		expect(getRuns).not.toHaveBeenCalled()
		expect(snapraid).not.toHaveBeenCalled()
		expect(fleet).not.toHaveBeenCalled()
		expect(refreshGuard).not.toHaveBeenCalled()
		expect(wrapper.find('.panel.storage').exists()).toBe(false)
		expect(wrapper.find('.panel.backups').exists()).toBe(false)
		expect(wrapper.find('.tiles').exists()).toBe(false)
		wrapper.unmount()
	})

	it('with the system right alone, shows the tiles of the box, which open nothing, and no card of a module', async () => {
		const emit = vi.fn()
		const wrapper = strip({ getters: user(['system']), emit })
		await settle()

		expect(wrapper.findAll('.tile').map(tile => tile.find('.tile-label').text())).toEqual(['CPU', 'Memory', 'Storage', 'Network'])
		expect(wrapper.findAll('.tile.is-clickable')).toHaveLength(0)
		await wrapper.findAll('.tile')[2].trigger('click')
		expect(emit).not.toHaveBeenCalled()
		expect(wrapper.find('.panel.storage').exists()).toBe(false)
		expect(wrapper.find('.panel.backups').exists()).toBe(false)
		wrapper.unmount()
	})

	// each card needs its own right and no other: the load of the box is the "system" module's
	it('with the storage right alone, shows the storage card without the tiles of the box nor a drive made up from its load', async () => {
		const snapraid = vi.fn(() => Promise.resolve({ data: { data: null } }))
		const wrapper = strip({ getters: user(['storage']), snapraid })
		await settle()

		expect(wrapper.find('.panel.storage').exists()).toBe(true)
		expect(wrapper.find('.tiles').exists()).toBe(false)
		expect(wrapper.find('.panel.storage').text()).not.toContain('System drive')
		wrapper.unmount()
	})

	// such an account never reads the load of the box: its store has none
	it.each([['storage'], ['backups'], ['fleet'], ['vm']])('with the %s right alone and no load of the box, reports no failure of the system drive', async (right) => {
		const emit = vi.fn()
		const snapraid = vi.fn(() => Promise.resolve({ data: { data: null } }))
		const wrapper = strip({ store: { getters: user([right]), state: { hardwareInfo: {} } }, snapraid, emit })
		await settle()

		expect(wrapper.find('.attention').text()).toContain('All good')
		expect(wrapper.findAll('.attention li')).toHaveLength(0)
		expect(wrapper.text()).not.toContain('Damage')
		expect(wrapper.text()).not.toContain('NaN')
		wrapper.unmount()
	})

	it('with the backups right alone, shows the backups tile and card and no tile of the box', async () => {
		const getRuns = vi.fn(() => Promise.resolve({ data: { data: [] } }))
		const wrapper = strip({ getters: user(['backups']), getRuns })
		await settle()

		expect(wrapper.findAll('.tile').map(tile => tile.find('.tile-label').text())).toEqual(['Backups'])
		expect(wrapper.find('.panel.backups').exists()).toBe(true)
		wrapper.unmount()
	})

	it('with the fleet right alone, reads the fleet and shows its card without the button of the owner', async () => {
		const fleet = vi.fn(() => Promise.resolve({ data: { data: { role: 'master', master: { address: 'https://home.example', boxes: [{ id: 'a', name: 'Home', online: true, last_seen: '2026-11-03T10:00:00Z' }] } } } }))
		const getRuns = vi.fn(() => Promise.resolve({ data: { data: [] } }))
		const wrapper = strip({ getters: user(['fleet']), fleet, getRuns })
		await settle()

		expect(fleet).toHaveBeenCalled()
		expect(getRuns).not.toHaveBeenCalled()
		expect(wrapper.find('.panel.fleet').text()).toContain('1 of 1 boxes online')
		expect(wrapper.find('.panel.fleet .panel-action').exists()).toBe(false)
		expect(wrapper.find('.tiles').exists()).toBe(false)
		wrapper.unmount()
	})

	it('with the storage right, reads the storage and shows its card without the button of the owner, and reads no backup', async () => {
		const getRuns = vi.fn(() => Promise.resolve({ data: { data: [] } }))
		const snapraid = vi.fn(() => Promise.resolve({ data: { data: null } }))
		const unreadable = vi.fn(() => Promise.resolve({ data: { data: [] } }))
		const wrapper = strip({ getters: user(['storage']), getRuns, snapraid, unreadable })
		await settle()

		expect(snapraid).toHaveBeenCalled()
		// df runs on every ask of the unreadable mounts: the owner's only
		expect(unreadable).not.toHaveBeenCalled()
		expect(getRuns).not.toHaveBeenCalled()
		expect(wrapper.find('.panel.storage').exists()).toBe(true)
		expect(wrapper.find('.panel.storage .panel-action').exists()).toBe(false)
		expect(wrapper.find('.panel.backups').exists()).toBe(false)
		wrapper.unmount()
	})

	it('reads the unreadable mounts for the owner', async () => {
		const unreadable = vi.fn(() => Promise.resolve({ data: { data: [] } }))
		const wrapper = strip({ unreadable })
		await settle()

		expect(unreadable).toHaveBeenCalled()
		wrapper.unmount()
	})

	it('with the backups right, shows the last backup without the buttons of the owner', async () => {
		const getRuns = vi.fn(() => Promise.resolve({ data: { data: [] } }))
		const wrapper = strip({ getters: user(['backups']), getRuns, destinations: ['nas'] })
		await settle()

		expect(getRuns).toHaveBeenCalled()
		expect(wrapper.find('.panel.backups').exists()).toBe(true)
		expect(wrapper.find('.panel.backups .panel-action').exists()).toBe(false)
		expect(wrapper.find('.panel.storage').exists()).toBe(false)
		wrapper.unmount()
	})
})

// a session without the message bus: Home reads the load again into the store
it('follows the load read again into the store', async () => {
	const store = reactive({ getters: owner, state: { hardwareInfo } })
	const wrapper = strip({ store })
	store.state.hardwareInfo = { ...hardwareInfo, cpu: { ...hardwareInfo.cpu, percent: 88 }, mem: { ...hardwareInfo.mem, usedPercent: 7 } }
	await wrapper.vm.$nextTick()
	expect(wrapper.vm.cpu.percent).toBe(88)
	expect(wrapper.vm.mem.usedPercent).toBe(7)
	wrapper.unmount()
})

describe('the cards of the modules', () => {
	const admin = { canWrite: true, isAdmin: true, canReadModule: () => true }
	const entry = (name, extra = {}) => ({ name, title: `Title ${name}`, route: `/v1/${name.replace(/-/g, '_')}`, ...extra })
	const description = (extra = {}) => ({
		schema: 1,
		title: 'Wake machines',
		icon: 'network-outline',
		status: { level: 'warning', text: '1 asleep' },
		rows: [{ label: 'NAS', value: 'asleep', level: 'warning', action: { label: 'Wake', method: 'POST', path: '/wake', body: { mac: 'aa' } } }, { label: 'PC', level: 'ok' }],
		actions: [{ label: 'Wake all', method: 'POST', path: '/wake-all', confirm: 'Wake <b>all</b>?' }],
		link: { label: 'Open', path: '/ui' },
		...extra,
	})
	let confirm
	let toast
	let saved

	function cards(list, { descriptions = {}, getters = admin } = {}) {
		getCards.mockResolvedValue({ data: { data: { modules: list } } })
		getCard.mockImplementation((route) => {
			const answer = descriptions[route] ?? description()
			return typeof answer === 'number' ? Promise.reject(Object.assign(new Error('x'), { status: answer, data: null })) : Promise.resolve({ data: answer })
		})
		return strip({
			getters,
			buefy: { dialog: { confirm }, toast: { open: toast } },
			users: { getCustomStorage: () => Promise.resolve({ status: 200, data: { data: saved } }) },
		})
	}

	beforeEach(() => {
		confirm = vi.fn()
		toast = vi.fn()
		saved = []
		getCards.mockReset()
		getCard.mockReset()
		act.mockReset()
		act.mockResolvedValue({ data: { message: 'Sent' } })
	})

	const titles = wrapper => wrapper.findAll('.module-panel .panel-title').map(el => el.text())
	const ready = async () => {
		await settle()
		await settle()
	}

	it('draws a panel per card, after the others, in the anatomy of the panels', async () => {
		const wrapper = cards([entry('wake-on-lan', { foreign: true, repository: 'inkly/recasaos-wol' })])
		await ready()
		const panel = wrapper.find('.module-panel')
		expect(panel.classes()).toEqual(expect.arrayContaining(['widget', 'panel']))
		expect(panel.find('.panel-title').text()).toContain('Wake machines')
		expect(panel.find('.module-owner').text()).toBe('by inkly')
		expect(panel.find('.panel-chip').classes()).toContain('is-warning')
		expect(panel.find('.panel-chip').text()).toBe('1 asleep')
		const rows = panel.findAll('.panel-row')
		expect(rows[0].find('.panel-dot').classes()).toContain('is-warning')
		expect(rows[0].text()).toContain('NAS')
		expect(rows[0].find('.module-row-action').text()).toBe('Wake')
		expect(rows[1].find('.panel-dot').classes()).toContain('is-ok')
		expect(panel.find('.panel-foot button').text()).toBe('Wake all')
		const link = panel.find('.panel-foot a')
		expect(link.attributes()).toMatchObject({ href: '/v1/wake_on_lan/ui', target: '_blank', rel: 'noopener noreferrer' })
		// the last of the panels: only the settings of the widgets come after
		expect([...wrapper.find('.beta-aside').element.children].filter(el => el.matches('.panel')).at(-1)).toBe(panel.element)
		wrapper.unmount()
	})

	it('shows the text of a module as text', async () => {
		const wrapper = cards([entry('a')], { descriptions: { '/v1/a': description({ title: '<img src=x>', rows: [{ label: '<b>x</b>' }] }) } })
		await ready()
		expect(wrapper.find('.module-panel img').exists()).toBe(false)
		expect(wrapper.find('.module-panel').html()).not.toContain('<b>x</b>')
		wrapper.unmount()
	})

	it('hides a card that is hidden in the widgets settings, and follows the saved order', async () => {
		saved = [{ name: 'clock', show: true }, { name: 'module:b', show: true }, { name: 'module:a', show: false }, { name: 'module:c', show: true }]
		const wrapper = cards([entry('a'), entry('c'), entry('b'), entry('d')], { descriptions: { '/v1/a': description({ title: 'A' }), '/v1/b': description({ title: 'B' }), '/v1/c': description({ title: 'C' }), '/v1/d': description({ title: 'D' }) } })
		await ready()
		// d is not named in the saved choice: it goes last
		expect(titles(wrapper)).toEqual(['B', 'C', 'D'])
		wrapper.unmount()
	})

	it('draws no panel for a card that is only a link (its tile is in the app grid), and one for a card with a link and content', async () => {
		const wrapper = cards([entry('router-admin'), entry('a')], { descriptions: { '/v1/router_admin': { schema: 1, title: 'Router', link: { label: 'Open', path: '/' } }, '/v1/a': description({ title: 'A' }) } })
		await ready()
		expect(titles(wrapper)).toEqual(['A'])
		wrapper.unmount()
	})

	it('asks nothing and shows nothing for an account that is not the administrator', async () => {
		const wrapper = cards([entry('a')], { getters: { canWrite: false, isAdmin: false, canReadModule: () => true } })
		await ready()
		expect(getCards).not.toHaveBeenCalled()
		expect(getCard).not.toHaveBeenCalled()
		expect(wrapper.find('.module-panel').exists()).toBe(false)
		wrapper.unmount()
	})

	it('reads the list once, and each card twice at most (once to know it has a card, once to show it)', async () => {
		const wrapper = cards([entry('a'), entry('b')])
		await ready()
		expect(getCards).toHaveBeenCalledTimes(1)
		expect(getCard).toHaveBeenCalledTimes(4)
		wrapper.unmount()
	})

	it('shows no panel for a module whose card is a 404, a 401 or a refused description, and says unavailable for one that fails later', async () => {
		vi.useFakeTimers()
		const wrapper = cards([entry('a'), entry('b'), entry('tv-remote'), entry('good')], { descriptions: { '/v1/a': description({ evil: 1 }), '/v1/b': 404, '/v1/tv_remote': 401 } })
		await vi.advanceTimersByTimeAsync(10)
		await vi.advanceTimersByTimeAsync(10)
		expect(wrapper.findAll('.module-panel')).toHaveLength(1)
		getCard.mockRejectedValue(Object.assign(new Error('x'), { status: 502, data: null }))
		await vi.advanceTimersByTimeAsync(60000)
		expect(wrapper.find('.module-unavailable').text()).toBe('This card is unavailable for now')
		expect(wrapper.find('.module-panel .panel-chip').exists()).toBe(false)
		expect(wrapper.find('.module-panel .panel-foot').exists()).toBe(false)
		wrapper.unmount()
	})

	it('never asks for a card that is hidden in the widgets settings', async () => {
		saved = [{ name: 'module:a', show: false }]
		const wrapper = cards([entry('a'), entry('b')])
		await ready()
		expect(getCard.mock.calls.map(call => call[0]).filter(route => route === '/v1/a')).toEqual([])
		expect(getCard).toHaveBeenCalledWith('/v1/b')
		wrapper.unmount()
	})

	it('shows no card, and asks for none, when the saved settings cannot be read', async () => {
		getCards.mockResolvedValue({ data: { data: { modules: [entry('a')] } } })
		getCard.mockResolvedValue({ data: description() })
		const wrapper = strip({ getters: admin, users: { getCustomStorage: () => Promise.reject(new Error('down')) } })
		await ready()
		expect(getCard).not.toHaveBeenCalled()
		expect(wrapper.find('.module-panel').exists()).toBe(false)
		wrapper.unmount()
	})

	it('asks for no card before the saved settings are known', async () => {
		let settings
		getCards.mockResolvedValue({ data: { data: { modules: [entry('a')] } } })
		getCard.mockResolvedValue({ data: description() })
		const wrapper = strip({ getters: admin, users: { getCustomStorage: () => new Promise((resolve) => {
			settings = resolve
		}) } })
		await ready()
		expect(getCard).not.toHaveBeenCalled()
		expect(getCards).not.toHaveBeenCalled()
		settings({ status: 200, data: { data: [] } })
		await ready()
		expect(getCard).toHaveBeenCalled()
		wrapper.unmount()
	})

	it('sends nothing before the confirmation, once after it, and shows the answer as text', async () => {
		const wrapper = cards([entry('wake-on-lan')])
		await ready()
		await wrapper.find('.module-panel .panel-foot button').trigger('click')
		await wrapper.find('.module-panel .panel-foot button').trigger('click')
		expect(confirm).toHaveBeenCalledTimes(1)
		expect(confirm.mock.calls[0][0].message).toBe('Wake &lt;b&gt;all&lt;/b&gt;?')
		expect(act).not.toHaveBeenCalled()
		confirm.mock.calls[0][0].onConfirm()
		confirm.mock.calls[0][0].onConfirm()
		await settle()
		expect(act).toHaveBeenCalledTimes(1)
		expect(act).toHaveBeenCalledWith('/v1/wake_on_lan', '/v1/wake_on_lan/wake-all', {})
		expect(toast).toHaveBeenCalledWith({ message: 'Sent', type: 'is-success' })
		wrapper.unmount()
	})

	it('sends the action of a row with no confirmation, with its body', async () => {
		const wrapper = cards([entry('wake-on-lan')])
		await ready()
		await wrapper.find('.module-row-action').trigger('click')
		expect(confirm).not.toHaveBeenCalled()
		expect(act).toHaveBeenCalledWith('/v1/wake_on_lan', '/v1/wake_on_lan/wake', { mac: 'aa' })
		wrapper.unmount()
	})
})

describe('the API widgets on the new dashboard', () => {
	const admin = { canWrite: true, isAdmin: true, canReadModule: () => true }
	const listed = (id, name) => ({ id, base: 'https://example.org', recipe: { name }, inputs_set: {}, error: '' })
	const text = value => ({ kind: 'text', text: value })
	const card = (extra = {}) => ({ title: 'Router', icon: 'network-outline', status: { value: text('UP'), level: 'ok' }, rows: [{ label: 'Clients', value: { kind: 'number', number: 12 } }], layout: 'rows', more: 0, link: 'https://router.example/', refresh: 300, ...extra })
	let saved
	let cardsOf

	function widgets(list, { getters = admin, modules = [], getCustomStorage } = {}) {
		listWidgets.mockResolvedValue({ widgets: list })
		getCards.mockResolvedValue({ data: { data: { modules } } })
		getCard.mockResolvedValue({ data: { schema: 1, title: 'Module', rows: [{ label: 'A' }] } })
		widgetCard.mockImplementation((id) => {
			const answer = cardsOf[id] ?? card()
			return typeof answer === 'number' ? Promise.reject(Object.assign(new Error('refused'), { status: answer })) : Promise.resolve(answer)
		})
		return strip({ getters, users: { getCustomStorage: getCustomStorage || (() => Promise.resolve({ status: 200, data: { data: saved } })) } })
	}

	beforeEach(() => {
		saved = []
		cardsOf = {}
		listWidgets.mockReset()
		widgetCard.mockReset()
		getCards.mockReset()
		getCard.mockReset()
	})

	const titles = wrapper => wrapper.findAll('.module-panel .panel-title').map(el => el.text())
	const ready = async () => {
		await settle()
		await settle()
		await settle()
	}

	it('draws a widget as a panel: its chip, its rows and a link in a new tab, and no button', async () => {
		const wrapper = widgets([listed('ab12cd34', 'My router')])
		await ready()
		expect(widgetCard).toHaveBeenCalledWith('ab12cd34')
		const panel = wrapper.find('.module-panel')
		expect(panel.find('.panel-title').text()).toBe('Router')
		expect(panel.find('.panel-chip').text()).toBe('UP')
		expect(panel.find('.panel-chip').classes()).toContain('is-ok')
		expect(panel.find('.panel-row').text()).toContain('Clients')
		expect(panel.find('.module-value').text()).toBe('12')
		expect(panel.find('.panel-body').classes()).not.toContain('is-figures')
		expect(panel.find('[role="progressbar"]').exists()).toBe(false)
		expect(panel.find('.module-more').exists()).toBe(false)
		expect(panel.find('a.panel-action').attributes()).toMatchObject({ href: 'https://router.example/', target: '_blank', rel: 'noopener noreferrer' })
		expect(panel.findAll('button')).toHaveLength(0)
		wrapper.unmount()
	})

	it('draws the figures, a bar under a row that has one, and how many rows were left out', async () => {
		cardsOf.ab12cd34 = card({ layout: 'figures', more: 3, rows: [{ label: 'CPU', value: { kind: 'percent', number: 42 }, level: 'warning', bar: 42 }, { label: 'Up', value: { kind: 'duration', number: 90000 } }] })
		const wrapper = widgets([listed('ab12cd34', 'My router')])
		await ready()
		const panel = wrapper.find('.module-panel')
		expect(panel.find('.panel-body').classes()).toContain('is-figures')
		expect(panel.findAll('.panel-row')).toHaveLength(2)
		const bars = panel.findAll('[role="progressbar"]')
		expect(bars).toHaveLength(1)
		expect(bars[0].attributes()).toMatchObject({ 'aria-valuenow': '42', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-label': 'CPU' })
		expect(bars[0].classes()).toContain('is-warning')
		expect(bars[0].find('span').attributes('style')).toContain('width: 42%')
		expect(panel.find('.module-more').text()).toBe('+3')
		wrapper.unmount()
	})

	it('shows what a widget says as text', async () => {
		cardsOf.ab12cd34 = card({ title: '<img src=x>', status: { value: text('<img src=x>'), level: 'info' }, rows: [{ label: '<b>x</b>', value: text('<img src=x>') }] })
		const wrapper = widgets([listed('ab12cd34', 'My router')])
		await ready()
		const panel = wrapper.find('.module-panel')
		expect(panel.find('img').exists()).toBe(false)
		expect(panel.find('.panel-row b').exists()).toBe(false)
		expect(panel.find('.module-value').text()).toBe('<img src=x>')
		wrapper.unmount()
	})

	it('draws a widget that is only a link: it is never a tile of the app grid', async () => {
		cardsOf.ab12cd34 = { title: 'Router', link: 'https://router.example/' }
		const wrapper = widgets([listed('ab12cd34', 'My router')])
		await ready()
		expect(titles(wrapper)).toEqual(['Router'])
		expect(wrapper.find('.module-panel a.panel-action').exists()).toBe(true)
		wrapper.unmount()
	})

	it('never asks for a widget that is hidden in the widgets settings', async () => {
		saved = [{ name: 'custom:ab12cd34', show: false }]
		const wrapper = widgets([listed('ab12cd34', 'Hidden'), listed('zz99zz99', 'Shown')])
		await ready()
		expect(widgetCard.mock.calls.map(call => call[0])).toEqual(['zz99zz99'])
		expect(wrapper.findAll('.module-panel')).toHaveLength(1)
		wrapper.unmount()
	})

	it('follows the saved order among the panels, and puts a widget that was never ordered after them', async () => {
		saved = [{ name: 'clock', show: true }, { name: 'custom:bbbbbbbb', show: true }, { name: 'module:m', show: true }, { name: 'custom:aaaaaaaa', show: true }]
		cardsOf = { aaaaaaaa: card({ title: 'A' }), bbbbbbbb: card({ title: 'B' }), cccccccc: card({ title: 'C' }) }
		const wrapper = widgets([listed('cccccccc', 'c'), listed('aaaaaaaa', 'a'), listed('bbbbbbbb', 'b')], { modules: [{ name: 'm', title: 'M', route: '/v1/m' }] })
		await ready()
		expect(titles(wrapper)).toEqual(['B', 'Module', 'A', 'C'])
		wrapper.unmount()
	})

	it('shows no widget, and asks for none, when the saved settings cannot be read', async () => {
		const wrapper = widgets([listed('ab12cd34', 'My router')], { getCustomStorage: () => Promise.reject(new Error('down')) })
		await ready()
		expect(widgetCard).not.toHaveBeenCalled()
		expect(wrapper.find('.module-panel').exists()).toBe(false)
		wrapper.unmount()
	})

	it('asks nothing and shows nothing for an account that is not the administrator', async () => {
		const wrapper = widgets([listed('ab12cd34', 'My router')], { getters: { canWrite: false, isAdmin: false, canReadModule: () => true } })
		await ready()
		expect(listWidgets).not.toHaveBeenCalled()
		expect(widgetCard).not.toHaveBeenCalled()
		expect(wrapper.find('.module-panel').exists()).toBe(false)
		wrapper.unmount()
	})

	it('says a widget is unavailable under its own name when its read failed, and takes away one that is gone', async () => {
		cardsOf = { ab12cd34: { error: 'timeout' }, zz99zz99: 404, yy88yy88: 500 }
		const wrapper = widgets([listed('ab12cd34', 'My router'), listed('zz99zz99', 'Gone'), listed('yy88yy88', 'Down')])
		await ready()
		expect(titles(wrapper)).toEqual(['My router', 'Down'])
		expect(wrapper.findAll('.module-unavailable').map(el => el.text())).toEqual(['This card is unavailable for now', 'This card is unavailable for now'])
		expect(wrapper.find('.module-panel .panel-chip').exists()).toBe(false)
		expect(wrapper.find('.module-panel .panel-foot').exists()).toBe(false)
		wrapper.unmount()
	})

	it('reads the saved choice again when the widgets change: a widget hidden elsewhere leaves', async () => {
		const wrapper = widgets([listed('ab12cd34', 'My router')])
		await ready()
		expect(titles(wrapper)).toEqual(['Router'])
		saved = [{ name: 'custom:ab12cd34', show: false }]
		// what the event API_WIDGETS_CHANGED calls
		wrapper.vm.apiWidgetsChanged()
		await ready()
		expect(titles(wrapper)).toEqual([])
		wrapper.unmount()
	})
})

describe('the backups panel during a rebuild', () => {
	it('says a rebuild is open and opens it', async () => {
		const open = vi.fn()
		const wrapper = strip({ operations: [{ app: 'casaos-system', kind: 'rebuild' }], buefy: { modal: { open } } })
		await settle()

		const panel = wrapper.find('.backups')
		expect(panel.text()).toContain('A rebuild of this box is open.')
		// with no slot to tell, the note is the line of its node
		expect(panel.findAll('.thread-node')[1].find('.thread-text').text()).toBe('A rebuild of this box is open.')
		await panel.findAll('button').find(b => b.text().includes('See the rebuild')).trigger('click')
		expect(open).toHaveBeenCalledTimes(1)
	})

	it('says it under the next slot when there is one, in small', async () => {
		vi.useFakeTimers({ toFake: ['Date'] })
		vi.setSystemTime(new Date('2026-11-07T02:02:00Z'))
		const schedule = { app: 'blog', destination: 'nas', every: 'daily', at: '03:00', enabled: true, last_run: '2026-11-06T02:00:00Z', last_slot: '2026-11-07T03:00:00+01:00', next_slot: '2026-11-08T03:00:00+01:00' }
		const wrapper = strip({ operations: [{ app: 'casaos-system', kind: 'rebuild' }], getSchedules: () => Promise.resolve({ data: { data: [schedule] } }) })
		await settle()

		const node = wrapper.findAll('.backups .thread-node').at(-1)
		expect(node.find('.thread-text').text()).toContain('Next:')
		expect(node.find('.tile-detail').text()).toBe('A rebuild of this box is open.')
	})

	it('says nothing without one', async () => {
		const wrapper = strip({ operations: [{ app: 'seerr', kind: 'backup' }] })
		await settle()
		expect(wrapper.find('.backups').text()).not.toContain('rebuild')
	})
})

describe('the layout of the new dashboard, and its window', () => {
	const admin = { canWrite: true, isAdmin: true, canReadModule: () => true }
	const listed = (id, name) => ({ id, base: 'https://example.org', recipe: { name }, inputs_set: {}, error: '' })
	const modules = [{ name: 'm', title: 'M', route: '/v1/m' }, { name: 'h', title: 'H', route: '/v1/h' }]
	const own = ['home:cpu', 'home:mem', 'home:storage', 'home:net', 'home:backup', 'home:attention']
	let saved
	let written

	function home({ toast = vi.fn(), set, compactTiles = true, getters = admin, state = {}, slots } = {}) {
		listWidgets.mockResolvedValue({ widgets: [listed('aaaaaaaa', 'a'), listed('bbbbbbbb', '')] })
		getCards.mockResolvedValue({ data: { data: { modules } } })
		getCard.mockResolvedValue({ data: { schema: 1, title: 'Module', rows: [{ label: 'A' }] } })
		widgetCard.mockResolvedValue({ title: 'W', icon: 'network-outline', rows: [], layout: 'rows', more: 0, refresh: 300 })
		const open = vi.fn()
		const wrapper = strip({ compactTiles, slots, store: { getters, state: { hardwareInfo, searchEngineSwitch: true, ...state } }, buefy: { toast: { open: toast }, modal: { open } }, users: {
			getCustomStorage: () => Promise.resolve(saved === '' ? { status: 200, data: '' } : { status: 200, data: { data: saved } }),
			setCustomStorage: set || ((key, list) => {
				written = list
				saved = JSON.parse(JSON.stringify(list))
				return Promise.resolve({ data: { success: 200, data: list } })
			}),
		} })
		// the window as the strip opens it: what it is given, and what its Save hands back
		const window = async () => {
			open.mockClear()
			await wrapper.vm.openLayout()
			return open.mock.calls[0][0]
		}
		return { wrapper, toast, window }
	}
	const ready = async () => {
		for (let i = 0; i < 4; i++)
			await settle()
	}
	const placed = cards => cards.map(card => [card.name, card.show, card.zone])
	const plain = layout => layout.map(({ name, show, zone }) => ({ name, show, zone }))
	const labels = wrapper => wrapper.findAll('.tiles .tile-label').map(label => label.text())

	beforeEach(() => {
		written = null
		for (const mock of [listWidgets, widgetCard, getCards, getCard])
			mock.mockReset()
	})

	it('lists the home\'s own cards first, then the cards and the API widgets in the saved order, a hidden card that was never read too, and no widget of the classic home', async () => {
		saved = [{ name: 'clock', show: true }, { name: 'custom:bbbbbbbb', show: false }, { name: 'module:h', show: false }, { name: 'custom:aaaaaaaa', show: true }]
		const { wrapper, window } = home()
		await ready()
		// the hidden card is not asked for
		expect(getCard).not.toHaveBeenCalledWith('/v1/h')
		const { props } = await window()
		expect(placed(props.cards)).toEqual([
			...own.slice(0, 5).map(name => [name, true, 'top']),
			['home:attention', true, 'side'],
			['custom:bbbbbbbb', false, 'side'],
			['module:h', false, 'side'],
			['custom:aaaaaaaa', true, 'side'],
			['module:m', true, 'side'],
		])
		// a widget without a name is called by its id; what needs attention cannot be hidden, a widget can be a chip
		const card = name => props.cards.find(item => item.name === name)
		expect(card('module:h')).toMatchObject({ title: 'H', pack: 'casa', zones: ['side', 'below'], pinned: false })
		expect(card('custom:bbbbbbbb')).toMatchObject({ title: 'bbbbbbbb', zones: ['bar', 'side', 'below'] })
		expect(card('custom:aaaaaaaa')).toMatchObject({ title: 'a', icon: 'network-outline' })
		expect(card('home:attention')).toMatchObject({ title: 'Needs attention', pinned: true })
		expect(card('home:net')).toMatchObject({ title: 'Network', zones: ['top', 'side', 'below'] })
		expect(props).toMatchObject({ searchBar: true, unread: false })
		// nothing was written by looking
		expect(written).toBe(null)
		wrapper.unmount()
	})

	it('saves a layout over the choice as the box has it now, keeps the classic widgets where they were, and reads the card that is shown again', async () => {
		saved = [{ name: 'clock', show: true }, { name: 'module:h', show: false }, { name: 'cpu', show: false }, { name: 'custom:aaaaaaaa', show: true }]
		const { wrapper, window } = home()
		await ready()
		const { props, events } = await window()
		// written elsewhere meanwhile: the clock is hidden now
		saved = saved.map(item => item.name === 'clock' ? { ...item, show: false } : item)
		const order = ['custom:aaaaaaaa', 'module:h', 'module:m', 'custom:bbbbbbbb']
		const layout = [...plain(props.cards).filter(card => card.name.startsWith('home:')), ...order.map(name => ({ name, show: name !== 'custom:bbbbbbbb', zone: 'side' }))]
		events.save({ layout, searchBar: true })
		await ready()
		// the whole list: each classic widget after the one it came after, the clock as it was written meanwhile
		expect(written).toEqual([
			{ name: 'clock', show: false },
			...own.map(name => ({ name, show: true })),
			{ name: 'custom:aaaaaaaa', show: true },
			{ name: 'module:h', show: true },
			{ name: 'cpu', show: false },
			{ name: 'module:m', show: true },
			{ name: 'custom:bbbbbbbb', show: false },
		])
		expect(getCard).toHaveBeenCalledWith('/v1/h')
		expect(wrapper.findAll('.module-panel')).toHaveLength(3)
		// the search bar did not change: nothing is said of it
		expect(wrapper.emitted('searchBarChange')).toBeUndefined()
		wrapper.unmount()
	})

	// the widgets of `home()` are listed as the core lists them (id, base, recipe, inputs_set, error): nothing there names an app
	it('places a widget the box lists on the Compose app chosen in the window, keeps it with the account, and another browser draws it there', async () => {
		saved = []
		const { wrapper, window } = home({ state: { user: { id: 44 } } })
		await ready()
		await wrapper.setProps({ composeApps: [{ name: 'photos', title: 'Immich' }] })
		expect(wrapper.vm.appWidgets).toEqual([])
		const { props, events } = await window()
		expect(props.apps).toEqual([{ name: 'photos', title: 'Immich' }])
		await events.save({ layout: plain(props.cards), targets: { ...props.targets, 'custom:aaaaaaaa': 'photos' }, searchBar: true })
		await ready()
		expect(written.find(item => item.name === 'custom:aaaaaaaa')).toEqual({ name: 'custom:aaaaaaaa', show: true, app: 'photos' })
		expect(written.find(item => item.name === 'custom:bbbbbbbb')).toEqual({ name: 'custom:bbbbbbbb', show: true })
		expect(wrapper.vm.appWidgets.map(widget => [widget.name, widget.appName, widget.view])).toEqual([['custom:aaaaaaaa', 'photos', 'detail']])
		expect(wrapper.vm.panelCards.map(card => card.name)).not.toContain('custom:aaaaaaaa')
		expect(localStorage.length).toBe(0)
		wrapper.unmount()

		// another browser: nothing of its own, the account's layout only
		const other = home({ state: { user: { id: 44 } } }).wrapper
		await ready()
		await other.setProps({ composeApps: [{ name: 'photos', title: 'Immich' }] })
		expect(other.vm.appWidgets.map(widget => [widget.name, widget.appName])).toEqual([['custom:aaaaaaaa', 'photos']])
		// the app is gone for a while: the widget is drawn on its own, and the place is kept
		await other.setProps({ composeApps: [] })
		expect(other.vm.appWidgets).toEqual([])
		expect(other.vm.configuredTargets['custom:aaaaaaaa']).toBe('photos')
		other.unmount()
	})

	it('keeps how an app\'s card shows its widgets with the account; a refused save draws what is kept', async () => {
		saved = [{ name: 'custom:aaaaaaaa', show: true, app: 'photos' }]
		const { wrapper } = home({ state: { user: { id: 44 } } })
		await ready()
		await wrapper.setProps({ composeApps: [{ name: 'photos' }] })
		await wrapper.vm.setAppView('photos', 'off')
		await ready()
		expect(written.find(item => item.name === 'custom:aaaaaaaa')).toEqual({ name: 'custom:aaaaaaaa', show: true, app: 'photos', view: 'off' })
		wrapper.unmount()

		const set = vi.fn(() => Promise.resolve({ data: { success: 500 } }))
		const other = home({ state: { user: { id: 44 } }, set }).wrapper
		await ready()
		await other.setProps({ composeApps: [{ name: 'photos' }] })
		expect(other.vm.appWidgets[0].view).toBe('off')
		const choosing = other.vm.setAppView('photos', 'compact')
		expect(other.vm.appWidgets[0].view).toBe('compact')
		await choosing
		expect(set).toHaveBeenCalledTimes(1)
		expect(other.vm.appWidgets[0].view).toBe('off')
		// two choices on their way, both refused: the card shows what the account keeps, not the first unsaved one
		await Promise.all([other.vm.setAppView('photos', 'compact'), other.vm.setAppView('photos', 'detail')])
		expect(other.vm.appWidgets[0].view).toBe('off')
		// the first one being written when the second is chosen, then written; the second refused: the card shows the first, as the
		// account does
		let write
		set.mockImplementationOnce((key, list) => new Promise((resolve) => {
			write = () => {
				saved = JSON.parse(JSON.stringify(list))
				resolve({ data: { success: 200, data: list } })
			}
		}))
		const first = other.vm.setAppView('photos', 'compact')
		await ready()
		const second = other.vm.setAppView('photos', 'detail')
		write()
		await Promise.all([first, second])
		expect(saved.find(item => item.name === 'custom:aaaaaaaa').view).toBe('compact')
		expect(other.vm.appWidgets[0].view).toBe('compact')
		other.unmount()

		// the account says detail (no `view`): a browser that kept another view for the app does not take it
		saved = [{ name: 'custom:aaaaaaaa', show: true, app: 'photos' }]
		localStorage.setItem('app-readings:44:photos', 'off')
		const third = home({ state: { user: { id: 44 } } }).wrapper
		await ready()
		await third.setProps({ composeApps: [{ name: 'photos' }] })
		expect(third.vm.appWidgets[0].view).toBe('detail')
		third.unmount()
		localStorage.clear()
	})

	it('hands the card of an app in its slot the widgets placed on it, and keeps the view chosen there', async () => {
		// a widget deleted elsewhere keeps its entry: its view must not pin the app's
		saved = [{ name: 'custom:aaaaaaaa', show: true, app: 'photos' }, { name: 'custom:zzzzzzzz', show: true, app: 'photos', view: 'off' }]
		const slots = { default: ({ appWidgets }) => appWidgets.length ? h(AppReadings, { app: 'photos', widgets: appWidgets }) : null }
		const { wrapper } = home({ state: { user: { id: 44 } }, slots })
		await ready()
		await wrapper.setProps({ composeApps: [{ name: 'photos' }] })
		await ready()
		const card = wrapper.findComponent(AppReadings)
		expect(card.classes()).toContain('is-detailed')
		await card.get('[title="Hide"]').trigger('click')
		await ready()
		expect(written.find(item => item.name === 'custom:aaaaaaaa')).toEqual({ name: 'custom:aaaaaaaa', show: true, app: 'photos', view: 'off' })
		expect(card.find('dl').exists()).toBe(false)
		await card.get('[title="Details"]').trigger('click')
		await ready()
		expect(written.find(item => item.name === 'custom:aaaaaaaa')).toEqual({ name: 'custom:aaaaaaaa', show: true, app: 'photos' })
		expect(card.classes()).toContain('is-detailed')
		wrapper.unmount()
	})

	it('makes a view change when its turn comes, so a placement being written just before is kept', async () => {
		saved = [{ name: 'custom:aaaaaaaa', show: true }, { name: 'custom:bbbbbbbb', show: true, app: 'speed' }]
		let write
		const set = vi.fn((key, list) => new Promise((resolve) => {
			write = () => {
				saved = JSON.parse(JSON.stringify(list))
				resolve({ data: { success: 200, data: list } })
			}
		}))
		const { wrapper, window } = home({ state: { user: { id: 44 } }, set })
		await ready()
		await wrapper.setProps({ composeApps: [{ name: 'photos' }, { name: 'speed' }] })
		const { props, events } = await window()
		const placing = events.save({ layout: plain(props.cards), targets: { ...props.targets, 'custom:aaaaaaaa': 'photos' }, searchBar: true })
		await ready()
		// the placement is being written when the other app's view is chosen
		const choosing = wrapper.vm.setAppView('speed', 'compact')
		write()
		await ready()
		write()
		await Promise.all([placing, choosing])
		expect(saved.filter(item => item.name.startsWith('custom:'))).toEqual([
			{ name: 'custom:aaaaaaaa', show: true, app: 'photos' },
			{ name: 'custom:bbbbbbbb', show: true, app: 'speed', view: 'compact' },
		])

		// a placement still waiting behind another write when a view is chosen: written too, in turn
		const earlier = wrapper.vm.setAppView('speed', 'off')
		await ready()
		const again = await window()
		const waiting = again.events.save({ layout: plain(again.props.cards), targets: { ...again.props.targets, 'custom:aaaaaaaa': 'speed' }, searchBar: true })
		const later = wrapper.vm.setAppView('speed', 'compact')
		for (let i = 0; i < 3; i++) {
			write()
			await ready()
		}
		await Promise.all([earlier, waiting, later])
		expect(saved.filter(item => item.name.startsWith('custom:'))).toEqual([
			{ name: 'custom:aaaaaaaa', show: true, app: 'speed', view: 'compact' },
			{ name: 'custom:bbbbbbbb', show: true, app: 'speed', view: 'compact' },
		])
		wrapper.unmount()
	})

	it('keeps a newer choice of the same view when an older one is refused, says each refusal, and writes nothing from a layout it could not read again', async () => {
		// an app named like a property of every object has its own view
		saved = [{ name: 'custom:aaaaaaaa', show: true, app: 'constructor', view: 'off' }]
		let refuse
		const set = vi.fn(() => Promise.resolve({ data: { success: 500 } }))
		set.mockImplementationOnce(() => new Promise((resolve) => {
			refuse = () => resolve({ data: { success: 500 } })
		}))
		const { wrapper, toast } = home({ state: { user: { id: 44 } }, set })
		await ready()
		await wrapper.setProps({ composeApps: [{ name: 'constructor' }] })
		expect(wrapper.vm.appWidgets[0].view).toBe('off')

		const first = wrapper.vm.setAppView('constructor', 'compact')
		await ready()
		const between = wrapper.vm.setAppView('constructor', 'detail')
		const last = wrapper.vm.setAppView('constructor', 'compact')
		// the layout cannot be read meanwhile: the changes still waiting write nothing
		wrapper.vm.savedWidgets = false
		refuse()
		await first
		expect(wrapper.vm.viewsChosen.constructor.view).toBe('compact')
		await Promise.all([between, last])
		expect(set).toHaveBeenCalledTimes(1)
		expect(toast).toHaveBeenCalledTimes(3)
		wrapper.unmount()
	})

	it('takes over what an earlier build kept in this browser, and forgets it only once the account has it', async () => {
		saved = []
		localStorage.setItem('dashboard-app-widgets:44', JSON.stringify({ 'custom:aaaaaaaa': 'photos' }))
		localStorage.setItem('app-readings:44:photos', 'compact')
		// a widget the box does not list (any more, or yet), and an app no widget is on: the save says nothing of them
		localStorage.setItem('dashboard-app-widgets:44', JSON.stringify({ 'custom:aaaaaaaa': 'photos', 'custom:cccccccc': 'speed' }))
		localStorage.setItem('app-readings:44:speed', 'off')
		const set = vi.fn(() => Promise.resolve({ data: { success: 500 } }))
		const refused = home({ state: { user: { id: 44 } }, set })
		await ready()
		await refused.wrapper.setProps({ composeApps: [{ name: 'photos' }] })
		expect(refused.wrapper.vm.appWidgets.map(widget => [widget.appName, widget.view])).toEqual([['photos', 'compact']])
		let opened = await refused.window()
		expect(opened.props.targets['custom:aaaaaaaa']).toBe('photos')
		await opened.events.save({ layout: plain(opened.props.cards), targets: opened.props.targets, searchBar: true })
		await ready()
		expect(localStorage.getItem('dashboard-app-widgets:44')).not.toBe(null)
		refused.wrapper.unmount()

		const { wrapper, window } = home({ state: { user: { id: 44 } } })
		await ready()
		await wrapper.setProps({ composeApps: [{ name: 'photos' }] })
		opened = await window()
		await opened.events.save({ layout: plain(opened.props.cards), targets: opened.props.targets, searchBar: true })
		await ready()
		expect(written.find(item => item.name === 'custom:aaaaaaaa')).toEqual({ name: 'custom:aaaaaaaa', show: true, app: 'photos', view: 'compact' })
		expect(localStorage.getItem('app-readings:44:photos')).toBe(null)
		expect(JSON.parse(localStorage.getItem('dashboard-app-widgets:44'))).toEqual({ 'custom:cccccccc': 'speed' })
		expect(localStorage.getItem('app-readings:44:speed')).toBe('off')
		expect(wrapper.vm.appWidgets.map(widget => [widget.appName, widget.view])).toEqual([['photos', 'compact']])
		wrapper.unmount()
		localStorage.clear()
	})

	it('saves two widgets below apps when the first read returns an empty success envelope', async () => {
		saved = []
		const { wrapper, window, toast } = home()
		await ready()
		const { props, events } = await window()
		const names = ['custom:aaaaaaaa', 'custom:bbbbbbbb']
		wrapper.vm.$api.users.getCustomStorage = () => Promise.resolve({ status: 200, data: { success: 200, data: '' } })
		const layout = plain(props.cards).map(card => names.includes(card.name) ? { ...card, zone: 'below' } : card)
		await events.save({ layout, searchBar: true })
		await ready()
		expect(toast).not.toHaveBeenCalled()
		expect(written.filter(card => card.zone === 'below').map(card => card.name)).toEqual(names)
		wrapper.unmount()
	})

	it('says that a layout could not be saved and keeps the saved one; writes nothing when the saved one cannot be read', async () => {
		saved = [{ name: 'custom:aaaaaaaa', show: true }]
		const set = vi.fn(() => Promise.resolve({ data: { success: 500 } }))
		const { wrapper, toast, window } = home({ set })
		await ready()
		const { props, events } = await window()
		const before = placed(props.cards)
		events.save({ layout: [...plain(props.cards)].reverse(), searchBar: true, targets: { 'custom:aaaaaaaa': 'photos' } })
		await ready()
		expect(wrapper.vm.configuredTargets['custom:aaaaaaaa']).toBe('')
		expect(set).toHaveBeenCalledTimes(1)
		expect(toast).toHaveBeenCalledTimes(1)
		expect(placed(wrapper.vm.layoutCards)).toEqual(before)

		// what the box has is not a list: nothing goes over it
		saved = { broken: true }
		events.save({ layout: [...plain(props.cards)].reverse(), searchBar: true })
		await ready()
		expect(set).toHaveBeenCalledTimes(1)
		expect(toast).toHaveBeenCalledTimes(2)
		// what is not a list is not a choice
		wrapper.vm.widgetsChanged(new Event('change'))
		await ready()
		expect(toast).toHaveBeenCalledTimes(2)
		wrapper.unmount()
	})

	it('writes the last of two layouts saved one upon the other, and keeps a card that is shown again in the window while it is read', async () => {
		saved = [{ name: 'module:h', show: false }, { name: null }, { name: 'custom:aaaaaaaa', show: true }]
		const { wrapper, window } = home()
		await ready()
		const { props, events } = await window()
		getCard.mockImplementation(route => route === '/v1/h' ? new Promise(() => {}) : Promise.resolve({ data: { schema: 1, title: 'Module', rows: [{ label: 'A' }] } }))
		const homes = plain(props.cards).filter(card => card.name.startsWith('home:'))
		const list = show => [...homes, { name: 'module:h', show, zone: 'side' }, { name: 'custom:aaaaaaaa', show: false, zone: 'side' }, { name: 'module:m', show: true, zone: 'below' }, { name: 'custom:bbbbbbbb', show: true, zone: 'bar' }]
		events.save({ layout: list(false), searchBar: true })
		events.save({ layout: list(true), searchBar: true })
		await ready()
		// the entry without a name is dropped; a zone is written only when it is not the card's own, a chip as its size
		expect(written).toEqual([...own.map(name => ({ name, show: true })), { name: 'module:h', show: true }, { name: 'custom:aaaaaaaa', show: false }, { name: 'module:m', show: true, zone: 'below' }, { name: 'custom:bbbbbbbb', show: true, size: 'compact' }])
		expect(getCard).toHaveBeenCalledWith('/v1/h')
		expect(placed((await window()).props.cards)).toEqual(placed(list(true)))
		wrapper.unmount()
	})

	it('passes the search bar switch up when it changed, and tells the window when the saved choice cannot be read', async () => {
		saved = ''
		const { wrapper, window } = home()
		await ready()
		const { props, events } = await window()
		events.save({ layout: plain(props.cards), searchBar: false })
		expect(wrapper.emitted('searchBarChange')).toEqual([[false]])
		wrapper.unmount()

		const open = vi.fn()
		const unread = strip({ getters: { canWrite: false, isAdmin: false, canReadModule: () => true }, buefy: { modal: { open } } })
		await ready()
		await unread.vm.openLayout()
		expect(open.mock.calls[0][0].props.unread).toBe(true)
		unread.unmount()
	})

	it('draws the tiles of the top row in the saved order, without the hidden one, and writes nothing by itself', async () => {
		saved = [{ name: 'home:backup', show: true }, { name: 'home:mem', show: false }, { name: 'home:net', show: true }, { name: 'home:cpu', show: true }, { name: 'home:storage', show: true }]
		const { wrapper } = home()
		await ready()
		expect(labels(wrapper)).toEqual(['Backups', 'Network', 'CPU', 'Storage'])
		expect(written).toBe(null)
		wrapper.unmount()
	})

	it('gives the cards of the top row their order, and shares the row out when it is not the five as they come', async () => {
		saved = [{ name: 'home:net', show: true }, { name: 'home:mem', show: false }, { name: 'home:cpu', show: true }, { name: 'home:storage', show: true }, { name: 'home:backup', show: true }]
		const { wrapper } = home({ compactTiles: false })
		await ready()
		expect(wrapper.findAll('.metric-cards > .metric-card').map(card => card.attributes('data-key'))).toEqual(['net', 'cpu', 'storage', 'backup'])
		expect(wrapper.find('.metric-cards').classes()).toContain('is-chosen')
		wrapper.unmount()

		// untouched, the row is the one of before
		saved = []
		const before = home({ compactTiles: false })
		await ready()
		expect(before.wrapper.findAll('.metric-cards > .metric-card').map(card => card.attributes('data-key'))).toEqual(['cpu', 'mem', 'storage', 'net', 'backup'])
		expect(before.wrapper.find('.metric-cards').classes()).not.toContain('is-chosen')
		before.wrapper.unmount()
	})

	it('marks only API panels for the responsive layout below apps', async () => {
		saved = ['custom:aaaaaaaa', 'module:m'].map(name => ({ name, show: true, zone: 'below' }))
		const { wrapper } = home({ compactTiles: false })
		await ready()
		expect(wrapper.findAll('.beta-below .module-panel')).toHaveLength(2)
		expect(wrapper.findAll('.beta-below .api-panel')).toHaveLength(1)
		wrapper.unmount()
	})

	it('draws a card in the zone it was moved to, and the same card as on top: the storage and the backups in the left column, a measure under the apps', async () => {
		saved = [{ name: 'home:attention', show: true }, { name: 'home:storage', show: true, zone: 'side' }, { name: 'home:backup', show: true, zone: 'side' }, { name: 'home:cpu', show: true, zone: 'below' }, { name: 'module:m', show: true, zone: 'below' }]
		const { wrapper } = home({ compactTiles: false })
		await ready()
		// none of the three is on top any more
		expect(wrapper.findAll('.health-strip-beta > .metric-cards > .metric-card').map(card => card.attributes('data-key'))).toEqual(['net', 'mem'])
		// the cards of the top row, not the panels of before
		expect(wrapper.findAll('.beta-aside .metric-card').map(card => card.attributes('data-key'))).toEqual(['storage', 'backup'])
		expect(wrapper.find('.beta-aside .panel.storage').exists()).toBe(false)
		expect(wrapper.find('.beta-aside .panel.backups').exists()).toBe(false)
		expect(wrapper.findAll('.beta-aside > *').map(el => el.classes().find(name => ['attention', 'metric-cards', 'module-panel'].includes(name)))).toEqual(['attention', 'metric-cards', 'metric-cards', 'module-panel', 'module-panel', 'module-panel'])
		expect(wrapper.find('.beta-below .metric-card').attributes('data-key')).toBe('cpu')
		expect(wrapper.findAll('.beta-below .module-panel')).toHaveLength(1)
		// the apps are between the column and the row under them
		expect([...wrapper.find('.beta-body').element.children].map(el => el.className)).toEqual(['beta-aside', 'beta-main', 'beta-below'])
		wrapper.unmount()
	})

	// an account that is not the administrator reads no list of cards: its layout is read all the same, when the page opens
	it('keeps the panel of the drives for a reader who moves the storage, whose card would open nothing, and gives them the card of the backups', async () => {
		saved = [{ name: 'home:storage', show: true, zone: 'side' }, { name: 'home:backup', show: true, zone: 'below' }]
		const { wrapper } = home({ compactTiles: false, getters: { canWrite: false, isAdmin: false, canReadModule: () => true } })
		await ready()
		expect(wrapper.find('.beta-aside .panel.storage').exists()).toBe(true)
		expect(wrapper.findAll('.beta-aside .metric-card')).toHaveLength(0)
		expect(wrapper.find('.beta-below .metric-card').attributes('data-key')).toBe('backup')
		wrapper.unmount()
	})

	it('draws the moved storage as its card with the compact tiles too, and leaves the backups panel beside the tile that stays on top', async () => {
		saved = [{ name: 'home:attention', show: true }, { name: 'home:storage', show: true, zone: 'side' }]
		const { wrapper } = home()
		await ready()
		expect(labels(wrapper)).toEqual(['CPU', 'Memory', 'Network', 'Backups'])
		expect(wrapper.find('.beta-aside .metric-card').attributes('data-key')).toBe('storage')
		expect(wrapper.find('.beta-aside .panel.storage').exists()).toBe(false)
		expect(wrapper.find('.beta-aside .panel.backups').exists()).toBe(true)
		wrapper.unmount()
	})

	it('gives a reader without the storage right the Storage card when it moves it: it has no panel of the drives to keep', async () => {
		saved = [{ name: 'home:storage', show: true, zone: 'side' }]
		const { wrapper } = home({ compactTiles: false, getters: { canWrite: false, isAdmin: false, canReadModule: module => module !== 'storage' } })
		await ready()
		expect(wrapper.find('.beta-aside .metric-card').attributes('data-key')).toBe('storage')
		expect(wrapper.find('.beta-aside .panel.storage').exists()).toBe(false)
		wrapper.unmount()
	})

	it('follows no history for the Backups card moved beside the apps: it has no curve, there or on top', async () => {
		statsApi.series.mockClear()
		saved = [{ name: 'home:backup', show: true, zone: 'side' }]
		const { wrapper } = home()
		await ready()
		expect(wrapper.find('.beta-aside .metric-card').attributes('data-key')).toBe('backup')
		expect(statsApi.series).not.toHaveBeenCalled()
		wrapper.unmount()
	})

	it('keeps the newest reading of the saved choice when an older one answers late, and none that answers after a save', async () => {
		const reader = { canWrite: false, isAdmin: false, canReadModule: () => true }
		const answer = list => ({ status: 200, data: { data: list } })
		let late
		const answers = [new Promise((resolve) => {
			late = resolve
		}), Promise.resolve(answer([{ name: 'home:mem', show: false }]))]
		const wrapper = strip({ getters: reader, users: { getCustomStorage: () => answers.shift() } })
		// the reading of the page that opens hangs; a second one answers, then the first
		await wrapper.vm.cardsBefore()
		late(answer([{ name: 'home:cpu', show: false }]))
		await ready()
		expect(labels(wrapper)).toEqual(['CPU', 'Storage', 'Network', 'Backups'])
		wrapper.unmount()

		// a reading that hangs while the window saves
		let slow
		const reads = [new Promise((resolve) => {
			slow = resolve
		})]
		const set = vi.fn(() => Promise.resolve({ data: { success: 200 } }))
		const saving = strip({ getters: reader, users: { getCustomStorage: () => reads.shift() ?? Promise.resolve(answer([])), setCustomStorage: set } })
		await saving.vm.widgetsChanged([{ name: 'home:net', show: false }])
		slow(answer([]))
		await ready()
		expect(labels(saving)).toEqual(['CPU', 'Memory', 'Storage', 'Backups'])
		saving.unmount()
	})

	it('follows the history for a measure moved beside the apps even with the compact tiles on top', async () => {
		statsApi.series.mockClear()
		saved = []
		const tiles = home()
		await ready()
		expect(statsApi.series).not.toHaveBeenCalled()
		tiles.wrapper.unmount()

		saved = [{ name: 'home:mem', show: true, zone: 'side' }]
		const moved = home()
		await ready()
		expect(statsApi.series).toHaveBeenCalled()
		expect(moved.wrapper.find('.beta-aside .metric-card').attributes('data-key')).toBe('mem')
		expect(labels(moved.wrapper)).toEqual(['CPU', 'Storage', 'Network', 'Backups'])
		moved.wrapper.unmount()
	})

	it('keeps the Storage and Backups panels beside compact tiles, after what needs attention, and drops both tile and panel of a hidden one', async () => {
		saved = [{ name: 'module:m', show: true }, { name: 'home:attention', show: true }]
		const kinds = wrapper => wrapper.findAll('.beta-aside > *').map(el => el.classes().find(name => ['attention', 'storage', 'backups', 'module-panel'].includes(name)))
		const { wrapper } = home()
		await ready()
		expect(kinds(wrapper).slice(0, 4)).toEqual(['module-panel', 'attention', 'storage', 'backups'])
		wrapper.unmount()

		saved = [{ name: 'home:storage', show: false }]
		const hidden = home()
		await ready()
		expect(labels(hidden.wrapper)).not.toContain('Storage')
		expect(kinds(hidden.wrapper)).not.toContain('storage')
		expect(kinds(hidden.wrapper)).toContain('backups')
		hidden.wrapper.unmount()
	})

	it('has no left column when no card is in it: the apps take the width, and the bell still finds what needs attention', async () => {
		saved = [{ name: 'home:attention', show: true, zone: 'below' }, { name: 'module:m', show: false }, { name: 'module:h', show: false }, { name: 'custom:aaaaaaaa', show: false }, { name: 'custom:bbbbbbbb', show: false }]
		const { wrapper } = home({ compactTiles: false })
		await ready()
		expect(wrapper.find('.beta-aside').exists()).toBe(false)
		expect(wrapper.find('.beta-body').classes()).not.toContain('has-side')
		const panel = wrapper.find('.beta-below .panel.attention').element
		panel.scrollIntoView = vi.fn()
		panel.focus = vi.fn()
		wrapper.vm.showAttention()
		expect(panel.scrollIntoView).toHaveBeenCalled()
		expect(panel.focus).toHaveBeenCalled()
		wrapper.unmount()
	})

	it('finds what needs attention at once in the zone it was just moved to, and gives the row under the apps a row of the grid only when there is one', async () => {
		saved = [{ name: 'home:attention', show: true, zone: 'below' }]
		const { wrapper, window } = home({ compactTiles: false })
		await ready()
		expect(wrapper.find('.beta-body').classes()).toContain('has-below')
		const { props, events } = await window()
		events.save({ layout: plain(props.cards).map(card => card.name === 'home:attention' ? { ...card, zone: 'side' } : card), searchBar: true })
		await ready()
		const panel = wrapper.find('.beta-aside .panel.attention').element
		panel.scrollIntoView = vi.fn()
		panel.focus = vi.fn()
		wrapper.vm.showAttention()
		expect(panel.focus).toHaveBeenCalled()
		expect(wrapper.find('.beta-body').classes()).not.toContain('has-below')
		wrapper.unmount()
	})

	it('follows no history once the choice says that no card with a curve is drawn, and opens the window on a choice it reads first when it has none yet', async () => {
		saved = ['cpu', 'mem', 'net', 'storage'].map(key => ({ name: `home:${key}`, show: false }))
		const { wrapper, window } = home({ compactTiles: false })
		await ready()
		expect(wrapper.findAll('.metric-cards > .metric-card').map(card => card.attributes('data-key'))).toEqual(['backup'])
		// it was begun for the home as it is before the choice is read, and stopped when the choice came
		expect(wrapper.vm.history).toBe(null)
		// the choice as the strip has it is lost: the window is given a fresh one, not "unreadable"
		wrapper.vm.savedWidgets = null
		expect((await window()).props.unread).toBe(false)
		wrapper.unmount()
	})
})

describe('the chips of the new dashboard', () => {
	const admin = { canWrite: true, isAdmin: true, canReadModule: () => true }
	const listed = id => ({ id, base: 'https://example.org', recipe: { name: id }, inputs_set: {}, error: '' })
	const ids = ['aaaaaaaa', 'bbbbbbbb', 'cccccccc', 'dddddddd', 'eeeeeeee']
	const cards = {
		aaaaaaaa: { title: 'USD / BRL', icon: 'network-outline', rows: [{ label: 'US$ 1', value: { kind: 'text', text: '5,559 R$' }, level: 'warning' }], layout: 'rows', more: 0, link: 'https://rates.example/', refresh: 300 },
		bbbbbbbb: { title: 'Router', icon: 'network-outline', status: { value: { kind: 'text', text: 'UP' }, level: 'ok' }, rows: [], layout: 'rows', more: 0, refresh: 300 },
	}
	let saved
	let written

	function home(shown = ids) {
		listWidgets.mockResolvedValue({ widgets: shown.map(listed) })
		getCards.mockResolvedValue({ data: { data: { modules: [{ name: 'm', title: 'M', route: '/v1/m' }] } } })
		getCard.mockResolvedValue({ data: { schema: 1, title: 'Module', rows: [{ label: 'A' }] } })
		widgetCard.mockImplementation(id => id === 'cccccccc' ? Promise.reject(Object.assign(new Error('down'), { status: 502 })) : Promise.resolve(cards[id] ?? cards.bbbbbbbb))
		return strip({ getters: admin, users: {
			getCustomStorage: () => Promise.resolve({ status: 200, data: { data: saved } }),
			setCustomStorage: (key, list) => {
				written = list
				saved = JSON.parse(JSON.stringify(list))
				return Promise.resolve({ data: { success: 200, data: list } })
			},
		} })
	}
	const ready = async () => {
		for (let i = 0; i < 4; i++)
			await settle()
	}
	const compact = name => ({ name: `custom:${name}`, show: true, size: 'compact' })

	beforeEach(() => {
		written = null
		for (const mock of [listWidgets, widgetCard, getCards, getCard])
			mock.mockReset()
	})

	it('replaces an assigned chip and restores it when the app disappears', async () => {
		saved = [{ ...compact('aaaaaaaa'), app: 'photos' }]
		const wrapper = home(['aaaaaaaa'])
		await ready()
		await wrapper.setProps({ composeApps: [{ name: 'photos' }] })
		expect(wrapper.vm.appWidgets.map(widget => widget.appName)).toEqual(['photos'])
		expect(wrapper.vm.chipCards).toHaveLength(0)
		await wrapper.setProps({ composeApps: [] })
		expect(wrapper.vm.appWidgets).toHaveLength(0)
		expect(wrapper.vm.chipCards).toHaveLength(1)
		wrapper.unmount()
	})

	it('draws a compact API widget as a chip with its first value, its level and its link, and no panel; a card without a row says its status, one that cannot be read a dash', async () => {
		saved = [compact('aaaaaaaa'), compact('bbbbbbbb'), compact('cccccccc'), { name: 'custom:dddddddd', show: true }, { name: 'module:m', show: true, size: 'compact' }]
		const wrapper = home(ids.slice(0, 4))
		await ready()
		const chips = wrapper.findAll('.beta-chips > .beta-chip')
		expect(chips.map(chip => chip.find('.chip-value').text())).toEqual(['5,559 R$', 'UP', '—'])
		expect(chips.map(chip => chip.find('.chip-name').text())).toEqual(['USD / BRL', 'Router', 'cccccccc'])
		expect(chips[0].element.tagName).toBe('A')
		expect(chips[0].attributes()).toMatchObject({ href: 'https://rates.example/', target: '_blank', rel: 'noopener noreferrer', title: 'USD / BRL: US$ 1' })
		expect(chips[0].find('.chip-value').classes()).toContain('is-warning')
		expect(chips[1].element.tagName).toBe('SPAN')
		expect(chips[1].attributes('title')).toBe('Router')
		// the fourth widget and the module stay panels: a module has no small size
		expect(wrapper.findAll('.module-panel')).toHaveLength(2)
		// each card is read by one drawing only
		expect(widgetCard.mock.calls.filter(([id]) => id === 'aaaaaaaa')).toHaveLength(1)
		expect(wrapper.find('.beta-chips-more').exists()).toBe(false)
		wrapper.unmount()
	})

	it('puts the chips past the third behind a "+N"', async () => {
		saved = ids.map(compact)
		const wrapper = home()
		await ready()
		expect(wrapper.findAll('.beta-chips > .beta-chip')).toHaveLength(3)
		// the strip is mounted without Buefy here: what the dropdown holds is seen in a browser
		expect(wrapper.find('.beta-chips-more').exists()).toBe(true)
		expect(wrapper.vm.chipCards.slice(wrapper.vm.chipsShown).map(item => item.name)).toEqual(['custom:dddddddd', 'custom:eeeeeeee'])
		expect(wrapper.findAll('.module-panel')).toHaveLength(1)
		wrapper.unmount()
	})

	it('tells the window which widget is a chip and writes a chip back as its size, and draws nothing small when there is none', async () => {
		saved = [{ name: 'clock', show: true }, compact('aaaaaaaa'), { name: 'custom:bbbbbbbb', show: true }]
		const open = vi.fn()
		listWidgets.mockResolvedValue({ widgets: ids.slice(0, 2).map(listed) })
		getCards.mockResolvedValue({ data: { data: { modules: [{ name: 'm', title: 'M', route: '/v1/m' }] } } })
		getCard.mockResolvedValue({ data: { schema: 1, title: 'Module', rows: [{ label: 'A' }] } })
		widgetCard.mockImplementation(id => Promise.resolve(cards[id] ?? cards.bbbbbbbb))
		const wrapper = strip({ getters: admin, buefy: { modal: { open } }, users: {
			getCustomStorage: () => Promise.resolve({ status: 200, data: { data: saved } }),
			setCustomStorage: (key, list) => {
				written = list
				saved = JSON.parse(JSON.stringify(list))
				return Promise.resolve({ data: { success: 200, data: list } })
			},
		} })
		await ready()
		await wrapper.vm.openLayout()
		const { props, events } = open.mock.calls[0][0]
		const widgets = list => list.filter(card => !card.name.startsWith('home:')).map(card => [card.name, card.zone])
		expect(widgets(props.cards)).toEqual([['custom:aaaaaaaa', 'bar'], ['custom:bbbbbbbb', 'side'], ['module:m', 'side']])
		expect(wrapper.findAll('.beta-chips > .beta-chip')).toHaveLength(1)
		const homes = props.cards.filter(card => card.name.startsWith('home:')).map(({ name, show, zone }) => ({ name, show, zone }))
		const layout = zones => [...homes, { name: 'custom:bbbbbbbb', show: true, zone: zones[0] }, { name: 'custom:aaaaaaaa', show: true, zone: zones[1] }, { name: 'module:m', show: true, zone: 'side' }]
		events.save({ layout: layout(['bar', 'side']), searchBar: true })
		await ready()
		expect(written.filter(entry => !entry.name.startsWith('home:'))).toEqual([{ name: 'clock', show: true }, { name: 'custom:bbbbbbbb', show: true, size: 'compact' }, { name: 'custom:aaaaaaaa', show: true }, { name: 'module:m', show: true }])
		expect(wrapper.findAll('.beta-chips > .beta-chip .chip-value').map(chip => chip.text())).toEqual(['UP'])
		expect(wrapper.findAll('.module-panel')).toHaveLength(2)
		events.save({ layout: layout(['side', 'side']), searchBar: true })
		await ready()
		expect(wrapper.find('.beta-chips').exists()).toBe(false)
		expect(wrapper.findAll('.module-panel')).toHaveLength(3)
		wrapper.unmount()
	})
})

describe('health strip, rich cards', () => {
	const series = {
		step_seconds: 5,
		series: [
			{ chart: 'cpu', name: 'total', points: [[1000, 100, 100, 100], [1005, 200, 200, 200]] },
			{ chart: 'cpu', name: 'vcpus', points: [[1000, 4, 4, 4], [1005, 4, 4, 4]] },
		],
	}
	const utilization = (time, cpu) => ({
		Properties: {
			sys_cpu: JSON.stringify({ percent: cpu, num: 2, per_core: [cpu, cpu] }),
			sys_mem: JSON.stringify({ usedPercent: 50, used: 512, total: 1024, available: 512 }),
			sys_disk: JSON.stringify({ size: 100, used: 41 }),
			sys_net: JSON.stringify([{ name: 'eth0', bytesSent: time, bytesRecv: time, time }]),
		},
	})

	it('draws the cards by default, reads the history once and extends it with each sample', async () => {
		statsApi.series.mockClear()
		statsApi.series.mockResolvedValueOnce(series)
		const removed = vi.spyOn(document, 'removeEventListener')
		const wrapper = strip({ compactTiles: false })
		await settle()

		expect(statsApi.series).toHaveBeenCalledTimes(1)
		expect(statsApi.series).toHaveBeenCalledWith('core', 'host', 'live')
		expect(wrapper.findAll('.metric-card')).toHaveLength(5)
		// SnapRAID alone would stay a tile: none on this box
		expect(wrapper.find('.tiles').exists()).toBe(false)
		expect(wrapper.find('[data-key="cpu"] svg.sparkline').exists()).toBe(true)
		expect(wrapper.vm.curves.cpu.map(p => p.v)).toEqual([25, 50])

		const onUtilization = wrapper.vm.$options.sockets['casaos:system:utilization']
		onUtilization.call(wrapper.vm, utilization(1010, 70))
		await wrapper.vm.$nextTick()
		expect(wrapper.vm.curves.cpu.at(-1)).toEqual({ t: 1010, v: 70 })
		expect(wrapper.findAll('.core-bar')).toHaveLength(2)

		wrapper.unmount()
		expect(removed).toHaveBeenCalledWith('visibilitychange', expect.any(Function))
		removed.mockRestore()
	})

	describe('graphics cards', () => {
		const card = { index: 0, address: '0000:08:00.0', vendor: 'nvidia', name: 'NVIDIA GeForce RTX 3080', state: 'ok', load: 29, memory_used: 2078277632, memory_total: 12884901888, temperature: 31.1, power: 40.7 }
		const withGpu = { ...series, series: [...series.series, { chart: 'gpu', name: 'load:0', points: [[1000, 10, 10, 10], [1005, 20, 20, 20]] }] }
		const sample = (time, gpu) => {
			const payload = utilization(time, 70)
			if (gpu !== undefined)
				payload.Properties.sys_gpu = JSON.stringify(gpu)
			return payload
		}
		const labelsOf = async (wrapper) => {
			await wrapper.vm.openLayout()
			return wrapper.vm.layoutCards.map(item => item.name)
		}

		it('keeps the cards of the event, adds home:gpu to the layout, and extends the history with the load of a card that reads', async () => {
			statsApi.series.mockResolvedValueOnce(withGpu)
			const wrapper = strip({ compactTiles: false, buefy: { modal: { open: vi.fn() } } })
			await settle()
			expect(wrapper.vm.gpu).toEqual([])
			expect(wrapper.vm.available).not.toContain('home:gpu')
			expect(wrapper.vm.metricProps.gpu).toBe(null)

			const handler = wrapper.vm.$options.sockets['casaos:system:utilization']
			handler.call(wrapper.vm, sample(1010, [card]))
			await wrapper.vm.$nextTick()
			expect(wrapper.vm.gpu).toEqual([card])
			expect(wrapper.vm.metricProps.gpu).toEqual([card])
			expect(wrapper.vm.available).toContain('home:gpu')
			expect(wrapper.vm.available.indexOf('home:gpu')).toBe(wrapper.vm.available.indexOf('home:net') + 1)
			expect(wrapper.vm.curves.gpu[0].at(-1)).toEqual({ t: 1010, v: 29 })
			expect(wrapper.vm.curves.gpu[1]).toEqual([])
			expect(await labelsOf(wrapper)).toContain('home:gpu')
			expect(wrapper.vm.layoutCards.find(item => item.name === 'home:gpu')).toMatchObject({ title: 'Graphics card', icon: 'expansion-card', zones: ['top', 'side', 'below'] })

			// a card that is not ok pushes no load, even with one in the object: a null breaks the line
			handler.call(wrapper.vm, sample(1015, [{ ...card, state: 'reserved', load: 12 }]))
			expect(wrapper.vm.curves.gpu[0].at(-1)).toEqual({ t: 1015, v: null })
			wrapper.unmount()
		})

		it('reads the apps that were given the card for the owner only, and has none on a refusal', async () => {
			const list = [{ id: 'jellyfin', title: 'Jellyfin' }]
			const get = vi.fn(() => Promise.resolve({ data: { data: { cards: [], usable: true, apps: list } } }))
			const wrapper = strip({ compactTiles: false, buefy: { modal: { open: vi.fn() } } })
			wrapper.vm.$api.gpu = { get }
			await settle()
			// no card: AppManagement is not asked
			await wrapper.vm.readGpuApps()
			expect(get).not.toHaveBeenCalled()
			expect(wrapper.vm.metricProps.gpuApps).toBe(null)

			// the card is there: its apps are read with the slow refresh
			wrapper.vm.$options.sockets['casaos:system:utilization'].call(wrapper.vm, sample(1010, [card]))
			await wrapper.vm.refreshSlow()
			expect(get).toHaveBeenCalledTimes(1)
			expect(wrapper.vm.metricProps.gpuApps).toEqual(list)

			// a tab nobody looks at does not ask, and keeps what it has
			const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
			await wrapper.vm.readGpuApps()
			expect(get).toHaveBeenCalledTimes(1)
			expect(wrapper.vm.gpuApps).toEqual(list)
			hidden.mockRestore()

			// an AM that predates the list, then one that refuses
			get.mockResolvedValueOnce({ data: { data: { cards: [], usable: true } } })
			await wrapper.vm.readGpuApps()
			expect(wrapper.vm.gpuApps).toBe(null)
			get.mockRejectedValueOnce(Object.assign(new Error('403'), { response: { status: 403 } }))
			await expect(wrapper.vm.readGpuApps()).resolves.toBeUndefined()
			expect(wrapper.vm.gpuApps).toBe(null)
			wrapper.unmount()

			// another account: the route is the owner's, it is not even asked
			const other = strip({ compactTiles: false, getters: { canWrite: false, canReadModule: () => true }, buefy: { modal: { open: vi.fn() } } })
			other.vm.$api.gpu = { get }
			await settle()
			get.mockClear()
			other.vm.$options.sockets['casaos:system:utilization'].call(other.vm, sample(1010, [card]))
			await other.vm.refreshSlow()
			expect(get).not.toHaveBeenCalled()
			expect(other.vm.metricProps.gpuApps).toBe(null)
			other.unmount()
		})

		it('survives an event without sys_gpu and one whose value is not an array', async () => {
			const wrapper = strip({ compactTiles: false, buefy: { modal: { open: vi.fn() } } })
			await settle()
			const handler = wrapper.vm.$options.sockets['casaos:system:utilization']
			handler.call(wrapper.vm, sample(1010, [card]))
			expect(wrapper.vm.gpu).toEqual([card])
			expect(() => handler.call(wrapper.vm, sample(1015))).not.toThrow()
			expect(wrapper.vm.gpu).toEqual([])
			expect(wrapper.vm.available).not.toContain('home:gpu')
			expect(await labelsOf(wrapper)).not.toContain('home:gpu')
			handler.call(wrapper.vm, sample(1020, { not: 'an array' }))
			expect(wrapper.vm.gpu).toEqual([])
			wrapper.unmount()
		})

		it('reads the cards of the poll too, and shows none to an account without the system right', async () => {
			const polled = strip({ compactTiles: false, store: { getters: owner, state: { hardwareInfo: { ...hardwareInfo, gpu: [card] } } } })
			expect(polled.vm.gpu).toEqual([card])
			expect(polled.vm.available).toContain('home:gpu')
			polled.vm.$store.state.hardwareInfo = { ...hardwareInfo }
			await polled.vm.$options.watch['$store.state.hardwareInfo'].call(polled.vm, polled.vm.$store.state.hardwareInfo)
			expect(polled.vm.gpu).toEqual([])
			polled.unmount()

			const user = strip({ compactTiles: false, store: { getters: { canWrite: false, canReadModule: name => name === 'backups' }, state: { hardwareInfo: { ...hardwareInfo, gpu: [card] } } } })
			expect(user.vm.available).not.toContain('home:gpu')
			expect(user.vm.metricProps.gpu).toBe(null)
			user.unmount()
		})
	})

	it('pushes no network point into a history that had no curve for the interface', async () => {
		statsApi.series.mockResolvedValueOnce(series)
		const wrapper = strip({ compactTiles: false })
		await settle()
		const onUtilization = wrapper.vm.$options.sockets['casaos:system:utilization']
		onUtilization.call(wrapper.vm, utilization(1010, 70))
		onUtilization.call(wrapper.vm, utilization(1015, 70))
		await wrapper.vm.$nextTick()
		expect(wrapper.vm.curves.cpu.at(-1)).toEqual({ t: 1015, v: 70 })
		expect(wrapper.vm.curves.rx).toEqual([])
		expect(wrapper.vm.curves.tx).toEqual([])
		wrapper.unmount()

		statsApi.series.mockResolvedValueOnce({ ...series, series: [...series.series, { chart: 'network', name: 'rx:eth0', points: [[1005, 10, 10, 10]] }, { chart: 'network', name: 'tx:eth0', points: [[1005, 5, 5, 5]] }] })
		const withNet = strip({ compactTiles: false })
		await settle()
		const handler = withNet.vm.$options.sockets['casaos:system:utilization']
		handler.call(withNet.vm, utilization(1010, 70))
		handler.call(withNet.vm, utilization(1015, 70))
		expect(withNet.vm.curves.rx.at(-1)).toEqual({ t: 1015, v: 1 })
		withNet.unmount()
	})

	it('draws the curves of the interface the samples name when none was known at first, from the same read', async () => {
		statsApi.series.mockClear()
		const withNet = { ...series, series: [...series.series, { chart: 'network', name: 'rx:eth0', points: [[1005, 10, 10, 10]] }, { chart: 'network', name: 'tx:eth0', points: [[1005, 5, 5, 5]] }] }
		statsApi.series.mockResolvedValueOnce(withNet).mockResolvedValueOnce(withNet)
		const wrapper = strip({ compactTiles: false, store: { getters: owner, state: { hardwareInfo: { ...hardwareInfo, net: [] } } } })
		await settle()
		expect(wrapper.vm.curves.rx).toEqual([])

		wrapper.vm.$options.sockets['casaos:system:utilization'].call(wrapper.vm, utilization(1010, 70))
		await settle()
		expect(statsApi.series).toHaveBeenCalledTimes(1)
		expect(wrapper.vm.curves.rx).toEqual([{ t: 1005, v: 10 }])
		wrapper.unmount()
	})

	// #270: with no pick, the lead of two busy ports used to flip the followed interface and read the history again each time
	it('keeps the interface it follows when two busy ports take the lead in turn, and reads the history once', async () => {
		localStorage.removeItem('networkId')
		statsApi.series.mockClear()
		statsApi.series.mockResolvedValue(series)
		const wrapper = strip({ compactTiles: false, store: { getters: owner, state: { hardwareInfo: { ...hardwareInfo, net: [] } } } })
		onTestFinished(() => {
			statsApi.series.mockReset()
			statsApi.series.mockImplementation(() => Promise.reject(new Error('404')))
			wrapper.unmount()
		})
		await settle()
		const onUtilization = wrapper.vm.$options.sockets['casaos:system:utilization']
		const lead = (time, one, other) => {
			const payload = utilization(time, 70)
			payload.Properties.sys_net = JSON.stringify([
				{ name: 'eno1', bytesSent: one, bytesRecv: 0, time },
				{ name: 'enp2s0', bytesSent: other, bytesRecv: 0, time },
			])
			return payload
		}
		onUtilization.call(wrapper.vm, lead(1010, 9e8, 1e8))
		await settle()
		expect(wrapper.vm.iface).toBe('eno1')
		const reads = statsApi.series.mock.calls.length
		// the busy one changes at every sample
		for (const [i, [one, other]] of [[903e6, 106e6], [909e6, 109e6], [912e6, 115e6]].entries()) {
			onUtilization.call(wrapper.vm, lead(1015 + i * 5, one, other))
			await settle()
			expect(wrapper.vm.iface).toBe('eno1')
		}
		expect(statsApi.series).toHaveBeenCalledTimes(reads)
		expect(wrapper.vm.historyAvailable).toBe(true)
	})

	it('keeps the interface the home page first showed when the first sample puts another ahead', async () => {
		localStorage.removeItem('networkId')
		const net = [{ name: 'eno1', bytesSent: 9000, bytesRecv: 0, time: 1000 }, { name: 'enp2s0', bytesSent: 1000, bytesRecv: 0, time: 1000 }]
		const wrapper = strip({ store: { getters: owner, state: { hardwareInfo: { ...hardwareInfo, net } } } })
		expect(wrapper.vm.iface).toBe('eno1')
		const payload = utilization(1005, 70)
		payload.Properties.sys_net = JSON.stringify([{ ...net[0], bytesSent: 9100, time: 1005 }, { ...net[1], bytesSent: 10000, time: 1005 }])
		wrapper.vm.$options.sockets['casaos:system:utilization'].call(wrapper.vm, payload)
		expect(wrapper.vm.iface).toBe('eno1')
		wrapper.unmount()
	})

	it('forgets the interface it followed when a sample lists none, as the Network widget does', () => {
		localStorage.removeItem('networkId')
		const wrapper = strip({ store: { getters: owner, state: { hardwareInfo: { ...hardwareInfo, net: [{ name: 'A', bytesSent: 1, bytesRecv: 1, time: 1000 }] } } } })
		const onUtilization = wrapper.vm.$options.sockets['casaos:system:utilization']
		const sample = (time, net) => {
			const payload = utilization(time, 70)
			payload.Properties.sys_net = JSON.stringify(net)
			return payload
		}
		onUtilization.call(wrapper.vm, sample(1005, []))
		onUtilization.call(wrapper.vm, sample(1010, [{ name: 'A', bytesSent: 1, bytesRecv: 1, time: 1010 }, { name: 'B', bytesSent: 9e6, bytesRecv: 9e6, time: 1010 }]))
		expect(wrapper.vm.iface).toBe('B')
		wrapper.unmount()
	})

	it('works no rate out of two interfaces that took the same place in turn', () => {
		localStorage.removeItem('networkId')
		const wrapper = strip({ store: { getters: owner, state: { hardwareInfo: { ...hardwareInfo, net: [] } } } })
		const onUtilization = wrapper.vm.$options.sockets['casaos:system:utilization']
		const sample = (time, net) => {
			const payload = utilization(time, 70)
			payload.Properties.sys_net = JSON.stringify(net)
			return payload
		}
		onUtilization.call(wrapper.vm, sample(1005, [{ name: 'C', bytesSent: 1, bytesRecv: 1, time: 1005 }]))
		// C leaves and B comes in its place between two samples
		onUtilization.call(wrapper.vm, sample(1010, [{ name: 'B', bytesSent: 9e9, bytesRecv: 9e9, time: 1010 }]))
		expect(wrapper.vm.iface).toBe('B')
		expect(wrapper.vm.speed).toBeNull()
		wrapper.unmount()
	})

	// CasaOS#291: Ethernet and Wi-Fi both up
	const both = (time, byDefault = '') => {
		const payload = utilization(time, 70)
		payload.Properties.sys_net = JSON.stringify([
			{ name: 'eth0', bytesSent: time * 1000, bytesRecv: time * 2000, time, default: byDefault === 'eth0' },
			{ name: 'wlan0', bytesSent: time * 10, bytesRecv: time * 20, time, default: byDefault === 'wlan0' },
		])
		return payload
	}
	const picked = (net = []) => {
		const $store = { getters: owner, state: reactive({ hardwareInfo: { ...hardwareInfo, net }, networkInterface: '' }) }
		$store.commit = (type, name) => {
			$store.state.networkInterface = name
		}
		return $store
	}

	it('follows the card of the default route, not the busiest (CasaOS#291)', () => {
		const wrapper = strip({ store: picked() })
		const onUtilization = wrapper.vm.$options.sockets['casaos:system:utilization']
		onUtilization.call(wrapper.vm, both(1005, 'wlan0'))
		onUtilization.call(wrapper.vm, both(1010, 'wlan0'))
		expect(wrapper.vm.iface).toBe('wlan0')
		expect(wrapper.vm.speed).toEqual({ up: 10, down: 20 })
		wrapper.unmount()
	})

	it('takes a pick at once, with the speed of the last two reads, and keeps it for the account', async () => {
		const users = { setCustomStorage: vi.fn(() => Promise.resolve()), getCustomStorage: () => Promise.reject(new Error('404')) }
		const wrapper = strip({ store: picked(), users })
		const onUtilization = wrapper.vm.$options.sockets['casaos:system:utilization']
		onUtilization.call(wrapper.vm, both(1005, 'eth0'))
		onUtilization.call(wrapper.vm, both(1010, 'eth0'))
		expect(wrapper.vm.iface).toBe('eth0')

		wrapper.vm.pickInterface('wlan0')
		await wrapper.vm.$nextTick()
		expect(wrapper.vm.iface).toBe('wlan0')
		expect(wrapper.vm.speed).toEqual({ up: 10, down: 20 })
		expect(users.setCustomStorage).toHaveBeenCalledWith('network_interface', { interface: 'wlan0' })

		wrapper.vm.pickInterface('')
		await wrapper.vm.$nextTick()
		expect(wrapper.vm.iface).toBe('eth0')
		wrapper.unmount()
	})

	it('takes a card on the compact tile from the keyboard', async () => {
		const users = { setCustomStorage: vi.fn(() => Promise.resolve()), getCustomStorage: () => Promise.reject(new Error('404')) }
		const wrapper = strip({ store: picked([{ name: 'eth0', time: 1000 }, { name: 'wlan0', time: 1000 }]), users, plugins: [Buefy] })
		await wrapper.findAll('.tile .iface-picker .dropdown-item')[2].trigger('keydown.enter')
		expect(users.setCustomStorage).toHaveBeenCalledWith('network_interface', { interface: 'wlan0' })
		wrapper.unmount()
	})

	it('offers the choice on the compact Network tile only where there are two cards', () => {
		const net = [{ name: 'eth0', time: 1000 }, { name: 'wlan0', time: 1000 }]
		const two = strip({ store: picked(net) })
		expect(two.find('.tile .iface-picker').exists()).toBe(true)
		two.unmount()
		const one = strip({ store: picked([net[0]]) })
		expect(one.find('.iface-picker').exists()).toBe(false)
		one.unmount()
	})

	it('shows the cards without curves when the history cannot be read', async () => {
		const wrapper = strip({ compactTiles: false })
		await settle()

		expect(wrapper.findAll('.metric-card')).toHaveLength(5)
		expect(wrapper.find('svg.sparkline').exists()).toBe(false)
		expect(wrapper.find('[data-key="cpu"]').text()).toContain('12 %')
		wrapper.unmount()
	})

	it('opens Statistics on the box, the storage manager and the backups from the cards', async () => {
		openStatistics.mockClear()
		const emit = vi.fn()
		const open = vi.fn()
		const wrapper = strip({ compactTiles: false, emit, buefy: { modal: { open } } })
		await settle()

		await wrapper.find('[data-key="net"]').trigger('click')
		expect(openStatistics).toHaveBeenCalledWith(wrapper.vm.$buefy, wrapper.vm.$store.state, { item: 'core|host' })
		await wrapper.find('[data-key="storage"]').trigger('click')
		expect(emit).toHaveBeenCalledWith('casaUI:openStorageManager')
		await wrapper.find('[data-key="backup"]').trigger('click')
		expect(open).toHaveBeenCalledWith(expect.objectContaining({ customClass: 'backup-modal' }))
		wrapper.unmount()
	})

	it('switches to the compact tiles and back without a reload, and reads no history meanwhile', async () => {
		statsApi.series.mockClear()
		const wrapper = strip({ compactTiles: true })
		await settle()
		expect(statsApi.series).not.toHaveBeenCalled()
		expect(wrapper.findAll('.tile')).toHaveLength(5)
		expect(wrapper.find('.metric-cards').exists()).toBe(false)

		await wrapper.setProps({ compactTiles: false })
		await settle()
		expect(statsApi.series).toHaveBeenCalledTimes(1)
		expect(wrapper.findAll('.metric-card')).toHaveLength(5)
		expect(wrapper.find('.tiles').exists()).toBe(false)

		await wrapper.setProps({ compactTiles: true })
		expect(wrapper.findAll('.tile')).toHaveLength(5)
		wrapper.unmount()
	})

	it('says Storage and Backups once: the left column drops them with the rich cards, and has them back with the tiles', async () => {
		const wrapper = strip({ compactTiles: false })
		await settle()
		expect(wrapper.find('.panel.storage').exists()).toBe(false)
		expect(wrapper.find('.panel.backups').exists()).toBe(false)
		// the rest of the column stays
		expect(wrapper.find('.panel.attention').exists()).toBe(true)

		await wrapper.setProps({ compactTiles: true })
		expect(wrapper.find('.panel.storage').exists()).toBe(true)
		expect(wrapper.find('.panel.backups').exists()).toBe(true)
		wrapper.unmount()
	})

	it('keeps the Storage section for a reader: the card does not open, the section is their view of the drives', async () => {
		const wrapper = strip({ compactTiles: false, getters: { canWrite: false, canReadModule: () => true } })
		await settle()
		expect(wrapper.find('[data-key="storage"]').exists()).toBe(true)
		expect(wrapper.find('.panel.storage').exists()).toBe(true)
		expect(wrapper.find('.panel.backups').exists()).toBe(false)
		wrapper.unmount()
	})

	it('keeps the Storage section for an account that reads the storage but not the box', async () => {
		const getters = { canWrite: false, canReadModule: module => module !== 'system' }
		const wrapper = strip({ compactTiles: false, getters })
		await settle()
		expect(wrapper.find('[data-key="storage"]').exists()).toBe(false)
		expect(wrapper.find('.panel.storage').exists()).toBe(true)
		// the backup card is there: its section goes
		expect(wrapper.find('[data-key="backup"]').exists()).toBe(true)
		expect(wrapper.find('.panel.backups').exists()).toBe(false)
		wrapper.unmount()
	})

	it('shows the compact tiles on a phone whatever the setting', async () => {
		const original = window.matchMedia
		window.matchMedia = query => ({ matches: query.includes('max-width: 767'), addEventListener() {}, removeEventListener() {} })
		try {
			statsApi.series.mockClear()
			const wrapper = strip({ compactTiles: false })
			await settle()
			expect(wrapper.find('.metric-cards').exists()).toBe(false)
			expect(wrapper.findAll('.tile')).toHaveLength(5)
			expect(wrapper.find('.panel.storage').exists()).toBe(true)
			expect(wrapper.find('.panel.backups').exists()).toBe(true)
			// the tiles read no history
			expect(statsApi.series).not.toHaveBeenCalled()
			wrapper.unmount()
		} finally {
			window.matchMedia = original
		}
	})

	it('gives the Storage card the health of every drive', async () => {
		const wrapper = mount(HealthStrip, {
			props: { compactTiles: false },
			global: {
				mocks: {
					$t: (key, params) => (params ? key.replace(/\{(\w+)\}/g, (_, name) => params[name]) : key),
					$store: { getters: owner, state: { hardwareInfo } },
					$EventBus: { $emit: vi.fn() },
					$api: {
						backup: { getRuns: () => Promise.resolve({ data: { data: [] } }) },
						disks: {
							snapraid: () => Promise.reject(new Error('404')),
							getDiskList: () => Promise.resolve({ data: { data: { disks: [{ path: '/dev/sdb', smart_status: 'failed' }] } } }),
						},
						storage: {
							list: () => Promise.resolve({ data: { data: [
								{ path: '/dev/sda', disk_name: 'System', disk_model: 'Samsung SSD', children: [{ mount_point: '/', size: '100', used: '40' }] },
								{ path: '/dev/sdb', disk_name: 'Disk1', disk_model: 'WD Red', children: [{ mount_point: '/media/a', size: '1000', used: '250' }] },
							] } }),
						},
					},
				},
			},
		})
		await settle()
		const card = wrapper.find('[data-key="storage"]')
		expect(card.find('.card-chip').text()).toBe('{count} disk failed'.replace('{count}', '1'))
		expect(card.find('.card-reason').text()).toContain('WD Red')
		wrapper.unmount()
	})

	it('gives the Backups card the backup that runs, and opens the backups on what runs', async () => {
		const open = vi.fn()
		const backup = { app: 'happy_rik', destination: 'GDrive', stats: { bytes: 50, total_bytes: 100 } }
		const wrapper = strip({ compactTiles: false, getRunning: () => Promise.resolve({ data: { backups: [backup], passes: [] } }), buefy: { modal: { open } } })
		await settle()
		const card = wrapper.find('[data-key="backup"]')
		expect(card.find('.card-chip').text()).toBe('Running')
		expect(card.find('.card-value').text()).toMatch(/^happy_rik\s*to GDrive · 50 %$/)
		await card.trigger('click')
		expect(open.mock.calls[0][0].props).toEqual({ initialTab: 'running' })
		wrapper.unmount()
	})

	it('names a backup only the operations know of, and opens an open rebuild from the attention list', async () => {
		const open = vi.fn()
		const wrapper = strip({ compactTiles: false, operations: [{ app: 'happy_rik', kind: 'backup' }, { kind: 'rebuild' }], buefy: { modal: { open } } })
		await settle()
		const card = wrapper.find('[data-key="backup"]')
		expect(card.find('.card-value').text()).toContain('happy_rik')
		expect(card.text()).toContain('A rebuild of this box is open.')
		expect(card.find('button').exists()).toBe(false)
		const item = wrapper.findAll('.attention-item').find(b => b.text().includes('A rebuild of this box is open.'))
		await item.trigger('click')
		expect(open).toHaveBeenCalledTimes(1)
		expect(open.mock.calls[0][0].props).toBeUndefined()
		wrapper.unmount()

		// the same line, said for a clone
		const cloning = strip({ compactTiles: false, operations: [{ kind: 'rebuild' }], rebuildJob: { phase: 'apps', mode: 'clone' } })
		await settle()
		expect(cloning.find('.attention-item').text()).toContain('A clone of a box is open.')
		expect(cloning.find('[data-key="backup"]').text()).toContain('A clone of a box is open.')
		cloning.unmount()

		// a reader cannot open it: no line of attention
		const reader = strip({ compactTiles: false, operations: [{ kind: 'rebuild' }], getters: { canWrite: false, canReadModule: () => true } })
		await settle()
		expect(reader.find('.panel.attention').text()).not.toContain('rebuild')
		reader.unmount()
	})
})

describe('health strip addresses panel', () => {
	const admin = { canWrite: true, isAdmin: true, canReadModule: () => true }
	const up = { id: 'immich01', name: 'Immich', status: 'up', code: 200, ms: 84, checked: '2026-12-04T14:59:00Z' }
	const down = { id: 'vault001', name: 'Vault', status: 'down', error: 'no answer in time', since: 'nonsense', checked: '2026-12-04T14:59:00Z' }
	// the store is shared and read at most once a minute
	beforeEach(resetMonitorsStatus)

	it('says how many watched addresses answer, and puts one that is down in the attention list', async () => {
		const { listMonitors } = await import('@/service/monitors')
		listMonitors.mockResolvedValue([up, down])
		const buefy = { modal: { open: vi.fn() } }
		const wrapper = strip({ getters: admin, buefy })
		await settle()

		const panel = wrapper.find('.panel.monitors')
		expect(panel.text()).toContain('1 of 2 answer')
		expect(panel.findAll('li').map(li => li.text())).toEqual(['Immich200 · 84 ms', 'VaultNo answer'])
		expect(wrapper.findAll('.attention li').map(li => li.text())).toEqual(['The address Vault does not answer'])

		// the line and the foot of the card open the window, not the storage
		await wrapper.find('.attention li button').trigger('click')
		await settle()
		await panel.find('button.monitors-open').trigger('click')
		await settle()
		expect(buefy.modal.open.mock.calls.map(call => call[0].component.name)).toEqual(['MonitorsModal', 'MonitorsModal'])
	})

	it('shows no panel while no address is watched, on an older core, or for another account', async () => {
		const { listMonitors } = await import('@/service/monitors')
		for (const answer of [() => Promise.resolve([]), () => Promise.reject(new Error('400'))]) {
			resetMonitorsStatus()
			listMonitors.mockImplementation(answer)
			const wrapper = strip({ getters: admin })
			await settle()
			expect(wrapper.find('.panel.monitors').exists()).toBe(false)
		}
		listMonitors.mockReset().mockResolvedValue([up])
		const wrapper = strip()
		await settle()
		expect(wrapper.find('.panel.monitors').exists()).toBe(false)
		expect(listMonitors).not.toHaveBeenCalled()
	})
})

// CasaOS#413: an app uninstalled while a schedule still named it is never backed up again
describe('a failed backup of an app that was uninstalled', () => {
	const admin = { ...owner, isAdmin: true }
	const day = days => new Date(Date.now() - days * 86400000).toISOString()
	const run = (app, days, error = '') => ({ app, destination: 'nas', stamp: `${app}-${days}`, started_at: day(days), scheduled: true, error })
	// nothing ran since the night GitWatch failed: its day stays the latest one
	const runs = [run('gitwatch', 3, 'no such app'), run('sonarr', 4)]
	const grid = (...items) => () => Promise.resolve({ data: { data: items } })
	const sonarr = { app_type: 'v2app', name: 'sonarr' }
	const read = async (options) => {
		const wrapper = strip({ getters: admin, runs, grid: grid(sonarr), ...options })
		await flushPromises()
		return wrapper
	}
	const alerted = wrapper => wrapper.vm.attention.some(item => item.key === 'backup')

	it('raises no alert and leaves the 7-day row its red day', async () => {
		const wrapper = await read()
		expect(alerted(wrapper)).toBe(false)
		expect(wrapper.vm.backup.status).toBe('ok')
		expect(wrapper.vm.backupDays.filter(d => d.state === 'failed')).toHaveLength(1)
	})

	it('counts only the installed app that failed the same night', async () => {
		const wrapper = await read({ runs: [run('gitwatch', 3, 'no such app'), run('sonarr', 3, 'disk full'), run('radarr', 3)] })
		expect(wrapper.vm.backupChip.text).toBe('1 failed')
		expect(wrapper.vm.backup.failedApps).toBe('sonarr')
	})

	it.each([
		['the app is installed but stopped', { grid: grid(sonarr, { app_type: 'v2app', name: 'gitwatch', status: 'exited' }) }],
		['its compose file no longer loads, which leaves its containers', { grid: grid(sonarr, { app_type: 'container', name: 'gitwatch-web-1', compose_project: 'gitwatch' }) }],
		['the app list cannot be read', { grid: () => Promise.reject(new Error('500')) }],
		['the account is not the admin, whose list alone is whole', { getters: owner }],
		['the box failed', { runs: [run('casaos-system', 3, 'disk full')] }],
		['the system files failed', { runs: [run('casaos-files', 3, 'disk full')] }],
	])('still alerts when %s', async (_, options) => {
		expect(alerted(await read(options))).toBe(true)
	})
})
