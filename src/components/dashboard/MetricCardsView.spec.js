import { mount } from '@vue/test-utils'
// @vitest-environment happy-dom
// MetricCards.vue's spec: MetricCards.spec.js would be metricCards.spec.js on a case-blind disk
import Buefy from 'buefy'
import { describe, expect, it, vi } from 'vitest'
import en from '@/assets/lang/en_US.json'
import fr from '@/assets/lang/fr_FR.json'
import pt from '@/assets/lang/pt_BR.json'
import MetricCards from './MetricCards.vue'

const GB = 1024 ** 3
const pts = vs => vs.map((v, i) => ({ t: 1000 + i * 5, v }))
const curves = {
	cpu: pts([10, 20, 30]),
	mem: pts([40, 45, 50]),
	rx: pts([100, 2000]),
	tx: pts([50, 60]),
	read: pts([0, 1024 * 1024]),
	write: pts([0, 2048]),
}
const days = [
	{ date: '2026-11-26', state: 'ok' },
	{ date: '2026-11-27', state: 'failed' },
	{ date: '2026-11-28', state: 'none' },
	{ date: '2026-11-29', state: 'unknown' },
	{ date: '2026-11-30', state: 'ok' },
	{ date: '2026-12-01', state: 'ok' },
	{ date: '2026-12-02', state: 'none' },
]
const drives = [
	{ key: 'sda', name: 'System drive', role: 'system', health: 'passed' },
	{ key: 'sdb', name: 'Data 1 (sdb)', role: 'data', health: 'passed' },
	{ key: 'sdc', name: 'Data 2 (sdc)', role: 'data', health: 'passed' },
]
// the strings as the English locale has them: a key missing from en_US shows as itself
function translate(key, params) {
	const text = en[key] ?? key
	return params ? text.replace(/\{(\w+)\}/g, (_, name) => params[name]) : text
}

function cards(props = {}, locale = 'en_us', t = translate, plugins = []) {
	return mount(MetricCards, {
		props: {
			cpu: { percent: 31.6, num: 4, per_core: [10, 20, 60, 36] },
			mem: { usedPercent: 49, used: 2 * GB, total: 4 * GB, available: 1.5 * GB },
			disk: { size: 100 * GB, used: 40 * GB, avail: 60 * GB },
			drives,
			speed: { down: 2048, up: 1024 },
			iface: 'eth0',
			backup: { status: 'ok', at: '2026-12-02T03:00:00Z' },
			backupChip: { level: 'ok', text: 'Succeeded' },
			days,
			nextBackup: 'tomorrow at 03:00',
			curves,
			historyAvailable: true,
			canWrite: true,
			...props,
		},
		global: { plugins, mocks: { $i18n: { locale }, $t: t } },
	})
}
const text = (wrapper, key) => wrapper.find(`[data-key="${key}"]`).text()

