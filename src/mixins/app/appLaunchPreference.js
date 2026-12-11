export const APP_LAUNCH_IFRAME_KEY = 'appLaunchInIframe'
export const APP_LAUNCH_EXCEPTIONS_KEY = 'appLaunchExceptions'
export const APP_LAUNCH_INSTALLED_NEW_TAB_KEY = 'appLaunchInstalledNewTab'

// The account's copy on the box (UserService custom storage, /v1/users/current/custom/app_launch), so the
// choice follows the account to every device; localStorage stays the copy read before the box answers.
export const APP_LAUNCH_SERVER_KEY = 'app_launch'

// qBittorrent refuses to render in a frame, so it shipped as a hardcoded
// exception. Seeding the list with it keeps that behaviour for anyone upgrading
// instead of quietly regressing the one app the exception existed for.
export const DEFAULT_APP_LAUNCH_EXCEPTIONS = ['qbittorrent', 'org.icewhale.qbittorrent']

// The dashboard's own apps, under ids no compose app can have (a compose app is
// named by its project, which has no colon), so that the same setting and the
// same exception list send them to a tab of their own too.
export const FILES_LAUNCH_ID = 'casaos:files'
export const APP_STORE_LAUNCH_ID = 'casaos:app-store'
export const VMS_LAUNCH_ID = 'casaos:virtual-machines'
export const STATS_LAUNCH_ID = 'casaos:statistics'
export const FLEET_LAUNCH_ID = 'casaos:fleet'
export const LOGS_LAUNCH_ID = 'casaos:logs'

// the dashboard's own apps carry one of the launch ids above
function isBuiltin(appInfo) {
	return Boolean(appInfo && typeof appInfo.id === 'string' && appInfo.id.startsWith('casaos:'))
}

function identifiersOf(appInfo) {
	return [appInfo && appInfo.id, appInfo && appInfo.name]
		.filter(Boolean)
		.map(identifier => String(identifier).toLowerCase())
}

/**
 * Decide whether an app opens in a new browser tab rather than in the in-page
 * dialog.
 *
 * Pure on purpose: no Vuex, no storage, no window. The preference is passed in
 * so the rule can be tested on its own.
 *
 * @param {object} appInfo app being opened, carrying an id and/or a name
 * @param {{inIframe: boolean, exceptions: string[], installedInNewTab?: boolean}} preference current setting
 * @returns {boolean} true when the app should open in a new tab
 */
export function shouldOpenInNewWindow(appInfo, preference) {
	const inIframe = !preference || preference.inIframe !== false

	if (!inIframe) {
		return true
	}

	// installed apps all go to a tab, the dashboard's own apps stay inside unless ticked (CasaOS#276)
	if (preference && preference.installedInNewTab === true && !isBuiltin(appInfo)) {
		return true
	}

	const exceptions = new Set(
		((preference && preference.exceptions) || []).map(entry => String(entry).toLowerCase()),
	)

	return identifiersOf(appInfo).some(identifier => exceptions.has(identifier))
}

/**
 * Whether one of the dashboard's own apps, by its launch id, opens in a new tab.
 *
 * @param {string} launchId the app's launch id, such as FILES_LAUNCH_ID
 * @param {object} state the store's state, holding the current setting
 * @returns {boolean} true when it should open in a new tab
 */
export function builtinOpensInNewTab(launchId, state) {
	return shouldOpenInNewWindow({ id: launchId }, {
		inIframe: state.appLaunchInIframe,
		exceptions: state.appLaunchExceptions,
		installedInNewTab: state.appLaunchInstalledNewTab,
	})
}

/**
 * Read the stored preference, falling back to the previous behaviour when
 * nothing has been chosen: apps open in the dialog, qBittorrent excepted.
 */
export function readAppLaunchPreference(storage) {
	const store = storage || (typeof localStorage === 'undefined' ? null : localStorage)

	if (!store) {
		return { inIframe: true, exceptions: [...DEFAULT_APP_LAUNCH_EXCEPTIONS], installedInNewTab: false }
	}

	const stored = store.getItem(APP_LAUNCH_IFRAME_KEY)
	let exceptions = [...DEFAULT_APP_LAUNCH_EXCEPTIONS]

	try {
		const raw = store.getItem(APP_LAUNCH_EXCEPTIONS_KEY)
		if (raw) {
			const parsed = JSON.parse(raw)
			if (Array.isArray(parsed)) {
				exceptions = parsed
			}
		}
	} catch {
		// A corrupted entry falls back to the defaults rather than breaking every
		// app launch on the dashboard.
	}

	return {
		inIframe: stored === null ? true : stored === 'true',
		exceptions,
		installedInNewTab: store.getItem(APP_LAUNCH_INSTALLED_NEW_TAB_KEY) === 'true',
	}
}

/**
 * The preference as the box keeps it for the account.
 *
 * @param {{inIframe: boolean, exceptions: string[], installedInNewTab: boolean}} preference
 * @returns {{in_iframe: boolean, exceptions: string[], installed_new_tab: boolean}} what is saved under APP_LAUNCH_SERVER_KEY
 */
export function toServerPreference(preference) {
	return {
		in_iframe: preference.inIframe !== false,
		exceptions: [...(preference.exceptions || [])],
		installed_new_tab: preference.installedInNewTab === true,
	}
}

/**
 * Read the account's copy from the box's answer. Anything else - the empty string of a key never saved,
 * an older or broken file - is null, and the browser's own copy stays.
 *
 * @param {*} data the data of GET /v1/users/current/custom/app_launch
 * @returns {{inIframe: boolean, exceptions: string[], installedInNewTab: boolean} | null}
 */
export function fromServerPreference(data) {
	if (!data || typeof data !== 'object' || typeof data.in_iframe !== 'boolean' || !Array.isArray(data.exceptions)) {
		return null
	}
	return {
		inIframe: data.in_iframe,
		exceptions: data.exceptions.filter(entry => typeof entry === 'string'),
		installedInNewTab: data.installed_new_tab === true,
	}
}

/**
 * Apply the account's copy from the box to the store. An account that never saved it keeps this browser's copy (its
 * first Save makes that the account's), and so does a box that does not answer. A Save made while the answer was on
 * its way is newer than the answer, which is then dropped.
 *
 * @param {object} api the app's $api
 * @param {object} store the Vuex store
 * @returns {Promise<void>}
 */
export async function loadAccountAppLaunch(api, store) {
	const current = () => JSON.stringify([store.state.appLaunchInIframe, store.state.appLaunchExceptions, store.state.appLaunchInstalledNewTab])
	const before = current()
	try {
		const res = await api.users.getCustomStorage(APP_LAUNCH_SERVER_KEY)
		const preference = res && res.data && res.data.success === 200 ? fromServerPreference(res.data.data) : null
		if (preference && current() === before) {
			store.commit('SET_APP_LAUNCH_IN_IFRAME', preference.inIframe)
			store.commit('SET_APP_LAUNCH_EXCEPTIONS', preference.exceptions)
			store.commit('SET_APP_LAUNCH_INSTALLED_NEW_TAB', preference.installedInNewTab)
		}
	} catch {
		// the browser's copy stays
	}
}
