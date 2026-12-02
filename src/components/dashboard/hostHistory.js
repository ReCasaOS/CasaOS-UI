// The box's stored host history for the dashboard cards: read at start and every minute, extended by the 5 s utilization samples.
import { appendPoint, hostCurves } from '@/components/dashboard/metricCards'
import { createPoller } from '@/components/Stats/poller'
import { statsApi } from '@/service/stats'

const EMPTY = () => hostCurves(null)

export function createHostHistory({ fetch = () => statsApi.series('core', 'host', 'live'), iface, onChange = () => {}, isHidden } = {}) {
	let curves = EMPTY()
	let ok = true

	const poller = createPoller({
		intervalMs: 60000,
		...(isHidden ? { isHidden } : {}),
		async run() {
			try {
				curves = hostCurves(await fetch(), { iface })
				ok = true
			} catch {
				curves = EMPTY()
				ok = false
			}
			onChange()
		},
	})

	return {
		start: () => poller.start(),
		stop: () => poller.stop(),
		curves: () => curves,
		available: () => ok,
		// t in Unix seconds like the series; values at the cards' scale
		push({ t, cpu, mem, rx, tx }) {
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
