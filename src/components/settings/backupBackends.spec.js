import { describe, expect, it } from 'vitest'
import en from '@/assets/lang/en_US.json'
import fr from '@/assets/lang/fr_FR.json'
import pt from '@/assets/lang/pt_BR.json'
import { backendHelp, BACKUP_BACKENDS, canSignIn, parametersFrom, rootField, suggestedFields } from './backupBackends'

describe('suggested fields', () => {
	it('names rclone\'s own options, which is the point of showing them', () => {
		// access_key_id rather than aws_access_key_id is the difference between a
		// destination that works and an afternoon
		expect(suggestedFields('s3').map(row => row.key)).toContain('access_key_id')
		expect(suggestedFields('sftp').map(row => row.key)).toContain('host')
	})

	it('leaves every value blank', () => {
		for (const row of suggestedFields('s3'))
			expect(row.value).toBe('')
	})

	it('still offers a row for a backend nobody here has heard of', () => {
		// rclone has seventy backends and gains them between releases; a closed list
		// would stop someone configuring one this file does not know
		expect(suggestedFields('swift')).toEqual([{ key: '', value: '' }])
		expect(suggestedFields('')).toHaveLength(1)
	})

	it('asks for a token where signing in takes a browser, and says how to get one', () => {
		// a box has no browser: rclone signs in on a computer that has one
		for (const id of ['onedrive', 'drive', 'dropbox']) {
			expect(suggestedFields(id).map(row => row.key)).toContain('token')
			expect(backendHelp(id)).toContain('rclone')
			expect(en[backendHelp(id)]).toBe(backendHelp(id))
			expect(fr[backendHelp(id)]).toContain('rclone')
		}
		// OneDrive also wants the drive rclone config picked
		expect(suggestedFields('onedrive').map(row => row.key)).toEqual(['token', 'drive_id', 'drive_type'])
		expect(backendHelp('s3')).toBe('')
		expect(backendHelp('swift')).toBe('')
	})

	it('offers MEGA with a user and a password, and says to empty its rubbish bin', () => {
		// rclone's mega backend takes the password as it is and stores it obscured
		expect(suggestedFields('mega').map(row => row.key)).toEqual(['user', 'pass', 'hard_delete'])
		expect(canSignIn('mega')).toBe(false)
		expect(en[backendHelp('mega')]).toBe(backendHelp('mega'))
		expect(fr[backendHelp('mega')]).toContain('hard_delete')
		expect(pt[backendHelp('mega')]).toContain('hard_delete')
	})

	it('offers a drive of this box, its folder required and picked from the drives (CasaOS#280)', () => {
		expect(suggestedFields('local')).toEqual([])
		expect(canSignIn('local')).toBe(false)
		const root = rootField('local')
		expect(root.required).toBe(true)
		expect(root.pick).toBe(true)
		expect(rootField('s3').pick).toBeFalsy()
		for (const key of [root.label, root.hint]) {
			expect(en[key]).toBe(key)
			expect(fr[key]).toBeTruthy()
			expect(fr[key]).not.toBe(key)
			expect(pt[key]).toBeTruthy()
		}
	})

	it('signs in for the person to the cloud drives', () => {
		expect(canSignIn('drive')).toBe(true)
		expect(canSignIn('dropbox')).toBe(true)
		// the box also finds OneDrive's drive_id and drive_type
		expect(canSignIn('onedrive')).toBe(true)
		expect(canSignIn('s3')).toBe(false)
		expect(canSignIn('swift')).toBe(false)
	})

	it('translates what the sign-in says', () => {
		for (const key of ['Sign in with {provider}', 'Finish sign-in', 'Open the sign-in page again']) {
			expect(en[key]).toBe(key)
			expect(fr[key]).toBeTruthy()
			expect(fr[key]).not.toBe(key)
		}
	})

	it('says plainly that FTP is not encrypted', () => {
		const ftp = BACKUP_BACKENDS.find(backend => backend.id === 'ftp')
		expect(ftp.label.toLowerCase()).toContain('unencrypted')
	})
})

describe('what gets sent as parameters', () => {
	it('keeps the rows that were filled in', () => {
		expect(parametersFrom([
			{ key: 'host', value: 'nas.local' },
			{ key: 'user', value: 'gary' },
		])).toEqual({ host: 'nas.local', user: 'gary' })
	})

	it('drops a suggestion nobody filled in', () => {
		// rclone treats an empty value as a value, and an empty endpoint is not the
		// same as no endpoint
		expect(parametersFrom([
			{ key: 'host', value: 'nas.local' },
			{ key: 'endpoint', value: '' },
			{ key: '', value: 'orphan' },
		])).toEqual({ host: 'nas.local' })
	})

	it('trims a key somebody typed with a stray space', () => {
		expect(parametersFrom([{ key: '  host  ', value: 'nas.local' }])).toEqual({ host: 'nas.local' })
	})

	it('survives nothing at all', () => {
		expect(parametersFrom(null)).toEqual({})
		expect(parametersFrom([])).toEqual({})
	})
})

// CasaOS#153: a NAS or a Windows computer on the network, as SMB
describe('the folder of a destination', () => {
	it('is a share for SMB, needed, since the top of a server only lists its shares', () => {
		expect(suggestedFields('smb').map(row => row.key)).toEqual(['host', 'user', 'pass', 'domain'])
		const share = rootField('smb')
		expect(share.required).toBe(true)
		for (const key of [share.label, share.hint]) {
			expect(en[key]).toBe(key)
			expect(fr[key]).toBeTruthy()
			expect(pt[key]).toBeTruthy()
		}
	})

	it('is the bucket for S3, and an optional folder elsewhere', () => {
		expect(rootField('s3')).toMatchObject({ label: 'Bucket', placeholder: 'my-box-backups', required: false })
		expect(en[rootField('s3').hint]).toBe(rootField('s3').hint)
		for (const id of ['sftp', 'dropbox', 'swift', ''])
			expect(rootField(id)).toEqual({ label: 'Folder (optional)', placeholder: '', hint: '', required: false })
	})
})
