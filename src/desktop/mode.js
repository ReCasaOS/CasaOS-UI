// Classic (upstream's dashboard) or Desktop, per account: the account's choice, else the
// build's default (VUE_APP_DEFAULT_DASHBOARD), else Classic.
export const DASHBOARD_STYLES = ['classic', 'desktop']

/**
 * @param {{ dashboard_style?: string } | undefined} barData the account's dashboard settings
 * @param {Record<string, string>} [env] the build's variables
 * @returns {'classic'|'desktop'} the dashboard the account sees
 */
export function dashboardStyle(barData, env = import.meta.env) {
	if (DASHBOARD_STYLES.includes(barData?.dashboard_style))
		return barData.dashboard_style
	if (DASHBOARD_STYLES.includes(env?.VUE_APP_DEFAULT_DASHBOARD))
		return env.VUE_APP_DEFAULT_DASHBOARD
	return 'classic'
}
