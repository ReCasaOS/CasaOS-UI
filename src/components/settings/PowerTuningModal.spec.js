// @vitest-environment happy-dom

import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { describe, expect, it, vi } from 'vitest'
import en from '@/assets/lang/en_US.json'
import fr from '@/assets/lang/fr_FR.json'
import pt from '@/assets/lang/pt_BR.json'
import PowerTuningModal from '@/components/settings/PowerTuningModal.vue'
import i18n from '@/plugins/i18n'

vi.mock('@/assets/lang', async () => ({ default: { en_us: (await import('@/assets/lang/en_US.json')).default } }))

function status(over = {}) {
	return {
		items: [
			{ id: 'pci:0000:00:14.0', kind: 'usb-controller', name: 'USB controller 0000:00:14.0 (8086:a36d)', saving: false, chosen: false, status: 'active' },
			{ id: 'ata:0000:00:17.0/ata2', kind: 'sata-port', name: 'SATA port ata2, unused (0000:00:17.0)', saving: true, chosen: true, status: 'suspended' },
		],
		cpu: { preference: 'balance_performance', available: ['performance', 'balance_performance', 'balance_power', 'power'], chosen: false },
		package_watts: 0.5234,
		...over,
	}
}
const answer = data => Promise.resolve({ data: { data } })
const refusal = (code, message) => Promise.reject(Object.assign(new Error(String(code)), { response: { status: code, data: { message } } }))

function modal(sys) {
	return mount(PowerTuningModal, { global: { plugins: [Buefy, i18n], mocks: { $api: { sys } } } })
}

