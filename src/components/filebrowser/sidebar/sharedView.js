// A Google Drive's "Shared with me" (CasaOS#372): the box mounts it read only beside the drive, at the drive's folder + "_shared".

// the folder of the drive a "Shared with me" belongs to
export function driveOfShared(sharedPath) {
	return sharedPath.replace(/_shared$/, '')
}

// the Google Drives of the cloud list (as /v1/cloud gives it) whose "Shared with me" is not shown
export function drivesWithoutSharedView(cloudList) {
	const list = cloudList || []
	const shown = new Set(list.filter(storage => storage.shared).map(storage => driveOfShared(storage.mount_point)))
	return list.filter(storage => storage.backend === 'drive' && !storage.shared && !shown.has(storage.mount_point))
}
