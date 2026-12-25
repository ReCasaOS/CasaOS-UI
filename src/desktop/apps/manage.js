// Managing an app from the desktop, for an account that may (an owner): start, stop, restart,
// its settings, its logs, an update, uninstalling it. Each goes through the same calls and the
// same windows as the Classic dashboard's app card (components/Apps/AppCard.vue, AppSection.vue),
// loaded when first used, so the desktop's first load carries none of it.
import escape from 'lodash/escape'
import { dropCopyConfirm, goBackConfirm } from '@/components/Apps/beforeUpdate'
import { DEMO, sayNotInDemo } from '@/demo.js'
import events from '@/events/events'
import { linkDeleted, unwatchLink, watchLink } from '@/service/linkMonitors'

// what is being done now, by app and action: a second click while it runs sends nothing (the
// Classic dashboard's isCheckingImages and its card's busy states)
const running = new Set()
async function once(key, work) {
	if (running.has(key))
		return undefined
	running.add(key)
	try {
		return await work()
	} finally {
		running.delete(key)
	}
}

function failed(vm, error, fallback) {
	return vm.$buefy.toast.open({
		message: escape(error?.response?.data?.data || error?.response?.data?.message || error?.message || fallback || ''),
		type: 'is-danger',
		duration: 5000,
	})
}

/**
 * @param {object} vm the desktop (DesktopRoot)
 * @param {object} app a DesktopApp of kind 'app'
 * @param {'start'|'stop'|'restart'} status what to do
 * @returns {Promise<boolean>} whether the box took it
 */
export async function setAppState(vm, app, status) {
	const done = await once(`${app.raw.name}:state`, async () => {
		try {
			await vm.$openAPI.appManagement.compose.setComposeAppStatus(app.raw.name, status)
			return true
		} catch (error) {
			failed(vm, error)
			return false
		}
	})
	return done === true
}

// the box's memory, which AppPanel's limits need: read now when the desktop has none yet (its first
// reading failed or is still on its way), as the App Store tab does; a failure is the caller's error
async function boxMemory(vm) {
	const known = vm.$store.state.hardwareInfo?.mem
	if (Number.isFinite(known?.total))
		return known
	const res = await vm.$api.sys.getUtilization()
	const mem = res?.data?.data?.mem
	if (!Number.isFinite(mem?.total))
		throw new TypeError('the box did not say its memory')
	vm.$store.commit('SET_HARDWARE_INFO', res.data.data)
	return mem
}

/**
 * The app's settings, in the dashboard's own window for them (AppSection.showConfigPanel).
 * @param {object} vm the desktop
 * @param {object} app a DesktopApp of kind 'app'
 * @param {() => void} changed called when the window changed the app
 * @param {string} [tab] the tab it opens on, when not its first ('containers')
 */
export async function openAppSettings(vm, app, changed, tab = '') {
	const item = app.raw
	try {
		const [{ default: AppPanel }, { withoutContainer }, networks, memory] = await Promise.all([
			import('@/components/Apps/AppPanel.vue'),
			import('@/components/Apps/gitApps'),
			vm.$api.container.getNetworks(),
			boxMemory(vm),
		])
		// a git app no deployment has given a container has no compose app to read
		const repositoryOnly = withoutContainer(item)
		const compose = repositoryOnly
			? { data: '' }
			: await vm.$openAPI.appManagement.compose.myComposeApp(item.name, { headers: { 'content-type': 'application/yaml', 'accept': 'application/yaml' } })
		vm.$buefy.modal.open({
			component: AppPanel,
			hasModalCard: true,
			customClass: 'app-panel',
			trapFocus: true,
			canCancel: [''],
			scroll: 'keep',
			animation: 'zoom-in',
			events: { updateState: changed },
			props: {
				id: item.name,
				state: 'update',
				isCasa: true,
				runningStatus: item.status,
				configData: { networks: networks.data.data, memory },
				settingComposeData: compose.data,
				repositoryOnly,
				newerTags: item.newer_tags || [],
				initialTab: tab,
			},
		})
	} catch (error) {
		failed(vm, error, vm.$t('The settings of {app} could not be opened.', { app: app.title }))
	}
}

/**
 * A container nothing here manages, made an app of the box: the window its Classic card opens
 * (AppSection.showContainerPanel).
 * @param {object} vm the desktop
 * @param {object} app a DesktopApp of a grid item of app_type 'container'
 * @param {() => void} changed called when the window changed the app
 */
