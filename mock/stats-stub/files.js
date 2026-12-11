// The Files app's listing and what it opens: GET /v1/folder, /v1/file/content, /v3/file and the
// thumbnails of /v1/image. Pictures come from public/, so the stub holds no binary of its own.
import { Buffer } from 'node:buffer'
import { readFileSync } from 'node:fs'

const picture = name => readFileSync(new URL(`../../public/img/wallpaper/${name}`, import.meta.url))

const FILES = {
	'one.jpg': ['image/jpeg', picture('wallpaper01.jpg')],
	'two.jpg': ['image/jpeg', picture('wallpaper02.jpg')],
	'notes.txt': ['text/plain', Buffer.from('Hello from the stub.\n')],
}

const ok = data => ({ status: 200, body: { success: 200, message: 'ok', data } })

export function handleFiles({ method, path, query }) {
	if (method !== 'GET') {
		return null
	}
	if (path === '/v1/folder') {
		return ok({
			content: Object.entries(FILES).map(([name, [, bytes]]) => ({ name, path: `${query.path}/${name}`, is_dir: false, size: bytes.length, date: '2026-12-01T10:00:00Z', write: true })),
		})
	}
	if (!['/v1/file/content', '/v3/file', '/v1/image'].includes(path)) {
		return null
	}
	const file = FILES[query.path?.split('/').pop()]
	if (!file) {
		return null
	}
	const [type, bytes] = file
	return path === '/v1/file/content' ? ok(bytes.toString('utf8')) : { status: 200, type, body: bytes }
}
