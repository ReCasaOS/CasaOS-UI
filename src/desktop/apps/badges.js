// The small mark on an app's icon: busy (restarting or updating), stopped, or an update ready
// (owners only, as the Classic dashboard's cards). Words come with it, for its title and for
// people who cannot see the mark.

/**
 * @param {object} app a DesktopApp
 * @param {{ canWrite: boolean, updating: Set<string>, restarting: Set<string> }} context the account
 *   and what the box is doing now (app names)
 * @returns {{ kind: 'busy'|'stopped'|'update', words: string }|null} the badge, or none
 */
export function badgeFor(app, { canWrite, updating, restarting }) {
	if (app.kind !== 'app')
		return null
	if (restarting.has(app.ref))
		return { kind: 'busy', words: '{app} is restarting' }
	if (updating.has(app.ref))
		return { kind: 'busy', words: '{app} is updating' }
	if (app.status === 'stopped')
		return { kind: 'stopped', words: '{app} is stopped' }
	if (canWrite && app.raw?.update_available && !app.raw?.update_checks_off)
		return { kind: 'update', words: 'An update is ready for {app}' }
	return null
}