export async function importContainer(vm, app, changed) {
	const item = app.raw
	try {
		const [{ default: AppPanel }, networks, memory, info] = await Promise.all([
			import('@/components/Apps/AppPanel.vue'),
			vm.$api.container.getNetworks(),
			boxMemory(vm),
			vm.$api.container.getInfo(item.name),
		])
		vm.$buefy.modal.open({
			component: AppPanel,
			hasModalCard: true,
			customClass: 'app-panel',
			trapFocus: true,
			canCancel: [''],
			scroll: 'keep',
			animation: 'zoom-in',
			events: { updateState: changed },
			props: {
				id: item.name,
				state: 'update',
				isCasa: false,
				runningStatus: item.status,
				configData: { networks: networks.data.data, memory },
				settingData: info.data.data,
			},
		})
	} catch (error) {
		failed(vm, error, vm.$t('The settings of {app} could not be opened.', { app: app.title }))
	}
}

/**
 * @param {object} vm the desktop
 * @param {object} app a DesktopApp of kind 'app'
 */
export async function openAppLogs(vm, app) {
	try {
		const { openLogs } = await import('@/components/Logs/entry')
		openLogs(vm.$buefy, vm.$store.state, { app: app.raw.name })
	} catch (error) {
		failed(vm, error)
	}
}

/**
 * Asks the box to update the app if a newer version exists (AppCard.checkAppVersion): when the
 * copy it keeps before an update has no room, the person chooses to update without one.
 * @param {object} vm the desktop
 * @param {object} app a DesktopApp of kind 'app'
 * @param {() => void} changed called when the box answered
 */
export async function updateApp(vm, app, changed) {
	const item = app.raw
	const compose = vm.$openAPI.appManagement.compose
	const run = withoutCopy => once(`${item.name}:update`, async () => {
		// asked from here: a block of this update opens the owner's choice here too, as on the app card
		const ask = { at: Date.now(), begun: false, withoutCopy }
		vm.updateAsks?.set(item.name, ask)
		try {
			const res = await (withoutCopy ? compose.updateComposeApp(item.name, undefined, { params: { without_copy: true } }) : compose.updateComposeApp(item.name))
			vm.$buefy.toast.open({
				message: res.status === 200 ? escape(res.data.message) : vm.$t('No updates are currently available for the application.'),
				type: 'is-success',
			})
			changed()
		} catch {
			// refused: no update of this ask will come, so a later block is not this one's
			if (vm.updateAsks?.get(item.name) === ask)
				vm.updateAsks.delete(item.name)
			vm.$buefy.toast.open({ message: vm.$t('Unable to update at the moment!'), type: 'is-danger' })
		}
	})
	if (vm.$store.getters.isAdmin && !item.git && !item.update_without_copy) {
		let room
		try {
			const [{ default: updates }, { copyRoomSentence }] = await Promise.all([import('@/service/updates'), import('@/components/Apps/updateAll')])
			room = (await updates.getBeforeUpdate(item.name, true)).data.data?.room
			if (room && room.fits === false) {
				const why = copyRoomSentence(room, room.bytes)
				vm.$buefy.dialog.confirm({
					title: vm.$t('Attention'),
					message: escape(`${vm.$t(why.message, why.params)} ${vm.$t('Update without a copy?')}`),
					type: 'is-warning',
					confirmText: vm.$t('Update without a copy'),
					cancelText: vm.$t('Cancel'),
					onConfirm: () => run(true),
				})
				return
			}
		} catch {
			// an older box, or no measure: the box decides on its own
		}
	}
	await run(false)
}

/**
 * The choices on an app's updates, as the Classic card's "Update" row offers them (AppCard).
 * @param {object} vm the desktop
 * @param {object} app a DesktopApp of kind 'app'
 * @param {'goBack'|'dropCopy'|'checks'|'withoutCopy'|'rebuild'|'notes'} what which one
 * @param {() => void} changed called when the box took the request
 */
