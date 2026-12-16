// The demo's worker is built with this in place of mock/stats-stub/upload.js: the upload is a closed door
// (doors.js), so the worker carries no Buffer or crypto.
export function upload() {
	return null
}