describe('the power saving window (CasaOS#221)', () => {
	it('shows each part, how it stands, and turns one on', async () => {
		const setPowerTuning = vi.fn(() => answer(status()))
		const wrapper = modal({ getPowerTuning: () => answer(status()), setPowerTuning })
		await flushPromises()
		const text = wrapper.text().replace(/\s+/g, ' ')
		expect(text).toContain('Processor package now: 0.52 W')
		expect(text).toContain('USB controller 0000:00:14.0')
		expect(text).toContain('Always on')
		expect(text).toContain('Asleep now')
		expect(text).toContain('Put everything back')

		await wrapper.vm.set(status().items[0], true)
		expect(setPowerTuning).toHaveBeenCalledWith({ id: 'pci:0000:00:14.0', on: true })
		await wrapper.vm.prefer('balance_power')
		expect(setPowerTuning).toHaveBeenLastCalledWith({ preference: 'balance_power' })
	})

	it('puts everything back, and offers it only when something was chosen', async () => {
		const restorePowerTuning = vi.fn(() => answer(status({ items: [], cpu: null })))
		const wrapper = modal({ getPowerTuning: () => answer(status()), restorePowerTuning })
		await flushPromises()
		await wrapper.findAll('button').find(b => b.text() === 'Put everything back').trigger('click')
		await flushPromises()
		expect(restorePowerTuning).toHaveBeenCalled()
		expect(wrapper.text()).toContain('This machine offers no part')
		expect(wrapper.findAll('button').some(b => b.text() === 'Put everything back')).toBe(false)
	})

	it('says what the box refused, and that an older system needs an update', async () => {
		const older = modal({ getPowerTuning: () => refusal(400, 'no matching operation') })
		await flushPromises()
		expect(older.text()).toContain('newer version of the system')

		const refused = modal({ getPowerTuning: () => answer(status()), setPowerTuning: () => refusal(500, 'permission denied') })
		await flushPromises()
		await refused.vm.set(status().items[0], true)
		expect(refused.text()).toContain('permission denied')
		expect(refused.text()).toContain('USB controller')
	})

	it('goes back to what the box says after a refusal, and warns of what a sleeping part costs', async () => {
		const held = status({ held: true })
		held.items[0] = { ...held.items[0], saving: true, chosen: false }
		const getPowerTuning = vi.fn(() => answer(held))
		const wrapper = modal({ getPowerTuning, setPowerTuning: () => refusal(500, 'device busy') })
		await flushPromises()
		const text = wrapper.text().replace(/\s+/g, ' ')
		expect(text).toContain('were not turned on again at the last start')
		expect(text).toContain('Already set by the system')
		expect(text).toContain('turn this off before plugging one in')

		await wrapper.vm.prefer('power')
		expect(getPowerTuning).toHaveBeenCalledTimes(2)
		expect(wrapper.vm.drawn).toBe(1)
		expect(wrapper.text()).toContain('device busy')
	})

	it('names the kernel settings and what each costs, turns everything on after a question, and tells of another tool', async () => {
		const withSystem = status({ conflicts: ['powertop'] })
		withSystem.items.push({ id: 'sys:nmi_watchdog', kind: 'system', name: 'NMI watchdog off', saving: false, chosen: false })
		const setPowerTuning = vi.fn(() => answer(withSystem))
		const wrapper = modal({ getPowerTuning: () => answer(withSystem), setPowerTuning })
		await flushPromises()
		const text = wrapper.text().replace(/\s+/g, ' ')
		expect(text).toContain('also runs powertop at each start')
		expect(text).toContain('NMI watchdog off')
		expect(text).toContain('A hard lock-up is then no longer reported')

		let asked
		wrapper.vm.$buefy.dialog.confirm = (options) => {
			asked = options
		}
		await wrapper.findAll('button').find(b => b.text() === 'Turn everything on').trigger('click')
		expect(setPowerTuning).not.toHaveBeenCalled()
		expect(asked.message).toContain('you will not know which one it was')
		await asked.onConfirm()
		expect(setPowerTuning).toHaveBeenCalledWith({ all: true })
	})

	it('sets the governor and the turbo, and shows what the machine does', async () => {
		const full = status({
			cpu: { preference: 'balance_power', available: ['performance', 'balance_power'], chosen: false, governor: 'powersave', governors: ['performance', 'powersave'], governor_chosen: false, turbo: true, turbo_chosen: true },
			monitor: {
				history: [{ at: '2026-12-01T10:00:00Z', watts: 0.5 }, { at: '2026-12-01T10:01:00Z', watts: 0.3 }, { at: '2026-12-01T10:02:00Z' }, { at: '2026-12-01T10:03:00Z', watts: 0.4 }],
				cores: [{ name: 'C1', share: 0.1 }, { name: 'C10', share: 0.8 }],
				package: [{ name: 'C9', share: 0.73 }],
				asleep: 1,
				allowed: 2,
			},
		})
		const setPowerTuning = vi.fn(() => answer(full))
		const wrapper = modal({ getPowerTuning: () => answer(full), setPowerTuning })
		await flushPromises()
		const text = wrapper.text().replace(/\s+/g, ' ')
		expect(text).toContain('1 of the 2 parts allowed to sleep are asleep now.')
		expect(text).toContain('Processor package over 4 min: 0.30 to 0.50 W, 0.40 W on average')
		expect(text).toContain('Idle states of the whole processor, last minute')
		expect(text).toContain('C9')
		expect(text).toContain('73 %')
		expect(text).toContain('80 %')
		expect(wrapper.find('polyline').attributes('points').split(' ')).toHaveLength(3)
		// the turbo was chosen here: there is something to put back
		expect(text).toContain('Put everything back')

		await wrapper.vm.govern('performance')
		expect(setPowerTuning).toHaveBeenLastCalledWith({ governor: 'performance' })
		await wrapper.vm.turbo(false)
		expect(setPowerTuning).toHaveBeenLastCalledWith({ turbo: 'off' })
	})

	it('shows no figures on a box that has none yet, and no processor part on one without any', async () => {
		const bare = status({ cpu: null, monitor: { history: [], asleep: 0, allowed: 0 } })
		const wrapper = modal({ getPowerTuning: () => answer(bare) })
		await flushPromises()
		expect(wrapper.text()).toContain('The first figures come a minute after the box starts.')
		expect(wrapper.find('polyline').exists()).toBe(false)
		expect(wrapper.text()).not.toContain('Turbo')
	})

	it('has its words in French and Portuguese', () => {
		for (const key of ['Power saving', 'Processor: governor', 'What the machine does', 'Idle states of the cores, last minute', 'Turn everything on', 'NMI watchdog off', 'Disk writes gathered every 15 seconds', 'Put everything back', 'Always on', 'Asleep now', 'Processor: energy or performance', 'Balanced, towards saving']) {
			expect(en[key], key).toBeDefined()
			expect(fr[key], key).toBeDefined()
			expect(pt[key], key).toBeDefined()
		}
	})
})