export async function appUpdates(vm, app, what, changed) {
	const item = app.raw
	const name = item.name
	if (what === 'notes') {
		window.open(item.release_notes, '_blank', 'noopener,noreferrer')
		return
	}
	// the confirmations are the card's own, and so is what they call
	if (what === 'goBack' || what === 'dropCopy') {
		const ask = what === 'goBack' ? goBackConfirm : dropCopyConfirm
		await once(`${name}:copy`, () => ask(vm, name, app.title, changed))
		return
	}
	await once(`${name}:${what}`, async () => {
		try {
			const { default: updates } = await import('@/service/updates')
			if (what === 'checks') {
				await updates.setUpdateChecks(name, !item.update_checks_off)
				// the badges are those of before
				const { refresh } = await import('@/service/vulnScan')
				refresh({ force: true })
			} else if (what === 'withoutCopy') {
				await updates.setUpdateWithoutCopy(name, !item.update_without_copy)
			} else {
				await updates.rebuild(name)
			}
			changed()
		} catch (error) {
			if (what === 'rebuild') {
				failed(vm, error, vm.$t('Unable to update at the moment!'))
				return
			}
			vm.$buefy.toast.open({ message: vm.$t(what === 'checks' ? 'The update checks could not be changed' : 'How this app is updated could not be changed'), type: 'is-danger' })
		}
	})
}

/**
 * The box put the installed version back (its new one carries more critical vulnerabilities): the
 * window the app card opens, with the owner's choice to update anyway (AppCard 'app:update-blocked').
 * @param {object} vm the desktop
 * @param {object} app a DesktopApp of kind 'app'
 * @param {object} properties the event's
 * @param {boolean} withoutCopy the update went without a copy of the app's data, on the owner's word
 */
export async function openUpdateBlocked(vm, app, properties, withoutCopy) {
	const [{ default: UpdateBlockedModal }, { parseBlockedImages }] = await Promise.all([import('@/components/Apps/UpdateBlockedModal.vue'), import('@/components/Apps/updateBlocked')])
	openWindow(vm, UpdateBlockedModal, {
		name: app.raw?.name || app.ref,
		title: app.title,
		images: parseBlockedImages(properties['app:update-blocked-images']),
		canOverride: vm.$store.getters.isAdmin === true,
		withoutCopy: Boolean(withoutCopy),
	})
}

/**
 * Recreate, after asking: the containers made again from the app's Compose file (CasaOS#398).
 * @param {object} vm the desktop
 * @param {object} app a DesktopApp of kind 'app'
 * @param {() => void} run called once confirmed
 */
export function recreateApp(vm, app, run) {
	vm.$buefy.dialog.confirm({
		title: vm.$t('Attention'),
		message: escape(vm.$t('The containers of {name} are removed and created again from its Compose file. Volumes, folders and images are kept. What the containers wrote elsewhere is lost.', { name: app.title })),
		type: 'is-dark',
		confirmText: vm.$t('Recreate'),
		cancelText: vm.$t('Cancel'),
		onConfirm: run,
	})
}

/**
 * Asks first, as the Classic dashboard does, whether the app's data goes too.
 * @param {object} vm the desktop
 * @param {object} app a DesktopApp of kind 'app'
 * @param {() => void} changed called when the box took the request
 */
export function uninstallApp(vm, app, changed) {
	vm.$buefy.dialog.confirm({
		title: vm.$t('Attention'),
		// the dashboard's own sentence and its own checkbox (AppCard.uninstallConfirm): text of ours
		message: vm.$t(`Data cannot be recovered after deletion! <br/>Continue on to uninstall this application?<br/>{divS}Delete userdata ( config folder ){divE}`, {
			divS: `<div class="is-flex is-align-items-center mt-4"><input type="checkbox"  id="checkDelConfig">`,
			divE: `</input></div>`,
		}),
		type: 'is-dark',
		confirmText: vm.$t('Uninstall'),
		cancelText: vm.$t('Cancel'),
		onConfirm: async () => {
			const withData = Boolean(document.getElementById('checkDelConfig')?.checked)
			try {
				await vm.$openAPI.appManagement.compose.uninstallComposeApp(app.raw.name, withData)
				vm.$EventBus.$emit(events.UPDATE_SYNC_STATUS)
				changed()
			} catch (error) {
				failed(vm, error)
			}
		},
	})
}

/**
 * Deleting a git app no deployment gave a container, as the Classic card does (AppCard.deleteGitApp):
 * its own route takes what CasaOS cloned, built or left behind for it; the compose route knows no such app.
 * @param {object} vm the desktop
 * @param {object} app a DesktopApp of kind 'app' (gitApps.withoutContainer)
 * @param {Function} changed called once it is gone
 */
export function deleteGitApp(vm, app, changed) {
	vm.$buefy.dialog.confirm({
		title: vm.$t('Attention'),
		message: escape(vm.$t('Delete {name}? What CasaOS cloned, built or started for it goes with it; the repository itself is not touched.', { name: app.title })),
		type: 'is-dark',
		confirmText: vm.$t('Delete'),
		cancelText: vm.$t('Cancel'),
		onConfirm: async () => {
			try {
				await vm.$api.gitApps.remove(app.raw.name)
				changed()
			} catch (error) {
				failed(vm, error)
			}
		},
	})
}

