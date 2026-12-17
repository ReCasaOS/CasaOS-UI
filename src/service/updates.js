import { api, instance } from './service.js'

const PREFIX = '/v2/app_management'

// Every app at once (AppManagement v0.4.52). The plan is read from the last image
// check, without `check=true`: no registry is asked when the window opens. The owner's
// plan still measures every app's data for the copy before the update, a walk that can
// outlast the shared instance's minute.
const updates = {
	plan() {
		// api.get takes the query, not an axios config: it cannot carry the timeout
		return instance.get(`${PREFIX}/compose/updates`, { timeout: 5 * 60 * 1000 })
	},

	// The apps to update, in this order. Answered as the run starts; `run` says the rest.
	// withoutCopy: those of them updated without a copy of their data when there is no room for one.
	start(ids, withoutCopy = []) {
		return api.post(`${PREFIX}/compose/updates`, withoutCopy.length ? { ids, without_copy: withoutCopy } : { ids })
	},

	// The run in progress or the last one; 404 when none has run since the service started.
	run() {
		return api.get(`${PREFIX}/compose/updates/run`)
	},

	// The update of an app whose images are built on the box (AppManagement's rebuildComposeApp):
	// answered as the build starts, the app:update-* events say the rest.
	rebuild(app) {
		return api.post(`${PREFIX}/compose/${encodeURIComponent(app)}/rebuild`)
	},

	// The apps that update by themselves at night, and the last nights.
	autoUpdate() {
		return api.get(`${PREFIX}/auto-update`)
	},

	// days an update must have been known before a night applies it
	setAutoUpdateWait(minDays) {
		return api.put(`${PREFIX}/auto-update`, { min_days: minDays })
	},

	// whether a night checks the new image's vulnerabilities before it updates
	setAutoUpdateScan(on) {
		return api.put(`${PREFIX}/auto-update`, { scan_before_update: on })
	},

	// whether an app whose health check keeps failing is restarted by the box; 404 on an older box
	autoHeal() {
		return api.get(`${PREFIX}/auto-heal`)
	},

	setAutoHeal(enabled) {
		return api.put(`${PREFIX}/auto-heal`, { enabled })
	},

	// an app left out of the update checks, or put back (CasaOS#171, owner only); an older box answers 400
	setUpdateChecks(app, off) {
		return api.put(`${PREFIX}/update-checks/${encodeURIComponent(app)}`, { off })
	},

	// the copy of an app taken before its last update; room=true also measures the next one (a walk of its data)
	getBeforeUpdate(app, room = false) {
		return api.get(`${PREFIX}/before-update/${encodeURIComponent(app)}`, room ? { room: true } : undefined)
	},

	// 202: the box goes back in the background; 409 when busy or another app runs the new image
	restoreBeforeUpdate(app) {
		return api.post(`${PREFIX}/before-update/${encodeURIComponent(app)}/restore`)
	},

	dropBeforeUpdate(app) {
		return api.delete(`${PREFIX}/before-update/${encodeURIComponent(app)}`)
	},

	setUpdateWithoutCopy(app, on) {
		return api.put(`${PREFIX}/update-without-copy/${encodeURIComponent(app)}`, { on })
	},

	// what the app's update would fix, as last checked (owner only); an older box answers 400
	updateCheck(app) {
		return api.get(`${PREFIX}/update-check/${encodeURIComponent(app)}`)
	},

	// 202: the box downloads the update's images and compares them, installing nothing; 409 when the app is busy
	startUpdateCheck(app) {
		return api.post(`${PREFIX}/update-check/${encodeURIComponent(app)}`)
	},

	setAutoUpdate(id, enabled) {
		return api.put(`${PREFIX}/compose/${encodeURIComponent(id)}/auto-update`, { enabled })
	},
}

export default updates
