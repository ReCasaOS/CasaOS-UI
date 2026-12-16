// What the public demo (CasaOS#362) refuses: the calls that would reach a real machine, its shell, its
// files or its updates. One table: the service worker answers each with NOT_IN_DEMO, which the dashboard
// shows as one plain message (src/service/service.js). The WebSockets of the terminal, the log stream,
// FilesDrop and the VM console never reach a service worker: src/demo.js guards them in the page.

export const NOT_IN_DEMO_MESSAGE = 'not_in_demo'

export const NOT_IN_DEMO = { status: 403, body: { success: 403, message: NOT_IN_DEMO_MESSAGE, data: 'Not available in the demo' } }

// [door, method (null: any), path]
export const DOORS = [
	['box terminal', null, /^\/v1\/sys\/(?:wsssh|ssh-login)$/],
	['container terminal', null, /^\/v1\/container\/[^/]+\/terminal$/],
	['file upload', null, /^\/v2\/casaos\/file\/upload$/],
	['container file upload', null, /^\/v2\/app_management\/container\/[^/]+\/files\/upload$/],
	['VM image upload', null, /^\/v2\/virt_management\/images\/upload$/],
	['FilesDrop', null, /^\/v1\/file\/(?:ws|peers)$/],
	['VM console', null, /^\/v2\/virt_management\/vms\/[^/]+\/console$/],
	['system update', 'POST', /^\/v1\/sys\/update$/],
	['OS upgrade', null, /^\/v1\/sys\/os\/upgrade(?:\/.*)?$/],
	['package update', 'POST', /^\/v1\/sys\/(?:packages|docker)\/update$/],
	['restart or shutdown', 'PUT', /^\/v1\/sys\/state\/[^/]+$/],
	['log stream', null, /^\/v2\/app_management\/logs\/stream$/],
	['app install', 'POST', /^\/v2\/app_management\/compose$/],
	['app uninstall', 'DELETE', /^\/v2\/app_management\/compose\/[^/]+$/],
	['app update', 'PATCH', /^\/v2\/app_management\/compose\/[^/]+$/],
	['image rebuild', 'POST', /^\/v2\/app_management\/compose\/[^/]+\/rebuild$/],
	['git app', 'POST', /^\/v2\/app_management\/git(?:\/.*)?$/],
]

/**
 * @param {string} method
 * @param {string} path
 * @returns {string | null} the name of the door the call knocks on, or null
 */
export function closedDoor(method, path) {
	const verb = method.toUpperCase()
	const door = DOORS.find(([, m, pattern]) => (!m || m === verb) && pattern.test(path))
	return door ? door[0] : null
}
