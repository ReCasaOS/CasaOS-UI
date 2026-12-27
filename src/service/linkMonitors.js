// The address monitor a link made (CasaOS#320): its id is kept in the link's own entry of the account's list, as `monitor_id`.
// Only that monitor is ever removed from a link, and only while it still watches the link's address. Monitor routes are the
// owner's: nothing here calls them for another account. Nothing here throws to a link change.
import escape from 'lodash/escape'
import events from '@/events/events'
import { linkTitle, monitorFor, normalizeLinkAddress } from '@/mixins/app/linkAddress'
import { refresh } from './monitorsStatus'

// loaded when a call runs: the service client brings the router and the store with it
const routes = () => import('./monitors.js')

const isOwner = vm => vm.$store.getters.isAdmin === true
const addressOf = link => normalizeLinkAddress(link?.hostname ?? link?.host, window.location)
// the core takes a name of 60 characters at most
const monitorName = title => [...String(title).trim()].slice(0, 60).join('')

// the link's own monitor in a list, or null
export function ownMonitor(list, link) {
	const own = link?.monitor_id ? (list || []).filter(monitor => monitor?.id === link.monitor_id) : []
	return monitorFor(own, addressOf(link))
}

function toast(vm, message) {
	// shown as HTML
	vm.$buefy.toast.open({ message: escape(message), type: 'is-danger', position: 'is-top', duration: 6000 })
}

const refused = (vm, error) => toast(vm, vm.$t('The change could not be saved: {error}', { error: error.message }))
const stillWatched = (vm, link) => toast(vm, vm.$t('{address} is still watched. Remove it in Settings → Address monitoring.', { address: addressOf(link) }))

async function reread(vm) {
	await refresh({ force: true })
	vm.$EventBus?.$emit?.(events.MONITORS_CHANGED)
}

// Read again just before deleting: the address may have been changed in Settings since the card read it.
async function drop(link) {
	try {
		const { listMonitors, deleteMonitor } = await routes()
		const mine = ownMonitor(await listMonitors(), link)
		if (!mine)
			return 'none'
		await deleteMonitor(mine.id)
		return 'deleted'
	} catch {
		return 'failed'
	}
}

// Writes (or removes) the id in the link's entry, in the list as it is now. `expected` is the link as the caller knew it: an
// id is not kept on a link that moved to another address meanwhile, and only the id the caller knew is removed.
async function remember(vm, expected, id) {
	const list = (await vm.$api.users.getLinkAppDetail()).data.data || []
	const link = list.find(item => item.name === expected.name)
	if (!link)
		throw new Error('the link is no longer in the list')
	if (id) {
		if (!monitorFor([{ url: addressOf(expected) }], addressOf(link)))
			throw new Error('the link was changed meanwhile')
		link.monitor_id = id
	} else {
		if (link.monitor_id !== expected.monitor_id)
			return
		delete link.monitor_id
	}
	const saved = await vm.$api.users.saveLinkAppDetail(JSON.stringify(list))
	if (saved?.data?.success !== 200)
		throw new Error(saved?.data?.message || 'the link list was not saved')
}

// watches the link's address and keeps the id with the link; a monitor whose id could not be kept is removed again
async function create(vm, link, name) {
	const { createMonitor, deleteMonitor } = await routes()
	const url = addressOf(link).split('#')[0]
	const made = await createMonitor({ name: monitorName(name) || new URL(url).host, url, insecure_tls: false })
	try {
		await remember(vm, link, made.id)
	} catch (error) {
		await deleteMonitor(made.id).catch(() => stillWatched(vm, link))
		throw error
	}
	return made.id
}

// "Watch this address": the new id, or null when it was refused (a toast says why)
export async function watchLink(vm, link, name) {
	if (!isOwner(vm))
		return null
	let id = null
	try {
		id = await create(vm, link, name)
	} catch (error) {
		refused(vm, error)
	}
	await reread(vm)
	return id
}

// "Stop watching": true when the link no longer has a monitor of its own
export async function unwatchLink(vm, link) {
	if (!isOwner(vm))
		return false
	const dropped = await drop(link)
	if (dropped === 'failed')
		stillWatched(vm, link)
	else
		// a stale id is harmless: it is compared with the address before anything is removed
		await remember(vm, link).catch(() => {})
	await reread(vm)
	return dropped !== 'failed'
}

// after a link was deleted
export async function linkDeleted(vm, link) {
	if (!link?.monitor_id || !isOwner(vm))
		return
	if (await drop(link) === 'failed')
		stillWatched(vm, link)
	await reread(vm)
}

// The monitor of a renamed link takes its new name, which the alerts say; one named otherwise in Settings keeps that name.
async function rename(vm, before, after) {
	try {
		const { listMonitors, updateMonitor } = await routes()
		const mine = ownMonitor(await listMonitors(), before)
		if (mine?.name !== monitorName(linkTitle(before)))
			return
		await updateMonitor(mine.id, { ...mine, name: monitorName(linkTitle(after)) })
	} catch (error) {
		refused(vm, error)
	}
	await reread(vm)
}

// after a link was saved: a watched link whose address changed has its new address watched instead
export async function linkSaved(vm, before, after) {
	if (!before?.monitor_id || !isOwner(vm))
		return
	if (monitorFor([{ url: addressOf(before) }], addressOf(after))) {
		if (linkTitle(before) !== linkTitle(after))
			await rename(vm, before, after)
		return
	}
	const dropped = await drop(before)
	if (dropped === 'failed')
		stillWatched(vm, before)
	try {
		let made = false
		// not watched yet by the Settings window: no second monitor for one address
		if (dropped === 'deleted' && !monitorFor(await (await routes()).listMonitors(), addressOf(after)))
			made = Boolean(await create(vm, after, linkTitle(after)))
		if (!made)
			await remember(vm, before)
	} catch (error) {
		refused(vm, error)
		await remember(vm, before).catch(() => {})
	}
	await reread(vm)
}
