// GET /v1/fleet/journal as a master answers it (CasaOS pkg/fleet/journal.go): newest first, `before` an id,
// `limit` 50 by default, `box` a box id. Three boxes and twelve days of lines, dated from `now`, so that the
// Journal tab shows Today, Yesterday, older days and "Load more".
const MIN = 60000
const BOXES = { m1: 'Maison', b2: 'Bureau', c3: 'Chalet' }

// [minutes ago, line]: the story of the last two days
const STORY = [
	[5, { kind: 'action', box: 'm1', route: 'PATCH /v2/app_management/compose/{id}', target: 'jellyfin', status: 200 }],
	[12, { kind: 'box_online', box: 'c3', since: 175 }],
	[42, { kind: 'action', box: 'b2', route: 'POST /v2/virt_management/vms/{id}/reboot', target: 'win11', status: 200 }],
	[95, { kind: 'backup_resolved', box: 'm1', text: 'Resolved: the backup of nextcloud on Maison to GDrive no longer fails.' }],
	[175, { kind: 'box_offline', box: 'c3', since: 175 }],
	[300, { kind: 'action', box: 'c3', route: 'POST /v1/sys/update', result: 'offline' }],
	[1500, { kind: 'backup_problem', box: 'm1', text: 'Backup of nextcloud on Maison to GDrive failed. See the Fleet page.' }],
	[1560, { kind: 'action', box: 'b2', route: 'POST /v2/app_management/compose/updates', status: 500 }],
	[1620, { kind: 'box_renamed', box: 'b2', old: 'Office' }],
	[1700, { kind: 'box_code', box: 'c3' }],
	[1800, { kind: 'action', box: 'm1', route: 'POST /v1/sys/power/reboot', status: 200 }],
	[1900, { kind: 'box_added', box: 'c3' }],
	[2000, { kind: 'relay_changed', box: '', relay: 'https://relay.recasaos.org' }],
]

export function journalLines(now = new Date()) {
	const lines = STORY.map(([ago, line]) => ({ ago, ...line }))
	// ten more days of routine: an app update a day on each box, and one box that drops at night
	for (let day = 3; day < 13; day++) {
		for (const box of Object.keys(BOXES)) {
			lines.push({ ago: day * 1440 + 60, kind: 'action', box, route: 'POST /v2/app_management/compose/updates', status: 200 })
		}
		lines.push({ ago: day * 1440 + 300, kind: 'box_online', box: 'c3', since: day * 1440 + 340 })
		lines.push({ ago: day * 1440 + 340, kind: 'box_offline', box: 'c3', since: day * 1440 + 340 })
	}
	lines.push({ ago: 13 * 1440, kind: 'master_on', box: '', relay: 'https://relay.recasaos.org' })
	return lines.sort((a, b) => b.ago - a.ago).map(({ ago, since, ...line }, i) => ({
		id: i + 1,
		at: new Date(now.getTime() - ago * MIN).toISOString(),
		...line,
		...(line.box ? { name: BOXES[line.box] } : {}),
		...(since ? { since: new Date(now.getTime() - since * MIN).toISOString() } : {}),
	})).reverse()
}

export function journalPage(query = {}, now = new Date()) {
	const before = Number(query.before) || Infinity
	const limit = Math.min(Number(query.limit) || 50, 200)
	const all = journalLines(now).filter(e => e.id < before && (!query.box || e.box === query.box))
	return { entries: all.slice(0, limit), more: all.length > limit }
}