describe('metric cards', () => {
	it('renders the five cards from the props, each figure with its word', () => {
		const wrapper = cards()
		expect(wrapper.findAll('.metric-card').map(c => c.attributes('data-key'))).toEqual(['cpu', 'mem', 'storage', 'net', 'backup'])
		expect(text(wrapper, 'cpu')).toContain('4 cores')
		expect(wrapper.find('[data-key="cpu"] .card-value').text()).toMatch(/^32 %\s*load$/)
		expect(text(wrapper, 'mem')).toContain('4 GB')
		expect(wrapper.find('[data-key="mem"] .card-value').text()).toMatch(/^49 %\s*2 GB used$/)
		expect(text(wrapper, 'mem')).toContain('1.5 GB free')
		expect(text(wrapper, 'storage')).toContain('100 GB')
		expect(wrapper.find('[data-key="storage"] .card-value').text()).toMatch(/^40 %\s*40 GB used$/)
		expect(text(wrapper, 'storage')).toContain('60 GB free')
		expect(wrapper.find('[data-key="storage"] button.drives-toggle').text()).toBe('3 drives')
		expect(text(wrapper, 'storage')).toContain('Read 1 MB/s')
		expect(text(wrapper, 'storage')).toContain('Write 2 KB/s')
		expect(text(wrapper, 'net')).toContain('eth0')
		expect(wrapper.find('[data-key="net"] .card-value').text()).toMatch(/^↓ 2 KB\/s\s*↑ 1 KB\/s$/)
		expect(text(wrapper, 'backup')).toContain('Succeeded')
		expect(text(wrapper, 'backup')).toContain('the last one')
		expect(text(wrapper, 'backup')).toContain('Next: tomorrow at 03:00')
		// a sparkline on CPU, Memory and Network, two lines on the network one
		expect(wrapper.findAll('svg.sparkline')).toHaveLength(3)
		expect(wrapper.findAll('[data-key="net"] svg path.sparkline-line')).toHaveLength(2)
	})

	// CasaOS#291: a card that is a button holds no control, so the title of this one is the button
	it('offers the network cards on the Network card where there are two, and its title opens the page', async () => {
		const wrapper = cards({ interfaces: ['eth0', 'wlan0'] })
		const card = wrapper.find('[data-key="net"]')
		expect(card.attributes('role')).toBeUndefined()
		expect(card.attributes('tabindex')).toBeUndefined()
		expect(card.find('.iface-picker').exists()).toBe(true)
		await card.find('button.card-open').trigger('click')
		expect(wrapper.emitted('open')).toEqual([['net']])
		// a click in the menu is not a click on the card
		await card.find('.card-pick').trigger('click')
		expect(wrapper.emitted('open')).toHaveLength(1)
		await card.trigger('click')
		expect(wrapper.emitted('open')).toHaveLength(2)
		expect(wrapper.find('[data-key="cpu"]').attributes('role')).toBe('button')
	})

	it('takes a network card with Enter or Space, which do nothing on a Buefy menu item', async () => {
		const wrapper = cards({ interfaces: ['eth0', 'wlan0'], pick: '' }, 'en_us', translate, [Buefy])
		const items = wrapper.findAll('[data-key="net"] .iface-picker .dropdown-item')
		await items[2].trigger('keydown.enter')
		await items[1].trigger('keydown.space')
		expect(wrapper.emitted('pick')).toEqual([['wlan0'], ['eth0']])
		// nor does the choice open the card
		expect(wrapper.emitted('open')).toBeUndefined()
	})

	it('gives an account that opens no card the choice, and the title no button', () => {
		const wrapper = cards({ interfaces: ['eth0', 'wlan0'], canWrite: false })
		expect(wrapper.find('[data-key="net"] .iface-picker').exists()).toBe(true)
		expect(wrapper.find('[data-key="net"] button.card-open').exists()).toBe(false)
	})

	it('has no menu with one network card, which stays a button', () => {
		const wrapper = cards({ interfaces: ['eth0'] })
		expect(wrapper.find('.iface-picker').exists()).toBe(false)
		expect(wrapper.find('[data-key="net"]').attributes('role')).toBe('button')
		expect(text(wrapper, 'net')).toContain('eth0')
	})

	it('heads each card with an icon tile and its name in clear', () => {
		const wrapper = cards()
		expect(wrapper.findAll('.card-tile')).toHaveLength(5)
		expect(wrapper.findAll('.card-title').map(t => t.text())).toEqual(['CPU', 'Memory', 'Storage', 'Network', 'Backups'])
	})

	it('draws one bar per core, and none without per_core', () => {
		expect(cards().findAll('.core-bar')).toHaveLength(4)
		const old = cards({ cpu: { percent: 12, num: 8 } })
		expect(old.findAll('.core-bar')).toHaveLength(0)
		// the count falls back to the cores the box reports
		expect(text(old, 'cpu')).toContain('8 cores')
	})

	it('puts the bars beside the watts up to 12 cores, on a line of their own past that', () => {
		expect(cards().find('.cpu-foot').classes()).not.toContain('is-wide')
		const many = cards({ cpu: { percent: 20, num: 16, per_core: Array.from({ length: 16 }).fill(20) } })
		expect(many.find('.cpu-foot').classes()).toContain('is-wide')
	})

	it('has no sparkline, no note and no disk speed without the history', () => {
		const wrapper = cards({ historyAvailable: false })
		expect(wrapper.findAll('svg.sparkline')).toHaveLength(0)
		expect(wrapper.find('.spark-empty').exists()).toBe(false)
		expect(text(wrapper, 'storage')).not.toContain('Read ')
		// the instant figures stay
		expect(text(wrapper, 'cpu')).toContain('32 %')
	})

	it('writes 15 min in a corner of each curve, hidden from screen readers', () => {
		const notes = cards().findAll('.sparkline-note')
		expect(notes).toHaveLength(3)
		for (const note of notes) {
			expect(note.text()).toBe('15 min')
			expect(note.attributes('aria-hidden')).toBe('true')
		}
	})

	it('fills the area under the curves, but not under the sent one', () => {
		const wrapper = cards()
		expect(wrapper.findAll('[data-key="cpu"] path.sparkline-area')).toHaveLength(1)
		expect(wrapper.findAll('[data-key="net"] path.sparkline-area')).toHaveLength(1)
	})

	it('says the curves are coming while the history has no point yet', () => {
		const wrapper = cards({ speed: null, curves: { cpu: [], mem: [], rx: [], tx: [], read: [], write: [] } })
		expect(wrapper.findAll('svg.sparkline')).toHaveLength(0)
		expect(wrapper.findAll('.spark-empty')).toHaveLength(3)
		expect(text(wrapper, 'net')).toContain('The curves come with the first minute of history.')
		expect(wrapper.find('[data-key="net"] .card-value').text()).toMatch(/^—\s*no measure yet$/)
	})

	it('colours the network arrows as their curves, and has no legend', () => {
		const wrapper = cards()
		expect(wrapper.find('.card-legend').exists()).toBe(false)
		expect(wrapper.find('.swatch').exists()).toBe(false)
		expect(wrapper.find('[data-key="net"] .arrow.tone-primary').text()).toBe('↓')
		expect(wrapper.find('[data-key="net"] .arrow.tone-secondary').text()).toBe('↑')
	})

	it('says a high load or memory in a word, not by the colour alone', () => {
		const wrapper = cards({ cpu: { percent: 93, num: 2 }, mem: { usedPercent: 90, used: 9, total: 10 } })
		expect(wrapper.find('[data-key="cpu"]').classes()).toContain('is-alert')
		expect(wrapper.find('[data-key="cpu"] .card-chip.is-danger').text()).toBe('High')
		expect(wrapper.find('[data-key="cpu"] path.sparkline-line').classes()).toContain('tone-danger')
		// 90 is not above 90
		expect(wrapper.find('[data-key="mem"]').classes()).not.toContain('is-alert')
		expect(wrapper.find('[data-key="mem"] .card-chip').exists()).toBe(false)
		expect(cards({ mem: { usedPercent: 95, used: 9, total: 10 } }).find('[data-key="mem"] .card-chip').text()).toBe('High')
	})

	it('words the memory chip with a key of its own, the language gives it its gender', () => {
		const t = vi.fn(translate)
		cards({ mem: { usedPercent: 95, used: 9, total: 10 } }, 'en_us', t)
		expect(t).toHaveBeenCalledWith('High (memory)')
	})

	it('says a full drive other than the system disk: the chip, and its name on the foot line', () => {
		const full = cards({ drives: [{ ...drives[0], percent: 40 }, { ...drives[1], percent: 92 }, { ...drives[2], percent: 95 }] })
		const storage = full.find('[data-key="storage"]')
		expect(storage.find('.card-chip.is-danger').text()).toBe('Almost full')
		const line = storage.find('.card-reason')
		expect(line.text()).toBe('Data 2 (sdc) 95 % full')
		expect(line.attributes('title')).toBe('Data 2 (sdc) 95 % full')
		// 90 is not above 90
		const ninety = cards({ drives: [drives[0], { ...drives[1], percent: 90 }] })
		expect(ninety.find('[data-key="storage"] .card-chip').text()).toBe('Healthy')
		expect(ninety.find('.card-reason').exists()).toBe(false)
		// the system disk is the card's own figure: the chip, no line of its own
		const system = cards({ disk: { size: 100 * GB, used: 93 * GB, avail: 7 * GB }, drives: [{ ...drives[0], percent: 93 }, drives[1]] })
		expect(system.find('[data-key="storage"] .card-chip').text()).toBe('Almost full')
		expect(system.find('.card-reason').exists()).toBe(false)
		// a failed drive comes first
		const both = cards({ drives: [drives[0], { ...drives[1], health: 'failed' }, { ...drives[2], percent: 95 }] })
		expect(both.find('[data-key="storage"] .card-chip').text()).toBe('1 disk failed')
		expect(both.find('.card-reason').text()).toBe('Data 1 (sdb) Damaged')
	})

	it('says a disk almost full in a word', () => {
		const wrapper = cards({ disk: { size: 100 * GB, used: 93 * GB, avail: 7 * GB } })
		expect(wrapper.find('[data-key="storage"]').classes()).toContain('is-alert')
		expect(wrapper.find('[data-key="storage"] .card-chip.is-danger').text()).toBe('Almost full')
	})

	it('says Healthy when every drive with a SMART word passed, nothing when none has one', () => {
		expect(cards().find('[data-key="storage"] .card-chip.is-ok').text()).toBe('Healthy')
		const unknown = cards({ drives: [{ key: 'usb', name: 'USB', role: '', health: '' }] })
		expect(unknown.find('[data-key="storage"] .card-chip').exists()).toBe(false)
	})

	it('counts the failed drives of the box and names the first one', () => {
		const wrapper = cards({ drives: [drives[0], { ...drives[1], health: 'failed' }, drives[2]] })
		const storage = wrapper.find('[data-key="storage"]')
		expect(storage.classes()).toContain('is-alert')
		expect(storage.find('.card-chip.is-danger').text()).toBe('1 disk failed')
		const line = storage.find('.card-reason')
		expect(line.text()).toBe('Data 1 (sdb) Damaged')
		expect(line.attributes('title')).toBe('Data 1 (sdb) Damaged')
		// it takes the place of the free space
		expect(storage.text()).not.toContain('60 GB free')

		const two = cards({ drives: [drives[0], { ...drives[1], health: 'failed' }, { ...drives[2], health: 'failed', healthText: 'Degraded' }] })
		expect(two.find('[data-key="storage"] .card-chip').text()).toBe('2 disks failed')
		// a ZFS pool says more than Damaged
		const pool = cards({ drives: [{ key: 'zfs_tank', name: 'tank', role: 'zfs', health: 'failed', healthText: 'Degraded' }] })
		expect(pool.find('.card-reason').text()).toBe('tank Degraded')
	})

	it('counts one disk in the singular, and a ZFS pool as no disk', () => {
		expect(text(cards({ drives: [drives[0]] }), 'storage')).toContain('60 GB free · 1 disk')
		expect(text(cards({ drives: [{ key: 'zfs_tank', name: 'tank', role: 'zfs', health: 'passed' }] }), 'storage')).not.toContain('disk')
		// beside a pool the list has two rows: the button counts them, the line counts no disk
		const both = cards({ drives: [drives[0], { key: 'zfs_tank', name: 'tank', role: 'zfs', health: 'passed' }] }).find('[data-key="storage"]')
		expect(both.find('button.drives-toggle').text()).toBe('2 drives')
		expect(both.find('.storage-foot').text()).not.toContain('1 disk')
	})

	const rows = [
		{ ...drives[0], percent: 19, detail: '174 GB / 876 GB' },
		{ ...drives[1], percent: 10, detail: '204 MB / 1.93 GB' },
	]
	// v-show, read off the element: isVisible() needs a wrapper attached to a document
	const listed = card => card.find('.drive-list').element.style.display !== 'none'

	it('folds the drive list at first, behind a button that says how many drives there are', () => {
		const two = cards({ drives: rows }).find('[data-key="storage"]')
		const toggle = two.find('button.drives-toggle')
		expect(toggle.text()).toBe('2 drives')
		expect(toggle.attributes('type')).toBe('button')
		expect(toggle.attributes('aria-expanded')).toBe('false')
		// hidden, not absent: aria-controls keeps its target
		expect(two.find(`#${toggle.attributes('aria-controls')}`).classes()).toContain('drive-list')
		expect(listed(two)).toBe(false)
		// the count is the button's: not said twice on the line
		expect(two.text()).not.toContain('2 disks')
		expect(two.findAll('.drive-list li').map(li => li.text())).toEqual(['System drive174 GB / 876 GB', 'Data 1 (sdb)204 MB / 1.93 GB'])
		expect(two.find('.drive-list .card-bar span').attributes('style')).toContain('width: 19%')
	})

	it.each([true, false])('unfolds to every drive and folds back without opening the card (canWrite %s)', async (canWrite) => {
		const nine = Array.from({ length: 9 }, (_, i) => ({ key: `sd${i}`, name: `Data ${i}`, role: 'data', health: 'passed', percent: i }))
		const wrapper = cards({ drives: nine, canWrite })
		const storage = wrapper.find('[data-key="storage"]')
		const toggle = storage.find('button.drives-toggle')
		await toggle.trigger('click')
		expect(toggle.attributes('aria-expanded')).toBe('true')
		expect(listed(storage)).toBe(true)
		// all of them, with no count of the rest
		expect(storage.findAll('.drive-list li')).toHaveLength(9)
		await toggle.trigger('click')
		expect(toggle.attributes('aria-expanded')).toBe('false')
		expect(listed(storage)).toBe(false)
		expect(wrapper.emitted('open')).toBeUndefined()
	})

	it('has neither list nor button for one drive, the card\u2019s own figure', () => {
		const storage = cards({ drives: rows.slice(0, 1) }).find('[data-key="storage"]')
		expect(storage.find('.drive-list').exists()).toBe(false)
		expect(storage.find('button').exists()).toBe(false)
	})

	// the line is narrower beside the button: the name may be cut, what is said of the drive may not
	it('keeps the name of the drive apart from what is said of it', () => {
		const name = 'WDC WD40EFRX-68N32N0'
		const full = cards({ drives: [drives[0], { ...drives[1], name, percent: 94 }] }).find('.storage-foot .card-reason')
		expect(full.find('.reason-name').text()).toBe(name)
		expect(full.find('.reason-state').text()).toBe('94 % full')
		expect(full.text()).toBe(`${name} 94 % full`)
		expect(full.attributes('title')).toBe(`${name} 94 % full`)
		const failed = cards({ drives: [drives[0], { ...drives[1], health: 'failed' }] }).find('.storage-foot .card-reason')
		expect(failed.find('.reason-name').text()).toBe('Data 1 (sdb)')
		expect(failed.find('.reason-state').text()).toBe('Damaged')
	})

	it('keeps the button beside the line of a drive that is full', () => {
		const foot = cards({ drives: [drives[0], { ...drives[1], percent: 95 }] }).find('.storage-foot')
		expect(foot.find('.card-reason').text()).toBe('Data 1 (sdb) 95 % full')
		expect(foot.find('button.drives-toggle').text()).toBe('2 drives')
	})

	it('writes the CPU units the way the interface language does', () => {
		const wrapper = cards({ cpu: { percent: 20, num: 4, freq: 3400, temperature: 45 }, watts: 41.3 }, 'fr_fr')
		expect(wrapper.find('[data-key="cpu"] .card-sub').text()).toBe('4 cores · 3,4 GHz')
		expect(wrapper.find('.cpu-figures').text()).toBe('41,3 W · 45 °C')
		const english = cards({ cpu: { percent: 20, num: 4, freq: 3400, temperature: 45 }, watts: 6.5 })
		expect(english.find('.cpu-figures').text()).toBe('6.5 W · 45 °C')
		const bare = text(cards({ cpu: { percent: 20, num: 4 } }), 'cpu')
		expect(bare).not.toMatch(/GHz|MHz| W|°C/)
	})

	it('says one core in the singular', () => {
		expect(cards({ cpu: { percent: 20, num: 1 } }).find('[data-key="cpu"] .card-sub').text()).toBe('1 core')
		expect(cards({ cpu: { percent: 20, num: 1, per_core: [20] } }).find('[data-key="cpu"] .card-sub').text()).toBe('1 core')
	})

	it('dates the last backup alone, its word beside it', () => {
		const value = cards().find('[data-key="backup"] .card-value').text()
		expect(value).toContain(new Date('2026-12-02T03:00:00Z').toLocaleString('en-us', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))
		expect(value).toContain('the last one')
		expect(text(cards({ backup: { status: 'none' }, backupChip: null }), 'backup')).toContain('No backup yet')
	})

	it('dates no stopped run as the last one when no backup went well before it', () => {
		const chip = { level: 'warning', text: 'Stopped' }
		const never = cards({ backup: { status: 'stopped', at: '2026-12-01T03:00:00Z', good: false }, backupChip: chip })
		expect(never.find('[data-key="backup"] .card-value').text()).toBe('No backup yet')
		// a good copy before it: that one is dated
		const before = cards({ backup: { status: 'stopped', at: '2026-11-30T03:00:00Z', good: true }, backupChip: chip })
		expect(before.find('[data-key="backup"] .card-value').text()).toContain('the last one')
	})

	it('dates a failed last run as the failure, says it failed, and gives its reason to the owner only', () => {
		const props = { backup: { status: 'failed', at: '2026-11-20T03:00:00Z', tried: '2026-12-01T03:00:00Z', error: 'no route to host' }, backupChip: { level: 'danger', text: 'Failed' } }
		const failed = cards(props)
		const value = failed.find('[data-key="backup"] .card-value').text()
		expect(value).toContain(new Date('2026-12-01T03:00:00Z').toLocaleString('en-us', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))
		expect(value).toContain('failed')
		expect(value).not.toContain('the last one')
		const reason = failed.find('[data-key="backup"] .card-reason')
		expect(reason.text()).toBe('no route to host')
		expect(reason.attributes('title')).toBe('no route to host')
		// the error is the owner's: neither the line nor a title on the card for another account
		const reader = cards({ ...props, canWrite: false })
		expect(reader.find('[data-key="backup"] .card-reason').exists()).toBe(false)
		expect(reader.find('[data-key="backup"]').attributes('title')).toBeUndefined()
		expect(failed.find('[data-key="backup"]').attributes('title')).toBeUndefined()
	})

	it('shows the backup that runs: the app, where to, how far, and the last one below', () => {
		const wrapper = cards({ running: { title: 'jellyfin', detail: 'to GDrive · 42 %', percent: 42 }, backupChip: { level: 'info', text: 'Running' } })
		const card = wrapper.find('[data-key="backup"]')
		expect(card.find('.card-chip.is-info').text()).toBe('Running')
		expect(card.find('.card-value').text()).toMatch(/^jellyfin\s*to GDrive · 42 %$/)
		const bar = card.find('[role="progressbar"]')
		expect(bar.attributes('aria-valuenow')).toBe('42')
		expect(card.find('.card-foot').text()).toContain('Last: ')
		expect(card.findAll('.day-block')).toHaveLength(7)
		// no figure yet: no bar
		const counting = cards({ running: { title: 'jellyfin', detail: 'Taking stock', percent: null } })
		expect(counting.find('[data-key="backup"] [role="progressbar"]').exists()).toBe(false)
		expect(counting.find('[data-key="backup"] .card-value').text()).toContain('Taking stock')
	})

	it('tells an open rebuild in plain text: no control inside the card that is a button', () => {
		for (const canWrite of [true, false]) {
			const card = cards({ rebuildOpen: true, canWrite }).find('[data-key="backup"]')
			expect(card.text()).toContain('A rebuild of this box is open.')
			expect(card.find('.widget-content').find('button, a, [role="button"], [tabindex]').exists()).toBe(false)
		}
	})

	it('groups the cores past 32 so each bar stays readable, and says which it holds', () => {
		const wrapper = cards({ cpu: { percent: 50, num: 64, per_core: Array.from({ length: 64 }, (_, i) => (i % 2 ? 100 : 0)) } })
		const bars = wrapper.findAll('.core-bar')
		expect(bars).toHaveLength(32)
		expect(bars[0].attributes('title')).toBe('1–2 · 50 %')
		expect(text(wrapper, 'cpu')).toContain('64 cores')
	})

	it('renders nothing when the account may read no card', () => {
		expect(cards({ cpu: null, backup: null }).find('.metric-cards').exists()).toBe(false)
	})

	it('shows the 7 days as blocks a screen reader can tell apart, with the day initials and today under them', () => {
		const blocks = cards().findAll('.day-block')
		expect(blocks).toHaveLength(7)
		expect(blocks.map(b => b.classes().find(c => c.startsWith('is-')))).toEqual(['is-ok', 'is-failed', 'is-none', 'is-unknown', 'is-ok', 'is-ok', 'is-none'])
		for (const b of blocks) {
			expect(b.attributes('aria-label')).toBeTruthy()
			expect(b.attributes('title')).toBe(b.attributes('aria-label'))
		}
		// the local day: 26 November whatever the time zone
		expect(blocks[0].attributes('aria-label')).toContain('26')
		expect(blocks[1].attributes('aria-label')).toContain('Backup failed')
		// 26 November 2026 is a Thursday
		const marks = cards().findAll('.day-marks span')
		expect(marks.map(m => m.text())).toEqual(['T', 'F', 'S', 'S', 'M', 'T', 'today'])
		expect(cards({}, 'fr_fr').findAll('.day-marks span').map(m => m.text())).toEqual(['J', 'V', 'S', 'D', 'L', 'M', 'today'])
		// the marks repeat what the blocks say: not read twice
		expect(cards().find('.day-marks').attributes('aria-hidden')).toBe('true')
	})

	it('leaves out the cards whose data the account may not read', () => {
		const system = cards({ backup: null })
		expect(system.findAll('.metric-card').map(c => c.attributes('data-key'))).toEqual(['cpu', 'mem', 'storage', 'net'])
		const backups = cards({ cpu: null, mem: null, disk: null })
		expect(backups.findAll('.metric-card').map(c => c.attributes('data-key'))).toEqual(['backup'])
	})

	it('opens what a card is about, for the owner only', async () => {
		const wrapper = cards()
		await wrapper.find('[data-key="cpu"]').trigger('click')
		await wrapper.find('[data-key="backup"]').trigger('keydown', { key: 'Enter' })
		expect(wrapper.emitted('open')).toEqual([['cpu'], ['backup']])

		const user = cards({ canWrite: false })
		await user.find('[data-key="storage"]').trigger('click')
		expect(user.emitted('open')).toBeUndefined()
		expect(user.find('[data-key="storage"]').attributes('role')).toBeUndefined()
	})
})

