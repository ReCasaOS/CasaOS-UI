export const THEME_KEY = 'theme'
export const THEMES = ['light', 'dark', 'system']
const DARK_QUERY = '(prefers-color-scheme: dark)'
// <meta name="theme-color">, the browser chrome around the page: --casa-surface
// of each theme. public/index.html repeats the pair for the first paint.
const THEME_COLOR = { light: '#ffffff', dark: '#1f2023' }

// Desktop mode dresses the whole interface (CasaOS#342): the account's look, then '+contrast' when the
// device asked for high contrast. Kept in localStorage by DesktopRoot, for the first paint and for the
// pages that are not the desktop: those it shows in a frame, or in a tab of their own.
export const DESK_KEY = 'recasaos.desktop.skin'
// the theme each look goes with, and its --casa-surface (_desk.scss) for the browser chrome
const DESKS = { aurora: ['dark', '#091222'], dusk: ['dark', '#181b2e'], daylight: ['light', '#ffffff'] }

// The preference lives in localStorage rather than in the user's server-side
// settings: /login and /welcome render before any user exists, and the theme
// has to be known before the first paint. The same three rules are inlined in
// public/index.html for that first paint; keep them in step.
function environment(env) {
	return {
		storage: env?.storage ?? (typeof localStorage === 'undefined' ? null : localStorage),
		matchMedia: env?.matchMedia ?? (typeof matchMedia === 'undefined' ? null : query => matchMedia(query)),
		root: env?.root ?? (typeof document === 'undefined' ? null : document.documentElement),
		meta: env?.meta ?? (typeof document === 'undefined' ? null : document.querySelector('meta[name="theme-color"]')),
	}
}

/**
 * The stored preference: 'light' | 'dark' | 'system'. Anything unreadable or
 * unknown counts as 'system'.
 */
export function readThemePreference(storage) {
	const { storage: store } = environment({ storage })

	try {
		const value = store && store.getItem(THEME_KEY)
		return THEMES.includes(value) ? value : 'system'
	} catch {
		return 'system'
	}
}

/** The desktop's look this browser is dressed in: { look, contrast }, or null for the other dashboards. */
export function readDesk(storage) {
	const { storage: store } = environment({ storage })

	try {
		const [look, contrast] = String(store?.getItem(DESK_KEY) ?? '').split('+')
		return Object.hasOwn(DESKS, look) ? { look, contrast: contrast === 'contrast' } : null
	} catch {
		return null
	}
}

// the look is worn on the root's attributes: the page stamps them for its first paint
function wear(desk, env) {
	const { storage, root } = environment(env)
	if (root) {
		delete root.dataset.desk
		delete root.dataset.deskContrast
		if (desk) {
			root.dataset.desk = desk.look
			if (desk.contrast)
				root.dataset.deskContrast = ''
		}
	}
	applyThemePreference(readThemePreference(storage), env)
}

/** Collapse a preference to what goes on the attribute: only 'light' | 'dark'. */
export function resolveTheme(preference, matchMedia) {
	if (preference === 'light' || preference === 'dark') {
		return preference
	}

	try {
		return matchMedia && matchMedia(DARK_QUERY).matches ? 'dark' : 'light'
	} catch {
		return 'light'
	}
}

// ponytail: one module-level subscription; the app has one document.
let unsubscribe = null

/**
 * Stamp data-theme on the root, paint the theme-color meta to match, and follow
 * the OS only while the preference is 'system'. Under a look of Desktop mode the theme
 * is the look's own, whatever the preference. Re-applying replaces the
 * previous subscription. Never throws.
 */
export function applyThemePreference(preference, env) {
	const { matchMedia, root, meta } = environment(env)
	const stamp = () => {
		const desk = DESKS[root?.dataset.desk]
		let theme = resolveTheme(preference, matchMedia)
		let colour = THEME_COLOR[theme]
		if (desk) {
			// high contrast is on dark panels in every look
			;[theme, colour] = 'deskContrast' in root.dataset ? ['dark', '#0e141d'] : desk
		}
		if (root) {
			root.dataset.theme = theme
		}
		if (meta) {
			meta.content = colour
		}
	}

	stamp()

	if (unsubscribe) {
		unsubscribe()
		unsubscribe = null
	}

	if (preference !== 'system') {
		return
	}

	try {
		const query = matchMedia && matchMedia(DARK_QUERY)
		if (!query || typeof query.addEventListener !== 'function') {
			return
		}
		query.addEventListener('change', stamp)
		unsubscribe = () => query.removeEventListener('change', stamp)
	} catch {
		// No usable matchMedia: the value stamped above stands for this page load.
	}
}

/** Persist the preference (best effort) and apply it. Unknown values become 'system'. */
export function setThemePreference(preference, env) {
	const value = THEMES.includes(preference) ? preference : 'system'
	const { storage } = environment(env)

	try {
		if (storage) {
			storage.setItem(THEME_KEY, value)
		}
	} catch {
		// Blocked storage: the choice still applies for this page load.
	}

	applyThemePreference(value, env)
}

/**
 * Dress the whole interface in a look of Desktop mode, or undress it (null): kept
 * for the next load, and followed by the pages open in frames and other tabs
 * (followDesk). Never throws.
 */
export function setDesk(look, contrast = false, env) {
	const { storage } = environment(env)

	try {
		if (look) {
			storage?.setItem(DESK_KEY, contrast ? `${look}+contrast` : look)
		} else {
			storage?.removeItem(DESK_KEY)
		}
	} catch {
		// Blocked storage: the look still applies for this page load.
	}

	wear(look ? { look, contrast } : null, env)
}

/**
 * Follow a change of look made in another document of this browser: the desktop, for the pages in its frames.
 * @param {() => boolean} [onHome] whether this document shows the home page: that one is a desktop, which says
 *   its look itself, or another dashboard, which wears none
 */
export function followDesk(onHome = () => false) {
	window.addEventListener('storage', (event) => {
		// null: the whole storage was cleared
		if ((event.key === DESK_KEY || event.key === null) && !onHome()) {
			wear(readDesk())
		}
	})
}
