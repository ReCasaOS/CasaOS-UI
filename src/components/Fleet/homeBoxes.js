// The home page's sections of a master: one per other box of its fleet, with the apps and the virtual machines the
// box lists and where each one opens. Pure functions of what the boxes answered (fleetLoader's `ask`): nothing here
// does I/O, and nothing a box sends is trusted to be a string.
import { isHiddenApp } from '@/components/Apps/dashboardHidden'
import { hostForUrl } from '@/mixins/app/hostForUrl'
import { webScheme } from '@/mixins/app/webScheme'
import { containerRows, vmRows } from './fleetData'

const text = v => (typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '')

// the address as a URL, or null when it is not one the browser may open
function webUrl(address) {
	try {
		const url = new URL(address)
		return ['http:', 'https:'].includes(url.protocol) ? url : null
	} catch {
		return null
	}
}

// Where an app of a box answers, as the box's own dashboard opens it: the host is the app's own or else the box's.
// '' when the app names no web interface, or the box has no address.
export function appAddress(boxUrl, item) {
	const [own, port, index] = [text(item?.hostname), text(item?.port), text(item?.index)]
	const host = own || webUrl(boxUrl)?.hostname
	if (!host || !(own || port || index)) {
		return ''
	}
	const path = index && !/^[/?#]/.test(index) ? `/${index}` : index
	return webUrl(`${webScheme(item.scheme)}://${hostForUrl(host)}${port ? `:${port}` : ''}${path}`)?.href ?? ''
}

// The virtual machine on the box's own dashboard (VmTab reads ?vm=).
export function vmAddress(boxUrl, id) {
	const url = webUrl(boxUrl)
	return url ? `${url.origin}${url.pathname.replace(/\/+$/, '')}/#/vms?vm=${encodeURIComponent(id)}` : ''
}

const byTitle = (a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base', numeric: true })

// The apps then the machines of one box, each by title. An app the box's owner left out of its dashboard is left out
// here too, and the containers outside an app follow the setting this home has for its own (`others`).
function tilesOf(box, answers, others) {
	const items = (answers.grid.ok && Array.isArray(answers.grid.data) ? answers.grid.data : [])
		.filter(item => text(item?.name) && !isHiddenApp(item) && (others || !['v1app', 'container'].includes(item.app_type)))
	const apps = containerRows(box, items).map((row, i) => ({
		key: `app/${row.id}`,
		kind: 'app',
		title: row.title || row.id,
		state: row.status,
		icon: text(items[i].icon),
		// a stopped app has nothing to open
		url: row.status === 'running' ? appAddress(box.url, items[i]) : '',
	}))
	const machines = (answers.vms.ok ? vmRows(box, answers.vms.data) : []).filter(row => text(row.id)).map(row => ({
		key: `vm/${row.id}`,
		kind: 'vm',
		title: row.title,
		state: row.state,
		icon: '',
		url: vmAddress(box.url, row.id),
	}))
	return [...apps.sort(byTitle), ...machines.sort(byTitle)]
}

// The other boxes of the fleet, by name: this box's own apps are already on its home.
export function otherBoxes(fleet) {
	const boxes = fleet?.role === 'master' && Array.isArray(fleet.master?.boxes) ? fleet.master.boxes : []
	return boxes.filter(box => box?.self !== true).sort((a, b) => text(a.name).localeCompare(text(b.name), undefined, { sensitivity: 'base', numeric: true }))
}

// One box's section. `answers` is null while the box is asked: its section keeps the tiles of `before`, if any.
// state: 'offline', 'loading', 'online', or 'failed' when a list could not be read (what could be is shown).
export function boxSection(box, answers, before, others = true) {
	const base = { id: box.id, name: text(box.name), address: webUrl(box.url) ? box.url : '' }
	if (box.online !== true) {
		return { ...base, state: 'offline', tiles: [] }
	}
	if (!answers) {
		const known = before && before.state !== 'offline'
		return { ...base, state: known ? before.state : 'loading', tiles: known ? before.tiles : [] }
	}
	// the box left between the list of boxes and its answers; one 503 alone is a service of the box that is down
	if ([answers.grid, answers.vms].every(answer => !answer.ok && answer.status === 503)) {
		return { ...base, state: 'offline', tiles: [] }
	}
	// 404: a box without the virtual machine module
	const failed = !answers.grid.ok || (!answers.vms.ok && answers.vms.status !== 404)
	return { ...base, state: failed ? 'failed' : 'online', tiles: tilesOf(box, answers, others) }
}