describe('metric cards texts', () => {
	it('has the new words in French and Brazilian Portuguese', () => {
		expect(fr['High (load)']).toBe('Élevé')
		expect(pt['High (load)']).toBe('Alto')
		expect(fr['Almost full']).toBe('Presque plein')
		expect(pt['Almost full']).toBe('Quase cheio')
		expect(fr['today (short)']).toBe('auj.')
		expect(pt['today (short)']).toBe('hoje')
		expect(en['today (short)']).toBe('today')
		expect(fr.load).toBe('de charge')
		expect(fr['the last one']).toBe('la dernière')
		expect(fr['failed (last backup)']).toBe('a échoué')
		expect(fr['{count} disk failed']).toBe('{count} disque en panne')
		expect(fr['{count} disks failed']).toBe('{count} disques en panne')
		expect(fr['The curves come with the first minute of history.']).toBe('Les courbes arrivent avec la première minute d’historique.')
		expect(fr['Read {speed}']).toBe('Lecture {speed}')
		expect(fr['Write {speed}']).toBe('Écriture {speed}')
		expect(fr['no measure yet']).toBe('pas encore de mesure')
		expect(en['High (memory)']).toBe('High')
		expect(fr['High (memory)']).toBe('Élevée')
		expect(pt['High (memory)']).toBe('Alta')
		expect(en['{name} {percent} % full']).toBe('{name} {percent} % full')
		expect(fr['{name} {percent} % full']).toBe('{name} plein à {percent} %')
		expect(pt['{name} {percent} % full']).toBe('{name} {percent} % cheio')
		expect(fr['{count} core']).toBe('{count} cœur')
		expect(fr['{count} drives']).toBe('{count} disques')
		expect(pt['{count} drives']).toBe('{count} unidades')
		for (const [file, mod] of Object.entries(import.meta.glob('../../assets/lang/*.json', { eager: true }))) {
			expect(mod.default['{count} drives'], file).toBeTruthy()
		}
		for (const lang of [en, fr, pt]) {
			for (const key of ['High (load)', 'High (memory)', '{name} {percent} % full', '{count} core', 'Almost full', 'today (short)', 'load', 'the last one', 'failed (last backup)', '{count} disk', '{count} disk failed', '{count} disks failed', 'The curves come with the first minute of history.', 'Read {speed}', 'Write {speed}', 'no measure yet', '{free} free']) {
				expect(lang[key], key).toBeTruthy()
			}
		}
	})
})

