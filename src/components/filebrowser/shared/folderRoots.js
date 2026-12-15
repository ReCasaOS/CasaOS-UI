// where the core lets a network share live (shareRoots), less /var/lib/casaos/files, seen through /DATA
export const SHARE_ROOTS = ['/DATA', '/media', '/mnt', '/srv']

export const underShareRoot = path => SHARE_ROOTS.some(r => path === r || path.startsWith(`${r}/`))

// the mounted partitions of the disks other than the system one, from the storage list
export function dataPartitions(disks) {
	return disks
		.filter(d => d.disk_name !== 'System')
		.flatMap(d => d.children || [])
		.filter(part => part.mount_point && part.mount_point !== '/')
}

// the folders the owner may pick in Files: the share roots, and each disk mounted outside them
export async function ownerRoots(api) {
	try {
		const disks = (await api.storage.list({ system: 'show' })).data.data || []
		const outside = dataPartitions(disks).map(p => p.mount_point).filter(p => !underShareRoot(p))
		return [...SHARE_ROOTS, ...new Set(outside)]
	} catch {
		return SHARE_ROOTS
	}
}

// within says whether path is one of roots or below one, by whole folder names
export const within = (path, roots) => roots.some(r => path === r || path.startsWith(`${r}/`))
