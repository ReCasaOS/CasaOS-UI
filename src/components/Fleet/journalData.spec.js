import { describe, expect, it } from 'vitest'
import { journalPage } from '../../../mock/stats-stub/journal.js'
import { ACTION_WORDS } from './fleetWords'
import { byDay, dayKey, dayLabel, durationText, lineOf, merge, resultOf } from './journalData'

// the key with its parameters filled in, as vue-i18n would in English
const t = (key, params = {}) => key.replace(/\{(\w+)\}/g, (_, name) => params[name])

describe('a journal line', () => {
	it('says a box back with how long it was away, or without when nobody saw it leave', () => {
		expect(lineOf({ kind: 'box_online', since: '2026-12-13T10:00:00Z', at: '2026-12-13T12:05:00Z' }, t)).toMatchObject({ icon: 'lan-connect', tone: 'success', text: 'Back online after 2 h 05 min' })
		expect(lineOf({ kind: 'box_online', at: '2026-12-13T12:05:00Z' }, t).text).toBe('Back online')
		expect(lineOf({ kind: 'box_offline', at: '2026-12-13T12:05:00Z' }, t)).toMatchObject({ text: 'Went offline', tone: 'danger' })
	})

	it('words the box events with their names', () => {
		expect(lineOf({ kind: 'box_renamed', old: 'Office' }, t).text).toBe('Renamed from Office')
		expect(lineOf({ kind: 'master_on', relay: 'https://r' }, t).text).toBe('Master role turned on over https://r')
		expect(lineOf({ kind: 'master_on' }, t).text).toBe('Master role turned on')
		expect(lineOf({ kind: 'relay_changed', relay: 'https://r' }, t).text).toBe('Relay changed to https://r')
	})

	it('words an action by its route, with its target and the box answer', () => {
		const line = lineOf({ kind: 'action', route: 'POST /v2/virt_management/vms/{id}/reboot', target: 'win11', status: 200 }, t)
		expect(line).toMatchObject({ text: 'Virtual machine win11 restarted', result: 'Succeeded', tone: 'success' })
		expect(lineOf({ kind: 'action', route: 'POST /v1/sys/update', result: 'offline' }, t)).toMatchObject({ text: 'ReCasaOS update started', result: 'Box offline', tone: 'danger' })
		expect(lineOf({ kind: 'action', route: 'POST /v1/sys/update', status: 409 }, t).result).toBe('Refused (409)')
		expect(lineOf({ kind: 'action', route: 'POST /v1/sys/update', result: 'cancelled' }, t)).toMatchObject({ result: 'Sent, answer not seen', tone: '' })
		expect(lineOf({ kind: 'action', route: 'PUT /v1/sys/state/restart', result: 'sent' }, t)).toMatchObject({ text: 'Restart asked', result: 'Sent', tone: '' })
	})

	it('has a sentence for a route, a result or a kind of a newer core', () => {
		expect(lineOf({ kind: 'action', route: 'POST /v1/sys/power/off', result: 'lost' }, t)).toMatchObject({ text: 'An action was sent to the box', result: 'Failed' })
		expect(lineOf({ kind: 'action_queued' }, t)).toMatchObject({ text: 'Something happened', icon: 'information-outline' })
	})

	it('keeps the alert sentence of a backup line', () => {
		expect(lineOf({ kind: 'backup_problem', text: 'Backup of jarvis on Maison to GDrive failed.' }, t)).toMatchObject({ text: 'Backup of jarvis on Maison to GDrive failed.', tone: 'danger' })
		expect(lineOf({ kind: 'backup_resolved' }, t).text).toBe('A backup problem is resolved')
		expect(lineOf({ kind: 'backup_more', count: 180 }, t).text).toBe('180 more backup changes')
	})

	it('words an update that waited for its box, to its end', () => {
		expect(lineOf({ kind: 'queue_added', route: 'POST /v1/sys/update' }, t)).toMatchObject({ text: 'ReCasaOS update asked, it waits for the box', tone: '' })
		expect(lineOf({ kind: 'queue_sent' }, t).text).toBe('Waiting ReCasaOS update sent')
		expect(lineOf({ kind: 'queue_cancelled' }, t).text).toBe('Waiting ReCasaOS update cancelled')
		expect(lineOf({ kind: 'queue_expired' }, t)).toMatchObject({ text: 'Waiting ReCasaOS update dropped, the box stayed away too long', tone: 'danger' })
		expect(lineOf({ kind: 'queue_failed' }, t)).toMatchObject({ text: 'Waiting ReCasaOS update given up, the box came back but did not take it', tone: 'danger' })
	})

	it('says an installation was asked, never that it started: the result beside it says what the box answered', () => {
		const refused = lineOf({ kind: 'action', route: 'POST /v2/app_management/apps/{id}/install', target: 'plex', status: 409 }, t)
		expect(refused).toMatchObject({ text: 'Installation of plex', result: 'Refused (409)', tone: 'danger' })
		expect(refused.text).not.toContain('started')
		expect(lineOf({ kind: 'action', route: 'POST /v2/app_management/apps/{id}/install', target: 'plex', status: 200 }, t)).toMatchObject({ text: 'Installation of plex', result: 'Succeeded' })
	})

	it('words every row of the relay table that writes', () => {
		// the table of pkg/fleet/allow.go, its writes; a new row falls back to the generic sentence
		expect(Object.keys(ACTION_WORDS)).toHaveLength(18)
		expect(Object.values(ACTION_WORDS).filter(w => w.includes('{target}'))).toHaveLength(8)
	})
})

