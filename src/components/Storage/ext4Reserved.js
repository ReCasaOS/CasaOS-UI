// Space ext4 keeps back for root, from the three figures lsblk already gives (statfs, no disk read):
// size - used - free. See ReCasaOS/CasaOS#331.
const EXT = /^ext[234]$/i

const num = v => (v === undefined || v === null || v === '' ? Number.NaN : Number(v))

export function ext4Reserved(item) {
	if (!EXT.test(item.fsType || ''))
		return null
	const size = num(item.size)
	const used = num(item.usedSize)
	const free = num(item.availSize)
	if (!(size > 0) || !(used >= 0) || !(free >= 0))
		return null
	const bytes = size - used - free
	if (!(bytes > 0))
		return null
	// a full filesystem reports 0 free: the reserve is then larger than what we can read
	return { bytes, percent: Math.round(bytes * 100 / size), atLeast: free === 0 }
}
