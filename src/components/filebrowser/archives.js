// The archives of Files (CasaOS#335).

// extractFormats are the formats the box extracts, from GET /v1/batch/archive; none when the
// core does not answer it (older, or not open to this account): then no menu offers it.
export async function extractFormats(api) {
	try {
		const res = await api.batch.archiveFormats()
		const list = res?.data?.data?.extract
		return res?.data?.success === 200 && Array.isArray(list) ? list : []
	} catch {
		return []
	}
}

// isArchive says whether a file's name ends with one of the formats.
export function isArchive(name, formats) {
	const lower = (name || '').toLowerCase()
	return formats.some(f => lower.endsWith(`.${f}`))
}

// parentOf is the folder that holds path.
export function parentOf(path) {
	const i = path.lastIndexOf('/')
	return i > 0 ? path.slice(0, i) : '/'
}
