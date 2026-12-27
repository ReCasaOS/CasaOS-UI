// The box's health in a few words, for people who do not read graphs: one level (ok, warn, bad)
// and one sentence (an i18n key with its params). The worst thing found speaks.
import { driveLabel } from '@/components/dashboard/shownDevices'

const BUSY = 70
const HARD = 90
const FULL = 90

/**
 * @param {object} disk a disk of GET /v1/disks
 * @returns {'passed'|'failed'|'unavailable'} its SMART verdict (as the dashboard's smartHealth)
 */
export function diskStatus(disk) {
	if (disk && typeof disk.smart_status === 'string')
		return disk.smart_status
	return disk && (disk.health === true || disk.health === 'true') ? 'passed' : 'failed'
}

/**
 * @param {object|null} sample the latest sample
 * @returns {boolean} whether the box's storage is almost full, whatever else is wrong
 */
export function storageFull(sample) {
	const disk = sample?.disk
	return Boolean(disk?.size && disk.used / disk.size * 100 >= FULL)
}

/**
 * @param {{ sample: object|null, disks?: object[], stale?: boolean, names?: object }} input the latest sample and the
 *   disks (with a status). A stopped app is no trouble of the box's: its icon says it is stopped.
 * @returns {{ level: 'ok'|'warn'|'bad', words: string, params: object }} what to say
 */
export function health({ sample, disks = [], stale = false, names }) {
	const failing = disks.find(disk => (disk.status ?? diskStatus(disk)) === 'failed')
	if (failing)
		return { level: 'bad', words: 'A disk needs replacing', params: { disk: driveLabel(failing, names) } }
	// old figures say nothing of now
	if (stale)
		return { level: 'warn', words: 'No answer from the box', params: {} }
	// no figure yet: nothing to say of the box's load
	if (!sample)
		return { level: 'ok', words: 'Reading the box…', params: {} }
	const cpu = sample?.cpu?.percent ?? 0
	const ram = sample?.mem?.percent ?? 0
	if (cpu >= HARD || ram >= HARD)
		return { level: 'bad', words: 'The box is working very hard', params: {} }
	if (storageFull(sample))
		return { level: 'warn', words: 'Storage almost full', params: {} }
	if (cpu >= BUSY || ram >= BUSY)
		return { level: 'warn', words: 'The box is busy', params: {} }
	return { level: 'ok', words: 'All good', params: {} }
}
