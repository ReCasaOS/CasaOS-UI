import { api } from './service.js'

// The container engines of the box (AppManagement, owner only): the one the apps run on, then Podman when it answers.
export async function listEngines() {
	return (await api.get('/v2/app_management/engines')).data?.data || []
}
