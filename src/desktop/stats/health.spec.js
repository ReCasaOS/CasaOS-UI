import { describe, expect, it } from 'vitest'
import { diskStatus, health, storageFull } from './health'

const sample = (cpu = 10, ram = 40, used = 50, size = 100) => ({ cpu: { percent: cpu }, mem: { percent: ram }, disk: { used, size }, gpus: [] })

describe('the box\'s health in a few words', () => {
	it('is all good when nothing is wrong', () => {
		expect(health({ sample: sample() })).toEqual({ level: 'ok', words: 'All good', params: {} })
	})

	it('is busy from 70 % of the CPU or the RAM, and working very hard from 90 %', () => {
		expect(health({ sample: sample(72) }).level).toBe('warn')
		expect(health({ sample: sample(10, 91) })).toMatchObject({ level: 'bad', words: 'The box is working very hard' })
	})

	it('says when the storage is almost full', () => {
		expect(health({ sample: sample(10, 40, 92, 100) })).toMatchObject({ level: 'warn', words: 'Storage almost full' })
	})

	it('says a disk needs replacing, before anything else', () => {
		const disks = [{ name: 'sda', model: 'WD Red', smart_status: 'failed' }]
		expect(health({ sample: sample(95), disks })).toMatchObject({ level: 'bad', words: 'A disk needs replacing', params: { disk: 'WD Red' } })
	})

	it('does not count a stopped app against the box: its icon says it is stopped', () => {
		expect(health({ sample: sample(), stopped: ['Jellyfin'] })).toMatchObject({ level: 'ok', words: 'All good' })
	})

	it('says nothing it cannot know: no sample is not trouble', () => {
		expect(health({ sample: null }).level).toBe('ok')
	})
})

describe('a disk\'s health', () => {
	it('reads the SMART status, or the older yes/no', () => {
		expect(diskStatus({ smart_status: 'passed' })).toBe('passed')
		expect(diskStatus({ smart_status: 'unavailable' })).toBe('unavailable')
		expect(diskStatus({ health: 'false' })).toBe('failed')
		expect(diskStatus({ health: true })).toBe('passed')
	})

	it('says so when the box has stopped answering', () => {
		expect(health({ sample: sample(), stale: true })).toMatchObject({ level: 'warn', words: 'No answer from the box' })
	})

	it('says it is reading the box before the first figures, not that all is good', () => {
		expect(health({ sample: null }).words).toBe('Reading the box…')
		expect(health({ sample: null, disks: [{ name: 'sda', status: 'failed' }] }).words).toBe('A disk needs replacing')
	})

	it('tells a box almost full even while a failing disk speaks first', () => {
		const full = { cpu: { percent: 5 }, mem: { percent: 5 }, disk: { size: 100, used: 95 } }
		expect(health({ sample: full, disks: [{ name: 'sda', status: 'failed' }] }).words).toBe('A disk needs replacing')
		expect(storageFull(full)).toBe(true)
		expect(storageFull({ disk: { size: 100, used: 50 } })).toBe(false)
	})
})
