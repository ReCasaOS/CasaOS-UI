// Which dashboard an account sees: the new dashboard (the default), Classic (a way back) or
// Desktop mode (src/desktop). dashboard_style is the account's own choice, written by the
// Dashboard row of the settings. Before it existed, every account was saved with
// dashboard_beta: false from its first sign-in: that was no choice, so an account without
// dashboard_style gets the build's default (VUE_APP_DEFAULT_DASHBOARD), else the new dashboard.
// dashboard_beta is still written beside it, for what reads it (the compact tiles row, older builds).
export const DASHBOARD_STYLES = ['beta', 'classic', 'desktop']

/**
 * @param {{ dashboard_style?: string } | undefined} config the account's system settings
 * @param {Record<string, string>} [env] the build's variables
 * @returns {'beta'|'classic'|'desktop'} the dashboard the account sees
 */
export function dashboardStyle(config, env = import.meta.env) {
	if (DASHBOARD_STYLES.includes(config?.dashboard_style))
		return config.dashboard_style
	if (DASHBOARD_STYLES.includes(env?.VUE_APP_DEFAULT_DASHBOARD))
		return env.VUE_APP_DEFAULT_DASHBOARD
	return 'beta'
}

/**
 * @param {{ dashboard_style?: string } | undefined} config the account's system settings
 * @param {Record<string, string>} [env] the build's variables
 * @returns {boolean} whether the account sees the new dashboard (when it reads a module)
 */
export function showsNewDashboard(config, env = import.meta.env) {
	return dashboardStyle(config, env) === 'beta'
}

/**
 * @param {object} config the account's system settings, changed in place
 * @param {'beta'|'classic'|'desktop'} style the account's choice
 * @returns {object} the same settings
 */
export function chooseDashboardStyle(config, style) {
	config.dashboard_style = style
	config.dashboard_beta = style === 'beta'
	return config
}

/**
 * @param {object} config the account's system settings, changed in place
 * @param {boolean} value the new dashboard (true) or Classic
 * @returns {object} the same settings
 */
export function chooseNewDashboard(config, value) {
	return chooseDashboardStyle(config, value ? 'beta' : 'classic')
}
