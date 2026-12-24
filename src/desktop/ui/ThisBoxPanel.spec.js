// @vitest-environment happy-dom

import { mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { describe, expect, it, vi } from 'vitest'
import i18n from '@/plugins/i18n'
import ThisBoxPanel from './ThisBoxPanel.vue'

vi.mock('@/assets/lang', () => ({ default: { en_us: {
	'{used} of {total}': '{used} of {total}',
	'CPU, {t} °C': 'CPU, {t} °C',
	'GPU, used by {apps}': 'GPU, used by {apps}',
} } }))

const sample = {
	cpu: { percent: 14, temperature: 46, cores: 8 },
	mem: { used: 5.1 * 1024 ** 3, total: 11.3 * 1024 ** 3, percent: 45 },
	disk: { used: 56 * 1024 ** 3, size: 256 * 1024 ** 3 },
	net: [],
	gpus: [{ index: 0, name: 'Intel UHD 630', load: 23, temperature: 52 }],
}
const all = { cpu: true, gpu: true, ram: true, disks: true, drives: true, net: true, top: true }

function panel(props = {}) {
	return mount(ThisBoxPanel, {
		props: { stats: { sample, speed: { up: 410 * 1024, down: 3.2 * 1024 ** 2 }, stale: false, curves: { cpu: [] } }, parts: all, topApps: [{ name: 'frigate', title: 'Frigate', memory: 2.1 * 1024 ** 3 }], gpuApps: ['Frigate'], ...props },
		global: { plugins: [Buefy, i18n] },
	})
}

describe('the This box panel', () => {
	it('shows every part an account keeps on', () => {
		const text = panel().text()
		for (const bit of ['14%', 'GPU', '5.1 GB', '56 GB', 'Receive 3.2 MB/s', 'Send 410 KB/s', 'Frigate'])
			expect(text).toContain(bit)
	})

	it('hides the parts turned off', () => {
		const text = panel({ parts: { ...all, gpu: false, top: false } }).text()
		expect(text).not.toContain('GPU')
		expect(text).not.toContain('Using the most memory')
	})

	it('has no GPU row on a box without a working graphics card, even with the part on', () => {
		expect(panel({ stats: { sample: { ...sample, gpus: [] }, speed: null, stale: false, curves: {} } }).text()).not.toContain('GPU')
	})

	it('names each graphics card, and says once which apps use a card', () => {
		const gpus = [...sample.gpus, { index: 1, name: 'NVIDIA T400', load: 5, temperature: null }]
		const text = panel({ stats: { sample: { ...sample, gpus }, speed: null, stale: false, curves: {} } }).text()
		expect(text).toContain('Intel UHD 630')
		expect(text).toContain('NVIDIA T400')
		expect(text.split('GPU, used by Frigate')).toHaveLength(2)
	})

	it('greys out figures that are old', () => {
		expect(panel({ stats: { sample, speed: null, stale: true, curves: {} } }).find('.dk-box').classes()).toContain('is-stale')
	})

	it('lets the account pick its parts', async () => {
		const wrapper = panel()
		await wrapper.find('button[aria-label="Customise this panel"]').trigger('click')
		const boxes = wrapper.findAll('input[type="checkbox"]')
		expect(boxes).toHaveLength(7)
		await boxes[1].setValue(false)
		expect(wrapper.emitted('parts')[0][0]).toEqual({ ...all, gpu: false })
	})

	it('opens the Task Manager', async () => {
		const wrapper = panel()
		await wrapper.find('button[aria-label="Open Task Manager"]').trigger('click')
		expect(wrapper.emitted('openMonitor')).toHaveLength(1)
	})

	it('says how the box is, in words', () => {
		expect(panel({ health: { level: 'ok', words: 'All good', params: {} } }).find('.dk-health').text()).toContain('All good')
	})

	it('says how each drive is, in words', () => {
		const disks = [{ name: 'sda', model: 'WD Red', status: 'passed', temperature: 34 }, { name: 'sdb', model: 'Old disk', status: 'failed', temperature: null }]
		const text = panel({ stats: { sample, speed: null, stale: false, curves: {}, disks }, parts: { ...all, drives: true } }).find('.dk-box-drives').text()
		expect(text).toContain('WD Red')
		expect(text).toContain('Healthy')
		expect(text).toContain('34 °C')
		expect(text).toContain('Replace soon')
	})

	describe('the drives an account hides (CasaOS#354)', () => {
		const disks = [{ name: 'sda', model: 'RTL9210', status: 'passed' }, { name: 'sdb', model: 'WD Red', status: 'passed' }]
		const stats = { sample, speed: null, stale: false, curves: {}, disks }
		const hidden = ['RTL9210|sda']

		it('leaves a hidden drive out of the list', () => {
			const text = panel({ stats, hiddenDrives: hidden }).find('.dk-box-drives').text()
			expect(text).not.toContain('RTL9210')
			expect(text).toContain('WD Red')
		})

		it('shows a hidden drive again once it reports a fault', () => {
			const failing = [{ ...disks[0], status: 'failed' }, disks[1]]
			expect(panel({ stats: { ...stats, disks: failing }, hiddenDrives: hidden }).find('.dk-box-drives').text()).toContain('RTL9210')
		})

		it('offers every drive in the customise list and says what the box is asked to hide', async () => {
			const wrapper = panel({ stats, hiddenDrives: hidden })
			await wrapper.find('button[aria-label="Customise this panel"]').trigger('click')
			const boxes = wrapper.findAll('input[data-drive]')
			expect(boxes.map(box => box.element.checked)).toEqual([false, true])
			await boxes[1].setValue(false)
			expect(wrapper.emitted('hiddenDrives').at(-1)[0]).toEqual(['RTL9210|sda', 'WD Red|sdb'])
			await boxes[0].setValue(true)
			expect(wrapper.emitted('hiddenDrives').at(-1)[0]).toEqual([])
		})

		it('shows the name an account typed, or the volume label, in the list and in the customise list', async () => {
			const labelled = [{ ...disks[0], label: 'Backup' }, disks[1]]
			const wrapper = panel({ stats: { ...stats, disks: labelled }, driveNames: { 'WD Red|sdb': 'Photos' } })
			expect(wrapper.find('.dk-box-drives').text()).toContain('Backup')
			expect(wrapper.find('.dk-box-drives').text()).toContain('Photos')
			expect(wrapper.find('.dk-box-drives').text()).not.toContain('RTL9210')
			expect(wrapper.find('.dk-box-drives').text()).not.toContain('WD Red')
		})

		it('renames a drive from the customise list, and an empty name brings the automatic one back', async () => {
			const wrapper = panel({ stats, driveNames: { 'WD Red|sdb': 'Photos' } })
			await wrapper.find('button[aria-label="Customise this panel"]').trigger('click')
			await wrapper.findAll('button[data-drive-edit]')[0].trigger('click')
			const field = wrapper.get('input[data-drive-name]')
			expect(field.attributes('maxlength')).toBe('32')
			await field.setValue('Backup disk')
			await field.trigger('keydown', { key: 'Enter' })
			expect(wrapper.emitted('driveName').at(-1)[0]).toEqual({ key: 'RTL9210|sda', ids: ['RTL9210|sda'], name: 'Backup disk' })
			await wrapper.findAll('button[data-drive-edit]')[1].trigger('click')
			await wrapper.get('input[data-drive-name]').setValue('')
			await wrapper.get('input[data-drive-name]').trigger('keydown', { key: 'Enter' })
			expect(wrapper.emitted('driveName').at(-1)[0]).toEqual({ key: 'WD Red|sdb', ids: ['WD Red|sdb'], name: '' })
		})
	})

	it('has the network card picker when the box has several cards, and not with one', () => {
		const card = name => ({ name, bytesSent: 1, bytesRecv: 1, time: 1 })
		const stats = net => ({ sample: { ...sample, net }, speed: null, stale: false, curves: {} })
		const store = { state: { networkInterface: '' }, commit: vi.fn() }
		const mounted = net => mount(ThisBoxPanel, { props: { stats: stats(net), parts: all }, global: { plugins: [Buefy, i18n], mocks: { $store: store, $api: {} } } })
		expect(mounted([card('eth0')]).find('select').exists()).toBe(false)
		expect(mounted([card('eth0'), card('eth1')]).find('select').exists()).toBe(true)
	})

	it('moves the focus into the customise list, and closes it on Esc', async () => {
		const wrapper = mount(ThisBoxPanel, { props: { stats: { sample, speed: null, stale: false, curves: {} }, parts: all }, attachTo: document.body, global: { plugins: [Buefy, i18n] } })
		await wrapper.find('button[aria-label="Customise this panel"]').trigger('click')
		await wrapper.vm.$nextTick()
		expect(document.activeElement.type).toBe('checkbox')
		await wrapper.find('.dk-box-custom').trigger('keydown', { key: 'Escape' })
		expect(wrapper.find('.dk-box-custom').exists()).toBe(false)
		wrapper.unmount()
	})
})
