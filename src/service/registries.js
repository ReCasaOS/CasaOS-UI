import { instance } from './service.js'

// The private registries the box has a login for (app management, /v2/app_management/registries), owner only: the logins of Docker's
// own config for root, the file `docker login` writes. A registry is { server, username }; a password goes in and never comes back.
// A refusal is an Error with the HTTP `status` (0 when the box did not answer) and the box's `message` ('' when it gave none).
// An app management older than the feature answers 400.
const PREFIX = '/v2/app_management/registries'

// the name Docker files Docker Hub under
export const HUB = 'https://index.docker.io/v1/'

async function answer(call) {
	try {
		return (await call()).data.data
	} catch (error) {
		const body = error?.response?.data
		const refusal = new Error(typeof body?.message === 'string' ? body.message : '')
		refusal.status = error?.response?.status ?? 0
		throw refusal
	}
}

// [{ server, username }], by name
export const listRegistries = async () => (await answer(() => instance.get(PREFIX))) || []

// The box signs in to the registry before it keeps the login: a refusal says why. `server` empty is Docker Hub.
export const saveRegistry = ({ server, username, password }) => answer(() => instance.put(PREFIX, { server, username, password }))

export const deleteRegistry = server => answer(() => instance.delete(PREFIX, { params: { server } }))
