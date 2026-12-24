// The box's figures for Desktop mode, read as the Classic dashboard reads them (Home.vue
// followUtilization, HealthStrip): an owner reads once and then follows the
// `casaos:system:utilization` socket (about every 5 s); an account with the `system` right asks
// every 10 s; any other account asks nothing.
import { reactive } from 'vue'
import { createRates, followedInterface } from '@/components/dashboard/healthTiles'
import { readNetInterface } from '@/components/dashboard/netInterface'
import { volumeLabel } from '@/components/dashboard/shownDevices'
import { createPoller } from '@/components/Stats/poller'
import { diskStatus } from './health'

const STALE_MS = 30000

// bytes per second between two samples of one interface (as healthTiles.netSpeed, kept here so
// the desktop does not load the dashboard's tile helpers); null until there are two
export function netSpeed(prev, cur) {
	const gap = prev && cur ? Number(cur.time) - Number(prev.time) : 0
	if (!(gap > 0))
		return null
	return { up: Math.max(0, (cur.bytesSent - prev.bytesSent) / gap), down: Math.max(0, (cur.bytesRecv - prev.bytesRecv) / gap) }
}

// the host history (graphs) is loaded with the first start, not with the desktop
async function loadHistory(options) {
	const { createHostHistory } = await import('@/components/dashboard/hostHistory')
	return createHostHistory(options)
}
const POLL_MS = 10000
const DISKS_MS = 60000

function json(value) {
	if (typeof value !== 'string')
		return value
	try {
		return JSON.parse(value)
	} catch {
		return null
	}
}

// a box without a sensor says 0 (the Classic dashboard hides it too): no temperature, not 0 °C
const degrees = value => (Number(value) > 0 ? Number(value) : null)

/**
 * One sample of the box, from the socket's Properties (JSON strings under sys_*) or from
 * GET /v1/sys/utilization's data.
 * @param {object} raw either shape
 * @returns {{cpu: object, mem: object, disk: object, net: object[], gpus: object[]}} the figures
 */
export function parseSample(raw) {
	const pick = (socketKey, restKey) => json(raw?.[socketKey] ?? raw?.[restKey])
	const cpu = pick('sys_cpu', 'cpu') || {}
	const mem = pick('sys_mem', 'mem') || {}
	const disk = pick('sys_disk', 'sys_disk') || {}
	const net = pick('sys_net', 'net')
	const gpu = pick('sys_gpu', 'gpu')
	return {
		cpu: { percent: Number(cpu.percent) || 0, temperature: degrees(cpu.temperature), cores: cpu.num || 0 },
		mem: { used: mem.used || 0, total: mem.total || 0, percent: Number(mem.usedPercent) || 0 },
		disk: { used: disk.used || 0, size: disk.size || 0 },
		net: Array.isArray(net) ? net : [],
		gpus: (Array.isArray(gpu) ? gpu : [])
			.filter(card => card && card.state === 'ok' && Number.isFinite(card.load))
			.map(card => ({ index: card.index, name: card.name, load: card.load, temperature: degrees(card.temperature) })),
	}
}

// the card the account chose (the store's copy, else this browser's), else the default route's, as the dashboard follows it
function chosenInterface(net, pick, kept, rates) {
	return net[followedInterface(net, pick, kept, rates)] || null
}

/**
 * @param {{ vm: object, createHistory?: Function, now?: () => number }} options vm: a component
 *   with $api and $store; createHistory and now are for tests
 * @returns {object} reactive { sample, speed, stale, available, curves } with start(), stop(), onSocket(res)
 */
