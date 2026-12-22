import { isWidgetId } from '@/components/apiWidgets/ids'

const PREFIX = '/sys/widgets'
function path(id, suffix) {
	if (!isWidgetId(id))
		throw new Error('not a widget id')
	return `${PREFIX}/${id}/${suffix}`
}

async function answer(call) {
	try {
		const response = await call(await import('./service'))
		if (response.data?.success !== 200)
			throw Object.assign(new Error('history unavailable'), { status: response.status })
		return { data: response.data.data, etag: response.headers?.etag }
	} catch (error) {
		throw Object.assign(new Error('history unavailable'), { status: error.response?.status ?? error.status ?? 0 })
	}
}

export const historyCapabilities = () => answer(({ api }) => api.get(`${PREFIX}/history-capabilities`))
export const historyConfig = id => answer(({ api }) => api.get(path(id, 'history-config')))
export const saveHistoryConfig = (id, etag, body) => answer(({ api }) => api.put(path(id, 'history-config'), body, { headers: { 'If-Match': etag } }))
export const deleteHistory = (id, etag) => answer(({ instance }) => instance.delete(`/v1${path(id, 'history')}`, { headers: { 'If-Match': etag } }))
export const widgetHistory = (id, series, range, maxPoints) => answer(({ api }) => api.get(path(id, 'history'), { series: series.join(','), range, maxPoints }))
