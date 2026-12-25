// The Journal tab's words: a line of GET /v1/fleet/journal said as a sentence, an icon and a tone, from its kind
// and, for an action, the row of the master's relay table it went through. A kind or a route this dashboard does
// not know (a newer core) still gets a sentence. Only the backup lines keep the core's own (English) sentence: it
// is the alert's.
import { ACTION_WORDS, JOURNAL_RESULT_WORDS, JOURNAL_WORDS } from './fleetWords'
import { reasonText, SWARM_ROLE_WORDS } from './swarmData'

const ICONS = {
	box_offline: ['lan-disconnect', 'danger'],
	box_online: ['lan-connect', 'success'],
	box_added: ['server-plus', ''],
	box_renamed: ['pencil-outline', ''],
	box_removed: ['server-remove', ''],
	box_code: ['key-variant', ''],
	master_on: ['crown-outline', ''],
	master_off: ['crown-outline', ''],
	relay_changed: ['swap-horizontal', ''],
	backup_problem: ['backup-restore', 'danger'],
	backup_resolved: ['backup-restore', 'success'],
	backup_more: ['backup-restore', ''],
	queue_added: ['timer-sand', ''],
	queue_sent: ['timer-sand', ''],
	queue_cancelled: ['timer-sand', ''],
	queue_expired: ['timer-sand', 'danger'],
	queue_failed: ['timer-sand', 'danger'],
	swarm_on: ['server-network', ''],
	swarm_off: ['server-network-off', ''],
	swarm_join: ['lan-connect', 'success'],
	swarm_removed: ['lan-disconnect', ''],
	swarm_left: ['lan-disconnect', ''],
	swarm_told_leave: ['lan-disconnect', ''],
	swarm_role: ['crown-outline', ''],
	swarm_labels: ['tag-outline', ''],
	swarm_leave_failed: ['lan-disconnect', 'danger'],
}

// "2 h 05 min", "3 d 4 h", "12 min", "less than a minute"; '' when either date is missing
export function durationText(fromIso, toIso, t) {
	const ms = new Date(toIso).getTime() - new Date(fromIso).getTime()
	if (!fromIso || !toIso || Number.isNaN(ms) || ms < 0) {
		return ''
	}
	const min = Math.floor(ms / 60000)
	if (min < 1) {
		return t('less than a minute')
	}
	if (min < 60) {
		return t('{n} min', { n: min })
	}
	if (min < 48 * 60) {
		return t('{h} h {m} min', { h: Math.floor(min / 60), m: String(min % 60).padStart(2, '0') })
	}
	return t('{d} d {h} h', { d: Math.floor(min / 1440), h: Math.floor((min % 1440) / 60) })
}

// An action's result: what the box answered, or why it did not. tone: success, danger or ''.
export function resultOf(e, t) {
	if (e.result) {
		return { text: t(JOURNAL_RESULT_WORDS[e.result] ?? JOURNAL_RESULT_WORDS.failed), tone: e.result === 'cancelled' || e.result === 'sent' ? '' : 'danger' }
	}
	if (e.status >= 200 && e.status < 300) {
		return { text: t('Succeeded'), tone: 'success' }
	}
	return e.status ? { text: t('Refused ({status})', { status: e.status }), tone: 'danger' } : { text: '', tone: '' }
}

