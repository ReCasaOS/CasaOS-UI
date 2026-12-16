// The page's side of the public demo (CasaOS#362), loaded by src/main.js only in a demo build: it waits until
// the demo's service worker answers the page's calls, and stands in for the socket.io message bus.

const RELOADED = 'recasaos-demo-reloaded'
const UTILIZATION_MS = 5000

/**
 * Resolves once the demo's worker controls the page, so the app's first call is already answered.
 * A hard reload (Ctrl+Shift+R) leaves the page uncontrolled while the worker is active: the page then
 * reloads once, as a plain reload is controlled again.
 */
export async function waitForWorker(sw = navigator.serviceWorker, page = window) {
	if (!sw) {
		throw new Error('This browser cannot run the demo: it has no service worker.')
	}
	const registration = import.meta.env.DEV
		? await sw.register('/mock/demo/sw.js', { type: 'module', scope: '/' })
		: await sw.register('/sw.js', { scope: '/' })
	if (sw.controller) {
		page.sessionStorage.removeItem(RELOADED)
		return
	}
	if (registration.active && !page.sessionStorage.getItem(RELOADED)) {
		page.sessionStorage.setItem(RELOADED, '1')
		page.location.reload()
		return new Promise(() => {})
	}
	await new Promise(resolve => sw.addEventListener('controllerchange', resolve, { once: true }))
	page.sessionStorage.removeItem(RELOADED)
}

// a counter's total after `tick` ticks: each tick adds a positive step the wave shapes, so it never goes down
// (the Network widget turns a drop into a false zero sample)
function counter(start, step, tick, sign) {
	let total = start
	for (let k = 1; k <= tick; k++) total += step * (2 + sign * Math.sin(k / 3))
	return total
}

// the figures of /v1/sys/utilization, moving a little each time, as the box's bus sends them every few seconds
export function utilizationEvent(data, tick) {
	const wave = Math.sin(tick / 3)
	const cpu = { ...data.cpu, percent: Math.max(1, Math.round(data.cpu.percent + 6 * wave + (tick % 4))) }
	const mem = { ...data.mem, usedPercent: Math.round(data.mem.usedPercent + 2 * wave) }
	const net = (data.net ?? []).map(card => ({
		...card,
		bytesRecv: counter(card.bytesRecv, 2_400_000, tick, 1),
		bytesSent: counter(card.bytesSent, 700_000, tick, -1),
		time: Math.floor(Date.now() / 1000),
	}))
	return {
		Properties: {
			sys_cpu: JSON.stringify(cpu),
			sys_mem: JSON.stringify(mem),
			sys_disk: JSON.stringify(data.sys_disk),
			sys_net: JSON.stringify(net),
			sys_usb: JSON.stringify(data.sys_usb ?? []),
			sys_gpu: JSON.stringify(data.gpu ?? []),
		},
	}
}

/**
 * The message bus of the demo: what src/plugins/socket.js needs of a socket.io client (on, off), fed by
 * a timer for the utilization and by the worker for the end of a start, stop or restart.
 */
export function demoBus({ sw = navigator.serviceWorker, every = UTILIZATION_MS, fetchJson = url => fetch(url).then(r => r.json()) } = {}) {
	const listeners = new Map()
	const emit = (event, payload) => (listeners.get(event) ?? []).slice().forEach(listener => listener(payload))
	const bus = {
		on(event, listener) {
			listeners.set(event, [...(listeners.get(event) ?? []), listener])
			return bus
		},
		off(event, listener) {
			listeners.set(event, (listeners.get(event) ?? []).filter(l => l !== listener))
			return bus
		},
		emit,
	}
	sw?.addEventListener('message', ({ data }) => {
		if (data?.demoBus) {
			emit(data.demoBus, { Properties: data.Properties })
		}
	})
	let tick = 0
	const send = () => fetchJson('/v1/sys/utilization').then(({ data }) => emit('casaos:system:utilization', utilizationEvent(data, tick++))).catch(() => {})
	setTimeout(send, 800)
	setInterval(send, every)
	return bus
}

export async function startDemo() {
	await waitForWorker()
	return demoBus()
}
