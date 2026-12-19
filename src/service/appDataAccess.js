// Only an explicit, server-generated warning can authorize a parent DATA bind.
// The digest includes the resolved service, destination, mode, and storage generation.
export function dataAccessWarning(error) {
	const config = error?.config
	const response = error?.response
	const warning = response?.data?.data
	const method = config?.method?.toLowerCase()
	const path = config?.url?.split('?')[0]
	if (config?.dataAccessRetried || !['post', 'put'].includes(method)
		|| !/^\/v2\/app_management\/compose(?:\/[^/?#]+(?:\/env)?)?$/.test(path || '')
		|| response?.status !== 409 || response.data?.code !== 'DATA_ACCESS_CONFIRMATION_REQUIRED'
		|| !/^[0-9a-f]{64}$/.test(warning?.digest || '')
		|| !Array.isArray(warning.binds) || !warning.binds.length) {
		return null
	}
	return warning
}

export function dataAccessRetry(config, digest) {
	const [path, query = ''] = config.url.split('?')
	const params = new URLSearchParams(query)
	params.set('confirm_data_access', digest)
	return { ...config, url: `${path}?${params}`, dataAccessRetried: true }
}

// Keep a dry-run confirmation for its corresponding real request for a short
// time. A different project, generation or mount changes the digest, and a
// new login cannot reuse a confirmation from an earlier session.
export function createDataAccessConfirmation({ confirm, request, session, now = Date.now }) {
	const approvals = new Map()
	return async function handle(error) {
		const warning = dataAccessWarning(error)
		if (!warning)
			throw error
		const login = session()
		if (!login)
			throw error
		const dryRun = new URLSearchParams(error.config.url.split('?')[1] || '').get('dry_run') === 'true'
		const previous = approvals.get(warning.digest)
		if (!previous || previous.login !== login || previous.expires <= now()) {
			if (!await confirm(warning))
				throw error
		}
		if (session() !== login)
			throw error
		if (dryRun)
			approvals.set(warning.digest, { login, expires: now() + 5 * 60 * 1000 })
		else
			approvals.delete(warning.digest)
		return request(dataAccessRetry(error.config, warning.digest))
	}
}
