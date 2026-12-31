// The home folders of the sidebar (Documents, Downloads...) the owner has pointed elsewhere:
// { Media: '/media/disk/Media' }, by the name of the folder, in the account's own storage.
// Only where the entry leads changes: no file is moved, and the apps and shares keep their paths.
export const PLACES_KEY = 'files_places'

// The saved places, less what is not one: the storage takes anything.
export function placesFrom(data) {
	const places = {}
	if (data && typeof data === 'object' && !Array.isArray(data)) {
		for (const [name, path] of Object.entries(data)) {
			if (typeof path === 'string' && /^\/./.test(path)) {
				places[name] = path
			}
		}
	}
	return places
}

export async function readPlaces(api) {
	const res = await api.users.getCustomStorage(PLACES_KEY)
	if (res?.data?.success !== 200) {
		throw new Error(res?.data?.message || 'the places of Files could not be read')
	}
	return placesFrom(res.data.data)
}

/**
 * Points one home folder to path, or back to its default one. The saved places are read again
 * first: another tab may have changed the others.
 * @param {object} api
 * @param {{name: string, path: string}} folder the home folder, with its default path
 * @param {string|null} path the folder picked; null, or the default path, for the default
 * @return {Promise<object>} the places as saved
 */
export async function savePlace(api, folder, path) {
	const places = await readPlaces(api)
	delete places[folder.name]
	if (path && path !== folder.path) {
		places[folder.name] = path
	}
	const res = await api.users.setCustomStorage(PLACES_KEY, places)
	if (res?.data?.success !== 200) {
		throw new Error(res?.data?.message || 'the places of Files could not be saved')
	}
	return places
}
