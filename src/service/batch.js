/*
 * @Author: Jerryk jerry@icewhale.org
 * @Date: 2022-07-12 22:45:44
 * @LastEditors: Jerryk jerry@icewhale.org
 * @LastEditTime: 2022-07-14 17:41:17
 * @FilePath: \CasaOS-UI\src\service\batch.js
 * @Description:
 *
 * Copyright (c) 2022 by IceWhale, All Rights Reserved.
 */
import { api } from './service.js'

const PREFIX = '/batch'

const batch = {
	// download
	download(format, files) {
		return api.get(`${PREFIX}`, {
			format,
			files,
		})
	},

	// File operate task TODO:wait for the api
	task(data) {
		return api.post(`${PREFIX}/task`, data)
	},

	// delete file operate task
	deleteTask(id) {
		return api.delete(`${PREFIX}/${id}/task`)
	},

	// the archive formats the box extracts (CasaOS#335)
	archiveFormats() {
		return api.get(`${PREFIX}/archive`)
	},

	// extract an archive into a new folder of the folder to, as a task (CasaOS#335)
	extract(path, to) {
		return api.post(`${PREFIX}/extract`, { path, to })
	},

	// make an archive of items in the folder to, as a task (CasaOS#335)
	compress(items, to, format) {
		return api.post(`${PREFIX}/compress`, { items, to, format })
	},

	// delete files or folders; toTrash moves them to the trash of their disk instead. A delete
	// for good asTask runs as a task the core answers at once (CasaOS#335); an older core ignores it.
	delete(files, toTrash = false, asTask = false) {
		return api.delete(toTrash ? `${PREFIX}?to_trash=true` : asTask ? `${PREFIX}?as_task=true` : PREFIX, files)
	},

}

export default batch
