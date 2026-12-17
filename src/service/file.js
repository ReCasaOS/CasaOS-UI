import { api, instance } from './service.js'

const PREFIX = '/file'

const file = {

	// end an upload that will not go on: the box removes the file it was written to (CasaOS#364).
	// Asked quietly: an older box has no such route.
	cancelUpload(path, relativePath, identifier) {
		return instance.delete('/v2/casaos/file/upload', { params: { path, relativePath, identifier }, quiet: true })
	},

	// get file content
	getContent(path) {
		return api.get(`${PREFIX}/content`, {
			path,
			timestamp: Date.now(),
		})
	},

	// download single file
	download(path) {
		return api.get(`${PREFIX}`, {
			path,
			timestamp: Date.now(),
		})
	},

	// create file
	create(path) {
		return api.post(`${PREFIX}`, {
			path,
		})
	},

	// rename file
	rename(old_path, new_path) {
		return api.put(`${PREFIX}/name`, {
			old_path,
			new_path,
		})
	},

	// update file
	update(path, content) {
		return api.put(`${PREFIX}`, {
			path,
			content,
		})
	},

	// the files and folders whose name holds q under path (CasaOS#184): { content, truncated }
	search(path, q) {
		return api.get(`${PREFIX}/search`, { path, q })
	},

	// the trash of every disk: { items, size, retention_days }
	trash() {
		return api.get(`${PREFIX}/trash`)
	},

	// items are [{ trash, name }] as trash() gives them
	restoreTrash(items) {
		return api.post(`${PREFIX}/trash/restore`, items)
	},

	deleteTrash(items) {
		return api.delete(`${PREFIX}/trash`, items)
	},

	emptyTrash() {
		return api.delete(`${PREFIX}/trash/all`)
	},

	getRoots() {
		return api.get(`${PREFIX}/roots`)
	},

}

export default file
