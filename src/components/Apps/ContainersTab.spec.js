// @vitest-environment happy-dom

import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '@/plugins/i18n'
import ContainersTab from './ContainersTab.vue'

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
			'{count} port',
			'{count} ports',
			'less than {count} core',
			'{share} % of {limit}',
			'{size} · {share} %',
			'Details of {name}',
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
	// An app of more than two containers folds its cards to a line. The tests of what a card says open them all,
	// as somebody would; the ones of the folding ask for the tab as it arrives.
	if (!overrides.asItArrives)
		await unfold(wrapper)
	return { wrapper, composeAppContainers, setContainerStatus, getContainerStats, getContainerHealth }
}

async function unfold(wrapper) {
	for (const button of wrapper.findAll('[data-action="fold"][aria-expanded="false"]'))
		await button.trigger('click')
}

describe('containersTab', () => {
	it('shows one row per container, the main service first, with its state and ports', async () => {
		const { wrapper, composeAppContainers } = await setup()
		expect(composeAppContainers).toHaveBeenCalledWith('jellyfin')

		const rows = wrapper.findAll('[data-container]')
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

	it('says the state and the health as chips in the head of the card, the health one opening its check', async () => {
		const { wrapper } = await setup()
		const rows = wrapper.findAll('[data-container]')

		expect(rows[1].find('[data-state]').classes()).toContain('_chip')
		expect(rows[1].find('[data-state]').text()).toBe('Stopped · code 137')
		expect(rows[0].find('.containers-tab__health ._chip').text()).toBe('Healthy')
		wrapper.unmount()
	})

	it('has four tiles per card: the load, the memory, the published ports, and how long under the word of the state', async () => {
		const { wrapper } = await setup()
		const rows = wrapper.findAll('[data-container]')

		expect(rows[0].findAll('[data-tile]').map(tile => tile.attributes('data-tile'))).toEqual(['cpu', 'memory', 'ports', 'age'])
		expect(rows[0].findAll('.containers-tab__label').map(label => label.text())).toEqual(['CPU', 'Memory', 'Published ports', 'Running'])
		expect(rows[1].find('[data-tile="age"] .containers-tab__label').text()).toBe('Stopped')
		// no table any more
		expect(wrapper.find('table').exists()).toBe(false)
		wrapper.unmount()
	})

	it('says the state in French: the exit code in the chip, the time under it', async () => {
		await inFrench(async () => {
			const { wrapper } = await setup()
			const rows = wrapper.findAll('[data-container]')

			expect(rows[0].text()).toContain('depuis 2 min')
			expect(rows[1].find('._chip').text()).toBe('Arrêté · code 137')
			expect(rows[1].text()).toContain('il y a 5 min')
			expect(rows[3].text()).toContain('depuis 3 h')
			wrapper.unmount()
		})
	})

	it('shows no health chip on a running container without a check, and says so to who cannot see there is none', async () => {
		await inFrench(async () => {
			const { wrapper } = await setup()
			const worker = wrapper.findAll('[data-container]')[3]

			expect(worker.find('.containers-tab__health').exists()).toBe(false)
			expect(worker.find('.containers-tab__head .is-sr-only').text()).toBe('Pas de test de santé')
			wrapper.unmount()
		})
	})

	it('names the containers of a scaled service, and only those', async () => {
		const { wrapper } = await setup()
		const rows = wrapper.findAll('[data-container]')

		expect(rows[3].text()).toContain('media-worker-1')
		expect(rows[4].text()).toContain('media-worker-2')
		// The name would be noise on the services that have exactly one container,
		// which is nearly every row.
		expect(rows[0].text()).not.toContain('media-jellyfin-1')
		wrapper.unmount()
	})

	it('shows a service Docker runs nothing for, with nothing to open on it', async () => {
		const { wrapper } = await setup()
		const idle = wrapper.findAll('[data-container]')[2]

		expect(idle.text()).toContain('idle')
		expect(idle.text()).toContain('No container')
		idle.findAll('.containers-tab__actions button').forEach(button => expect(button.attributes('disabled')).toBeDefined())
		// nor a container that would have stopped: its tiles keep the dash
		expect(idle.findAll('[data-unmeasured]').map(tile => tile.text())).toEqual(['—', '—'])
		// a line of the compose file with no container: no figure to fold onto its line
		expect(idle.find('[data-fig]').exists()).toBe(false)
		wrapper.unmount()
	})

	it('asks for the logs of the container that was clicked, and for its terminal', async () => {
		const { wrapper } = await setup()
		// by name, not by position: the row grew start/stop/restart buttons in front
		// of these two, and an index would have moved with them
		const row = wrapper.findAll('[data-container]')[4]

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
		const stopped = wrapper.findAll('[data-container]')[1]

		expect(stopped.find('[data-action="logs"]').attributes('disabled')).toBeUndefined()
		expect(stopped.find('[data-action="terminal"]').attributes('disabled')).toBeDefined()
		wrapper.unmount()
	})

	it('acts on one container rather than on the whole stack', async () => {
		const { wrapper, composeAppContainers, setContainerStatus } = await setup()

		await wrapper.findAll('[data-container]')[0].find('[data-action="restart"]').trigger('click')
		await flushPromises()

		// the container's own id, not the service name: a scaled service holds several
		expect(setContainerStatus).toHaveBeenCalledWith('jellyfin', 'j1', 'restart')
		// and the row has to show what happened, so the tab re-reads instead of guessing
		expect(composeAppContainers).toHaveBeenCalledTimes(2)
		wrapper.unmount()
	})

	it('offers stop to a running container and start to a stopped one', async () => {
		const { wrapper } = await setup()
		const rows = wrapper.findAll('[data-container]')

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

		await wrapper.findAll('[data-container]')[0].find('[data-action="stop"]').trigger('click')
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
		const rows = wrapper.findAll('[data-container]')

		// in cores: 212.34 % of one core is 2.1 of them
		expect(rows[0].find('.containers-tab__cpu').text()).toContain('2.1 cores')
		expect(rows[0].find('[data-memory]').text()).toContain('256 MB')
		expect(rows[0].find('[data-memory]').text()).toContain('3 % of 8 GB')
		// `backup` is stopped, so it was never sampled -- and "not measured" is not
		// the same answer as "using nothing": each tile says why it has no figure
		expect(rows[1].findAll('[data-unmeasured]').map(tile => tile.text())).toEqual(['No measure: the container is not running.', 'No measure: the container is not running.'])
		// a container that runs and was not sampled keeps the dash
		expect(rows[3].findAll('[data-unmeasured]').map(tile => tile.text())).toEqual(['—', '—'])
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

		await wrapper.findAll('[data-container]')[0].find('[data-action="health"]').trigger('click')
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
		await wrapper.findAll('[data-container]')[0].find('[data-action="health"]').trigger('click')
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
			const rows = wrapper.findAll('[data-container]')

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
			const cell = calm.wrapper.findAll('[data-container]')[0].find('.containers-tab__cpu')
			expect(cell.attributes('title')).toBe('2 cores allocated')
			expect(cell.find('._of').text()).toBe('of 2')
			expect(cell.find('.is-alert').exists()).toBe(false)
			calm.wrapper.unmount()

			const busy = await setup(undefined, statsOf({ container_id: 'j1', cpu_percent: 185, memory_used: 1, memory_limit: 0 }))
			await flushPromises()
			expect(busy.wrapper.findAll('[data-container]')[0].find('.containers-tab__cpu .is-alert').exists()).toBe(true)
			busy.wrapper.unmount()
		})

		it('alarms on a container without history only when the machine\'s cores are known', async () => {
			// jellyfin's history says the machine has 4 cores (no limit): 380 % of one core on worker-1 is past 90 % of them
			statsApi.list.mockResolvedValue(ITEMS)
			statsApi.series.mockResolvedValue(SERIES)
			const { wrapper } = await setup(undefined, statsOf({ container_id: 'w1', cpu_percent: 380, memory_used: 1, memory_limit: 0 }))
			await flushPromises()
			expect(wrapper.findAll('[data-container]')[3].find('.containers-tab__cpu .is-alert').exists()).toBe(true)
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
				expect(wrapper.findAll('[data-container]')[1].find('.containers-tab__cpu').attributes('title')).toBe('0,2 cœur alloué')
				wrapper.unmount()
			})

			alloc['app:jellyfin:jellyfin:1'] = 1.5
			await inFrench(async () => {
				const { wrapper } = await setup(undefined, statsOf({ container_id: 'j1', cpu_percent: 5, memory_used: 1, memory_limit: 0 }))
				await flushPromises()
				const cell = wrapper.findAll('[data-container]')[0].find('.containers-tab__cpu')
				expect(cell.find('._of').text()).toBe('sur 1,5')
				expect(cell.attributes('title')).toBe('1,5 cœur alloué')
				wrapper.unmount()
			})

			alloc['app:jellyfin:jellyfin:1'] = 1
			const { wrapper } = await setup(undefined, statsOf({ container_id: 'j1', cpu_percent: 5, memory_used: 1, memory_limit: 0 }))
			await flushPromises()
			expect(wrapper.findAll('[data-container]')[0].find('.containers-tab__cpu').attributes('title')).toBe('1 core allocated')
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
				const [one, two] = wrapper.findAll('[data-container]')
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
				const segments = () => (wrapper.find('[data-container] svg.sparkline path').attributes('d').match(/[ML]/g) || []).length
				const before = segments()

				const calls = getContainerStats.mock.calls.length
				await vi.advanceTimersByTimeAsync(5000)
				await flushPromises()
				expect(getContainerStats.mock.calls.length).toBe(calls + 1)
				// at the end of the curve: a sample stamped before the history would be dropped among its points
				expect(segments()).toBe(before + 1)
				// no limit: scaled like Statistics, the highest point + 10 % (110): 100 % of one core is y = 28 - 28 × 100 / 110
				expect(wrapper.find('[data-container] svg.sparkline path').attributes('d')).toMatch(/ 2\.55$/)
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
			expect(limited.wrapper.find('[data-container] svg.sparkline path').attributes('d')).toMatch(/ 22\.4$/)
			limited.wrapper.unmount()

			statsApi.series.mockResolvedValue({ ...SERIES, series: [{ chart: 'cpu', name: 'user', unit: 'percent', points: points(200) }] })
			const busy = await setup(undefined, statsOf({ container_id: 'j1', cpu_percent: 200, memory_used: 1, memory_limit: 0 }))
			await flushPromises()
			// 200 % without a limit: the top is 220, not the machine's 400
			expect(busy.wrapper.find('[data-container] svg.sparkline path').attributes('d')).toMatch(/ 2\.55$/)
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
			expect(wrapper.findAll('[data-container]')[0].find('.containers-tab__cpu .is-alert').exists()).toBe(false)
			wrapper.unmount()
		})

		it('shows the value of a container without history, with no curve and no error', async () => {
			statsApi.list.mockResolvedValue(ITEMS)
			statsApi.series.mockResolvedValue(SERIES)
			const { wrapper } = await setup(undefined, withStats())
			await flushPromises()
			const worker = wrapper.findAll('[data-container]')[3]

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
			const rows = wrapper.findAll('[data-container]')

			expect(wrapper.find('svg.sparkline').exists()).toBe(false)
			expect(statsApi.series).not.toHaveBeenCalled()
			// no history, no allocation: the cores alone
			expect(rows[0].find('.containers-tab__cpu').text()).toBe('1 core')
			expect(rows[0].find('[data-memory]').text()).toContain('252 MB')
			wrapper.unmount()
		})

		it('says the memory, its bar, and its share of the limit; "No limit" without one', async () => {
			const { wrapper } = await setup(undefined, withStats())
			await flushPromises()
			const memory = wrapper.findAll('[data-container]')[0].find('[data-memory]')

			expect(memory.find('._value').text()).toBe('252 MB')
			expect(memory.text()).toContain('1 % of 23.4 GB')
			expect(memory.find('.containers-tab__bar').exists()).toBe(true)
			// no limit: the amount, and the words
			const worker = wrapper.findAll('[data-container]')[3].find('[data-memory]')
			expect(worker.find('._value').text()).toBe('1 MB')
			expect(worker.text()).toContain('No limit')
			expect(worker.find('.containers-tab__bar').exists()).toBe(false)
			wrapper.unmount()
		})

		it('copies the whole image name', async () => {
			const writeText = vi.fn().mockResolvedValue()
			Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
			const { wrapper } = await setup(undefined, { toast: vi.fn() })
			const row = wrapper.findAll('[data-container]')[0]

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
				const cpu = n => wrapper.findAll('[data-container]')[n].find('.containers-tab__cpu')

				expect(cpu(0).find('._value').text()).toBe('2,1 cœurs')
				expect(cpu(0).find('._of').text()).toBe('sur 4')
				expect(cpu(3).find('._value').text()).toBe('1,9 cœur')
				expect(cpu(4).find('._value').text()).toBe('0 cœur')
				// stopped: not measured
				expect(wrapper.findAll('[data-container]')[1].find('[data-tile="cpu"] [data-unmeasured]').text()).toBe('Pas de mesure : le conteneur ne tourne pas.')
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
			const chip = wrapper.findAll('[data-container]')[0].find('a.containers-tab__port')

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

		it('writes a load that one decimal would call 0 as less than a tenth of a core, and a load of none as 0', async () => {
			await inFrench(async () => {
				const { wrapper } = await setup(undefined, statsOf(
					{ container_id: 'j1', cpu_percent: 0.2, memory_used: 1, memory_limit: 0 },
					{ container_id: 'w1', cpu_percent: 0, memory_used: 1, memory_limit: 0 },
					{ container_id: 'w2', cpu_percent: 5, memory_used: 1, memory_limit: 0 },
				))
				await flushPromises()
				const cpu = n => wrapper.findAll('[data-container]')[n].find('.containers-tab__cpu ._value').text()

				expect(cpu(0)).toBe('moins de 0,1 cœur')
				expect(cpu(3)).toBe('0 cœur')
				expect(cpu(4)).toBe('0,1 cœur')
				wrapper.unmount()
			})
		})

		it('opens the card of a container past 90 % of its cores, once the history said how many it may use', async () => {
			statsApi.list.mockResolvedValue(ITEMS)
			statsApi.series.mockResolvedValue(SERIES)
			const { wrapper } = await setup(undefined, { ...statsOf({ container_id: 'j1', cpu_percent: 390, memory_used: 1, memory_limit: 0 }, { container_id: 'w1', cpu_percent: 300, memory_used: 1, memory_limit: 0 }), asItArrives: true })
			await flushPromises()
			const cards = wrapper.findAll('[data-container]')

			// 3.9 cores of 4 is an alert, 3 of 4 is not
			expect(cards[0].classes()).toContain('is-alert')
			expect(cards[0].classes()).not.toContain('is-folded')
			expect(cards[0].find('[data-tile="cpu"] .containers-tab__label').text()).toBe('CPU, last 15 minutes')
			expect(cards[3].classes()).toContain('is-folded')
			wrapper.unmount()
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

describe('containersTab, folded past two containers', () => {
	const two = { main: 'jellyfin', containers: { jellyfin: DATA.containers.jellyfin, worker: [DATA.containers.worker[0]] } }
	const stats = (...list) => ({ getContainerStats: vi.fn().mockResolvedValue({ data: { data: list } }), asItArrives: true })
	const open = wrapper => wrapper.findAll('[data-container]').map(card => !card.classes().includes('is-folded'))

	it('shows the cards of one or two containers whole, with nothing to fold', async () => {
		const { wrapper } = await setup({ data: { data: two } }, { asItArrives: true })

		expect(open(wrapper)).toEqual([true, true])
		expect(wrapper.find('[data-action="fold"]').exists()).toBe(false)
		expect(wrapper.findAll('[data-tile]')).toHaveLength(8)
		wrapper.unmount()
	})

	it('folds the cards of more than two to a line, and opens the one that is stopped', async () => {
		const { wrapper } = await setup(undefined, stats({ container_id: 'j1', cpu_percent: 212.3, memory_used: 268435456, memory_limit: 8589934592 }))
		await flushPromises()
		const cards = wrapper.findAll('[data-container]')

		// jellyfin, backup (stopped), idle (no container), two workers
		expect(open(wrapper)).toEqual([false, true, false, false, false])
		// the folded line keeps the load, the memory and the ports, and the five actions
		expect(cards[0].findAll('[data-fig]').map(fig => fig.text())).toEqual(['CPU: 2.1 cores', 'Memory: 256 MB · 3 %', '1 port'])
		expect(cards[0].findAll('.containers-tab__actions button')).toHaveLength(5)
		expect(cards[0].find('[data-tile]').exists()).toBe(false)
		expect(cards[3].find('[data-fig="ports"]').text()).toBe('no port')
		// the open one has its tiles
		expect(cards[1].findAll('[data-tile]')).toHaveLength(4)
		wrapper.unmount()
	})

	it('opens and folds a card on its chevron, and says which way it goes', async () => {
		const { wrapper } = await setup(undefined, { asItArrives: true })
		const card = () => wrapper.findAll('[data-container]')[0]

		expect(card().find('[data-action="fold"]').attributes()).toMatchObject({ 'aria-expanded': 'false', 'aria-label': 'Details of jellyfin' })
		await card().find('[data-action="fold"]').trigger('click')
		expect(card().classes()).not.toContain('is-folded')
		expect(card().findAll('[data-tile]')).toHaveLength(4)
		expect(card().find('[data-action="fold"]').attributes('aria-expanded')).toBe('true')
		await card().find('[data-action="fold"]').trigger('click')
		expect(card().classes()).toContain('is-folded')
		// a refresh leaves the choice alone, folded or open
		const refresh = async () => {
			await wrapper.findAll('button').find(b => b.text() === 'Refresh').trigger('click')
			await flushPromises()
		}
		await refresh()
		expect(open(wrapper)).toEqual([false, true, false, false, false])
		await wrapper.findAll('[data-container]')[3].find('[data-action="fold"]').trigger('click')
		await wrapper.findAll('[data-container]')[1].find('[data-action="fold"]').trigger('click')
		await refresh()
		expect(open(wrapper)).toEqual([false, false, false, true, false])
		wrapper.unmount()
	})

	it('keeps the choice of a card whose container was made again under the same name', async () => {
		const composeAppContainers = vi.fn().mockResolvedValue({ data: { data: DATA } })
		const wrapper = mount(ContainersTab, {
			props: { appId: 'jellyfin' },
			global: { plugins: [Buefy, i18n], mocks: { $baseIp: '10.0.0.5', $openAPI: { appManagement: { compose: { composeAppContainers } } }, $api: { container: { getContainerStats: vi.fn().mockResolvedValue({ data: { data: [] } }) } } } },
		})
		await flushPromises()
		await wrapper.findAll('[data-container]')[0].find('[data-action="fold"]').trigger('click')
		expect(open(wrapper)[0]).toBe(true)
		// an update: the same container name, another id
		const again = JSON.parse(JSON.stringify(DATA))
		again.containers.jellyfin[0].ID = 'j2'
		composeAppContainers.mockResolvedValue({ data: { data: again } })
		await wrapper.findAll('button').find(b => b.text() === 'Refresh').trigger('click')
		await flushPromises()
		expect(open(wrapper)[0]).toBe(true)
		wrapper.unmount()
	})

	it('opens the card of a container whose health check fails', async () => {
		const sick = JSON.parse(JSON.stringify(DATA))
		Object.assign(sick.containers.worker[1], { Health: 'unhealthy', Status: 'Up 3 hours (unhealthy)' })
		const { wrapper } = await setup({ data: { data: sick } }, { asItArrives: true })

		expect(open(wrapper)).toEqual([false, true, false, false, true])
		wrapper.unmount()
	})

	it('closes the health check of a card that is folded: its chip then says closed, and one click opens both again', async () => {
		const { wrapper, getContainerHealth } = await setup(undefined, { asItArrives: true })
		const card = () => wrapper.findAll('[data-container]')[0]

		await card().find('[data-action="health"]').trigger('click')
		await flushPromises()
		await card().find('[data-action="fold"]').trigger('click')
		expect(card().classes()).toContain('is-folded')
		expect(card().find('[data-action="health"]').attributes('aria-expanded')).toBe('false')
		// nothing reads a check nobody sees
		const reads = getContainerHealth.mock.calls.length
		await wrapper.findAll('button').find(b => b.text() === 'Refresh').trigger('click')
		await flushPromises()
		expect(getContainerHealth.mock.calls.length).toBe(reads)
		await card().find('[data-action="health"]').trigger('click')
		await flushPromises()
		expect(card().classes()).not.toContain('is-folded')
		expect(card().find('[data-health-detail]').exists()).toBe(true)
		wrapper.unmount()
	})

	it('opens a folded card for the health check its chip asks for', async () => {
		const { wrapper } = await setup(undefined, { asItArrives: true })

		await wrapper.findAll('[data-container]')[0].find('[data-action="health"]').trigger('click')
		await flushPromises()
		expect(wrapper.findAll('[data-container]')[0].classes()).not.toContain('is-folded')
		expect(wrapper.findAll('[data-container]')[0].find('[data-health-detail]').exists()).toBe(true)
		wrapper.unmount()
	})

	it('opens once the card of a container in alert when the first measures come, and marks it', async () => {
		// no limit of processor is known without a history: the memory past 90 % of its limit is the alert here
		const { wrapper } = await setup(undefined, stats(
			{ container_id: 'w1', cpu_percent: 10, memory_used: 95, memory_limit: 100 },
			{ container_id: 'w2', cpu_percent: 10, memory_used: 10, memory_limit: 100 },
		))
		await flushPromises()

		expect(open(wrapper)).toEqual([false, true, false, true, false])
		expect(wrapper.findAll('[data-container]')[3].classes()).toContain('is-alert')
		expect(wrapper.findAll('[data-container]')[4].classes()).not.toContain('is-alert')
		// and the red has its words
		expect(wrapper.findAll('[data-container]')[3].find('[data-alert]').exists()).toBe(true)
		expect(wrapper.findAll('[data-container]')[4].find('[data-alert]').exists()).toBe(false)
		// the one time is not used up by a first reading of the containers that failed: see the next test
		// folded again by somebody, it stays folded while the alert lasts
		await wrapper.findAll('[data-container]')[3].find('[data-action="fold"]').trigger('click')
		wrapper.vm.poller.now()
		await flushPromises()
		expect(open(wrapper)).toEqual([false, true, false, false, false])
		wrapper.unmount()
	})

	it('still opens the card in alert when the containers could only be read at the second try', async () => {
		const composeAppContainers = vi.fn().mockRejectedValueOnce(new Error('timeout')).mockResolvedValue({ data: { data: DATA } })
		const wrapper = mount(ContainersTab, {
			props: { appId: 'jellyfin' },
			global: { plugins: [Buefy, i18n], mocks: { $baseIp: '10.0.0.5', $openAPI: { appManagement: { compose: { composeAppContainers } } }, $api: { container: { getContainerStats: vi.fn().mockResolvedValue({ data: { data: [{ container_id: 'w1', cpu_percent: 10, memory_used: 95, memory_limit: 100 }] } }) } } } },
		})
		await flushPromises()
		expect(wrapper.find('.message.is-danger').exists()).toBe(true)
		await wrapper.findAll('button').find(b => b.text() === 'Refresh').trigger('click')
		await flushPromises()
		expect(open(wrapper)).toEqual([false, true, false, true, false])
		wrapper.unmount()
	})

	it('still opens the card past 90 % of its cores, which only the history tells, when the containers came at the second try', async () => {
		const composeAppContainers = vi.fn().mockRejectedValueOnce(new Error('timeout')).mockResolvedValue({ data: { data: DATA } })
		statsApi.list.mockResolvedValue({ items: [{ id: 'app:jellyfin:jellyfin:1', name: 'jellyfin', app: 'jellyfin', kind: 'app-container' }] })
		const points = [[1000, 190, 190, 190], [1005, 190, 190, 190]]
		statsApi.series.mockResolvedValue({ id: 'app:jellyfin:jellyfin:1', step_seconds: 5, scale: { cpu: 'percent_of_one_core', cpu_allocation: 2 }, notes: [], series: [{ chart: 'cpu', name: 'user', unit: 'percent', points }] })
		const wrapper = mount(ContainersTab, {
			props: { appId: 'jellyfin' },
			global: { plugins: [Buefy, i18n], mocks: { $baseIp: '10.0.0.5', $openAPI: { appManagement: { compose: { composeAppContainers } } }, $api: { container: { getContainerStats: vi.fn().mockResolvedValue({ data: { data: [{ container_id: 'j1', cpu_percent: 195, memory_used: 10, memory_limit: 0 }] } }) } } } },
		})
		await flushPromises()
		await wrapper.findAll('button').find(b => b.text() === 'Refresh').trigger('click')
		await flushPromises()
		expect(open(wrapper)).toEqual([true, true, false, false, false])
		wrapper.unmount()
	})

	it('leaves folded a card in alert that somebody folded before the first measures came', async () => {
		let answer
		const getContainerStats = vi.fn().mockReturnValue(new Promise((resolve) => {
			answer = resolve
		}))
		const { wrapper } = await setup(undefined, { getContainerStats, asItArrives: true })
		const worker = () => wrapper.findAll('[data-container]')[3]

		await worker().find('[data-action="fold"]').trigger('click')
		await worker().find('[data-action="fold"]').trigger('click')
		expect(worker().classes()).toContain('is-folded')
		answer({ data: { data: [{ container_id: 'w1', cpu_percent: 10, memory_used: 95, memory_limit: 100 }] } })
		await flushPromises()
		expect(worker().classes()).toContain('is-alert')
		expect(worker().classes()).toContain('is-folded')
		wrapper.unmount()
	})

	it('shows that it is reading while it has nothing to show yet', async () => {
		const composeAppContainers = vi.fn().mockReturnValue(new Promise(() => {}))
		const wrapper = mount(ContainersTab, {
			props: { appId: 'jellyfin' },
			global: { plugins: [Buefy, i18n], mocks: { $baseIp: '10.0.0.5', $openAPI: { appManagement: { compose: { composeAppContainers } } }, $api: { container: { getContainerStats: vi.fn().mockResolvedValue({ data: { data: [] } }) } } } },
		})
		await flushPromises()
		expect(wrapper.find('[data-loading]').exists()).toBe(true)
		expect(wrapper.text()).not.toContain('Docker knows no container for this app.')
		wrapper.unmount()
	})
})
