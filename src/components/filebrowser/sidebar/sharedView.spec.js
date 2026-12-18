import { describe, expect, it } from 'vitest'
import { driveOfShared, drivesWithoutSharedView } from './sharedView.js'

describe('a Google Drive\'s "Shared with me"', () => {
	it('belongs to the drive whose folder it extends', () => {
		expect(driveOfShared('/mnt/jane_google_drive_1_shared')).toBe('/mnt/jane_google_drive_1')
		expect(driveOfShared('/mnt/jane_shared_drive_1')).toBe('/mnt/jane_shared_drive_1')
	})

	it('is offered for the Google Drives that do not show it yet, and for them only', () => {
		const list = [
			{ mount_point: '/mnt/a', backend: 'drive', name: 'a@gmail.com' },
			{ mount_point: '/mnt/b', backend: 'drive', name: 'b@gmail.com' },
			{ mount_point: '/mnt/b_shared', backend: 'drive', name: 'b@gmail.com', shared: true },
			{ mount_point: '/mnt/c', backend: 'dropbox', name: 'c@x.com' },
			// an older core says no backend: nothing is offered
			{ mount_point: '/mnt/d', name: 'd@gmail.com' },
		]
		expect(drivesWithoutSharedView(list).map(storage => storage.mount_point)).toEqual(['/mnt/a'])
		expect(drivesWithoutSharedView(null)).toEqual([])
	})
})
