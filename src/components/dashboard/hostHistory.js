// The box's stored host history for the dashboard cards: read at start and every minute, extended by the 5 s utilization samples.
import { appendPoint, hostCurves } from '@/components/dashboard/metricCards'
import { createPoller } from '@/components/Stats/poller'
import { statsApi } from '@/service/stats'

const EMPTY = () => hostCurves(null)

export function createHostHistory({ fetch = () => statsApi.series('core', 'host', 'live'), iface, onChange = () => {}, isHidden } = {}) {
	let curves = EMPTY()
	// the last read, so another interface's curves need no read of their own
	let read = null
	// the network curves of the interfaces left since that read, with the live points they got meanwhile
	// a Map: an interface name is data, never an inherited property
	const left = new Map()
	let ok = false
	let stopped = true

	const poller = createPoller({
		intervalMs: 60000,
		isHidden,
		async run() {
			let next = null
			try {
				read = await fetch()
				left.clear()
				next = hostCurves(read, { iface })
			} catch {
				// a refused or failed read leaves the cards without history
			}
			if (stopped) {
				return
			}
			ok = next !== null
			curves = next ?? EMPTY()
			onChange()
		},
	})

	const visibilityChanged = () => poller.visibilityChanged()

	return {
		start() {
			stopped = false
			document.addEventListener('visibilitychange', visibilityChanged)
			poller.start()
		},
		stop() {
			stopped = true
			document.removeEventListener('visibilitychange', visibilityChanged)
			poller.stop()
		},
		visibilityChanged,
		// the whole series holds every interface: another one's curves come from the last read
		follow(name) {
			if (ok) {
				left.set(iface, { rx: curves.rx, tx: curves.tx })
				const { rx, tx } = left.get(name) ?? hostCurves(read, { iface: name })
				curves = { ...curves, rx, tx }
				onChange()
			}
			iface = name
		},
		curves: () => curves,
		available: () => ok,
		// t in Unix seconds like the series; values at the cards' scale
		push({ t, cpu, mem, rx, tx, gpu = [] }) {
			if (!ok) {
				return
			}
			const next = { ...curves }
			for (const [key, v] of Object.entries({ cpu, mem, rx, tx })) {
				if (Number.isFinite(v)) {
					next[key] = appendPoint(curves[key], t, v)
				}
			}
			// a card with no curve in the history gets none made up from the samples
			next.gpu = curves.gpu.map((curve, i) => (curve.length ? appendPoint(curve, t, Number.isFinite(gpu[i]) ? gpu[i] : null) : curve))
			curves = next
			onChange()
		},
	}
}
