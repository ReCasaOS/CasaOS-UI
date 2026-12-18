/*
 * @Author: Jerryk jerry@icewhale.org
 * @Date: 2022-07-14 18:15:24
 * @LastEditors: Jerryk jerry@icewhale.org
 * @LastEditTime: 2023-02-02 15:56:30
 * @FilePath: \CasaOS-UI-0.4.2\src\service\cloud.js
 * @Description:
 *
 * Copyright (c) 2022 by IceWhale, All Rights Reserved.
 */
import { api } from './service.js'

const PREFIX = '/cloud'
const cloud = {
	// get storage list
	list(data) {
		return api.get(`${PREFIX}`, data)
	},

	// adds a drive signed in to with the backup sign-in: { backend: drive | dropbox | onedrive, token, parameters } (CasaOS#176)
	add(data) {
		// the box asks the provider, saves the remote and mounts it: longer than the usual minute on a slow link
		return api.post(`${PREFIX}`, data, { timeout: 180000 })
	},

	// shows or hides a Google Drive's "Shared with me", read only: { mount_point: the drive's folder, shown } (CasaOS#372)
	shared(data) {
		// the box mounts it: longer than the usual minute on a slow link
		return api.put(`${PREFIX}/shared`, data, { timeout: 180000 })
	},

	// delete storage
	umount(data) {
		return api.delete(`${PREFIX}`, data)
	},
}
export default cloud
