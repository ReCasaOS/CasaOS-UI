// The box's stored host history for the dashboard cards: read at start and every minute, extended by the 5 s utilization samples.
import { appendPoint, hostCurves } from '@/components/dashboard/metricCards'
import { createPoller } from '@/components/Stats/poller'
import { statsApi } from '@/service/stats'

const EMPTY = () => hostCurves(null)

export function createHostHistory({ fetch = () => statsApi.series('core', 'host', 'live'), iface, onChange = () => {}, isHidden } = {}) {
	let curves = EMPTY()
	let ok = false
	let stopped = true

	const poller = createPoller({
		intervalMs: 60000,
		isHidden,
		async run() {
			let next = null
			try {
				next = hostCurves(await fetch(), { iface })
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
		curves: () => curves,
		available: () => ok,
		// t in Unix seconds like the series; values at the cards' scale
		push({ t, cpu, mem, rx, tx }) {
			if (!ok) {
				return
			}
			const next = { ...curves }
			for (const [key, v] of Object.entries({ cpu, mem, rx, tx })) {
				if (Number.isFinite(v)) {
					next[key] = appendPoint(curves[key], t, v)
				}
			}
			curves = next
			onChange()
		},
	}
}
