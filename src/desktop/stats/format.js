// Sizes and speeds as people read them: 512 B, 820 MB, 5.1 GB, 2.9 TB; one decimal below ten.
const UNITS = ['B', 'KB', 'MB', 'GB', 'TB', 'PB']

/**
 * @param {number} bytes a size in bytes
 * @returns {string} the size with its unit
 */
export function formatBytes(bytes) {
	let value = Number(bytes) || 0
	let unit = 0
	while (value >= 1000 && unit < UNITS.length - 1) {
		value /= 1024
		unit++
	}
	// 999.6 of a unit is 1 of the next, not "1000"
	if (Math.round(value) >= 1000 && unit < UNITS.length - 1) {
		value /= 1024
		unit++
	}
	const text = value < 10 && unit > 0 ? value.toFixed(1).replace(/\.0$/, '') : String(Math.round(value))
	return `${text} ${UNITS[unit]}`
}

/**
 * @param {number|null} bytesPerSecond a speed, null when not known yet
 * @returns {string} the speed with its unit, or a dash
 */
export function formatSpeed(bytesPerSecond) {
	return bytesPerSecond == null ? '–' : `${formatBytes(bytesPerSecond)}/s`
}
