import { api } from '@/service/service.js'

const PREFIX = '/v2/multipass'
const NAME = /^[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/i
const ACTION = /^(?:start|stop|restart|suspend)$/

function seg(name) {
	if (typeof name !== 'string' || !NAME.test(name)) {
		throw new Error('not a Multipass instance name')
	}
	return encodeURIComponent(name)
}

const multipassApi = {
	status() {
		return api.get(`${PREFIX}/status`)
	},
	install() {
		return api.post(`${PREFIX}/install`)
	},
	images() {
		return api.get(`${PREFIX}/images`)
	},
	instances() {
		return api.get(`${PREFIX}/instances`)
	},
	launch(data) {
		return api.post(`${PREFIX}/instances`, data)
	},
	action(name, action, force = false) {
		if (!ACTION.test(action)) {
			throw new Error('not a Multipass action')
		}
		const query = force ? '?force=true' : ''
		return api.post(`${PREFIX}/instances/${seg(name)}/${action}${query}`)
	},
	remove(name) {
		return api.delete(`${PREFIX}/instances/${seg(name)}`)
	},
}

export default multipassApi
