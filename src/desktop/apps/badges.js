// The marks on an app's icon: its state (busy, restarting or updating; stopped; or an update
// ready, owners only, as the Classic dashboard's cards), and beside it the state of its scheduled
// backups, as the card's own badge says it. Words come with them, for the title and for people who
// cannot see the marks.
import { badgeOfApp } from '@/components/backup/backupStatus'

function stateOf(app, { canWrite, updating, restarting }) {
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

/**
 * @param {object} app a DesktopApp
 * @param {{ canWrite: boolean, updating: Set<string>, restarting: Set<string>, backups?: object[], t?: Function }} context
 *   the account, what the box is doing now (app names), and what it says of its backups
 *   (backupStatus.states, only where the account may read them)
 * @returns {{ kind?: 'busy'|'stopped'|'update', words?: string, backup?: { kind: string, title: string } }|null}
 */
export function badgeFor(app, context) {
	if (app.kind !== 'app')
		return null
	const state = stateOf(app, context)
	const backup = context.backups ? badgeOfApp(context.backups, app.ref, context.t) : null
	return backup ? { ...state, backup } : state
}