// { icon, tone, text, result } for one line
export function lineOf(e, t) {
	if (e.kind === 'action') {
		const words = ACTION_WORDS[e.route]
		const result = resultOf(e, t)
		return { icon: 'play-circle-outline', tone: result.tone, text: words ? t(words, { target: e.target ?? '' }) : t(JOURNAL_WORDS.action), result: result.text }
	}
	const [icon, tone] = ICONS[e.kind] ?? ['information-outline', '']
	if (e.kind === 'backup_problem' || e.kind === 'backup_resolved') {
		return { icon, tone, text: e.text || t(JOURNAL_WORDS[e.kind]), result: '' }
	}
	if (['swarm_join', 'swarm_role', 'swarm_on', 'swarm_off'].includes(e.kind)) {
		return swarmLine(e, icon, tone, t)
	}
	let key = JOURNAL_WORDS[e.kind] ?? JOURNAL_WORDS.unknown
	const params = { old: e.old ?? '', relay: e.relay ?? '', count: e.count ?? 0, duration: durationText(e.since, e.at, t) }
	if (e.kind === 'box_online' && params.duration) {
		key = 'Back online after {duration}'
	}
	if ((e.kind === 'master_on' || e.kind === 'relay_changed') && !e.relay) {
		key = e.kind === 'master_on' ? 'Master role turned on' : JOURNAL_WORDS.unknown
	}
	return { icon, tone, text: t(key, params), result: '' }
}

// the cluster lines that carry a figure: where it was turned on, a join that failed and why, a role
export function swarmLine(e, icon, tone, t) {
	if (e.kind === 'swarm_on') {
		// Text is "fleet 100.64.0.1" or "local 192.168.1.10"
		const addr = String(e.text ?? '').split(' ')[1]
		return { icon, tone, text: addr ? t('Cluster turned on at {addr}', { addr }) : t(JOURNAL_WORDS.swarm_on), result: '' }
	}
	if (e.kind === 'swarm_off') {
		// "forgotten: Docker could not be reached": the record was dropped, nobody was told to leave
		return e.text?.startsWith('forgotten') ? { icon, tone: 'danger', text: t('Cluster forgotten: Docker could not be reached'), result: '' } : { icon, tone, text: t(JOURNAL_WORDS.swarm_off), result: '' }
	}
	if (e.kind === 'swarm_role') {
		const role = SWARM_ROLE_WORDS[e.text]
		return { icon, tone, text: role ? t(JOURNAL_WORDS.swarm_role, { role: t(role) }) : t(JOURNAL_WORDS.unknown), result: '' }
	}
	// a join: status 200, or a result (a reason of the box, or offline, timeout, failed, rotation_failed) and the core's words
	if (!e.result && (e.status === undefined || (e.status >= 200 && e.status < 300))) {
		return { icon, tone, text: t(JOURNAL_WORDS.swarm_join), result: '' }
	}
	// the entry does not say whether the box is in: this is true either way
	if (e.result === 'rotation_failed') {
		return { icon: 'key-variant', tone: 'danger', text: t('The cluster key could not be renewed after a join'), result: '' }
	}
	const why = (JOURNAL_RESULT_WORDS[e.result] ? t(JOURNAL_RESULT_WORDS[e.result]) : reasonText(e.result, t))
	return { icon: 'lan-disconnect', tone: 'danger', text: t('Could not join the cluster'), result: why || e.text || '' }
}

// the local day of a date, as a key: "2026-12-13"
export function dayKey(iso) {
	const d = new Date(iso)
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// "Today", "Yesterday", or the date in the dashboard's language
export function dayLabel(key, now, t, locale) {
	const today = dayKey(now)
	const yesterday = dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))
	if (key === today) {
		return t('Today')
	}
	if (key === yesterday) {
		return t('Yesterday')
	}
	const [y, m, d] = key.split('-').map(Number)
	return new Date(y, m - 1, d).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long', year: y === now.getFullYear() ? undefined : 'numeric' })
}

// the lines (newest first) in days, newest day first: [{ key, entries }]
export function byDay(entries) {
	const days = []
	for (const e of entries) {
		const key = dayKey(e.at)
		if (days.at(-1)?.key !== key) {
			days.push({ key, entries: [] })
		}
		days.at(-1).entries.push(e)
	}
	return days
}

// two pages of lines as one, each id once, newest first
export function merge(a, b) {
	const seen = new Map([...a, ...b].map(e => [e.id, e]))
	return [...seen.values()].sort((x, y) => y.id - x.id)
}
