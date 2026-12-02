// @vitest-environment happy-dom
import Buefy from 'buefy'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ContainersTab from './ContainersTab.vue'
import i18n from '@/plugins/i18n'

// importing the real client pulls the router
const statsApi = vi.hoisted(() => ({ list: vi.fn(), series: vi.fn() }))
vi.mock('@/service/stats', () => ({ statsApi }))

beforeEach(() => {
	statsApi.list.mockReset().mockResolvedValue({ items: [] })
	statsApi.series.mockReset().mockResolvedValue(null)
})

// require.context has no Vite equivalent; an empty table makes $t return its key.
// A key with a value to fill is listed: a missing key comes back unfilled.
// French is the shipped file, so its tests read the words people will see.
vi.mock('@/assets/lang', async () => ({
	default: {
		en_us: Object.fromEntries([
			'Every {interval} s, {timeout} s allowed per run. Failed runs in a row before it is unhealthy: {retries}.',
			'Failed runs in the first {start} s do not count.',
			'failed ({code})',
			'{n} core allocated',
			'{n} cores allocated',
			'{count} core',
			'{count} cores',
			'of {n}',
			'code {code}',
			'since {n} min',
			'since {n} h',
			'since {n} d',
			'{n} min ago',
			'{n} h ago',
			'{n} d ago',
			'{count} container',
			'{count} containers',
			'{count} service',
			'{count} services',
		].map(key => [key, key])),
		fr_fr: (await import('@/assets/lang/fr_FR.json')).default,
	},
}))

// the French tests switch the language and put it back, even when they fail
async function inFrench(run) {
	const before = i18n.global.locale
	i18n.global.locale = 'fr_fr'
	try {
		await run()
	} finally {
		i18n.global.locale = before
	}
}

const DATA = {
	main: 'jellyfin',
	containers: {
		jellyfin: [{
			ID: 'j1',
			Name: 'media-jellyfin-1',
			Image: 'jellyfin/jellyfin:10.9',
			State: 'running',
			Status: 'Up 2 minutes (healthy)',
			Health: 'healthy',
			ExitCode: 0,
			Publishers: [{ URL: '0.0.0.0', TargetPort: 8096, PublishedPort: 8096, Protocol: 'tcp' }],
		}],
		backup: [{
			ID: 'b1',
			Name: 'media-backup-1',
			Image: 'alpine',
			State: 'exited',
			Status: 'Exited (137) 5 minutes ago',
			Health: '',
			ExitCode: 137,
			Publishers: [],
		}],
		worker: [
			{ ID: 'w1', Name: 'media-worker-1', Image: 'worker:1', State: 'running', Status: 'Up 3 hours', Health: '', ExitCode: 0, Publishers: [] },
			{ ID: 'w2', Name: 'media-worker-2', Image: 'worker:1', State: 'running', Status: 'Up 3 hours', Health: '', ExitCode: 0, Publishers: [] },
		],
		idle: [],
	},
}

const HEALTH = {
	status: 'healthy',
	failing_streak: 0,
	command: 'curl -f http://localhost:8096/health',
	interval: 30,
	timeout: 5,
	retries: 3,
	start_period: 0,
	checks: [
		{ started_at: '2026-11-19T18:40:37Z', exit_code: 1, output: 'connection refused' },
		{ started_at: '2026-11-19T18:40:07Z', exit_code: 0, output: '' },
	],
}

async function setup(response = { data: { data: DATA } }, overrides = {}) {
	const composeAppContainers = vi.fn().mockResolvedValue(response)
	const setContainerStatus = overrides.setContainerStatus || vi.fn().mockResolvedValue({})
	const getContainerStats = overrides.getContainerStats || vi.fn().mockResolvedValue({ data: { data: [] } })
	const getContainerHealth = overrides.getContainerHealth || vi.fn().mockResolvedValue({ data: { data: HEALTH } })
	const toast = overrides.toast
	const wrapper = mount(ContainersTab, {
		props: { appId: 'jellyfin', ...(overrides.props || {}) },
		global: {
			plugins: [Buefy, i18n],
			mocks: {
				$baseIp: '10.0.0.5',
				$openAPI: { appManagement: { compose: { composeAppContainers } } },
				$api: { container: { setContainerStatus, getContainerStats, getContainerHealth } },
				...(toast ? { $buefy: { toast: { open: toast } } } : {}),
			},
		},
	})
	await flushPromises()
	return { wrapper, composeAppContainers, setContainerStatus, getContainerStats, getContainerHealth }
}

