/*
 * @LastEditors: Jerryk jerry@icewhale.org
 * @LastEditTime: 2023-02-12 18:32:17
 * @FilePath: \CasaOS-UI-0.4.2\src\mixins\app\Business_OpenThirdApp.js
 * @Description:
 *
 * Copyright (c) 2022 by IceWhale, All Rights Reserved.
 */

import escape from 'lodash/escape'
import { sayNotInDemo } from '@/demo.js'
import events from '@/events/events'
import { shouldOpenInNewWindow } from '@/mixins/app/appLaunchPreference'
import { frameRefused } from '@/mixins/app/frameCheck'
import { hostForUrl } from '@/mixins/app/hostForUrl'
import { webScheme } from '@/mixins/app/webScheme'

export default {
	methods: {
		// The exception list used to be hardcoded here. It is now a setting, so an
		// app that will not render in a frame can be excepted without a release.
		shouldOpenInNewWindow(appInfo) {
			return shouldOpenInNewWindow(appInfo, {
				inIframe: this.$store.state.appLaunchInIframe,
				exceptions: this.$store.state.appLaunchExceptions,
				installedInNewTab: this.$store.state.appLaunchInstalledNewTab,
			})
		},
		// An app says where its web interface is with a published port or an index. The
		// grid fills one in from the ports Docker reports when the compose file names
		// none, so reaching here means there was nothing to fill in either. A
		// stack written by hand says neither, and the URL built from nothing came out
		// as `http://<the box>` -- the dashboard itself, opened inside the dashboard.
		// Having nothing to open is an answer, and saying so beats opening the wrong
		// thing.
		//
		// A hostname of its own counts too: an app behind a reverse proxy names one and
		// leaves the port empty. The box's own address does not, because the grid fills
		// it in for every app that names none.
		hasWebUI(appInfo) {
			const ownHostname = appInfo.hostname && hostForUrl(appInfo.hostname) !== hostForUrl(this.$baseIp)
			return Boolean(appInfo.port || appInfo.index || ownHostname)
		},
		warnNothingToOpen(appInfo) {
			this.$buefy.toast.open({
				message: escape(this.$t('{name} has no web interface to open. If it has one, set its port under Settings › Web UI.', { name: appInfo.name })),
				type: 'is-warning',
				position: 'is-top',
				duration: 4000,
			})
		},
		openAppToNewWindow(appInfo) {
			if (!this.hasWebUI(appInfo)) {
				this.warnNothingToOpen(appInfo)
				return
			}
			// the launcher starts the app and waits for it: the owner's; an account that cannot write opens the address as it is
			this.hasNewTag(appInfo.name) && this.$store.getters.canWrite ? this.firstOpenThirdApp(appInfo) : this.openThirdApp(appInfo)
		},
		openThirdApp(appInfo) {
			// the public demo runs no app: there is nothing at its address
			if (this.$demo) {
				return sayNotInDemo()
			}
			this.$messageBus('apps_open', appInfo.name)
			if (appInfo.hostname !== '' || appInfo.port !== '' || appInfo.index !== '') {
				const hostIp = hostForUrl(appInfo.hostname || this.$baseIp)
				const scheme = webScheme(appInfo.scheme)
				const port = appInfo.port ? `:${appInfo.port}` : ''
				const index = appInfo.index || ''
				const url = `${scheme}://${hostIp}${port}${index}`

				// an app the box already found refusing a frame goes to a tab (frameCheck.js)
				if (this.shouldOpenInNewWindow(appInfo) || frameRefused(url)) {
					// no Referer: qBittorrent 4 answers 401 to a page asked from another origin (CasaOS#202)
					window.open(url, '_blank', 'noreferrer')
					this.$EventBus.$emit(events.CLOSE_APP_IFRAME)
					return
				}

				this.$EventBus.$emit(events.OPEN_APP_IFRAME, {
					name: appInfo.name,
					url,
				})
			}
		},
		async openThirdContainerByAppInfo(appInfo) {
			// starting an app is the owner's
			if (!this.$store.getters.canWrite) {
				return
			}
			try {
				await this.$openAPI.appManagement.compose.setComposeAppStatus(appInfo.id, 'start')

				const allinfo = await this.$openAPI.appManagement.compose.myComposeApp(appInfo.id).then((res) => {
					return res.data.data
				})

				const containerInfoV2 = allinfo.store_info
				const app = {
					id: appInfo.id,
					name: appInfo.id,
					scheme: containerInfoV2.scheme,
					hostname: containerInfoV2.hostname || this.$baseIp,
					port: containerInfoV2.port_map,
					index: containerInfoV2.index,
					image: allinfo.compose.services[appInfo.id].image,
				}

				if (!allinfo.status.includes('running')) {
					await this.$openAPI.appManagement.compose.setComposeAppStatus(allinfo.compose.name, 'start')
					this.firstOpenThirdApp(app)
				} else {
					this.openAppToNewWindow(app)
				}
			} catch (e) {
				console.error(e)
			}
		},
		firstOpenThirdApp(appInfo) {
			// the public demo runs no app: there is nothing at its address
			if (this.$demo) {
				return sayNotInDemo()
			}
			this.removeIdFromSessionStorage(appInfo.name)
			// the launcher exists to wait for a URL to answer; with no URL it would
			// wait on nothing
			if (!this.hasWebUI(appInfo)) {
				this.warnNothingToOpen(appInfo)
				return
			}
			this.$EventBus.$emit(events.OPEN_APP_LAUNCHER, appInfo)
		},
	},
}
