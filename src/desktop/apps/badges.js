// The marks on an app's icon: its state (busy, restarting or updating; stopped; or an update
// ready, owners only, as the Classic dashboard's cards), and beside it the state of its scheduled
// backups, as the card's own badge says it. A link the box watches (CasaOS#320) says whether its
// address answers. Words come with them, for the title and for people who
// cannot see the marks.
import { badgeOfApp, stoppedWords } from '@/components/backup/backupStatus'
import { linkReading } from '@/components/dashboard/healthTiles'
import { monitorFor, normalizeLinkAddress } from '@/mixins/app/linkAddress'
import { ownMonitor } from '@/service/linkMonitors'

function stateOf(app, { canWrite, updating, restarting, recreating = new Set() }) {
	if (recreating.has(app.ref))
		return { kind: 'busy', words: '{app} is being recreated' }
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
 * The monitor watching a link's address, its own first, else one of the Settings window; null when none does.
 * @param {object} app a DesktopApp of kind 'link'
 * @param {object[]} monitors the addresses the box watches (service/monitorsStatus)
 * @returns {object|null} the monitor
 */
export function monitorOfLink(app, monitors) {
	return ownMonitor(monitors, app.raw) || monitorFor(monitors, normalizeLinkAddress(app.raw?.hostname ?? app.raw?.host, window.location))
}

/**
 * @param {object} app a DesktopApp
 * @param {{ canWrite: boolean, updating: Set<string>, restarting: Set<string>, recreating?: Set<string>, backups?: object[], stoppedFor?: object, monitors?: object[], t?: Function }} context
 *   the account, what the box is doing now (app names), and what it says of its backups
 *   (backupStatus.states and .stoppedFor, only where the account may read them),
 *   and the addresses it watches (an owner only)
 * @returns {{ kind?: 'busy'|'stopped'|'update'|'link-ok'|'link-warning'|'link-danger'|'link-none', words?: string, said?: string, backup?: { kind: string, title: string } }|null}
 */
export function badgeFor(app, context) {
	if (app.kind === 'link') {
		const monitor = context.monitors ? monitorOfLink(app, context.monitors) : null
		const reading = monitor && linkReading(monitor, context.t)
		return reading ? { kind: `link-${reading.level}`, said: reading.text } : null
	}
	if (app.kind !== 'app')
		return null
	const state = stateOf(app, context)
	if (state?.kind === 'stopped' && context.stoppedFor) {
		const said = stoppedWords(context.stoppedFor, app.ref, context.t)
		if (said)
			state.said = said
	}
	const backup = context.backups ? badgeOfApp(context.backups, app.ref, context.t) : null
	return backup ? { ...state, backup } : state
}