// one of the dashboard's own windows, as the Classic dashboard opens it
function openWindow(vm, component, props = {}, { events = {}, canCancel = ['escape'], customClass = '' } = {}) {
	vm.$buefy.modal.open({ component, hasModalCard: true, customClass, trapFocus: true, canCancel, scroll: 'keep', animation: 'zoom-in', props, events })
}

/**
 * The rarer things an app's card offers on the Classic dashboard: its containers, a backup,
 * its security report, sharing it outside the home.
 * @param {object} vm the desktop
 * @param {object} app a DesktopApp of kind 'app'
 * @param {'containers'|'backup'|'security'|'share'} what which one
 * @param {() => void} changed called when the window changed the app
 */
export async function openAppExtra(vm, app, what, changed) {
	const item = app.raw
	try {
		if (what === 'containers') {
			await openAppSettings(vm, app, changed, 'containers')
		} else if (what === 'backup') {
			const { default: BackupAppModal } = await import('@/components/Apps/BackupAppModal.vue')
			openWindow(vm, BackupAppModal, { appId: item.name, appName: app.title })
		} else if (what === 'security') {
			const { default: SecurityModal } = await import('@/components/Apps/SecurityModal.vue')
			openWindow(vm, SecurityModal, { app: item.name }, { customClass: 'security-modal', canCancel: ['escape', 'x', 'outside', 'button'] })
		} else if (what === 'share') {
			const [{ default: ShareAppModal }, { publicShare, refresh }] = await Promise.all([import('@/components/PublicShare/ShareAppModal.vue'), import('@/service/publicShare')])
			if (!publicShare.ok)
				await refresh().catch(() => {})
			if (!publicShare.ok) {
				vm.$buefy.toast.open({ message: vm.$t('Sharing outside your home is not set up on this box.'), type: 'is-warning' })
				return
			}
			openWindow(vm, ShareAppModal, { appName: item.name, appTitle: app.title })
		}
	} catch (error) {
		failed(vm, error)
	}
}

/**
 * A link on the desktop (an address outside the box's apps): a new one, or one to change.
 * @param {object} vm the desktop
 * @param {object|null} app a DesktopApp of kind 'link', or null for a new link
 * @param {() => void} changed called when the link was saved
 */
export async function openLink(vm, app, changed) {
	try {
		const { default: ExternalLinkPanel } = await import('@/components/Apps/ExternalLinkPanel')
		const link = app?.raw || {}
		openWindow(vm, ExternalLinkPanel, { linkName: link.name, linkLabel: link.label, linkHost: link.hostname ?? link.host, linkIcon: link.icon }, { events: { updateState: changed }, canCancel: [''] })
	} catch (error) {
		failed(vm, error)
	}
}

/**
 * Watching a link's address, as its card on the dashboard does (CasaOS#320).
 * @param {object} vm the desktop
 * @param {object} app a DesktopApp of kind 'link'
 * @param {'watch'|'unwatch'|'monitors'} what start, stop, or open the window of the watched addresses
 * @param {() => void} changed called when the link may have changed
 */
export async function setLinkWatch(vm, app, what, changed) {
	try {
		if (what === 'monitors') {
			const { default: MonitorsModal } = await import('@/components/settings/MonitorsModal.vue')
			openWindow(vm, MonitorsModal)
			return
		}
		const made = await once(`${app.ref}:watch`, () => what === 'watch' ? watchLink(vm, app.raw, app.title) : unwatchLink(vm, app.raw))
		// its menu says so before the links are read again
		if (what === 'watch' && made)
			app.raw.monitor_id = made
		changed()
	} catch (error) {
		failed(vm, error)
	}
}

/**
 * @param {object} vm the desktop
 * @param {object} app a DesktopApp of kind 'link'
 * @param {() => void} changed called when the link is gone
 */
