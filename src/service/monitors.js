import { api } from './service.js'

// The addresses the box watches (core, /v1/sys/monitors), owner only. An address is { id, name, url, insecure_tls } and comes back with
// what its last read said: status ('pending', 'up' or 'down'), code, ms, error, since, checked. A refusal is an Error with the HTTP
// `status` (0 when the box did not answer) and the core's `message` ('' when it gave none). A core older than the feature answers 400.
const PREFIX = '/sys/monitors'

async function answer(call) {
	try {
		return (await call()).data.data
	} catch (error) {
		const body = error?.response?.data
		const refusal = new Error(typeof body?.message === 'string' ? body.message : '')
		refusal.status = error?.response?.status ?? 0
		throw refusal
	}
}

const change = ({ name, url, insecure_tls }) => ({ name, url, insecure_tls: insecure_tls === true })

// the addresses, in the order they were added
export const listMonitors = async () => (await answer(() => api.get(PREFIX)))?.monitors || []
export const createMonitor = monitor => answer(() => api.post(PREFIX, change(monitor)))
export const updateMonitor = (id, monitor) => answer(() => api.put(`${PREFIX}/${encodeURIComponent(id)}`, change(monitor)))
export const deleteMonitor = id => answer(() => api.delete(`${PREFIX}/${encodeURIComponent(id)}`))
