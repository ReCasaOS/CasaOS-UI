import { describe, expect, it, vi } from 'vitest'
import { choicesRead, chosenName, currentIds, driveChoice, driveId, driveIds, driveKey, driveLabel, duplicateSerials, loadHiddenDrives, saveDriveChoices, saveDriveName, saveHiddenDrives, shownDrives, volumeLabel } from './shownDevices'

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
		expect(s.commit).not.toHaveBeenCalled()
		// a record that holds no names clears the names of the account before: they are not this one's
		await loadHiddenDrives({ users: { getCustomStorage: async () => ({ data: { success: 200, data: '' } }) } }, s)
		expect(s.commit.mock.calls).toEqual([['SET_DRIVE_CHOICES_READ', true], ['SET_DRIVE_NAMES', {}]])
	})

	it('makes a write wait for the read of the account\'s choices, so the defaults never replace what it kept', async () => {
		const s = { commit: vi.fn(), state: { hiddenDrives: [], driveNames: {} } }
		s.commit.mockImplementation((type, value) => {
			s.state[{ SET_DRIVE_NAMES: 'driveNames', SET_DRIVE_CHOICES_READ: 'drivesRead' }[type] || 'hiddenDrives'] = value
		})
		let answer
		const api = { users: { getCustomStorage: () => new Promise((resolve) => {
			answer = resolve
		}), setCustomStorage: vi.fn(async () => ({})) } }
		const loading = loadHiddenDrives(api, s)
		const saving = saveDriveName(api, s, 'SN2', 'Photos')
		await Promise.resolve()
		expect(api.users.setCustomStorage).not.toHaveBeenCalled()
		answer({ data: { success: 200, data: { hidden_drives: ['Old|sda'], names: { SN1: 'Kept' } } } })
		await loading
		await saving
		expect(api.users.setCustomStorage).toHaveBeenCalledWith('shown_devices', { hidden_drives: ['Old|sda'], names: { SN1: 'Kept', SN2: 'Photos' } })
	})
})

describe('a write before the account\'s choices were read', () => {
	const unread = () => {
		const store = { commit: vi.fn(), state: { hiddenDrives: [], driveNames: {}, drivesRead: false } }
		store.commit.mockImplementation((type, value) => {
			store.state[{ SET_DRIVE_NAMES: 'driveNames', SET_DRIVE_CHOICES_READ: 'drivesRead' }[type] || 'hiddenDrives'] = value
		})
		return store
	}

	it('stays in this visit when the read failed, and goes out once a retry reads the box', async () => {
		const store = unread()
		let up = false
		const api = { users: { getCustomStorage: vi.fn(async () => {
			if (!up)
				throw new Error('down')
			return { data: { success: 200, data: { hidden_drives: ['Old|sda'], names: { SN1: 'Kept' } } } }
		}), setCustomStorage: vi.fn(async () => ({})) } }
		await loadHiddenDrives(api, store)
		await saveDriveName(api, store, 'SN2', 'Mine')
		expect(api.users.setCustomStorage).not.toHaveBeenCalled()
		expect(store.state.driveNames).toEqual({ SN2: 'Mine' })
		up = true
		await saveDriveName(api, store, 'SN3', 'Other')
		expect(api.users.setCustomStorage).toHaveBeenCalledWith('shown_devices', { hidden_drives: ['Old|sda'], names: { SN1: 'Kept', SN2: 'Mine', SN3: 'Other' } })
	})

	it('writes nothing to the box when the read takes longer than the wait', async () => {
		vi.useFakeTimers()
		const store = unread()
		const api = { users: { getCustomStorage: () => new Promise(() => {}), setCustomStorage: vi.fn(async () => ({})) } }
		loadHiddenDrives(api, store)
		const saving = saveHiddenDrives(api, store, ['A|b'])
		await vi.advanceTimersByTimeAsync(11000)
		await saving
		expect(api.users.setCustomStorage).not.toHaveBeenCalled()
		expect(store.state.hiddenDrives).toEqual(['A|b'])
		vi.useRealTimers()
	})

	it('hands an editor opened before the read ended the choices once read', async () => {
		const store = unread()
		let answer
		const api = { users: { getCustomStorage: () => new Promise((resolve) => {
			answer = resolve
		}) } }
		const loading = loadHiddenDrives(api, store)
		const asked = choicesRead(api, store)
		answer({ data: { success: 200, data: { hidden_drives: ['A|b'], names: { SN1: 'Kept' } } } })
		await loading
		expect(await asked).toBe(true)
		expect(store.state).toMatchObject({ hiddenDrives: ['A|b'], driveNames: { SN1: 'Kept' } })
	})
})