export function removeLink(vm, app, changed) {
	vm.$buefy.dialog.confirm({
		title: vm.$t('Attention'),
		message: escape(vm.$t('Remove the link {name}?', { name: app.title })),
		type: 'is-dark',
		confirmText: vm.$t('Remove'),
		cancelText: vm.$t('Cancel'),
		onConfirm: async () => {
			try {
				// the account's links are one list, saved whole (mixins/app/Business_LinkApp.js)
				const list = (await vm.$api.users.getLinkAppDetail()).data.data || []
				const saved = await vm.$api.users.saveLinkAppDetail(JSON.stringify(list.filter(link => link.name !== app.raw.name)))
				// the link is still there: its monitor stays
				if (saved?.data?.success !== 200)
					throw new Error(saved?.data?.message || 'the link list was not saved')
				changed()
				await linkDeleted(vm, list.find(link => link.name === app.raw.name))
			} catch (error) {
				failed(vm, error)
			}
		},
	})
}

/**
 * Adding and updating apps, as the Classic dashboard's "+" menu does.
 * @param {object} vm the desktop
 * @param {'custom'|'git'|'updateAll'|'images'} what which one
 * @param {() => void} changed called when the app list may have changed
 */
export async function openInstall(vm, what, changed) {
	try {
		if (what === 'custom') {
			const [{ default: AppPanel }, networks, memory] = await Promise.all([import('@/components/Apps/AppPanel.vue'), vm.$api.container.getNetworks(), boxMemory(vm)])
			openWindow(vm, AppPanel, { id: '0', state: 'install', configData: { networks: networks.data.data, memory }, storeId: 0, settingData: {} }, { events: { updateState: changed }, canCancel: [''], customClass: 'app-panel' })
		} else if (what === 'git') {
			const { default: GitAppModal } = await import('@/components/Apps/GitAppModal.vue')
			// only its own buttons close it: its Cancel deletes an app registered and never deployed
			openWindow(vm, GitAppModal, {}, { canCancel: [] })
		} else if (what === 'updateAll') {
			const { default: UpdateAllModal } = await import('@/components/Apps/UpdateAllModal.vue')
			openWindow(vm, UpdateAllModal)
		} else if (what === 'images') {
			await once('*:images', async () => {
				vm.$buefy.toast.open({ message: vm.$t('Checking every app for a newer image…') })
				const { imageUpdateSummary } = await import('@/components/Apps/imageUpdateSummary')
				// one round trip per image: a long app list takes minutes
				const result = (await vm.$openAPI.appManagement.app.checkImageUpdates({ timeout: 5 * 60 * 1000 })).data.data
				changed()
				for (const toast of imageUpdateSummary(result))
					vm.$buefy.toast.open({ message: escape(vm.$t(toast.message, toast.params)), type: toast.type, duration: toast.duration || undefined })
			})
		}
	} catch (error) {
		failed(vm, error, what === 'images' ? vm.$t('Could not check for image updates.') : '')
	}
}

/**
 * Restarting or shutting down the box itself, after asking (TopBar.power).
 * @param {object} vm the desktop
 * @param {'restart'|'off'} what which one
 */
export function powerBox(vm, what) {
	// the public demo has no machine to restart
	if (DEMO) {
		return sayNotInDemo()
	}
	const restart = what === 'restart'
	vm.$buefy.dialog.confirm({
		title: vm.$t(restart ? 'Restart the box?' : 'Shut down the box?'),
		message: escape(vm.$t(restart
			? 'Every app stops for a minute or two, for everyone using the box.'
			: 'Every app stops, for everyone using the box. It has to be switched on again by hand.')),
		type: 'is-danger',
		confirmText: vm.$t(restart ? 'Restart' : 'Shutdown'),
		cancelText: vm.$t('Cancel'),
		onConfirm: async () => {
			try {
				const res = await vm.$api.sys.power(restart ? 'restart' : 'off')
				if (res.data.success !== 200)
					throw new Error(res.data.message || vm.$t('Failed to perform power operation.'))
				vm.$buefy.toast.open({
					message: vm.$t(restart ? 'Restarting now. Please wait for about 90 seconds.' : 'Now shutting down. Please wait for about 30 seconds before cutting off the power.'),
					duration: 90000,
				})
				if (restart) {
					// the page comes back by itself once the box answers again
					const timer = setInterval(() => {
						vm.$api.users.getUserStatus().then((status) => {
							if (status.data.data.initialized) {
								clearInterval(timer)
								location.reload()
							}
						}).catch(() => {})
					}, 30000)
				}
			} catch (error) {
				// as the top bar: a sentence of the language files, never the box's own words
				const { powerRefusal } = await import('@/components/settings/osUpgrade')
				const refusal = powerRefusal(error)
				vm.$buefy.toast.open({
					message: escape(refusal ? vm.$t(refusal.key, refusal.params) : vm.$t('Failed to perform power operation.')),
					type: 'is-danger',
				})
			}
		},
	})
}
