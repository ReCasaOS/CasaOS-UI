import { api } from './service.js'

// What the box says of its graphics cards (AppManagement, owner only). Hand-written like
// updates.js: the generated client lags the spec. `app` adds the state of its services.
const gpu = {
	get(app) {
		return api.get('/v2/app_management/gpu', { params: app ? { app } : {} })
	},
}

export default gpu
