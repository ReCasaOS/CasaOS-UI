import { setDesk } from '@/mixins/app/themePreference'
import { emptyLayout, migrateLayout } from './layout/schema'
// What is under an account's home before its home is up (CasaOS#342): Desktop mode's drawn scene,
// or the dashboard's wallpaper. Learned at sign-in, before the first frame of the home, so that
// neither a first visit nor the first load after signing in shows the wallpaper for a moment
// before the desktop's scene takes its place. Reloads read what SET_DESKTOP_SCENE kept (#431).
import { dashboardStyle } from './mode'
import { readLook } from './ui/look'

const WAIT_MS = 1500

/**
 * Reads the account's dashboard style and, on Desktop mode, its layout's wallpaper, and tells the
 * store (SET_DESKTOP_SCENE). Never throws, and gives up after 1.5 s: a sign-in is never held up
 * by it, and without an answer the home decides as before.
 * @param {object} api the dashboard's $api
 * @param {object} store the dashboard's store
 * @param {{ wait?: number }} [options] how long the sign-in may wait for it
 * @returns {Promise<void>} once known, or once given up
 */
export async function learnGround(api, store, { wait = WAIT_MS } = {}) {
	let late = false
	const work = (async () => {
		const system = await api.users.getCustomStorage('system')
		if (system?.data?.success !== 200)
			return
		if (late)
			return
		if (dashboardStyle(system.data.data || {}) !== 'desktop') {
			store.commit('SET_DESKTOP_SCENE', false)
			setDesk(null)
			return
		}
		const desktop = await api.users.getCustomStorage('desktop')
		if (desktop?.data?.success !== 200 || late)
			return
		const raw = desktop.data.data
		// a desktop never saved, or saved by a newer one, starts on the scene
		const layout = raw === '' || raw == null ? emptyLayout() : migrateLayout(raw)
		store.commit('SET_DESKTOP_SCENE', layout.wallpaper !== 'mine')
		// the sign-in may lead to another page than the home: it wears the look too
		setDesk(layout.theme, readLook().highContrast)
	})().catch(() => {})
	let timer
	await Promise.race([work, new Promise((resolve) => {
		timer = setTimeout(resolve, wait)
	})])
	clearTimeout(timer)
	// the home has decided without it: a late answer commits nothing
	late = true
}