describe('containersTab', () => {
	it('shows one row per container, the main service first, with its state and ports', async () => {
		const { wrapper, composeAppContainers } = await setup()
		expect(composeAppContainers).toHaveBeenCalledWith('jellyfin')

		const rows = wrapper.findAll('tbody tr')
		// jellyfin, backup, idle, and BOTH workers -- five containers, four services.
		expect(rows).toHaveLength(5)
		expect(rows[0].text()).toContain('jellyfin')
		expect(rows[0].text()).toContain('Running')
		expect(rows[0].text()).toContain('8096 → 8096/tcp')
		expect(rows[0].text()).toContain('since 2 min')
		// the exit code in the chip, and how long ago it ended under it
		expect(rows[1].find('._chip').text()).toBe('Stopped · code 137')
		expect(rows[1].text()).toContain('5 min ago')
		wrapper.unmount()
	})

	it('lets the chips of the state and the health wrap in their columns: translated, they are longer', async () => {
		const { wrapper } = await setup()
		const rows = wrapper.findAll('tbody tr')

		expect(rows[1].find('._chip').classes()).toContain('containers-tab__wrap')
		expect(rows[0].find('.containers-tab__health ._chip').classes()).toContain('containers-tab__wrap')
		wrapper.unmount()
	})

	it('has eight columns, sized to fit the panel', async () => {
		const { wrapper } = await setup()
		const heads = wrapper.findAll('thead th')

		expect(heads.map(th => th.text())).toEqual(['Service', 'State', 'Health', 'Image', 'CPU', 'Memory', 'Published ports', 'Actions'])
		// the widths of the chosen design; the image takes what is left
		expect(heads.map(th => th.attributes('style') || '')).toEqual([
			'width: 118px;',
			'width: 118px;',
			'width: 60px;',
			'',
			'width: 96px;',
			'width: 110px;',
			'width: 126px;',
			'width: 172px;',
		])
		wrapper.unmount()
	})

	it('says the state in French: the exit code in the chip, the time under it', async () => {
		await inFrench(async () => {
			const { wrapper } = await setup()
			const rows = wrapper.findAll('tbody tr')

			expect(rows[0].text()).toContain('depuis 2 min')
			expect(rows[1].find('._chip').text()).toBe('Arrêté · code 137')
			expect(rows[1].text()).toContain('il y a 5 min')
			expect(rows[3].text()).toContain('depuis 3 h')
			wrapper.unmount()
		})
	})

	it('says a running container without a health check with a dash, not words', async () => {
		await inFrench(async () => {
			const { wrapper } = await setup()
			const dash = wrapper.findAll('tbody tr')[3].find('[title="Pas de test de santé"]')

			// the dash is not read out, the words are
			expect(dash.find('[aria-hidden="true"]').text()).toBe('—')
			expect(dash.find('.is-sr-only').text()).toBe('Pas de test de santé')
			expect(dash.attributes('aria-label')).toBeUndefined()
			wrapper.unmount()
		})
	})

	it('names the containers of a scaled service, and only those', async () => {
		const { wrapper } = await setup()
		const rows = wrapper.findAll('tbody tr')

		expect(rows[3].text()).toContain('media-worker-1')
		expect(rows[4].text()).toContain('media-worker-2')
		// The name would be noise on the services that have exactly one container,
		// which is nearly every row.
		expect(rows[0].text()).not.toContain('media-jellyfin-1')
		wrapper.unmount()
	})

	it('shows a service Docker runs nothing for, with nothing to open on it', async () => {
		const { wrapper } = await setup()
		const idle = wrapper.findAll('tbody tr')[2]

		expect(idle.text()).toContain('idle')
		expect(idle.text()).toContain('No container')
		idle.findAll('button').forEach(button => expect(button.attributes('disabled')).toBeDefined())
		wrapper.unmount()
	})

	it('asks for the logs of the container that was clicked, and for its terminal', async () => {
		const { wrapper } = await setup()
		// by name, not by position: the row grew start/stop/restart buttons in front
		// of these two, and an index would have moved with them
		const row = wrapper.findAll('tbody tr')[4]

		await row.find('[data-action="logs"]').trigger('click')
		await row.find('[data-action="terminal"]').trigger('click')
		// The second replica: naming the service alone would have opened the first one.
		expect(wrapper.emitted('open')).toEqual([
			[{ service: 'worker', containerId: 'w2', tab: 'logs' }],
			[{ service: 'worker', containerId: 'w2', tab: 'terminal' }],
		])
		wrapper.unmount()
	})

	it('offers no terminal on a service that is not running', async () => {
		const { wrapper } = await setup()
		const stopped = wrapper.findAll('tbody tr')[1]

		expect(stopped.find('[data-action="logs"]').attributes('disabled')).toBeUndefined()
		expect(stopped.find('[data-action="terminal"]').attributes('disabled')).toBeDefined()
		wrapper.unmount()
	})

	it('acts on one container rather than on the whole stack', async () => {
		const { wrapper, composeAppContainers, setContainerStatus } = await setup()

		await wrapper.findAll('tbody tr')[0].find('[data-action="restart"]').trigger('click')
		await flushPromises()

		// the container's own id, not the service name: a scaled service holds several
		expect(setContainerStatus).toHaveBeenCalledWith('jellyfin', 'j1', 'restart')
		// and the row has to show what happened, so the tab re-reads instead of guessing
		expect(composeAppContainers).toHaveBeenCalledTimes(2)
		wrapper.unmount()
	})

	it('offers stop to a running container and start to a stopped one', async () => {
		const { wrapper } = await setup()
		const rows = wrapper.findAll('tbody tr')

		expect(rows[0].find('[data-action="stop"]').exists()).toBe(true)
		expect(rows[0].find('[data-action="start"]').exists()).toBe(false)
		expect(rows[1].find('[data-action="start"]').exists()).toBe(true)
		expect(rows[1].find('[data-action="stop"]').exists()).toBe(false)
		// a service Docker runs no container for has nothing to act on
		expect(rows[2].find('[data-action="restart"]').exists()).toBe(false)
		wrapper.unmount()
	})

	it('says why an action failed rather than leaving the row unchanged and silent', async () => {
		const toast = vi.fn()
		const setContainerStatus = vi.fn().mockRejectedValue({ response: { data: { message: 'container is being removed' } } })
		const { wrapper } = await setup(undefined, { setContainerStatus, toast })

		await wrapper.findAll('tbody tr')[0].find('[data-action="stop"]').trigger('click')
		await flushPromises()

		expect(toast).toHaveBeenCalledWith(expect.objectContaining({ message: 'container is being removed' }))
		wrapper.unmount()
	})

	it('shows what a container is using, and nothing for one the daemon could not sample', async () => {
		const getContainerStats = vi.fn().mockResolvedValue({
			data: {
				data: [{ container_id: 'j1', service: 'jellyfin', cpu_percent: 212.34, memory_used: 268435456, memory_limit: 8589934592 }],
			},
		})
		const { wrapper } = await setup(undefined, { getContainerStats })
		await flushPromises()
		const rows = wrapper.findAll('tbody tr')

		// in cores: 212.34 % of one core is 2.1 of them
		expect(rows[0].find('.containers-tab__cpu').text()).toContain('2.1 cores')
		expect(rows[0].text()).toContain('256 MB / 8 GB')
		// `backup` is stopped, so it was never sampled -- and "not measured" is not
		// the same answer as "using nothing"
		expect(rows[1].findAll('td')[4].text()).toBe('—')
		expect(rows[1].findAll('td')[5].text()).toBe('—')
		wrapper.unmount()
	})

	it('stops sampling once the tab is gone', async () => {
		vi.useFakeTimers()
		try {
			const { wrapper, getContainerStats } = await setup()
			const before = getContainerStats.mock.calls.length

			wrapper.unmount()
			await vi.advanceTimersByTimeAsync(60_000)

			// an interval outliving its component is how this dashboard once made
			// people log in twice
			expect(getContainerStats.mock.calls.length).toBe(before)
		} finally {
			vi.useRealTimers()
		}
	})

	it('says so when the containers could not be read, instead of showing an empty app', async () => {
		const composeAppContainers = vi.fn().mockRejectedValue({ response: { data: { message: 'compose app `x` not found' } } })
		const wrapper = mount(ContainersTab, {
			props: { appId: 'x' },
			global: {
				plugins: [Buefy, i18n],
				mocks: { $openAPI: { appManagement: { compose: { composeAppContainers } } } },
			},
		})
		await flushPromises()
		expect(wrapper.text()).toContain('compose app `x` not found')
		expect(wrapper.find('table').exists()).toBe(false)
		wrapper.unmount()
	})
	it('opens the health check behind a chip: its command, its timings and its last runs', async () => {
		const { wrapper, getContainerHealth } = await setup()
		expect(wrapper.find('[data-health-detail]').exists()).toBe(false)

		await wrapper.findAll('tbody tr')[0].find('[data-action="health"]').trigger('click')
		await flushPromises()

		expect(getContainerHealth).toHaveBeenCalledWith('jellyfin', 'j1')
		const detail = wrapper.find('[data-health-detail]')
		expect(detail.text()).toContain('curl -f http://localhost:8096/health')
		expect(detail.text()).toContain('Every 30 s, 5 s allowed per run. Failed runs in a row before it is unhealthy: 3.')
		// no start period, no sentence about one
		expect(detail.text()).not.toContain('do not count')
		expect(detail.text()).toContain('failed (1) — connection refused')
		expect(detail.text()).toContain('passed')

		// the chip closes what it opened
		await wrapper.findAll('tbody tr')[0].find('[data-action="health"]').trigger('click')
		expect(wrapper.find('[data-health-detail]').exists()).toBe(false)
		wrapper.unmount()
	})

	it('offers no health check to open on a container that has none', async () => {
		const { wrapper } = await setup()

		// only jellyfin declares one
		expect(wrapper.findAll('[data-action="health"]')).toHaveLength(1)
		wrapper.unmount()
	})

	it('shows no command line to an account the box sent none to', async () => {
		const getContainerHealth = vi.fn().mockResolvedValue({ data: { data: { ...HEALTH, command: '', start_period: 60 } } })
		const { wrapper } = await setup(undefined, { getContainerHealth })

		await wrapper.find('[data-action="health"]').trigger('click')
		await flushPromises()

		const detail = wrapper.find('[data-health-detail]')
		expect(detail.text()).not.toContain('Command')
		expect(detail.text()).toContain('Failed runs in the first 60 s do not count.')
		wrapper.unmount()
	})

	it('says why a health check could not be read', async () => {
		const getContainerHealth = vi.fn().mockRejectedValue({ response: { data: { message: 'compose app `jellyfin` has no container `j1`' } } })
		const { wrapper } = await setup(undefined, { getContainerHealth })

		await wrapper.find('[data-action="health"]').trigger('click')
		await flushPromises()

		expect(wrapper.find('[data-health-detail]').text()).toContain('has no container')
		wrapper.unmount()
	})

	it('sends to the Compose tab and to the logs from an open health check', async () => {
		const { wrapper } = await setup()
		await wrapper.find('[data-action="health"]').trigger('click')
		await flushPromises()

		await wrapper.find('[data-action="edit-check"]').trigger('click')
		await wrapper.find('[data-action="check-logs"]').trigger('click')

		expect(wrapper.emitted('compose')).toHaveLength(1)
		expect(wrapper.emitted('open')).toEqual([{ service: 'jellyfin', containerId: 'j1', tab: 'logs' }].map(e => [e]))
		wrapper.unmount()
	})

	it('offers no Compose tab for an app whose compose file is not edited here', async () => {
		const { wrapper } = await setup(undefined, { props: { canEditCompose: false } })
		await wrapper.find('[data-action="health"]').trigger('click')
		await flushPromises()

		expect(wrapper.find('[data-action="edit-check"]').exists()).toBe(false)
		expect(wrapper.find('[data-action="check-logs"]').exists()).toBe(true)
		wrapper.unmount()
	})
	it('closes an open health check when its container stops: the chip that closes it is gone', async () => {
		const { wrapper, composeAppContainers } = await setup()
		await wrapper.find('[data-action="health"]').trigger('click')
		await flushPromises()
		expect(wrapper.find('[data-health-detail]').exists()).toBe(true)

		const stopped = { ...DATA.containers.jellyfin[0], State: 'exited', Status: 'Exited (0) 1 second ago', Health: '' }
		composeAppContainers.mockResolvedValue({ data: { data: { ...DATA, containers: { ...DATA.containers, jellyfin: [stopped] } } } })
		await wrapper.vm.load()
		await flushPromises()

		expect(wrapper.find('[data-action="health"]').exists()).toBe(false)
		expect(wrapper.find('[data-health-detail]').exists()).toBe(false)
		wrapper.unmount()
	})

	describe('measures', () => {
		// AppManagement names a compose container app:<project>:<service>:<n>
		const ITEMS = {
			items: [
				{ id: 'app:jellyfin:jellyfin:1', name: 'jellyfin', app: 'jellyfin', kind: 'app-container' },
				// the same service in another app must not be taken for this one
				{ id: 'app:other:backup:1', name: 'backup', app: 'other', kind: 'app-container' },
			],
		}
		const points = v => [[1000, v, v, v], [1005, v, v, v], [1010, v, v, v]]
		const SERIES = {
			id: 'app:jellyfin:jellyfin:1',
			step_seconds: 5,
			scale: { cpu: 'percent_of_one_core', cpu_allocation: 4 },
			notes: ['no_cpu_limit'],
			series: [
				{ chart: 'cpu', name: 'user', unit: 'percent', points: points(30) },
				{ chart: 'cpu', name: 'system', unit: 'percent', points: points(10) },
			],
		}
		const STATS = [
			{ container_id: 'j1', cpu_percent: 100, memory_used: 264241152, memory_limit: 25125558682 },
			{ container_id: 'w1', cpu_percent: 12.34, memory_used: 1048576, memory_limit: 0 },
		]
		const withStats = () => ({ getContainerStats: vi.fn().mockResolvedValue({ data: { data: STATS } }) })
		const statsOf = (...list) => ({ getContainerStats: vi.fn().mockResolvedValue({ data: { data: list } }) })
		// a limit of 2 cores: the cell says it, and the alarm is 90 % of it (180 % of one core)
		const LIMITED = { ...SERIES, scale: { cpu: 'percent_of_one_core', cpu_allocation: 2 }, notes: [] }

		it('draws the load of a container whose history it found, in percent of one core like Statistics', async () => {
			statsApi.list.mockResolvedValue(ITEMS)
			statsApi.series.mockResolvedValue(SERIES)
			const { wrapper } = await setup(undefined, withStats())
			await flushPromises()
			const rows = wrapper.findAll('tbody tr')

			expect(statsApi.list).toHaveBeenCalledTimes(1)
			expect(statsApi.list).toHaveBeenCalledWith('app_management')
			expect(statsApi.series).toHaveBeenCalledTimes(1)
			expect(statsApi.series).toHaveBeenCalledWith('app_management', 'app:jellyfin:jellyfin:1', 'live')
			expect(rows[0].find('svg.sparkline').exists()).toBe(true)
			expect(rows[0].find('.containers-tab__cpu ._value').text()).toBe('1 core')
			expect(rows[0].find('.containers-tab__cpu ._of').text()).toBe('of 4')
			expect(rows[0].find('.containers-tab__cpu').attributes('title')).toBe('No processor limit is set: the cores of the machine are the reference.')
			wrapper.unmount()
		})

		it('says the allocation of a limited container, and alarms past 90 % of it', async () => {
			statsApi.list.mockResolvedValue(ITEMS)
			statsApi.series.mockResolvedValue(LIMITED)
			const calm = await setup(undefined, statsOf({ container_id: 'j1', cpu_percent: 170, memory_used: 1, memory_limit: 0 }))
			await flushPromises()
			const cell = calm.wrapper.findAll('tbody tr')[0].find('.containers-tab__cpu')
			expect(cell.attributes('title')).toBe('2 cores allocated')
			expect(cell.find('._of').text()).toBe('of 2')
			expect(cell.find('.is-alert').exists()).toBe(false)
			calm.wrapper.unmount()

			const busy = await setup(undefined, statsOf({ container_id: 'j1', cpu_percent: 185, memory_used: 1, memory_limit: 0 }))
			await flushPromises()
			expect(busy.wrapper.findAll('tbody tr')[0].find('.containers-tab__cpu .is-alert').exists()).toBe(true)
			busy.wrapper.unmount()
		})

		it('alarms on a container without history only when the machine\'s cores are known', async () => {
			// jellyfin's history says the machine has 4 cores (no limit): 380 % of one core on worker-1 is past 90 % of them
			statsApi.list.mockResolvedValue(ITEMS)
			statsApi.series.mockResolvedValue(SERIES)
			const { wrapper } = await setup(undefined, statsOf({ container_id: 'w1', cpu_percent: 380, memory_used: 1, memory_limit: 0 }))
			await flushPromises()
			expect(wrapper.findAll('tbody tr')[3].find('.containers-tab__cpu .is-alert').exists()).toBe(true)
			wrapper.unmount()
		})

		it('writes the allocation as the language does, never a raw float', async () => {
			const items = { items: [
				{ id: 'app:jellyfin:jellyfin:1', name: 'jellyfin', app: 'jellyfin', kind: 'app-container' },
				{ id: 'app:jellyfin:backup:1', name: 'backup', app: 'jellyfin', kind: 'app-container' },
			] }
			const alloc = { 'app:jellyfin:jellyfin:1': 0.1, 'app:jellyfin:backup:1': 0.2 }
			statsApi.list.mockResolvedValue(items)
			statsApi.series.mockImplementation((_, id) => Promise.resolve({ ...LIMITED, id, scale: { cpu: 'percent_of_one_core', cpu_allocation: alloc[id] } }))
			await inFrench(async () => {
				const { wrapper } = await setup(undefined, statsOf(
					{ container_id: 'j1', cpu_percent: 5, memory_used: 1048576, memory_limit: 0 },
					{ container_id: 'b1', cpu_percent: 5, memory_used: 1048576, memory_limit: 0 },
				))
				await flushPromises()
				// 0.1 + 0.2
				expect(wrapper.find('[data-total]').text()).toBe('2 Mo · 0,1 cœur sur 0,3')
				expect(wrapper.findAll('tbody tr')[1].find('.containers-tab__cpu').attributes('title')).toBe('0,2 cœur alloué')
				wrapper.unmount()
			})

			alloc['app:jellyfin:jellyfin:1'] = 1.5
			await inFrench(async () => {
				const { wrapper } = await setup(undefined, statsOf({ container_id: 'j1', cpu_percent: 5, memory_used: 1, memory_limit: 0 }))
				await flushPromises()
				const cell = wrapper.findAll('tbody tr')[0].find('.containers-tab__cpu')
				expect(cell.find('._of').text()).toBe('sur 1,5')
				expect(cell.attributes('title')).toBe('1,5 cœur alloué')
				wrapper.unmount()
			})

			alloc['app:jellyfin:jellyfin:1'] = 1
			const { wrapper } = await setup(undefined, statsOf({ container_id: 'j1', cpu_percent: 5, memory_used: 1, memory_limit: 0 }))
			await flushPromises()
			expect(wrapper.findAll('tbody tr')[0].find('.containers-tab__cpu').attributes('title')).toBe('1 core allocated')
			wrapper.unmount()
		})

		it('draws no curve from a history without CPU points', async () => {
			statsApi.list.mockResolvedValue(ITEMS)
			statsApi.series.mockResolvedValue({ ...SERIES, series: [{ chart: 'memory', name: 'rss', unit: 'bytes', points: points(5) }] })
			const { wrapper } = await setup(undefined, withStats())
			await flushPromises()
			expect(wrapper.find('svg.sparkline').exists()).toBe(false)
			wrapper.unmount()
		})

		it('gives a replica no history of its own and never another replica\'s', async () => {
			vi.useFakeTimers({ now: 2000000000000 })
			try {
				const number = n => ({ Labels: { 'com.docker.compose.container-number': String(n) } })
				const workers = {
					main: 'worker',
					containers: { worker: DATA.containers.worker.map((c, i) => ({ ...c, ...number(i + 1) })) },
				}
				statsApi.list.mockResolvedValue({ items: [{ id: 'app:jellyfin:worker:1', name: 'worker', app: 'jellyfin', kind: 'app-container' }] })
				statsApi.series.mockResolvedValue({ ...SERIES, id: 'app:jellyfin:worker:1' })
				const { wrapper } = await setup({ data: { data: workers } }, statsOf(
					{ container_id: 'w1', cpu_percent: 40, memory_used: 1, memory_limit: 0 },
					{ container_id: 'w2', cpu_percent: 400, memory_used: 1, memory_limit: 0 },
				))
				await flushPromises()
				const [one, two] = wrapper.findAll('tbody tr')
				expect(one.find('svg.sparkline').exists()).toBe(true)
				expect(two.find('svg.sparkline').exists()).toBe(false)

				await vi.advanceTimersByTimeAsync(5000)
				await flushPromises()
				// worker-1's curve stays flat at 40 % (y 16.8 on the floor of 100 without a limit): worker-2's 400 % never lands on it
				expect(one.find('svg.sparkline path').attributes('d')).toMatch(/ 16\.8$/)
				wrapper.unmount()
			} finally {
				vi.useRealTimers()
			}
		})

		it('extends the curve with each sample, after the history even when the browser clock is behind', async () => {
			vi.useFakeTimers({ now: 0 })
			try {
				statsApi.list.mockResolvedValue(ITEMS)
				statsApi.series.mockResolvedValue(SERIES)
				const { wrapper, getContainerStats } = await setup(undefined, withStats())
				await flushPromises()
				const segments = () => (wrapper.find('tbody tr svg.sparkline path').attributes('d').match(/[ML]/g) || []).length
				const before = segments()

				const calls = getContainerStats.mock.calls.length
				await vi.advanceTimersByTimeAsync(5000)
				await flushPromises()
				expect(getContainerStats.mock.calls.length).toBe(calls + 1)
				// at the end of the curve: a sample stamped before the history would be dropped among its points
				expect(segments()).toBe(before + 1)
				// no limit: scaled like Statistics, the highest point + 10 % (110): 100 % of one core is y = 28 - 28 × 100 / 110
				expect(wrapper.find('tbody tr svg.sparkline path').attributes('d')).toMatch(/ 2\.55$/)
				wrapper.unmount()
			} finally {
				vi.useRealTimers()
			}
		})

		it('tops the curve of a limited container at its allocation, and of an unlimited one like Statistics', async () => {
			statsApi.list.mockResolvedValue(ITEMS)
			statsApi.series.mockResolvedValue(LIMITED)
			const limited = await setup(undefined, statsOf({ container_id: 'j1', cpu_percent: 40, memory_used: 1, memory_limit: 0 }))
			await flushPromises()
			// 40 % of one core on 2 cores (200): y = 28 - 28 × 0.2
			expect(limited.wrapper.find('tbody tr svg.sparkline path').attributes('d')).toMatch(/ 22\.4$/)
			limited.wrapper.unmount()

			statsApi.series.mockResolvedValue({ ...SERIES, series: [{ chart: 'cpu', name: 'user', unit: 'percent', points: points(200) }] })
			const busy = await setup(undefined, statsOf({ container_id: 'j1', cpu_percent: 200, memory_used: 1, memory_limit: 0 }))
			await flushPromises()
			// 200 % without a limit: the top is 220, not the machine's 400
			expect(busy.wrapper.find('tbody tr svg.sparkline path').attributes('d')).toMatch(/ 2\.55$/)
			busy.wrapper.unmount()
		})

		it('reads the history of a container that had none after a refresh', async () => {
			statsApi.list.mockResolvedValue(ITEMS)
			statsApi.series.mockResolvedValue(SERIES)
			const { wrapper } = await setup()
			await flushPromises()
			expect(statsApi.series).toHaveBeenCalledTimes(1)

			statsApi.list.mockResolvedValue({ items: [...ITEMS.items, { id: 'app:jellyfin:backup:1', name: 'backup', app: 'jellyfin', kind: 'app-container' }] })
			await wrapper.findAll('button').find(b => b.text() === 'Refresh').trigger('click')
			await flushPromises()
			expect(statsApi.series).toHaveBeenCalledWith('app_management', 'app:jellyfin:backup:1', 'live')
			expect(wrapper.vm.history['app:jellyfin:backup:1']).toBeTruthy()
			wrapper.unmount()
		})

		it('does not call a container alarming on the one-core figure it shows without a history', async () => {
			const getContainerStats = vi.fn().mockResolvedValue({ data: { data: [{ container_id: 'j1', cpu_percent: 150, memory_used: 1, memory_limit: 0 }] } })
			const { wrapper } = await setup(undefined, { getContainerStats })
			await flushPromises()
			expect(wrapper.findAll('tbody tr')[0].find('.containers-tab__cpu .is-alert').exists()).toBe(false)
			wrapper.unmount()
		})

		it('shows the value of a container without history, with no curve and no error', async () => {
			statsApi.list.mockResolvedValue(ITEMS)
			statsApi.series.mockResolvedValue(SERIES)
			const { wrapper } = await setup(undefined, withStats())
			await flushPromises()
			const worker = wrapper.findAll('tbody tr')[3]

			expect(worker.find('svg.sparkline').exists()).toBe(false)
			// its allocation unknown, the machine's cores (from jellyfin's history) stand for it
			expect(worker.find('.containers-tab__cpu ._value').text()).toBe('0.1 cores')
			expect(worker.find('.containers-tab__cpu ._of').text()).toBe('of 4')
			expect(wrapper.find('.message.is-danger').exists()).toBe(false)
			wrapper.unmount()
		})

		it('keeps the values when the history cannot be listed', async () => {
			statsApi.list.mockRejectedValue(new Error('forbidden'))
			const { wrapper } = await setup(undefined, withStats())
			await flushPromises()
			const rows = wrapper.findAll('tbody tr')

			expect(wrapper.find('svg.sparkline').exists()).toBe(false)
			expect(statsApi.series).not.toHaveBeenCalled()
			// no history, no allocation: the cores alone
			expect(rows[0].find('.containers-tab__cpu').text()).toBe('1 core')
			expect(rows[0].text()).toContain('252 MB / 23.4 GB')
			wrapper.unmount()
		})

		it('says the memory on one line, with a bar and its share', async () => {
			const { wrapper } = await setup(undefined, withStats())
			await flushPromises()
			const memory = wrapper.findAll('tbody tr')[0].find('[data-memory]')

			expect(memory.text()).toContain('252 MB / 23.4 GB')
			expect(memory.text()).toContain('1 %')
			expect(memory.find('.containers-tab__bar').exists()).toBe(true)
			// no limit: the amount alone
			const worker = wrapper.findAll('tbody tr')[3].find('[data-memory]')
			expect(worker.text()).toBe('1 MB')
			expect(worker.find('.containers-tab__bar').exists()).toBe(false)
			wrapper.unmount()
		})

		it('copies the whole image name', async () => {
			const writeText = vi.fn().mockResolvedValue()
			Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
			const { wrapper } = await setup(undefined, { toast: vi.fn() })
			const row = wrapper.findAll('tbody tr')[0]

			expect(row.find('[title="jellyfin/jellyfin:10.9"]').exists()).toBe(true)
			await row.find('[data-action="copy-image"]').trigger('click')
			await flushPromises()
			expect(writeText).toHaveBeenCalledWith('jellyfin/jellyfin:10.9')
			wrapper.unmount()
		})

		it('adds up the containers in the head only when there are several', async () => {
			const { wrapper } = await setup(undefined, withStats())
			await flushPromises()
			// the sum in cores, 100 + 12.34 % of one core; no allocation known, no "of"
			expect(wrapper.find('[data-total]').text()).toBe('253 MB · 1.1 cores')
			wrapper.unmount()

			const one = { main: 'jellyfin', containers: { jellyfin: DATA.containers.jellyfin } }
			const single = await setup({ data: { data: one } }, withStats())
			await flushPromises()
			expect(single.wrapper.find('[data-total]').exists()).toBe(false)
			single.wrapper.unmount()
		})

		it('says the CPU in cores of the allocation, in French', async () => {
			statsApi.list.mockResolvedValue(ITEMS)
			statsApi.series.mockResolvedValue(SERIES)
			await inFrench(async () => {
				const { wrapper } = await setup(undefined, statsOf(
					{ container_id: 'j1', cpu_percent: 212.3, memory_used: 264241152, memory_limit: 25125558682 },
					{ container_id: 'w1', cpu_percent: 190, memory_used: 1, memory_limit: 0 },
					{ container_id: 'w2', cpu_percent: 0, memory_used: 1, memory_limit: 0 },
				))
				await flushPromises()
				const cpu = n => wrapper.findAll('tbody tr')[n].find('.containers-tab__cpu')

				expect(cpu(0).find('._value').text()).toBe('2,1 cœurs')
				expect(cpu(0).find('._of').text()).toBe('sur 4')
				expect(cpu(3).find('._value').text()).toBe('1,9 cœur')
				expect(cpu(4).find('._value').text()).toBe('0 cœur')
				// stopped: not measured
				expect(wrapper.findAll('tbody tr')[1].findAll('td')[4].text()).toBe('—')
				wrapper.unmount()
			})
		})

		it('adds up the cores in the head against the machine they share: "4,1 cœurs sur 4"', async () => {
			statsApi.list.mockResolvedValue(ITEMS)
			statsApi.series.mockResolvedValue(SERIES)
			await inFrench(async () => {
				// jellyfin has no limit (4 cores) and worker-1 none known: both share the 4, not 4 each
				const { wrapper } = await setup(undefined, statsOf(
					{ container_id: 'j1', cpu_percent: 212.3, memory_used: 264241152, memory_limit: 0 },
					{ container_id: 'w1', cpu_percent: 200, memory_used: 1048576, memory_limit: 0 },
				))
				await flushPromises()
				expect(wrapper.find('[data-total]').text()).toBe('253 Mo · 4,1 cœurs sur 4')
				wrapper.unmount()
			})
		})

		it('links the port of the app\'s web interface, and only that one', async () => {
			const { wrapper } = await setup(undefined, { props: { webUi: { port_map: '8096', scheme: 'http', hostname: '', index: '/web' } } })
			const chip = wrapper.findAll('tbody tr')[0].find('a.containers-tab__port')

			expect(chip.attributes('href')).toBe('http://10.0.0.5:8096/web')
			expect(chip.text()).toBe('8096 → 8096/tcp')
			wrapper.unmount()

			const other = await setup(undefined, { props: { webUi: { port_map: '9000' } } })
			expect(other.wrapper.find('a.containers-tab__port').exists()).toBe(false)
			other.wrapper.unmount()
		})

		it('asks nothing while the page is hidden, and reads the history again on coming back', async () => {
			vi.useFakeTimers()
			let hidden = false
			Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
			try {
				statsApi.list.mockResolvedValue(ITEMS)
				statsApi.series.mockResolvedValue(SERIES)
				const { wrapper, getContainerStats } = await setup(undefined, withStats())
				await flushPromises()
				expect(statsApi.list).toHaveBeenCalledTimes(1)

				hidden = true
				document.dispatchEvent(new Event('visibilitychange'))
				const calls = getContainerStats.mock.calls.length
				await vi.advanceTimersByTimeAsync(60_000)
				expect(getContainerStats.mock.calls.length).toBe(calls)
				expect(statsApi.list).toHaveBeenCalledTimes(1)

				hidden = false
				document.dispatchEvent(new Event('visibilitychange'))
				await flushPromises()
				expect(getContainerStats.mock.calls.length).toBe(calls + 1)
				expect(statsApi.list).toHaveBeenCalledTimes(2)
				expect(statsApi.series).toHaveBeenCalledTimes(2)
				wrapper.unmount()
			} finally {
				delete document.hidden
				vi.useRealTimers()
			}
		})

		it('stops reading the history once the tab is gone', async () => {
			statsApi.list.mockResolvedValue(ITEMS)
			let answer
			statsApi.series.mockReturnValue(new Promise((resolve) => {
				answer = resolve
			}))
			const { wrapper } = await setup(undefined, withStats())
			await flushPromises()
			wrapper.unmount()
			answer(SERIES)
			await flushPromises()
			document.dispatchEvent(new Event('visibilitychange'))
			await flushPromises()
			expect(statsApi.list).toHaveBeenCalledTimes(1)
		})
	})
})
