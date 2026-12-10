/**
 * The fields each backend usually wants, and nothing more.
 *
 * These are suggestions, not a schema. rclone decides what a backend needs and
 * gains options between releases; a closed list maintained here would be wrong the
 * first time that happened, and would stop someone configuring a backend this file
 * has never heard of. So picking a backend fills the key names in and the rows
 * stay editable, including the ones nobody suggested.
 *
 * Field names are rclone's own, which is the point of showing them: `access_key_id`
 * rather than `aws_access_key_id` is the difference between a destination that
 * works and an afternoon.
 */
export const BACKUP_BACKENDS = [
	{
		id: 's3',
		label: 'S3 (Amazon, Backblaze, Wasabi, MinIO…)',
		fields: ['provider', 'access_key_id', 'secret_access_key', 'region', 'endpoint'],
		root: {
			label: 'Bucket',
			placeholder: 'my-box-backups',
			hint: 'The bucket you made at your provider. Without one, each app is put in a bucket named after it, which most providers refuse because bucket names are shared by everyone.',
		},
	},
	{
		id: 'sftp',
		label: 'SFTP',
		fields: ['host', 'user', 'port', 'key_file', 'pass'],
	},
	{
		id: 'ftp',
		// Said plainly rather than hidden in documentation nobody opens: this one
		// sends the password and the files in the clear.
		label: 'FTP (unencrypted)',
		fields: ['host', 'user', 'port', 'pass'],
	},
	{
		id: 'webdav',
		label: 'WebDAV',
		fields: ['url', 'vendor', 'user', 'pass'],
	},
	{
		id: 'smb',
		// a NAS or a Windows computer on the network (CasaOS#153); rclone's smb backend speaks SMB2 and SMB3
		label: 'SMB (NAS, Windows share)',
		fields: ['host', 'user', 'pass', 'domain'],
		// the top of an SMB server lists its shares, where nothing can be written: the share comes first
		root: {
			label: 'Share (and folder)',
			placeholder: 'backups',
			hint: 'The shared folder on that computer, as share or share/folder. The user given below needs to be able to write there.',
			required: true,
		},
	},
	{
		id: 'local',
		// a drive of this box, internal or USB (CasaOS#280): the box remembers which drive is mounted at the
		// folder and refuses to back up while another one, or none, is there
		label: 'A drive of this box (internal or USB)',
		fields: [],
		root: {
			label: 'Folder on the drive',
			placeholder: '/media/usb/backups',
			hint: 'The folder on a drive of this box where backups go, under /media, /mnt or /DATA. When you save, the box remembers which drive is mounted there: while another drive or none is, nothing is backed up, and a backup stops if its drive goes while it runs. Give the drive a label: one without is mounted under its device name, which can change.',
			required: true,
			pick: true,
		},
	},
	{
		id: 'mega',
		label: 'MEGA',
		// 2fa left out: rclone takes MEGA's one-time code as an option, and it expires before the next login
		fields: ['user', 'pass', 'hard_delete'],
		help: 'Set hard_delete to true: otherwise the space old backups free stays in MEGA\'s rubbish bin and counts against your storage. An account with two-factor sign-in cannot be used.',
	},
	// Signing in to these three takes a browser, which a box does not have: the box
	// runs rclone authorize and the person pastes back the page it redirects to.
	// `help` is the way without it, rclone on a computer, and is a language-file key.
	{
		id: 'onedrive',
		label: 'OneDrive',
		fields: ['token', 'drive_id', 'drive_type'],
		// the box also asks Microsoft for drive_id and drive_type once signed in
		signIn: true,
		help: 'Or, on a computer that has a browser, add a OneDrive remote with rclone config, then run rclone config show with its name and copy its token, drive_id and drive_type here.',
	},
	{
		id: 'drive',
		label: 'Google Drive',
		// an app of one's own: rclone's shared one is rate-limited and being retired (CasaOS#176); filled before the sign-in, it signs in with it
		fields: ['client_id', 'client_secret', 'token'],
		// the box runs rclone authorize itself: see the sign-in under the backend
		signIn: true,
		help: 'Or, on a computer that has a browser, run rclone authorize "drive", sign in, and paste the token it prints.',
	},
	{
		id: 'dropbox',
		label: 'Dropbox',
		fields: ['token'],
		signIn: true,
		help: 'Or, on a computer that has a browser, run rclone authorize "dropbox", sign in, and paste the token it prints.',
	},
]

/**
 * @param {string} id an rclone backend name
 * @returns {boolean} whether the box can sign in to it for the person: it runs rclone
 *   authorize itself, so only a browser is needed, not a computer with rclone
 */
export function canSignIn(id) {
	const backend = BACKUP_BACKENDS.find(candidate => candidate.id === id)
	return Boolean(backend && backend.signIn)
}

/**
 * @param {string} id an rclone backend name
 * @returns {string} how to fill that backend in, a language-file key, or '' when the
 *   suggested fields say enough
 */
export function backendHelp(id) {
	const backend = BACKUP_BACKENDS.find(candidate => candidate.id === id)
	return (backend && backend.help) || ''
}

/**
 * @param {string} id an rclone backend name
 * @returns {{label: string, placeholder: string, hint: string, required: boolean, pick?: boolean}} how the
 *   destination's Folder field reads for that backend: a bucket for S3, a share for SMB, a folder
 *   of this box picked from its drives, otherwise an optional folder. label and hint are language-file keys.
 */
export function rootField(id) {
	const backend = BACKUP_BACKENDS.find(candidate => candidate.id === id)
	return { label: 'Folder (optional)', placeholder: '', hint: '', required: false, ...(backend && backend.root) }
}

/**
 * @param {string} id an rclone backend name
 * @returns {{key: string, value: string}[]} one empty row per field that backend
 *   usually wants, or a single blank row for one nobody here has heard of
 */
export function suggestedFields(id) {
	const backend = BACKUP_BACKENDS.find(candidate => candidate.id === id)
	if (!backend)
		return [{ key: '', value: '' }]

	return backend.fields.map(key => ({ key, value: '' }))
}

/**
 * Drop the rows nobody filled in, so a suggestion the owner ignored is not sent as
 * an empty option -- rclone treats an empty value as a value, and an empty
 * `endpoint` is not the same as no endpoint.
 *
 * @param {{key: string, value: string}[]} rows
 * @returns {object} what to send as `parameters`
 */
export function parametersFrom(rows) {
	const parameters = {}

	for (const row of rows || []) {
		const key = (row.key || '').trim()
		if (key === '' || (row.value || '') === '')
			continue

		parameters[key] = row.value
	}

	return parameters
}
