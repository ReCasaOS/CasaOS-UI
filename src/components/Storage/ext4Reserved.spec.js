import { describe, expect, it } from 'vitest'
import { ext4Reserved } from './ext4Reserved'

// lsblk's fssize / fsused / fsavail of a real 1 TB ext4 partition (LocalStorage service/disk_test.go): sda1, created with `-m 1`
const sda1 = { fsType: 'ext4', size: 983351103488, usedSize: 8229834752, availSize: 965102444544 }

describe('ext4 reserved space', () => {
	it('is size - used - free, and its share of the size rounded to a whole percent', () => {
		expect(ext4Reserved(sda1)).toEqual({ bytes: 10018824192 - 16 * 2 ** 20, percent: 1, atLeast: false })
	})

	it('reads the strings the box sends and the 5 % of a disk formatted elsewhere', () => {
		const size = 4000787030016 // a 4 TB drive: 5 % of the blocks kept for root
		const used = 1000000000000
		const free = size - used - Math.round(size * 0.05)
		expect(ext4Reserved({ fsType: 'ext4', size: String(size), usedSize: String(used), availSize: String(free) })).toEqual({ bytes: Math.round(size * 0.05) - 16 * 2 ** 20, percent: 5, atLeast: false })
	})

	it('reads 0 for a disk where nothing is kept back, whose ext4 still keeps blocks for itself', () => {
		const nothing = { bytes: 0, percent: 0, atLeast: false }
		expect(ext4Reserved({ fsType: 'ext2', size: 1000, usedSize: 400, availSize: 600 })).toEqual(nothing)
		expect(ext4Reserved({ fsType: 'ext4', size: 4e12, usedSize: 1e12, availSize: 3e12 - 16 * 2 ** 20 })).toEqual(nothing)
		// the figures of a real 512 MB ext4 at 0 %, in blocks of 4 KiB: 127 k blocks, 2621 of them kept by ext4
		expect(ext4Reserved({ fsType: 'ext4', size: 131072 * 4096, usedSize: (131072 - 124686) * 4096, availSize: 122065 * 4096 }).percent).toBe(0)
	})

	it('says "at least" on a full filesystem, whose free space is clamped to 0', () => {
		expect(ext4Reserved({ fsType: 'ext4', size: 1000, usedSize: 950, availSize: 0 })).toEqual({ bytes: 30, percent: 3, atLeast: true })
	})

	it.each(['ext2', 'ext3', 'EXT4'])('applies to %s', (fsType) => {
		expect(ext4Reserved({ ...sda1, fsType })).not.toBeNull()
	})

	it.each(['btrfs', 'xfs', 'ntfs', 'exfat', undefined, ''])('is not shown for %s', (fsType) => {
		expect(ext4Reserved({ ...sda1, fsType })).toBeNull()
	})

	it.each([
		['used missing (the box then derives it from the free space)', { usedSize: undefined }],
		['used empty', { usedSize: '' }],
		['free missing', { availSize: undefined }],
		['size empty', { size: '' }],
		['size 0', { size: 0 }],
		['used above the size', { usedSize: 983351103489 }],
	])('is not shown with %s', (_, patch) => {
		expect(ext4Reserved({ ...sda1, ...patch })).toBeNull()
	})
})
