// The archives of Files (CasaOS#335).

// archiveFormats are the formats the box extracts and makes, from GET /v1/batch/archive; none
// when the core does not answer it (older, or not open to this account): then no menu offers them.
export async function archiveFormats(api) {
	const none = { extract: [], compress: [] }
	try {
		const res = await api.batch.archiveFormats()
		if (res?.data?.success !== 200)
			return none
		const { extract, compress } = res.data.data || {}
		return { extract: Array.isArray(extract) ? extract : [], compress: Array.isArray(compress) ? compress : [] }
	} catch {
		return none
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
