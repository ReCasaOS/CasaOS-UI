// Uploads that will not go on: the box is told of those it has begun, so that it removes the file
// each was written to (CasaOS#364). An older box, or one that does not answer, keeps that file.

// begun: a chunk of the file was sent, even one aborted since (a pause keeps what it had sent)
function begun(file) {
	return !file.isComplete() && file.chunks.some(chunk => chunk.loaded > 0 || chunk.status() !== 'pending')
}

/**
 * Cancel files of the uploader with cancel, then tell the box.
 * @param {object} api the dashboard's api
 * @param {Array<object>} files the simple-uploader files that cancel stops
 * @param {Function} cancel stops them in the browser: no chunk is sent after it
 */
export function cancelUploads(api, files, cancel) {
	const left = files.filter(begun)
	cancel()
	for (const file of left)
		api.file.cancelUpload(file.targetPath, file.relativePath, file.uniqueIdentifier).catch(() => {})
}
