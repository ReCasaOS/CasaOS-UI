// @vitest-environment happy-dom
// MetricCards.vue's spec: MetricCards.spec.js would be metricCards.spec.js on a case-blind disk
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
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

function cards(props = {}) {
	return mount(MetricCards, {
		props: {
			cpu: { percent: 31.6, num: 4, per_core: [10, 20, 60, 36] },
			mem: { usedPercent: 49, used: 2 * GB, total: 4 * GB, available: 1.5 * GB },
			disk: { size: 100 * GB, used: 40 * GB, avail: 60 * GB },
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
		global: { mocks: { $i18n: { locale: 'en_us' }, $t: (key, params) => (params ? key.replace(/\{(\w+)\}/g, (_, name) => params[name]) : key) } },
	})
}

describe('metric cards', () => {
	it('renders the five cards from the props', () => {
		const wrapper = cards()
		expect(wrapper.findAll('.metric-card').map(c => c.attributes('data-key'))).toEqual(['cpu', 'mem', 'storage', 'net', 'backup'])
		const text = key => wrapper.find(`[data-key="${key}"]`).text()
		expect(text('cpu')).toContain('4 cores')
		expect(text('cpu')).toContain('32 %')
		expect(text('mem')).toContain('4 GB')
		expect(text('mem')).toContain('49 %')
		expect(text('mem')).toContain('2 GB')
		expect(text('mem')).toContain('Used memory')
		expect(text('mem')).toContain('1.5 GB')
		expect(text('storage')).toContain('100 GB')
		expect(text('storage')).toContain('40 %')
		expect(text('storage')).toContain('60 GB free')
		expect(text('storage')).toContain('Read / write, all disks')
		expect(text('storage')).toContain('1 MB/s')
		expect(text('net')).toContain('eth0')
		expect(text('net')).toContain('↓ 2 KB/s')
		expect(text('net')).toContain('↑ 1 KB/s')
		expect(text('net')).toContain('Received')
		expect(text('backup')).toContain('Succeeded')
		expect(text('backup')).toContain('Last 7 days')
		expect(text('backup')).toContain('Next: tomorrow at 03:00')
		// a sparkline on CPU, Memory and Network, two lines on the network one
		expect(wrapper.findAll('svg.sparkline')).toHaveLength(3)
		expect(wrapper.findAll('[data-key="net"] svg path')).toHaveLength(2)
	})

	it('draws one bar per core, and none without per_core', () => {
		expect(cards().findAll('.core-bar')).toHaveLength(4)
		const old = cards({ cpu: { percent: 12, num: 8 } })
		expect(old.findAll('.core-bar')).toHaveLength(0)
		// the count falls back to the cores the box reports
		expect(old.find('[data-key="cpu"]').text()).toContain('8 cores')
	})

	it('has no sparkline and no disk speed without the history', () => {
		const wrapper = cards({ historyAvailable: false })
		expect(wrapper.findAll('svg.sparkline')).toHaveLength(0)
		expect(wrapper.find('[data-key="storage"]').text()).not.toContain('Read / write, all disks')
		// the instant figures stay
		expect(wrapper.find('[data-key="cpu"]').text()).toContain('32 %')
	})

	it('says Damage on a failing system disk and puts the storage card in alert', () => {
		const wrapper = cards({ health: 'failed' })
		expect(wrapper.find('[data-key="storage"]').classes()).toContain('is-alert')
		expect(wrapper.find('[data-key="storage"]').text()).toContain('Damage')
		expect(cards().find('[data-key="storage"]').text()).not.toContain('Damage')
	})

	it('keeps the frequency, watts and temperature of the CPU, each left out when missing', () => {
		const wrapper = cards({ cpu: { percent: 20, num: 4, freq: 3400, temperature: 46 }, watts: 7.5 })
		expect(wrapper.find('[data-key="cpu"]').text()).toContain('3.4 GHz · 7.5 W · 46°C')
		const bare = cards({ cpu: { percent: 20, num: 4 } }).find('[data-key="cpu"]').text()
		expect(bare).not.toMatch(/GHz|MHz| W|°C/)
	})

	it('labels the last backup date, and carries the error of a failed last run as the title', () => {
		expect(cards().find('[data-key="backup"]').text()).toContain('Last: ')
		const failed = cards({ backup: { status: 'failed', at: '2026-12-01T03:00:00Z', error: 'no route to host' }, backupChip: { level: 'danger', text: 'Failed' } })
		expect(failed.find('[data-key="backup"]').attributes('title')).toBe('no route to host')
		expect(cards().find('[data-key="backup"]').attributes('title')).toBeUndefined()
	})

	it('dates a failed last run as the failure, not with the last good date', () => {
		const failed = cards({ backup: { status: 'failed', at: '2026-11-20T03:00:00Z', tried: '2026-12-01T03:00:00Z', error: 'x' } })
		const text = failed.find('[data-key="backup"]').text()
		expect(text).toContain('Failed: ')
		expect(text).not.toContain('Last: ')
		expect(text).toContain(new Date('2026-12-01T03:00:00Z').toLocaleString('en-us', { dateStyle: 'medium', timeStyle: 'short' }))
	})

	it('groups the cores past 32 so each bar stays readable, and says which it holds', () => {
		const wrapper = cards({ cpu: { percent: 50, num: 64, per_core: Array.from({ length: 64 }, (_, i) => (i % 2 ? 100 : 0)) } })
		const bars = wrapper.findAll('.core-bar')
		expect(bars).toHaveLength(32)
		expect(bars[0].attributes('title')).toBe('1–2 · 50 %')
		expect(wrapper.find('[data-key="cpu"]').text()).toContain('64 cores')
	})

	it('renders nothing when the account may read no card', () => {
		expect(cards({ cpu: null, backup: null }).find('.metric-cards').exists()).toBe(false)
	})

	it('has no network legend when the interface has no curve', () => {
		expect(cards().find('.card-legend').exists()).toBe(true)
		expect(cards({ curves: { ...curves, rx: [], tx: [] } }).find('.card-legend').exists()).toBe(false)
	})

	it('shows the 7 days as blocks a screen reader can tell apart', () => {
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
	})

	it('marks a card in alert above 90 %', () => {
		const wrapper = cards({ cpu: { percent: 95, num: 2 }, mem: { usedPercent: 90, used: 9, total: 10 } })
		expect(wrapper.find('[data-key="cpu"]').classes()).toContain('is-alert')
		expect(wrapper.find('[data-key="mem"]').classes()).not.toContain('is-alert')
		expect(wrapper.find('[data-key="cpu"] path').classes()).toContain('tone-danger')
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
