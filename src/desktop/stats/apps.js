// What each app uses (the stats list of AppManagement, its containers summed per app) and
// restarting an app, for an account that may manage apps (as AppSection and AppCard do).
import { reactive } from 'vue'
import { recreateReason } from '@/components/Apps/groupActions'
import { createPoller } from '@/components/Stats/poller'
import { statsApi } from '@/service/stats'

const STATE_ORDER = ['running', 'paused', 'crashed', 'stopped', 'unknown']

/**
 * @param {object} raw the stats list's data
 * @param {Function} normalizeItems the dashboard's reader of that list (Stats/statsData)
 * @returns {object[]} one entry per app, most memory first: { name, state, cpu, memory, memoryLimit }
 */
export function usageByApp(raw, normalizeItems) {
	const apps = new Map()
	for (const item of normalizeItems(raw, 'app_management')) {
		if (item.kind !== 'app-container' || !item.app || item.removed)
			continue
		const app = apps.get(item.app) || { name: item.app, state: item.state, cpu: 0, memory: 0, memoryLimit: 0 }
		app.cpu += item.cpu_percent || 0
		app.memory += item.memory_used || 0
		app.memoryLimit += item.memory_limit || 0
		// an app is as alive as its liveliest container
		if (STATE_ORDER.indexOf(item.state) < STATE_ORDER.indexOf(app.state))
			app.state = item.state
		apps.set(item.app, app)
	}
	return [...apps.values()].sort((a, b) => b.memory - a.memory || a.name.localeCompare(b.name))
}

/**
 * @param {object} vm a component with $store and $openAPI
 * @returns {object} reactive { items, restarting: Set, recreating: Set (the restarting ones that are recreates), error: {} } with start(intervalMs), stop(),
 *   restart(name), onRestartEnd(name), onRestartError(name, message)
 */
export function createAppUsage(vm) {
	const owner = Boolean(vm.$store.getters.canWrite)
	const state = reactive({ items: [], restarting: new Set(), recreating: new Set(), error: {} })
	const RESTART_GIVE_UP_MS = 120000 // no word from the box by then: stop saying Restarting
	let poller = null
	const giveUp = new Map() // app → the timer that stops saying Restarting

	function settled(name) {
		clearTimeout(giveUp.get(name))
		giveUp.delete(name)
		state.restarting.delete(name)
		state.recreating.delete(name)
	}

	async function read() {
		try {
			// the dashboard's list reader is a large module: loaded with the first read, not with the desktop
			const { normalizeItems } = await import('@/components/Stats/statsData')
			// statsApi.list answers the body itself ({ items, notes }), already unwrapped
			const body = await statsApi.list('app_management')
			state.items = usageByApp(body, normalizeItems)
		} catch {
			// no answer: the last figures stay
		}
	}

	return Object.assign(state, {
		start(intervalMs) {
			if (!owner)
				return
			poller?.stop()
			poller = createPoller({ run: read, intervalMs })
			poller.start()
		},
		stop() {
			poller?.stop()
			poller = null
		},
		visibilityChanged() {
			poller?.visibilityChanged()
		},
		// status: restart, or recreate (the containers made again from the app's files)
		async restart(name, status = 'restart') {
			if (!owner || state.restarting.has(name))
				return
			state.restarting.add(name)
			if (status === 'recreate')
				state.recreating.add(name)
			delete state.error[name]
			try {
				await vm.$openAPI.appManagement.compose.setComposeAppStatus(name, status)
				// the box may already have said it ended (onRestartEnd) while the request was answered
				if (state.restarting.has(name))
					giveUp.set(name, setTimeout(settled, RESTART_GIVE_UP_MS, name))
			} catch (error) {
				settled(name)
				state.error[name] = status === 'recreate' ? recreateReason(error, vm.$t) || 'error' : error?.response?.data?.message || error?.message || 'error'
			}
		},
		onRestartEnd(name) {
			settled(name)
		},
		onRestartError(name, message) {
			settled(name)
			state.error[name] = message || 'error'
		},
	})
}
