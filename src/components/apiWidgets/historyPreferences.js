import { shallowRef } from 'vue'
import { currentToken, signedInAs } from '@/desktop/signedIn'
import { historyCapabilities, historyConfig, widgetHistory } from '@/service/widgetHistory'

export const CHART_KEY = 'widget_charts_v1'
export const ranges = ['1h', '24h', '7d']
const seriesId = /^[a-f0-9]{32}$/
const widgetName = /^custom:[a-z0-9]{8}$/
const empty = () => ({ version: 1, widgets: {} })

export function readPreferences(response) {
	if (response?.status !== 200)
		throw new Error('preferences unavailable')
	if (response.data === '' || (response.data?.success === 200 && response.data.data === ''))
		return empty()
	const data = response.data?.data
	if (response.data?.success !== 200 || data?.version !== 1 || !data.widgets || typeof data.widgets !== 'object' || Array.isArray(data.widgets))
		throw new Error('unknown chart preferences')
	return data
}

export function preference(data, name) {
	const entry = data?.widgets?.[name]
	const series = Array.isArray(entry?.series) ? [...new Set(entry.series.filter(id => typeof id === 'string' && seriesId.test(id)))].slice(0, 4) : []
	return {
		range: ranges.includes(entry?.range) ? entry.range : '24h',
		series,
		primary: series.includes(entry?.primary) ? entry.primary : series[0] || '',
		inline: entry?.inline === true && series.length > 0,
	}
}

const preferenceState = shallowRef(null)
export const chartChanges = shallowRef(0)
let session = ''
let denied = ''
let queue = Promise.resolve()
const cache = new Map()

export function clearHistorySession() {
	session = ''
	preferenceState.value = null
	cache.clear()
	chartChanges.value++
}

export function historySession(store) {
	const user = store?.state?.user
	const token = currentToken()
	if (!store?.getters?.isAdmin || store.state.roleConfirmed !== true || !signedInAs(user?.username) || !token) {
		if (session)
			clearHistorySession()
		return ''
	}
	const scope = JSON.stringify([user.username, token])
	if (scope === denied)
		return ''
	denied = ''
	if (scope !== session) {
		clearHistorySession()
		session = scope
	}
	return scope
}

// All consumers of the same account share short-lived reads and the same pending promise. No timers.
function shared(scope, key, read, ttl = 30000) {
	if (!scope || scope !== session)
		return Promise.reject(new Error('session changed'))
	const old = cache.get(key)
	if (old && old.until > Date.now())
		return old.promise
	const current = () => scope === session && currentToken() === JSON.parse(scope)[1]
	const promise = Promise.resolve().then(() => {
		if (!current())
			throw new Error('session changed')
		return read()
	}).then((value) => {
		if (!current() || cache.get(key)?.promise !== promise)
			throw new Error('session changed')
		return value
	}).catch((error) => {
		if (cache.get(key)?.promise === promise)
			cache.delete(key)
		if ([401, 403].includes(error.status) && scope === session) {
			denied = session
			clearHistorySession()
		}
		throw error
	})
	cache.set(key, { promise, until: Date.now() + ttl })
	if (cache.size > 64)
		cache.delete(cache.keys().next().value)
	return promise
}

export const capability = scope => shared(scope, 'capability', () => historyCapabilities().catch(error => [404, 503].includes(error.status) ? null : Promise.reject(error)), 300000)
export const configFor = (scope, id) => shared(scope, `config:${id}`, () => historyConfig(id))
export const historyFor = (scope, id, revision, ids, range, points) => shared(scope, JSON.stringify(['history', id, revision, ids, range, points]), () => widgetHistory(id, ids, range, points))

export async function preferencesFor(scope, users) {
	const data = await shared(scope, 'preferences', async () => readPreferences(await users.getCustomStorage(CHART_KEY)))
	if (scope === session)
		preferenceState.value = data
	return data
}

export function savedPreference(name) {
	return preference(preferenceState.value, name)
}

export function invalidateHistory(id) {
	for (const key of cache.keys()) {
		if (key === `config:${id}` || (key.startsWith('["history",') && JSON.parse(key)[1] === id))
			cache.delete(key)
	}
	chartChanges.value++
}

export function savePreference(scope, users, name, change) {
	const next = queue.then(async () => {
		if (!widgetName.test(name) || !scope || scope !== session || currentToken() !== JSON.parse(scope)[1])
			throw new Error('session changed')
		const data = readPreferences(await users.getCustomStorage(CHART_KEY))
		if (scope !== session || currentToken() !== JSON.parse(scope)[1])
			throw new Error('session changed')
		const entry = { ...data.widgets[name], ...change }
		const validated = preference({ widgets: { [name]: entry } }, name)
		const widgets = { ...data.widgets }
		if (change === null) {
			if (!Object.hasOwn(widgets, name))
				return
			delete widgets[name]
		} else {
			widgets[name] = { ...entry, ...validated }
		}
		if (Object.keys(widgets).length > 12)
			throw new Error('too many preferences')
		const body = { ...data, widgets }
		const response = await users.setCustomStorage(CHART_KEY, body)
		if (response.data?.success !== 200 || scope !== session)
			throw new Error('preferences could not be saved')
		cache.delete('preferences')
		preferenceState.value = body
		chartChanges.value++
		return validated
	})
	queue = next.catch(() => {})
	return next
}
