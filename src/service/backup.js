import { api, instance } from './service.js'

const PREFIX = '/v2/app_management'

const backup = {
	// The names of the destinations this box knows. Names only: what a destination
	// needs to be reached stays in rclone's config and is never read back out.
	getDestinations() {
		return api.get(`${PREFIX}/backup/destinations`)
	},

	// `backend` is an rclone backend name -- s3, sftp, ftp -- and `parameters` are
	// that backend's own options, passed through untouched.
	// `encrypt` puts rclone's crypt backend on top: names and contents are
	// ciphertext before they leave this box. The password is kept by rclone and
	// never comes back; losing it loses every backup at that destination.
	// `root` is where on the backend everything is put: a folder, or for s3 the
	// bucket. Without it an object store gets one bucket per app, named after the
	// app, which a provider where bucket names are shared by everyone refuses.
	saveDestination(name, backend, parameters, encrypt = false, password = '', root = '') {
		return api.put(`${PREFIX}/backup/destinations/${encodeURIComponent(name)}`, {
			backend,
			parameters,
			encrypt,
			password: encrypt ? password : undefined,
			root: root.trim() || undefined,
		})
	},

	// A box has no browser: it runs `rclone authorize` and gives back the provider's
	// sign-in address. The provider then redirects to 127.0.0.1:53682, which does
	// not load on the person's computer; the address of that page goes to
	// signInFinish, which gives back the token for the destination.
	// client: { client_id, client_secret } of an app of the person's own, or nothing for rclone's (CasaOS#176)
	signIn(backend, client = {}) {
		return api.post(`${PREFIX}/backup/signin`, { backend, ...client })
	},

	signInFinish(redirected) {
		return api.post(`${PREFIX}/backup/signin/finish`, { redirected })
	},

	// Removes the way in, not the backups already sent there.
	// which backend a destination reaches and whether it is encrypted, nothing of its options
	getDestination(name) {
		return api.get(`${PREFIX}/backup/destinations/${encodeURIComponent(name)}`)
	},

	// changes the options given and keeps the others (its token when none is given, its folder, its encryption)
	updateDestination(name, parameters) {
		return api.patch(`${PREFIX}/backup/destinations/${encodeURIComponent(name)}`, { parameters })
	},

	deleteDestination(name) {
		return api.delete(`${PREFIX}/backup/destinations/${encodeURIComponent(name)}`)
	},

	// Asked when somebody configures a destination rather than at 3am by a
	// scheduled job nobody is watching.
	checkDestination(name) {
		return api.post(`${PREFIX}/backup/destinations/${encodeURIComponent(name)}/check`)
	},

	// The standing arrangements.
	getSchedules() {
		return api.get(`${PREFIX}/backup/schedules`)
	},

	// The whole list at once, which is how the screen that edits it works. A
	// schedule's last_run is not sent: the server keeps it, and losing it would
	// make every schedule fire again at the next tick.
	// A schedule switched on to a destination the box this one was cloned from uses
	// is answered 409 until the same call is sent with confirm_shared.
	saveSchedules(schedules, confirmShared = false) {
		return api.put(`${PREFIX}/backup/schedules`, schedules, confirmShared ? { params: { confirm_shared: true } } : undefined)
	},

	// One scheduled backup now, with its own settings; last_run does not move. Both names are
	// required: a body without them runs every enabled schedule. 202 once it started, 409 with
	// the reason when it could not (it runs, or the app is busy), 404 when no schedule matches.
	forceSchedule(app, destination) {
		return api.post(`${PREFIX}/backup/schedules/run`, { app, destination })
	},

	// The folders no backup of an app copies, whichever app mounts them: one list for the box.
	// The body and the answer are {paths}; an older box answers 404.
	getExclusions() {
		return api.get(`${PREFIX}/backup/exclusions`)
	},

	saveExclusions(paths) {
		return api.put(`${PREFIX}/backup/exclusions`, { paths })
	},

	// Files and folders of the box chosen by the owner, outside the apps: /etc/fstab, a unit
	// folder. One list for the box; the backup of them is filed under `casaos-files`.
	getExtraPaths() {
		return api.get(`${PREFIX}/backup/extra-paths`)
	},

	saveExtraPaths(paths) {
		return api.put(`${PREFIX}/backup/extra-paths`, { paths })
	},

	backupFiles(destination) {
		return api.post(`${PREFIX}/backup/files`, { destination })
	},

	// Deletes what restores of the chosen files put aside, readable by root only.
	emptyFilesRestored() {
		return api.delete(`${PREFIX}/backup/files/restored`)
	},

	// By app, the apps stopped along with it while it is copied: one setting for the box.
	// The body and the answer are {links}; an older box answers 404.
	getStopWith() {
		return api.get(`${PREFIX}/backup/stop-with`)
	},

	saveStopWith(links) {
		return api.put(`${PREFIX}/backup/stop-with`, { links })
	},

	// What happened, newest first, failures included.
	getRuns() {
		return api.get(`${PREFIX}/backup/runs`)
	},

	// The backups that run now with their engine's figures, and the scheduler's pass.
	// The body is {backups, passes}, with no envelope; an older box answers 404.
	getRunning() {
		return api.get(`${PREFIX}/backup/running`)
	},

	// Stops that backup alone; what it copied stays at the destination.
	stopRunning(id) {
		return api.post(`${PREFIX}/backup/running/${encodeURIComponent(id)}/stop`)
	},

	// What runs on the apps now, and whether an OS upgrade holds scheduled backups back.
	// The body is {operations, os_upgrade_open}, with no envelope.
	getOperations() {
		return api.get(`${PREFIX}/operations`)
	},

	// Returns as soon as the copy has started; it takes as long as it takes.
	// `holdStill` stops the app for the length of the copy -- leaving it running
	// takes a copy that may not restore.
	backupApp(id, destination, holdStill, keep = 0) {
		return api.post(`${PREFIX}/compose/${encodeURIComponent(id)}/backup`, {
			destination,
			hold_still: holdStill,
			// keep the last `keep` backups of this app here once this one has landed; zero keeps everything
			...(keep > 0 ? { keep } : {}),
		})
	},

	// Puts the app back the way the backup at `stamp` had it. Returns as soon as
	// it has started; the outcome lands in the run log, marked as a restore. The
	// app is stopped for the copy, and files added since the backup are removed:
	// a restore means "as it was". An app that is not installed is installed
	// first, from the compose file the backup holds.
	// `paths`, when there are any, put back only those paths of the backup -- as browse()
	// names them -- onto the app as it is, over what is there and deleting nothing.
	// `into` is for the chosen files (`casaos-files`) alone: 'aside' (the box's default) or 'in_place'.
	restore(destination, app, stamp, paths = [], into = '') {
		return api.post(`${PREFIX}/backup/restore`, { destination, app, stamp, ...(paths.length ? { paths } : {}), ...(into ? { into } : {}) })
	},

	// One level inside a backup: the folders that lead to its copies at the top (an
	// empty `path`), then what each copy holds. Folders first.
	browse(name, app, stamp, path = '') {
		return api.get(
			`${PREFIX}/backup/destinations/${encodeURIComponent(name)}/runs/${encodeURIComponent(app)}/${encodeURIComponent(stamp)}/files`,
			path ? { path } : undefined,
		)
	},

	// What a destination holds: the apps it has backups of, their runs newest
	// first, and whether this box runs each app now. For a box whose own run
	// log is empty.
	// Whether a destination keeps its backups with restic, and whether this box has it.
	getResticState(name) {
		return api.get(`${PREFIX}/backup/destinations/${encodeURIComponent(name)}/restic`)
	},

	// Switches a destination to restic. Without a password a repository is made and
	// its password comes back (getResticPassword reads it again later); with one, the destination is attached to the
	// repository already there.
	enableRestic(name, password = '') {
		return api.put(`${PREFIX}/backup/destinations/${encodeURIComponent(name)}/restic`, password ? { password } : {})
	},

	// The password of a destination's restic repository, read back from this box.
	getResticPassword(name) {
		return api.get(`${PREFIX}/backup/destinations/${encodeURIComponent(name)}/restic/password`)
	},

	// Sends the next backups of a destination back to rclone. Nothing is deleted: the
	// repository and its password stay, and what it holds is still listed and restored.
	// Enabling again, without a password, takes it up.
	disableRestic(name) {
		return api.delete(`${PREFIX}/backup/destinations/${encodeURIComponent(name)}/restic`)
	},

	// Checks the restic repository of a destination now, in the background: it is read
	// whole, so it ends when it ends. The result is `last_check` of the restic state.
	checkRestic(name) {
		return api.post(`${PREFIX}/backup/destinations/${encodeURIComponent(name)}/restic/check`)
	},

	// The folders one level down a destination's path, for choosing what a sync task copies.
	getFolders(name, path = '') {
		return api.get(`${PREFIX}/backup/destinations/${encodeURIComponent(name)}/folders`, { path })
	},

	getDestinationRuns(name) {
		return api.get(`${PREFIX}/backup/destinations/${encodeURIComponent(name)}/runs`)
	},

	// The box itself: its users, shares, schedules, destinations. Filed under
	// `casaos-system`, which the destination browser and History show as
	// "This box". The services holding those files are stopped for the copy.
	backupSystem(destination, holdStill = true) {
		return api.post(`${PREFIX}/backup/system`, { destination, hold_still: holdStill })
	},

	// Rebuilding the box: the check reads the destination and writes nothing; one
	// rebuild at a time, followed until its report is closed.
	// A manifest is read for each app: waited for longer than the other calls.
	checkRebuild(destination) {
		return instance.get(`${PREFIX}/backup/rebuild/check`, { params: { destination }, timeout: 600000 })
	},

	getRebuild() {
		return api.get(`${PREFIX}/backup/rebuild`)
	},

	startRebuild(request) {
		return api.post(`${PREFIX}/backup/rebuild`, request)
	},

	resumeRebuild() {
		return api.post(`${PREFIX}/backup/rebuild/resume`)
	},

	abortRebuild() {
		return api.post(`${PREFIX}/backup/rebuild/abort`)
	},

	closeRebuild() {
		return api.delete(`${PREFIX}/backup/rebuild`)
	},

	// Removes one backup from the destination. The run log keeps its record.
	deleteRun(name, app, stamp) {
		return api.delete(`${PREFIX}/backup/destinations/${encodeURIComponent(name)}/runs/${encodeURIComponent(app)}/${encodeURIComponent(stamp)}`)
	},
}

export default backup
