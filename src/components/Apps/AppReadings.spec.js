// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import AppReadings from './AppReadings.vue'

function readings(app, card, { view, setAppView = vi.fn() } = {}) {
	return mount(AppReadings, {
		props: { app, widgets: [{ name: 'custom:aaaaaaaa', source: {}, view }] },
		global: {
			mocks: { $t: key => key },
			provide: { setAppView },
			stubs: {
				BIcon: true,
				ModuleCard: { render() { return this.$slots.default({ card, state: 'ready' }) } },
			},
		},
	})
}

it('shows status alongside readings', () => {
	const wrapper = readings('checks', { status: { text: 'DOWN', level: 'danger' }, rows: [{ label: 'Ping', value: '12 ms' }] })
	expect(wrapper.get('.danger').text()).toBe('DOWN')
	expect(wrapper.get('dd').text()).toBe('12 ms')
	wrapper.unmount()
})

it('keeps status-only API widgets readable', () => {
	const wrapper = readings('router', { status: { text: 'Online', level: 'ok' }, rows: [] })
	expect(wrapper.text()).toContain('Online')
	wrapper.unmount()
})

it('draws the view the dashboard keeps, in detail when it keeps none, and hands a choice to the dashboard without keeping it in the browser', async () => {
	const card = { rows: [{ label: 'Disk', value: '72%', bar: 72 }] }
	const setAppView = vi.fn()
	const detailed = readings('photos', card, { setAppView })
	expect(detailed.classes()).toContain('is-detailed')
	expect(detailed.get('progress').attributes('value')).toBe('72')
	expect(detailed.get('[title="Details"]').attributes('aria-pressed')).toBe('true')
	await detailed.get('[title="Hide"]').trigger('click')
	expect(setAppView).toHaveBeenCalledWith('photos', 'off')
	expect(localStorage.length).toBe(0)
	// until the dashboard says otherwise, the card stays as it is
	expect(detailed.find('dl').exists()).toBe(true)
	await detailed.setProps({ widgets: [{ name: 'custom:aaaaaaaa', source: {}, view: 'off' }] })
	expect(detailed.find('dl').exists()).toBe(false)

	const compact = readings('photos', card, { view: 'compact' })
	expect(compact.classes()).not.toContain('is-detailed')
	expect(compact.get('dd').text()).toBe('72%')
	for (const wrapper of [detailed, compact])
		wrapper.unmount()
})
