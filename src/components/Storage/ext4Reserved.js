// Space ext4 keeps back for root, from the three figures lsblk already gives (statfs, no disk read):
// size - used - free. They are lsblk's FSSIZE / FSUSED / FSAVAIL (route/v1/storage.go sends FSSize, not the partition's SIZE):
// statfs blocks * bsize, where inode tables and the journal are already in "used", so the difference is the reserve alone. See ReCasaOS/CasaOS#331.
const EXT = /^ext[234]$/i

const num = v => (v === undefined || v === null || v === '' ? Number.NaN : Number(v))

// null when the figures do not say; 0 bytes when nothing is kept.
export function ext4Reserved(item) {
	if (!EXT.test(item.fsType || ''))
		return null
	const size = num(item.size)
	const used = num(item.usedSize)
	const free = num(item.availSize)
	if (!(size > 0) || !(used >= 0) || !(free >= 0))
		return null
	// ext4 also keeps 2 % of its blocks, 4096 at most, for itself whatever the reserve: left in, 0 % would read 16 MB, and 2 % on a small stick
	const own = item.fsType.endsWith('4') ? Math.min(16 * 2 ** 20, size * 0.02) : 0
	const kept = size - used - free
	if (!(kept >= 0))
		return null
	const bytes = Math.max(0, kept - own)
	// a full filesystem reports 0 free: the reserve is then larger than what we can read
	return { bytes, percent: Math.round(bytes * 100 / size), atLeast: free === 0 }
}