describe('the name of a drive', () => {
	const rtl = { name: 'sdb', model: 'RTL9210', serial: 'SN1', children: [{ name: 'sdb1', label: 'Backup' }, { name: 'sdb2', label: '' }] }

	it('goes typed name, then volume label, then model, then kernel name', () => {
		expect(driveLabel(rtl, { SN1: 'Photos' })).toBe('Photos')
		expect(driveLabel(rtl, {})).toBe('Backup')
		expect(driveLabel({ ...rtl, children: [] }, {})).toBe('RTL9210')
		expect(driveLabel({ name: 'sdb', children: [] }, undefined)).toBe('sdb')
	})

	it('takes no label from a drive with two labelled partitions', () => {
		const two = { ...rtl, children: [{ label: 'A' }, { label: 'B' }] }
		expect(volumeLabel(two)).toBe('')
		expect(driveLabel(two, {})).toBe('RTL9210')
	})

	it('reads the one label sys_usb sends, empty when it has none', () => {
		expect(driveLabel({ name: 'sdb', model: 'RTL9210', label: 'Backup' }, {})).toBe('Backup')
		expect(driveLabel({ name: 'sdb', model: 'RTL9210', label: '' }, {})).toBe('RTL9210')
	})

	it('keeps the system drive\'s own name', () => {
		expect(driveLabel({ role: 'system', name: 'System drive', label: 'root' }, { x: 'y' })).toBe('System drive')
		expect(driveLabel({ model: 'System', name: 'sda', serial: 'S', label: 'root' }, { S: 'Mine' })).toBe('System')
	})

	it('shows the real device beside a chosen name in the pickers', () => {
		expect(driveChoice(rtl, {}, 'RTL9210 - 1 TB')).toBe('Backup (sdb, RTL9210 - 1 TB)')
		expect(driveChoice({ ...rtl, children: [] }, {}, 'RTL9210 - 1 TB')).toBe('sdb (RTL9210 - 1 TB)')
		expect(chosenName({ ...rtl, children: [] }, { SN1: 'Mine' })).toBe('Mine')
	})
})

describe('the identity of a drive', () => {
	it('is the serial when the box gives one, else model|name', () => {
		expect(driveKey({ name: 'sdb', model: 'RTL9210', serial: 'SN1' })).toBe('SN1')
		expect(driveKey({ name: 'sdb', model: 'RTL9210' })).toBe('RTL9210|sdb')
	})

	it('adds model and name for drives that share a serial', () => {
		const a = { name: 'sdb', model: 'RTL9210', serial: '0123' }
		const b = { name: 'sdc', model: 'RTL9210', serial: '0123' }
		const shared = duplicateSerials([a, b, { name: 'sda', model: 'X', serial: 'Z' }])
		expect([...shared]).toEqual(['0123'])
		expect(driveKey(a, shared)).toBe('0123|RTL9210|sdb')
		expect(driveKey(b, shared)).toBe('0123|RTL9210|sdc')
	})

	it('keeps finding a drive by the id it was saved under when the drive it shared a serial with is gone', () => {
		const rtl = { name: 'sdb', model: 'RTL9210', serial: '0123' }
		expect(chosenName(rtl, { '0123|RTL9210|sdb': 'Mine' }, new Set())).toBe('Mine')
		// without knowing of the others the specific id wins over the bare serial
		expect(chosenName(rtl, { '0123': 'Other', '0123|RTL9210|sdb': 'Mine' })).toBe('Mine')
		// while another drive answers the serial, the bare serial names neither
		expect(chosenName(rtl, { '0123': 'Other' }, new Set(['0123']))).toBe('')
	})

	it('matches a hidden id in both forms, and rewrites the old one', () => {
		const rtl = { name: 'sdb', model: 'RTL9210', serial: 'SN1' }
		const ssd = { name: 'sda', model: 'Samsung', serial: 'SN2' }
		expect(driveIds(rtl, new Set())).toEqual(['SN1', 'SN1|RTL9210|sdb', 'RTL9210|sdb'])
		expect(shownDrives([rtl, ssd], ['RTL9210|sdb'])).toEqual([ssd])
		expect(shownDrives([rtl, ssd], ['SN1'])).toEqual([ssd])
		expect(currentIds(['RTL9210|sdb', 'Gone|sdz'], [rtl, ssd])).toEqual(['SN1', 'Gone|sdz'])
	})
})

describe('the account\'s names', () => {
	it('reads the array of v0.5.348 as the hide list, and a stored name object', async () => {
		const read = async (data) => {
			const store = { commit: vi.fn() }
			await loadHiddenDrives({ users: { getCustomStorage: async () => ({ data: { success: 200, data } }) } }, store)
			return store.commit.mock.calls
		}
		expect(await read(['A|b'])).toEqual([['SET_DRIVE_CHOICES_READ', true], ['SET_HIDDEN_DRIVES', ['A|b']], ['SET_DRIVE_NAMES', {}]])
		expect(await read({ hidden_drives: ['A|b'], names: { SN1: 'Photos', SN2: 3, SN3: '' } })).toEqual([['SET_DRIVE_CHOICES_READ', true], ['SET_HIDDEN_DRIVES', ['A|b']], ['SET_DRIVE_NAMES', { SN1: 'Photos' }]])
	})

	it('keeps the names when the hide list is saved, and the hide list when a name is', async () => {
		const api = { users: { setCustomStorage: vi.fn(async () => ({})) } }
		const store = { commit: vi.fn(), state: { hiddenDrives: ['A|b'], driveNames: { SN1: 'Photos' }, drivesRead: true } }
		await saveHiddenDrives(api, store, ['C|d'])
		expect(api.users.setCustomStorage).toHaveBeenLastCalledWith('shown_devices', { hidden_drives: ['C|d'], names: { SN1: 'Photos' } })
		await saveDriveName(api, store, 'SN2', `  ${'x'.repeat(40)}  `)
		expect(api.users.setCustomStorage).toHaveBeenLastCalledWith('shown_devices', { hidden_drives: ['A|b'], names: { SN1: 'Photos', SN2: 'x'.repeat(32) } })
		await saveDriveName(api, store, 'SN1', '  ', ['SN1', 'Old|sdb'])
		expect(api.users.setCustomStorage).toHaveBeenLastCalledWith('shown_devices', { hidden_drives: ['A|b'], names: {} })
		await saveDriveChoices(api, store, { names: { K: 'n' } })
		expect(api.users.setCustomStorage).toHaveBeenLastCalledWith('shown_devices', { hidden_drives: ['A|b'], names: { K: 'n' } })
	})
})
