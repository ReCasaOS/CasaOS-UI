import { describe, expect, it } from 'vitest'
import { formatBytes, formatSpeed } from './format'

describe('sizes for people', () => {
	it('picks the unit and keeps one decimal below ten', () => {
		expect(formatBytes(5.1 * 1024 ** 3)).toBe('5.1 GB')
		expect(formatBytes(56 * 1024 ** 3)).toBe('56 GB')
		expect(formatBytes(820 * 1024 ** 2)).toBe('820 MB')
		expect(formatBytes(2.9 * 1024 ** 4)).toBe('2.9 TB')
		expect(formatBytes(512)).toBe('512 B')
		expect(formatBytes(0)).toBe('0 B')
	})

	it('writes speeds per second', () => {
		expect(formatSpeed(3.2 * 1024 ** 2)).toBe('3.2 MB/s')
		expect(formatSpeed(null)).toBe('–')
	})
})
