import { NET_INTERFACE_KEY } from '@/components/dashboard/netInterface'
import { getDefaultWallpaperPath, normalizeWallpaperPath } from '@/components/wallpaper/wallpaperUtils'
import { desktopSceneKey } from '@/desktop/forget'
import {
	APP_LAUNCH_EXCEPTIONS_KEY,
	APP_LAUNCH_IFRAME_KEY,
	APP_LAUNCH_INSTALLED_NEW_TAB_KEY,
} from '@/mixins/app/appLaunchPreference'
import { cacheLoginStyle, LOGIN_STYLES } from '@/views/loginStyle'
import { emptyUser, FILE_SORT_STORAGE_KEY } from './state'

const mutations = {
	// User and tokens
	SET_ACCESS_TOKEN(state, token) {
		state.access_token = token
	},

	SET_APP_LAUNCH_IN_IFRAME(state, val) {
		state.appLaunchInIframe = val
		localStorage.setItem(APP_LAUNCH_IFRAME_KEY, String(val))
	},

	SET_APP_LAUNCH_EXCEPTIONS(state, val) {
		state.appLaunchExceptions = val
		localStorage.setItem(APP_LAUNCH_EXCEPTIONS_KEY, JSON.stringify(val))
	},

	SET_HIDDEN_DRIVES(state, ids) {
		state.hiddenDrives = ids
	},

	SET_DRIVE_NAMES(state, names) {
		state.driveNames = names
	},

	// whether this account's choices about its drives were read from the box: no write goes out before
	SET_DRIVE_CHOICES_READ(state, read) {
		state.drivesRead = read
	},

	// the network card the dashboard follows (CasaOS#291), '' for Automatic: this browser's copy
	SET_NETWORK_INTERFACE(state, val) {
		state.networkInterface = val
		try {
			localStorage.setItem(NET_INTERFACE_KEY, val)
		} catch {
			// a full or refused storage: the account's copy is still saved
		}
	},

	SET_APP_LAUNCH_INSTALLED_NEW_TAB(state, val) {
		state.appLaunchInstalledNewTab = val
		localStorage.setItem(APP_LAUNCH_INSTALLED_NEW_TAB_KEY, String(val))
	},

	SET_REFRESH_TOKEN(state, token) {
		state.refresh_token = token
	},

	// the server's own answer about the account; an answer without its rights (PUT /v1/users/current) keeps those already known for it
	SET_USER(state, user) {
		const keep = user && !('rights' in user) && user.id === state.user?.id && Array.isArray(state.user.rights)
		state.user = keep ? { ...user, rights: state.user.rights } : user
		state.roleConfirmed = true
		state.roleFailed = false
	},

	// a change made here, not the server's word: the role is no more confirmed than it was
	SET_TOTP_ENABLED(state, on) {
		state.user = { ...state.user, totp_enabled: on }
	},

	SET_PASSKEY_COUNT(state, count) {
		state.user = { ...state.user, passkey_count: count }
	},

	// the server did not say who this is, asked twice: what waits for it stops waiting
	SET_ROLE_UNCONFIRMED(state) {
		state.roleFailed = true
	},

	// signed out: nobody is known any more
	CLEAR_USER(state) {
		state.user = emptyUser()
		state.roleConfirmed = false
		state.roleFailed = false
		// the next account on this tab starts on Classic until its own style is read
		state.dashboardStyle = 'classic'
		// forgotten in the browser by forgetDesktop, and here for a sign-in without a reload
		state.desktopScene = ''
		// the next account's drive choices are its own: none of this one's are kept or written into its storage
		state.hiddenDrives = []
		state.driveNames = {}
		state.drivesRead = false
	},

	SET_INIT_KEY(state, key) {
		state.initKey = key
	},

	SET_FIRST_ADMIN(state, where) {
		state.firstAdmin = where === 'local' ? 'local' : 'web'
	},

	// Site
	SET_SITE_LOADING(state, loading) {
		state.siteLoading = loading
	},

	SET_LOGIN_STYLE(state, style) {
		state.loginStyle = LOGIN_STYLES.includes(style) ? style : 'classic'
		cacheLoginStyle(state.loginStyle)
	},

	SET_SESSION_ENDS_WITH_BROWSER(state, on) {
		state.sessionEndsWithBrowser = on === true
	},

	SET_NEED_INITIALIZATION(state, need) {
		state.needInitialization = need
	},

	SET_SIDEBAR_CLOSE(state) {
		state.sidebarOpen = false
	},

	TOOGLE_SIDEBAR_STATE(state) {
		state.sidebarOpen = !state.sidebarOpen
	},

	SET_WALLPAPER(state, wallpaper) {
		const normalizedPath = normalizeWallpaperPath(wallpaper.path)
		localStorage.setItem('wallpaper', normalizedPath)
		state.wallpaperObject = { ...wallpaper, path: normalizedPath }
	},

	SET_DEFAULT_WALLPAPER(state) {
		state.wallpaperObject = {
			path: getDefaultWallpaperPath(),
			from: 'Built-in', // Built-in, Upload, Files
		}
	},

	SET_IS_MOBILE(state, val) {
		state.isMobile = val
	},

	SET_SEARCH_ENGINE(state, val) {
		state.searchEngine = val
	},

	SET_SEARCH_ENGINE_SWITCH(state, val) {
		state.searchEngineSwitch = val
	},

	SET_EXISTING_APPS_SWITCH(state, val) {
		state.existingAppsSwitch = val
	},

	SET_RECOMMEND_SWITCH(state, val) {
		state.recommendSwitch = val
	},

	SET_DASHBOARD_STYLE(state, val) {
		state.dashboardStyle = val
	},

	// Desktop mode's scene is on screen (true), or the account left it: remembered for the next load,
	// where the dashboard's wallpaper would show before the desktop (CasaOS#342)
	SET_DESKTOP_SCENE(state, on) {
		const { username } = state.user
		if (!username)
			return
		state.desktopScene = on ? username : ''
		if (on)
			localStorage.setItem(desktopSceneKey(username), '1')
		else
			localStorage.removeItem(desktopSceneKey(username))
	},

	SET_HARDWARE_INFO(state, val) {
		state.hardwareInfo = val
	},

	SET_CURRENT_PATH(state, val) {
		state.currentPath = val
	},

	SET_IS_VIEW_GRID(state, val) {
		state.isViewGird = val
	},

	SET_FILE_SORT(state, { sort, order }) {
		state.sort = sort
		state.order = order
		try {
			localStorage.setItem(FILE_SORT_STORAGE_KEY, JSON.stringify({ sort, order }))
		} catch {}
	},

	SET_OPERATE_OBJECT(state, val) {
		state.operateObject = val
	},

	SET_NETWORK_STORAGE(state, val) {
		localStorage.setItem('networkStorage', JSON.stringify(val))
		state.networkStorage = val
	},

	// shortcut data mutations
	SET_SHORTCUT_DATA(state, val) {
		state.shortcutData = val
	},
	GET_SHORTCUT_DATA(state) {
		return state.shortcutData
	},

	// public params
	SET_ACCESS_ID(state, val) {
		state.access_id = val
	},

	SET_LANGUAGE(state, val) {
		state.casaos_lang = val
	},

	// TODO v2 does not have.
	SET_NOTIMPORT_LIST(state, val) {
		state.notImportList = val
	},

}
export default mutations
