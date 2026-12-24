import { describe, expect, it, vi } from 'vitest'
import { driveId, loadHiddenDrives, saveHiddenDrives, shownDrives } from './shownDevices'

const hub = { name: 'sda', model: 'RTL9210', status: 'passed' }
const ssd = { name: 'nvme0n1', model: 'Samsung SSD 970', status: 'passed' }

describe('the drives an account hides', () => {
	it('takes a hidden drive out and keeps the others', () => {
		expect(shownDrives([hub, ssd], [driveId(hub)])).toEqual([ssd])
	})

	it('shows everything when nothing is hidden, or when the id matches no drive', () => {
		expect(shownDrives([hub, ssd], [])).toEqual([hub, ssd])
		expect(shownDrives([hub, ssd], ['Gone|sdz'])).toEqual([hub, ssd])
		expect(shownDrives([hub, ssd], undefined)).toEqual([hub, ssd])
	})

	it('shows a hidden drive again once it reports a fault', () => {
		const failing = { ...hub, status: 'failed' }
		expect(shownDrives([failing, ssd], [driveId(hub)])).toEqual([failing, ssd])
	})

	it('reads the id and the fault of a row its own way', () => {
		const rows = [{ key: 'a', health: 'failed' }, { key: 'b', health: '' }]
		expect(shownDrives(rows, ['a', 'b'], { id: row => row.key, keep: row => row.health === 'failed' })).toEqual([rows[0]])
	})
})

describe('the account\'s copy of the list', () => {
	const store = () => ({ commit: vi.fn() })

	it('keeps what the box answers, strings only', async () => {
		const s = store()
		const api = { users: { getCustomStorage: async () => ({ data: { success: 200, data: { hidden_drives: ['A|b', 3] } } }) } }
		await loadHiddenDrives(api, s)
		expect(s.commit).toHaveBeenCalledWith('SET_HIDDEN_DRIVES', ['A|b'])
	})

	it('changes nothing when the box does not answer or has no list', async () => {
		const s = store()
		await loadHiddenDrives({ users: { getCustomStorage: async () => Promise.reject(new Error('down')) } }, s)
		await loadHiddenDrives({ users: { getCustomStorage: async () => ({ data: { success: 200, data: '' } }) } }, s)
		expect(s.commit).not.toHaveBeenCalled()
	})

	it('does not let an older answer undo a choice made meanwhile', async () => {
		const s = store()
		let answer
		const api = { users: { getCustomStorage: () => new Promise((resolve) => {
			answer = resolve
		}), setCustomStorage: vi.fn(async () => ({})) } }
		const loading = loadHiddenDrives(api, s)
		await saveHiddenDrives(api, s, ['New|sdb'])
		answer({ data: { success: 200, data: { hidden_drives: ['Old|sda'] } } })
		await loading
		expect(s.commit).toHaveBeenCalledTimes(1)
		expect(api.users.setCustomStorage).toHaveBeenCalledWith('shown_devices', { hidden_drives: ['New|sdb'] })
	})
})