describe('the journal helpers', () => {
	it('says durations', () => {
		expect(durationText('2026-12-13T12:00:00Z', '2026-12-13T12:00:30Z', t)).toBe('less than a minute')
		expect(durationText('2026-12-13T12:00:00Z', '2026-12-13T12:40:00Z', t)).toBe('40 min')
		expect(durationText('2026-12-10T12:00:00Z', '2026-12-13T15:00:00Z', t)).toBe('3 d 3 h')
		expect(durationText('', '2026-12-13T15:00:00Z', t)).toBe('')
	})

	it('says no result for an action with neither', () => {
		expect(resultOf({}, t)).toEqual({ text: '', tone: '' })
	})

	it('groups by local day, newest first, and names today and yesterday', () => {
		const now = new Date(2026, 11, 13, 15, 0)
		const at = (d, h) => new Date(2026, 11, d, h).toISOString()
		const days = byDay([{ id: 3, at: at(13, 9) }, { id: 2, at: at(12, 23) }, { id: 1, at: at(10, 1) }])
		expect(days.map(d => [d.key, d.entries.length])).toEqual([['2026-12-13', 1], ['2026-12-12', 1], ['2026-12-10', 1]])
		expect(days.map(d => dayLabel(d.key, now, t, 'en-US'))).toEqual(['Today', 'Yesterday', 'Thursday, December 10'])
		expect(dayLabel(dayKey(new Date(2025, 0, 2).toISOString()), now, t, 'en-US')).toBe('Thursday, January 2, 2025')
	})

	it('merges pages by id, newest first', () => {
		expect(merge([{ id: 5 }, { id: 4 }], [{ id: 6 }, { id: 4 }, { id: 3 }]).map(e => e.id)).toEqual([6, 5, 4, 3])
	})
})

describe('the stub journal', () => {
	it('pages like the core: before, limit, box', () => {
		const now = new Date('2026-12-13T12:00:00Z')
		const first = journalPage({}, now)
		expect(first.entries).toHaveLength(50)
		expect(first.more).toBe(true)
		expect(first.entries[0].id).toBeGreaterThan(first.entries[1].id)
		const next = journalPage({ before: first.entries.at(-1).id }, now)
		expect(next.more).toBe(false)
		expect(next.entries.at(-1).kind).toBe('master_on')
		expect(journalPage({ box: 'b2', limit: 200 }, now).entries.every(e => e.box === 'b2')).toBe(true)
	})
})

describe('the cluster lines', () => {
	const at = '2026-12-24T10:00:00Z'

	it('says where the cluster was turned on, or only that it was', () => {
		expect(lineOf({ kind: 'swarm_on', text: 'fleet 100.64.0.1', at }, t).text).toBe('Cluster turned on at 100.64.0.1')
		expect(lineOf({ kind: 'swarm_on', text: 'local 192.168.1.10', at }, t).text).toBe('Cluster turned on at 192.168.1.10')
		expect(lineOf({ kind: 'swarm_on', at }, t).text).toBe('Cluster turned on')
		expect(lineOf({ kind: 'swarm_off', at }, t).text).toBe('Cluster turned off')
		expect(lineOf({ kind: 'swarm_off', text: 'forgotten: Docker could not be reached', at }, t)).toMatchObject({ tone: 'danger', text: 'Cluster forgotten: Docker could not be reached' })
	})

	it('says a join, and why a failed one failed', () => {
		expect(lineOf({ kind: 'swarm_join', status: 200, at }, t)).toMatchObject({ tone: 'success', text: 'Joined the cluster', result: '' })
		expect(lineOf({ kind: 'swarm_join', result: 'podman', at }, t)).toMatchObject({ tone: 'danger', text: 'Could not join the cluster', result: 'This box runs Podman, which cannot join a Docker cluster' })
		expect(lineOf({ kind: 'swarm_join', result: 'timeout', at }, t).result).toBe('No answer in time')
		expect(lineOf({ kind: 'swarm_join', result: 'rotation_failed', at }, t)).toMatchObject({ tone: 'danger', text: 'The cluster key could not be renewed after a join', result: '' })
		expect(lineOf({ kind: 'swarm_join', result: 'failed', text: 'x', at }, t).tone).toBe('danger')
	})

	it('says a role, and the plain ones', () => {
		expect(lineOf({ kind: 'swarm_role', text: 'manager', at }, t).text).toBe('Role in the cluster: Manager')
		expect(lineOf({ kind: 'swarm_role', text: 'worker', at }, t).text).toBe('Role in the cluster: Worker')
		expect(lineOf({ kind: 'swarm_removed', at }, t).text).toBe('Removed from the cluster')
		expect(lineOf({ kind: 'swarm_left', at }, t).text).toBe('Left the cluster')
		expect(lineOf({ kind: 'swarm_told_leave', at }, t).text).toBe('Told to leave the cluster')
		expect(lineOf({ kind: 'swarm_labels', at }, t).text).toBe('Cluster labels changed')
		expect(lineOf({ kind: 'swarm_leave_failed', at }, t)).toMatchObject({ tone: 'danger', text: 'Could not leave the cluster when it was turned off' })
	})
})