describe('graphics card', () => {
	const card = { index: 0, address: '0000:08:00.0', vendor: 'nvidia', name: 'NVIDIA GeForce RTX 3080', state: 'ok', load: 29, memory_used: 2078277632, memory_total: 12884901888, temperature: 31.1, power: 40.7 }
	const second = { index: 1, address: '0000:09:00.0', vendor: 'amd', name: 'AMD Radeon RX 6800', state: 'ok', load: 60, memory_used: 4 * GB, memory_total: 16 * GB }
	const gcurves = { ...curves, gpu: [pts([10, 20, 29]), pts([50, 60])] }
	const gpuCards = (gpu, props = {}) => cards({ gpu, curves: gcurves, ...props })
	const gpuText = wrapper => wrapper.find('[data-key="gpu"]').text()

	it('shows the name, the load, the curve, the memory and the figures of one card', () => {
		const wrapper = gpuCards([card])
		expect(wrapper.findAll('.metric-card').map(c => c.attributes('data-key'))).toEqual(['cpu', 'mem', 'storage', 'net', 'gpu', 'backup'])
		expect(wrapper.find('[data-key="gpu"] .card-title').text()).toBe('Graphics card')
		expect(wrapper.find('[data-key="gpu"] .card-sub').text()).toBe('NVIDIA GeForce RTX 3080')
		expect(wrapper.find('[data-key="gpu"] .card-value').text()).toMatch(/^29 %\s*load$/)
		expect(wrapper.findAll('[data-key="gpu"] svg.sparkline')).toHaveLength(1)
		expect(wrapper.find('[data-key="gpu"] svg.sparkline').attributes('aria-label')).toBe('Graphics card, last 15 minutes')
		expect(gpuText(wrapper)).toContain('Memory 1.94 GB / 12 GB')
		expect(gpuText(wrapper)).toContain('40.7 W · 31 °C')
	})

	it('marks the root is-six only for six cards in the default layout', () => {
		expect(gpuCards([card]).find('.metric-cards').classes()).toContain('is-six')
		expect(cards().find('.metric-cards').classes()).not.toContain('is-six')
	})

	it('puts the card name in a title, as it can be cut', () => {
		expect(gpuCards([card]).find('[data-key="gpu"] .card-sub').attributes('title')).toBe('NVIDIA GeForce RTX 3080')
	})

	it('leaves out what is not measured, never showing it as 0', () => {
		const bare = gpuCards([{ index: 0, address: 'a', vendor: 'amd', name: 'AMD Radeon', state: 'ok', load: 12 }])
		expect(bare.findAll('[data-key="gpu"] .card-foot')).toHaveLength(0)
		expect(gpuText(bare)).not.toMatch(/\b0\b|Memory| W|°C/)
		const noPower = gpuCards([{ ...card, power: undefined }])
		expect(gpuText(noPower)).toContain('31 °C')
		expect(gpuText(noPower)).not.toContain(' W')
		const noTemperature = gpuCards([{ ...card, temperature: undefined }])
		expect(gpuText(noTemperature)).toContain('40.7 W')
		expect(gpuText(noTemperature)).not.toContain('°C')
		// a memory with one end only is no line
		expect(gpuText(gpuCards([{ ...card, memory_total: undefined }]))).not.toContain('Memory')
	})

	it('is never an alert, whatever the load', () => {
		const wrapper = gpuCards([{ ...card, load: 100 }])
		expect(wrapper.find('[data-key="gpu"]').classes()).not.toContain('is-alert')
		expect(wrapper.find('[data-key="gpu"] .card-chip').exists()).toBe(false)
		expect(wrapper.find('[data-key="gpu"] .tone-danger').exists()).toBe(false)
		expect(wrapper.find('[data-key="gpu"] .card-value').text()).toMatch(/^100 %/)
	})

	it.each([['reserved', 'Reserved for virtual machines'], ['asleep', 'Asleep'], ['unreadable', 'No measure available']])('says %s in words, with no figure and no curve', (state, word) => {
		const wrapper = gpuCards([{ index: 0, address: 'a', vendor: 'nvidia', name: 'NVIDIA GeForce RTX 3080', state }])
		expect(wrapper.find('[data-key="gpu"] .card-value').text()).toContain(word)
		expect(gpuText(wrapper)).not.toContain('%')
		expect(wrapper.findAll('[data-key="gpu"] svg.sparkline')).toHaveLength(0)
		expect(wrapper.find('[data-key="gpu"] .spark-empty').exists()).toBe(false)
		expect(wrapper.find('[data-key="gpu"] .card-foot').exists()).toBe(false)
	})

	it('says the curve is coming while an ok card has no point yet', () => {
		const wrapper = gpuCards([card], { curves: { ...curves, gpu: [[], []] } })
		expect(wrapper.find('[data-key="gpu"] .spark-empty').exists()).toBe(true)
		expect(wrapper.find('[data-key="gpu"] svg.sparkline').exists()).toBe(false)
		// a parent without curves.gpu does not break the card
		expect(gpuCards([card], { curves }).find('[data-key="gpu"] .spark-empty').exists()).toBe(true)
	})

	it('has no curve without the history', () => {
		const wrapper = gpuCards([card], { historyAvailable: false })
		expect(wrapper.find('[data-key="gpu"] svg.sparkline').exists()).toBe(false)
		expect(wrapper.find('[data-key="gpu"] .card-value').text()).toMatch(/^29 %/)
	})

	it('gives two cards a row each and one curve with a line per ok card', () => {
		const wrapper = gpuCards([card, second])
		const rows = wrapper.findAll('[data-key="gpu"] .gpu-row')
		expect(rows).toHaveLength(2)
		expect(rows[0].text()).toContain('GeForce RTX 3080')
		expect(rows[0].text()).toContain('29 % load · 1.94 GB / 12 GB')
		expect(rows[1].text()).toContain('Radeon RX 6800')
		expect(rows[1].text()).toContain('60 % load · 4 GB / 16 GB')
		expect(wrapper.findAll('[data-key="gpu"] svg.sparkline')).toHaveLength(1)
		expect(wrapper.findAll('[data-key="gpu"] path.sparkline-line')).toHaveLength(2)
		expect(wrapper.find('[data-key="gpu"] .card-sub').exists()).toBe(false)
	})

	it('gives a card that is not ok its words in the row and no line in the curve', () => {
		const wrapper = gpuCards([card, { index: 1, address: 'b', vendor: 'amd', name: 'AMD Radeon RX 6800', state: 'reserved' }])
		const rows = wrapper.findAll('[data-key="gpu"] .gpu-row')
		expect(rows[1].text()).toContain('Reserved for virtual machines')
		expect(rows[1].text()).not.toContain('%')
		expect(wrapper.findAll('[data-key="gpu"] path.sparkline-line')).toHaveLength(1)
		expect(wrapper.find('[data-key="gpu"]').classes()).not.toContain('is-alert')
	})

	it('marks each ok row in the tone of its line, and copes with a card without a name', () => {
		const wrapper = gpuCards([card, second])
		const dots = wrapper.findAll('[data-key="gpu"] .gpu-row .gpu-dot')
		expect(dots.map(d => d.classes())).toEqual([expect.arrayContaining(['tone-primary']), expect.arrayContaining(['tone-secondary'])])
		expect(wrapper.findAll('[data-key="gpu"] path.sparkline-line').map(l => l.classes('tone-primary'))).toEqual([true, false])
		expect(gpuCards([card, { ...second, state: 'asleep' }]).findAll('[data-key="gpu"] .gpu-dot')).toHaveLength(1)
		expect(gpuCards([{ ...card, name: undefined }, second]).findAll('[data-key="gpu"] .gpu-row')).toHaveLength(2)
	})

	it('draws the single line from the curve of the card that reads, whichever its index', () => {
		const spark = wrapper => wrapper.find('[data-key="gpu"] path.sparkline-line').attributes('d')
		const one = gpuCards([{ ...card, state: 'asleep' }, second])
		expect(one.findAll('[data-key="gpu"] path.sparkline-line')).toHaveLength(1)
		// curves.gpu[1] is [50, 60], curves.gpu[0] is [10, 20, 29]: the line differs from the first card's
		expect(spark(one)).not.toBe(spark(gpuCards([card])))
		// a lone card whose index is 1 reads curves.gpu[1] too
		const lone = gpuCards([second])
		expect(lone.find('[data-key="gpu"] .card-value').text()).toMatch(/^60 %/)
		expect(spark(lone)).toBe(spark(one))
	})

	it('shows the video and 3D load of an Intel card, with nothing it does not measure', () => {
		const intel = { index: 0, address: 'a', vendor: 'intel', name: 'Alder Lake-P Integrated Graphics Controller', state: 'ok', load: 62, load_3d: 4, load_video: 62 }
		const wrapper = gpuCards([intel])
		expect(wrapper.find('[data-key="gpu"] .card-value').text()).toMatch(/^62 %\s*load$/)
		expect(gpuText(wrapper)).toContain('Video 62 % · 3D 4 %')
		expect(gpuText(wrapper)).not.toMatch(/Memory| W|°C/)
	})

	it('puts the engines and the figures on one foot line', () => {
		const wrapper = gpuCards([{ ...card, load_3d: 18, load_video: 29 }])
		expect(gpuText(wrapper)).toContain('Memory 1.94 GB / 12 GB')
		const foots = wrapper.findAll('[data-key="gpu"] .card-foot')
		expect(foots).toHaveLength(2)
		expect(foots[1].text()).toBe('Video 29 % · 3D 18 % · 40.7 W · 31 °C')
		expect(foots[1].attributes('title')).toBe('Video 29 % · 3D 18 % · 40.7 W · 31 °C')
	})

	it('leaves out the engine it does not measure, with its word', () => {
		const wrapper = gpuCards([{ ...card, load_3d: 18 }])
		expect(gpuText(wrapper)).toContain('3D 18 % · 40.7 W')
		expect(gpuText(wrapper)).not.toContain('Video')
		const bare = gpuCards([{ index: 0, address: 'a', vendor: 'amd', name: 'AMD Radeon', state: 'ok', load: 12 }])
		expect(gpuText(bare)).not.toMatch(/Video|3D/)
	})

	it('keeps the engines out of the rows of two cards', () => {
		const wrapper = gpuCards([{ ...card, load_3d: 18, load_video: 29 }, { ...second, vendor: 'intel', load_3d: 5, load_video: 7 }])
		expect(gpuText(wrapper)).not.toContain('Video')
	})

	it('keeps the temperature on the row of each of two cards', () => {
		const rows = gpuCards([{ ...card, temperature: 61 }, { ...second, temperature: 0 }]).findAll('[data-key="gpu"] .gpu-figures').map(n => n.text())
		expect(rows[0]).toContain('61\u202F°C')
		expect(rows[1]).toContain('0\u202F°C')
		const noLoad = gpuCards([{ ...card, load: undefined, temperature: 55 }, second]).findAll('[data-key="gpu"] .gpu-figures').map(n => n.text())
		expect(noLoad[0]).toContain('55\u202F°C')
		const absent = gpuCards([{ ...card, temperature: undefined }, second]).findAll('[data-key="gpu"] .gpu-figures').map(n => n.text())
		expect(absent[0]).not.toContain('°C')
	})

	it('shortens the name of an Intel card', () => {
		const short = name => cards({ gpu: [card, { ...second, name }], curves: gcurves }).findAll('[data-key="gpu"] .gpu-name').map(n => n.text())[1]
		expect(short('Intel(R) Arc A380')).toBe('● Arc A380')
		expect(short('Intel Arc A380')).toBe('● Arc A380')
		expect(short('AMD Radeon RX 6800')).toBe('● Radeon RX 6800')
	})

	it('tells a measured zero from an absent figure', () => {
		const zero = gpuCards([{ ...card, load: 0, power: 0, temperature: 0 }])
		expect(zero.find('[data-key="gpu"] .card-value').text()).toMatch(/^0 %/)
		expect(gpuText(zero)).toContain('0 W')
		const idleVideo = gpuCards([{ ...card, load: 0, load_3d: 0, load_video: 0 }])
		expect(gpuText(idleVideo)).toContain('Video 0 %')
		const absent = gpuCards([{ ...card, load: undefined, power: undefined, temperature: undefined }])
		expect(gpuText(absent)).toContain('No measure available')
		expect(gpuText(absent)).not.toMatch(/ W|°C|\b0 %/)
	})

	it('is out without a card, or when the layout does not ask for it', () => {
		expect(cards({ gpu: null }).find('.card-gpu').exists()).toBe(false)
		expect(cards({ gpu: [] }).find('.card-gpu').exists()).toBe(false)
		expect(cards({ only: ['gpu'] }).find('.card-gpu').exists()).toBe(false)
		expect(cards({ only: ['gpu'], gpu: [card], curves: gcurves }).findAll('.metric-card')).toHaveLength(1)
	})

	describe('the apps that were given the card', () => {
		const apps = titles => titles.map(title => ({ id: title.toLowerCase(), title }))
		const given = wrapper => wrapper.findAll('[data-key="gpu"] .gpu-given')

		it('names two apps, then counts the others and keeps every name in the title', () => {
			expect(gpuText(gpuCards([card], { gpuApps: apps(['Jellyfin', 'Immich']) }))).toContain('Given to: Jellyfin, Immich')
			const four = given(gpuCards([card], { gpuApps: apps(['A', 'B', 'C', 'D']) }))
			expect(four).toHaveLength(1)
			expect(four[0].text()).toBe('Given to: A, B +2')
			expect(four[0].attributes('title')).toBe('A, B, C, D')
		})

		it('says so when no app has it', () => {
			expect(given(gpuCards([card], { gpuApps: [] }))[0].text()).toBe('No app has it')
		})

		it('has no line while the list is unknown, nor on a card that reads nothing', () => {
			expect(given(gpuCards([card]))).toHaveLength(0)
			expect(given(gpuCards([card], { gpuApps: null }))).toHaveLength(0)
			expect(given(gpuCards([{ ...card, state: 'reserved' }], { gpuApps: apps(['Jellyfin']) }))).toHaveLength(0)
		})

		it('has one line for two cards', () => {
			expect(given(gpuCards([card, second], { gpuApps: apps(['Jellyfin']) }))).toHaveLength(1)
		})
	})

	it('has its words in the three languages', () => {
		expect(fr['Given to: {apps}']).toBe('Donnée à : {apps}')
		for (const lang of [en, fr, pt]) {
			for (const key of ['Graphics card', 'Reserved for virtual machines', 'Asleep', 'No measure available', 'Graphics card, last 15 minutes', 'Memory {used} / {total}', 'Given to: {apps}', 'No app has it']) {
				expect(lang[key], key).toBeTruthy()
			}
		}
		expect(fr['Reserved for virtual machines']).toBe('Réservée aux machines virtuelles')
		expect(pt['Memory {used} / {total}']).toBe('Memória {used} / {total}')
	})
})
