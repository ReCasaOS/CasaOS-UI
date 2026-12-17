// The Files app's listing and what it opens: GET /v1/folder, /v1/file (the editor), /v3/file and the
// thumbnails of /v1/image. Pictures come from public/img/wallpaper: the answer names the picture (`picture`)
// and the caller reads its bytes (server.mjs from the disk, the demo's service worker with a fetch), so this
// file needs nothing of Node.

// name -> [type, text or picture file, size in bytes]
const FILES = {
	'one.jpg': ['image/jpeg', { picture: 'wallpaper01.jpg' }, 237_647],
	'two.jpg': ['image/jpeg', { picture: 'wallpaper02.jpg' }, 172_404],
	'notes.txt': ['text/plain', 'Hello from the stub.\n', 21],
}

// folders for the list and grid views: under Many, more entries than a window shows, with long names
const DIRS = ['Documents', 'Many']
const MANY = Array.from({ length: 60 }, (_, i) => ({
	name: i % 7 === 0 ? `A very long file name that does not fit on one line of its card ${i}.tar.gz` : i % 5 === 0 ? `Folder_${i}_with_a_long_name_without_any_space_at_all` : `file-${i}.txt`,
	is_dir: i % 5 === 0 && i % 7 !== 0,
	size: 1234 * i,
}))

// the disks of grid.js's /v1/storage, seen from the folder picker; the box has no /srv
const FOLDERS = {
	'/mnt': ['raid'],
	'/mnt/raid': ['Movies', 'Photos'],
	'/media': ['Backup'],
	'/media/Backup': ['Archives'],
}

const ok = data => ({ status: 200, body: { success: 200, message: 'ok', data } })

export function handleFiles({ method, path, query }) {
	if (method !== 'GET') {
		return null
	}
	if (path === '/v1/folder') {
		if (query.path === '/srv') {
			return { status: 500, body: { success: 500, message: 'open /srv: no such file or directory' } }
		}
		if (Object.hasOwn(FOLDERS, query.path ?? '')) {
			return ok({ content: FOLDERS[query.path].map(name => ({ name, is_dir: true, size: 0, path: `${query.path}/${name}`, date: '2026-12-01T10:00:00Z', write: true })) })
		}
		return ok({
			content: (query.path?.endsWith('/Many')
				? MANY
				: [...DIRS.map(name => ({ name, is_dir: true, size: 0 })), ...Object.entries(FILES).map(([name, [, , size]]) => ({ name, is_dir: false, size }))]
			).map(entry => ({ ...entry, path: `${query.path}/${entry.name}`, date: '2026-12-01T10:00:00Z', write: true })),
		})
	}
	const name = query.path?.split('/').pop()
	if (!['/v1/file', '/v3/file', '/v1/image'].includes(path) || !Object.hasOwn(FILES, name)) {
		return null
	}
	const [type, content] = FILES[name]
	return typeof content === 'string' ? { status: 200, type, body: content } : { status: 200, type, picture: content.picture }
}
