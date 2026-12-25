// Start, stop or restart every app of a group (CasaOS#327), one after another through the route a card uses for one app
// (PUT /v2/app_management/compose/{id}/status). That route answers before the app has moved, so each app is waited for
// before the next is asked: the group's order is the order of starting, reversed for stopping.
import { withoutContainer } from './gitApps'

export const GROUP_ACTIONS = ['start', 'stop', 'restart', 'recreate']

// a compose app with something to run: a link has no state, a git app never deployed has no container
export const actsOn = app => app.app_type === 'v2app' && !withoutContainer(app)

// the apps the action asks, in its order, and those it leaves out
export function actionPlan(items, action) {
	const apps = items.filter(actsOn)
	return {
		apps: action === 'stop' ? [...apps].reverse() : apps,
		skipped: items.filter(app => !actsOn(app)),
	}
}

export function reasonOf(error) {
	const data = error?.response?.data
	return String(data?.data || data?.message || error?.message || error || '')
}

// What a refused Recreate says (CasaOS#398): the box's own reason; an older box does not know the value and answers 400.
// A current box answers 400 for a body it cannot read as well (its own message then), so only the unknown value, or no
// message at all, reads as an old box.
export function recreateReason(error, t) {
	const reason = reasonOf(error)
	if (error?.response?.status === 400 && (!reason || /invalid compose app status/i.test(reason)))
		return t('This box is too old for Recreate: update the box first.')
	return reason
}

const isRunning = app => app.status === 'running'

// An app already where the action leads is not asked again: the box's start waits up to 20 s for a running app to stop first.
function alreadyThere(app, action) {
	return (action === 'start' && isRunning(app)) || (action === 'stop' && !isRunning(app))
}

/**
 * Asks each app in turn and writes its outcome in `lines` as it goes (one per app: name, title, state, reason), so a
 * panel drawing them follows. An app that fails does not stop the others.
 * @param {object[]} apps in the order to ask them
 * @param {string} action start | stop | restart | recreate
 * @param {object} io how the box is asked
 * @param {Function} io.call (name, action) asks the box
 * @param {Function} io.settled (name, action) resolves once the app got there, rejects if it did not
 * @param {Function} [io.statusOf] (name) resolves to the app's status now, read again before each app (the list may be old)
 * @param {Function} [io.aborted] () true once the page is left: the apps not asked yet stay so
 * @param {object[]} lines filled here, one line per app
 * @returns {Promise<object[]>} the lines, once every app was asked
 */
export async function runGroupAction(apps, action, { call, settled, statusOf, aborted = () => false }, lines = []) {
	lines.splice(0, lines.length, ...apps.map(app => ({ name: app.name, title: app.title, state: 'queued', reason: '' })))
	for (const [i, app] of apps.entries()) {
		if (aborted()) {
			break
		}
		const line = lines[i]
		const status = statusOf ? ((await statusOf(app.name)) ?? app.status) : app.status
		if (alreadyThere({ status }, action)) {
			line.state = 'unchanged'
			continue
		}
		line.state = 'working'
		try {
			// one request, as a card sends it: the box does a restart by itself, so an app this page goes through (a
			// proxy, a VPN) comes back even when the page loses the box on the way
			await call(app.name, action)
			await settled(app.name, action)
			line.state = 'done'
		} catch (error) {
			line.state = 'failed'
			line.reason = reasonOf(error)
		}
	}
	return lines
}

// the state the action leads an app to, as the grid reads it
export const reached = (action, status) => (action === 'stop' ? status !== 'running' : status === 'running')
