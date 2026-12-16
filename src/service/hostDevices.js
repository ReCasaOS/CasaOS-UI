import { api } from './service.js'

// The box's devices an app can be given one by one (AppManagement, owner only).
const hostDevices = {
	get() {
		return api.get('/v2/app_management/host/devices')
	},
}

export default hostDevices