export function createStatsSource({ vm, createHistory, now = Date.now }) {
	const getters = vm.$store.getters
	const state = reactive({
		sample: null,
		speed: null,
		iface: '', // the card the speed is measured on
		stale: false,
		available: Boolean(getters.canReadModule('system')),
		curves: { cpu: [], mem: [], gpu: [] },
		// the disks with their SMART verdict, once a minute, for an account that may see them
		disks: [],
	})
	const readsDisks = Boolean(getters.canWrite || getters.canReadModule('storage'))
	let disksPoller = null
	let last = null // when the last sample came; null before the first
	let began = null // when the source started: a box that never answers is not "all good"
	let reading = false
	// figures older than STALE_MS, or none at all that long after the start
	const isStale = () => now() - (last ?? began ?? now()) > STALE_MS
	let hiddenAt = null // when the page was hidden
	let prevNet = null
	// the Classic dashboard's rate window: with no default route, the busiest card leads, not the first one seen
	const rateWindow = createRates()
	// counts the samples applied, so a slow reply can tell a newer one came meanwhile
	let generation = 0
	let poller = null
	let staleTimer = null
	let history = null
	let stopped = true
	const onChange = () => {
		state.curves = history.curves()
	}
	async function startHistory() {
		const made = createHistory ? createHistory({ onChange }) : await loadHistory({ onChange })
		if (stopped)
			return
		history = made
		history.start()
	}

	function apply(sample) {
		const iface = chosenInterface(sample.net, vm.$store.state?.networkInterface ?? readNetInterface(), prevNet?.name, rateWindow(sample.net))
		// another interface's counters are not this one's: no speed across a change of interface
		const speed = prevNet && iface && prevNet.name !== iface.name ? null : netSpeed(prevNet, iface)
		// the same interface sampled twice keeps its last speed; another one, or none, starts without
		if (speed || !prevNet || !iface || prevNet.name !== iface.name)
			state.speed = speed
		prevNet = iface
		state.iface = iface?.name || ''
		generation++
		state.sample = sample
		state.stale = false
		last = now()
		if (history) {
			history.push({ t: Math.floor(last / 1000), cpu: sample.cpu.percent, mem: sample.mem.percent, gpu: sample.gpus.map(card => card.load) })
			state.curves = history.curves()
		}
	}

	async function readDisks() {
		try {
			const res = await vm.$api.disks.getDiskList()
			// GET /v1/disks answers { disks, avail }, as the dashboard's HealthStrip reads it
			const disks = res?.data?.data?.disks
			state.disks = (Array.isArray(disks) ? disks : []).map(disk => ({
				name: disk.name,
				model: disk.model || disk.name || '',
				// what a name is chosen from and kept under (shownDevices): the serial, the one volume label
				serial: disk.serial || '',
				label: volumeLabel(disk),
				size: disk.size || 0,
				status: diskStatus(disk),
				temperature: Number(disk.temperature) > 0 ? Number(disk.temperature) : null,
			}))
		} catch {
			// no answer: the last list stays
		}
	}

	async function read() {
		if (reading)
			return
		reading = true
		const before = generation
		try {
			const res = await vm.$api.sys.getUtilization()
			// a socket sample that came while this asked is newer than the reply
			if (res?.data?.data && before === generation)
				apply(parseSample(res.data.data))
		} catch {
			// the box did not answer: the last figures stay, and turn stale
		} finally {
			reading = false
		}
	}

	return Object.assign(state, {
		start() {
			if (!state.available)
				return
			stopped = false
			startHistory()
			if (readsDisks && vm.$api.disks) {
				disksPoller = createPoller({ run: readDisks, intervalMs: DISKS_MS })
				disksPoller.start()
			}
			began = now()
			staleTimer = setInterval(() => {
				state.stale = isStale()
				// an owner's figures come by the socket: when it falls silent, the box is asked itself
				if (state.stale && getters.canWrite && !(typeof document !== 'undefined' && document.hidden))
					read()
			}, 5000)
			if (getters.canWrite) {
				read()
			} else {
				poller = createPoller({ run: read, intervalMs: POLL_MS })
				poller.start()
			}
		},
		stop() {
			stopped = true
			history?.stop()
			history = null
			clearInterval(staleTimer)
			poller?.stop()
			poller = null
			disksPoller?.stop()
			disksPoller = null
		},
		// the pollers pause while the page is hidden; this picks them up again (visibilitychange)
		visibilityChanged() {
			// the time the page was hidden, when nothing is read, does not count against the figures:
			// what was already old before stays old, what was fresh is fresh at once
			const hidden = typeof document !== 'undefined' && document.hidden
			if (hidden) {
				hiddenAt = now()
			} else if (hiddenAt !== null) {
				// only figures that came before the page was hidden are moved on (an owner's socket
				// keeps sending while hidden)
				if (last !== null && last <= hiddenAt)
					last += now() - hiddenAt
				else if (last === null && began !== null)
					began += now() - hiddenAt
				hiddenAt = null
				state.stale = isStale()
			}
			poller?.visibilityChanged()
			disksPoller?.visibilityChanged()
			history?.visibilityChanged?.()
		},
		onSocket(res) {
			if (state.available && res?.Properties)
				apply(parseSample(res.Properties))
		},
	})
}
