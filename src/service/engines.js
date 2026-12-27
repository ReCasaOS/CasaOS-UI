import { api } from './service.js'

// The container engines of the box (AppManagement, owner only): the one the apps run on, then Podman when it answers.
export async function listEngines() {
	return (await api.get('/v2/app_management/engines')).data?.data || []
}

// Podman beside Docker, a job of the core: { supported, added, state: idle|running|succeeded|failed, error_code, log }.
export async function podmanStatus() {
	return (await api.get('/sys/podman/status')).data?.data || null
}

// Refused with a 409 (501 when unsupported): data.error_code says why.
export async function addPodman() {
	return (await api.post('/sys/podman/add')).data?.data || null
}
