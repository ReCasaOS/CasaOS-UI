// The new dashboard is every account's default; Classic stays a way back.
// dashboard_style is the account's own choice, written by the switch. Before it existed, every
// account was saved with dashboard_beta: false from its first sign-in: that was no choice, so
// an account without dashboard_style gets the new dashboard.

/**
 * @param {{ dashboard_style?: string } | undefined} config the account's system settings
 * @returns {boolean} whether the account sees the new dashboard (when it reads a module)
 */
export function showsNewDashboard(config) {
	return config?.dashboard_style !== 'classic'
}

/**
 * The account's choice, written beside the switch's dashboard_beta (kept for older builds).
 * @param {object} config the account's system settings, changed in place
 * @param {boolean} value the new dashboard (true) or Classic
 * @returns {object} the same settings
 */
export function chooseNewDashboard(config, value) {
	config.dashboard_beta = Boolean(value)
	config.dashboard_style = value ? 'beta' : 'classic'
	return config
}
