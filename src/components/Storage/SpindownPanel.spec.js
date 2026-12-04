// @vitest-environment happy-dom

import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { describe, expect, it, vi } from 'vitest'
import en from '@/assets/lang/en_US.json'
import fr from '@/assets/lang/fr_FR.json'
import pt from '@/assets/lang/pt_BR.json'
import SpindownPanel from '@/components/Storage/SpindownPanel.vue'
import i18n from '@/plugins/i18n'

vi.mock('@/assets/lang', async () => ({ default: { en_us: (await import('@/assets/lang/en_US.json')).default } }))

const disks = [
	{ id: 'ata-WDC_WD40EFZZ_A', device: 'sda', model: 'WDC WD40EFZZ', size: 4000787030016, minutes: 60, own: false, state: 'standby', slept_at: '2026-11-30T10:15:00Z' },
	{ id: 'ata-WDC_WD40EFZZ_C', device: 'sdc', model: 'WDC WD40EFZZ', size: 4000787030016, minutes: 0, own: true, state: 'active', error: 'SG_IO: bad/missing sense data' },
]

function panel(state, setSpindown = vi.fn(() => Promise.resolve({ data: { data: state } }))) {
	const wrapper = mount(SpindownPanel, {
		global: { plugins: [Buefy, i18n], mocks: { $api: { disks: { spindown: () => Promise.resolve({ data: { data: state } }), setSpindown } } } },
	})
	return { wrapper, setSpindown }
}

describe('the hard disk sleep card', () => {
	it('shows each hard disk, how it is and its own time, and sends back what was set', async () => {
		const state = { config: { enabled: true, minutes: 60, disks: { 'ata-WDC_WD40EFZZ_C': 0 } }, choices: [15, 30, 60, 120, 180], disks, hdparm: true, conflicts: ['hd-idle'] }
		const { wrapper, setSpindown } = panel(state)
		await flushPromises()
		const text = wrapper.text().replace(/\s+/g, ' ')
		expect(text).toContain('Hard disk sleep')
		expect(text).toContain('Asleep')
		expect(text).toContain('Spinning')
		expect(text).toContain('It did not go to sleep: SG_IO')
		expect(text).toContain('also puts disks to sleep with hd-idle')
		expect(wrapper.vm.own).toEqual({ 'ata-WDC_WD40EFZZ_A': null, 'ata-WDC_WD40EFZZ_C': 0 })

		wrapper.vm.own['ata-WDC_WD40EFZZ_A'] = 30
		wrapper.vm.minutes = 120
		wrapper.vm.changed = true
		await wrapper.vm.$nextTick()
		await wrapper.findAll('button').find(b => b.text() === 'Save').trigger('click')
		await flushPromises()
		expect(setSpindown).toHaveBeenCalledWith({ enabled: true, minutes: 120, disks: { 'ata-WDC_WD40EFZZ_A': 30, 'ata-WDC_WD40EFZZ_C': 0 } })
	})

	it('says there is nothing to do on a box without hard disks', async () => {
		const { wrapper } = panel({ config: { enabled: false, minutes: 60 }, choices: [15, 30, 60, 120, 180], disks: [], hdparm: false })
		await flushPromises()
		expect(wrapper.text()).toContain('There is no hard disk on this box.')
		expect(wrapper.findAll('button').some(b => b.text() === 'Save')).toBe(false)
	})

	it('stays out of the way when LocalStorage is older, and says any other failure', async () => {
		const older = mount(SpindownPanel, { global: { plugins: [Buefy, i18n], mocks: { $api: { disks: { spindown: () => Promise.reject(Object.assign(new Error('400'), { response: { status: 400 } })) } } } } })
		await flushPromises()
		expect(older.find('.spindown').exists()).toBe(false)
		expect(older.text()).toBe('')

		const broken = mount(SpindownPanel, { global: { plugins: [Buefy, i18n], mocks: { $api: { disks: { spindown: () => Promise.reject(Object.assign(new Error('500'), { response: { status: 500, data: { message: 'hdparm timed out' } } })) } } } } })
		await flushPromises()
		expect(broken.text()).toContain('hdparm timed out')
	})

	it('keeps the time of a disk set apart that is not plugged now', async () => {
		const state = { config: { enabled: true, minutes: 60, disks: { 'ata-UNPLUGGED': 0 } }, choices: [15, 30, 60, 120, 180], disks: [disks[0]], hdparm: true }
		const { wrapper, setSpindown } = panel(state)
		await flushPromises()
		wrapper.vm.changed = true
		await wrapper.vm.$nextTick()
		await wrapper.findAll('button').find(b => b.text() === 'Save').trigger('click')
		await flushPromises()
		expect(setSpindown).toHaveBeenCalledWith({ enabled: true, minutes: 60, disks: { 'ata-UNPLUGGED': 0 } })
	})

	it('reads how the disks are again every 30 seconds, and keeps what is being set (CasaOS#213)', async () => {
		vi.useFakeTimers()
		try {
			const asleep = { ...disks[0], state: 'standby', slept_at: '2026-11-30T20:00:40Z' }
			const awake = { ...disks[0], state: 'active' }
			const states = [awake, asleep, asleep]
			const spindown = vi.fn(() => Promise.resolve({ data: { data: { config: { enabled: true, minutes: 15 }, choices: [15, 30, 60, 120, 180], disks: [states.shift()], hdparm: true } } }))
			const wrapper = mount(SpindownPanel, { global: { plugins: [Buefy, i18n], mocks: { $api: { disks: { spindown } } } } })
			await vi.advanceTimersByTimeAsync(0)
			expect(wrapper.text()).toContain('Spinning')

			// a time being changed, not saved
			wrapper.vm.minutes = 60
			wrapper.vm.changed = true
			await vi.advanceTimersByTimeAsync(30000)
			expect(spindown).toHaveBeenCalledTimes(2)
			expect(wrapper.text()).toContain('Asleep')
			expect(wrapper.vm.minutes).toBe(60)
			expect(wrapper.vm.changed).toBe(true)

			wrapper.unmount()
			await vi.advanceTimersByTimeAsync(60000)
			expect(spindown).toHaveBeenCalledTimes(2)
		} finally {
			vi.useRealTimers()
		}
	})

	it('has its words in French and Portuguese', () => {
		for (const key of ['Hard disk sleep', 'Sleep after', 'Asleep', 'Spinning', 'As the others ({minutes} min)', 'It did not go to sleep: {error}', 'Last went to sleep: {when}']) {
			expect(en[key], key).toBeDefined()
			expect(fr[key], key).toBeDefined()
			expect(pt[key], key).toBeDefined()
		}
	})
})
