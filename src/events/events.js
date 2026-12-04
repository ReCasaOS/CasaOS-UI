/*
 * @Author: Jerryk jerry@icewhale.org
 * @Date: 2022-07-14 11:17:17
 * @LastEditors: Jerryk jerry@icewhale.org
 * @LastEditTime: 2023-03-14 14:28:53
 * @FilePath: \CasaOS-UI-0.4.2\src\events\events.js
 * @Description:
 *
 * Copyright (c) 2022 by IceWhale, All Rights Reserved.
 */
const events = {
	// Event: 'eventName',
	SHOW_CHANGE_WALLPAPER_MODAL: 'showChangeWallpaperModal',
	OPEN_APP_STORE_AND_GOTO_SYNCTHING: 'openAppStoreAndGotoSyncing',
	RELOAD_FILE_LIST: 'reloadFileList',
	SHOW_HOME_CONTEXT_MENU: 'showHomeContextMenu',
	RELOAD_APP_LIST: 'reloadAppList',
	// ModulesModal -> AppSection: an optional module was installed or removed
	MODULES_CHANGED: 'modulesChanged',
	// FleetModal -> AppSection: this box became, or stopped being, the master of a fleet
	FLEET_CHANGED: 'fleetChanged',
	// the Widgets API window -> the two homes: a widget was added, changed, removed, shown or hidden
	API_WIDGETS_CHANGED: 'apiWidgetsChanged',
	// the watched addresses were changed: the home reads them again
	MONITORS_CHANGED: 'monitorsChanged',
	UPDATE_SYNC_STATUS: 'updateSyncStatus',
	UN_SHARE: 'unShare',
	GOTO: 'goto',
	SELECT_SHARE: 'selectShare',
	RELOAD_MOUNT_LIST: 'reloadMountList',
	SHOW_MERGER_PANEL: 'showMergerPanel',
	REFRESH_DISKLIST: 'refreshDiskList',
	AFTER_FILES_ENTER: 'afterFilesEnter',
	SHOW_DROP_CONTEXT_MENU: 'showDropContextMenu',
	ACTIVE_DROP_UPLOAD: 'activeDropUpload',
	SHOW_FILES_SIDEBAR: 'showFilesSidebar',
	HIDE_FILES_SIDEBAR: 'hideFilesSidebar',
	OPEN_APP_IFRAME: 'openAppIframe',
	OPEN_APP_LAUNCHER: 'openAppLauncher',
	CLOSE_APP_IFRAME: 'closeAppIframe',
	// CoreService -> TopBar: the core's `enabled` after the notice's PUT
	TELEMETRY_CHANGED: 'telemetryChanged',
}
export default events
