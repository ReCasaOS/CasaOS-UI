// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { expect, it } from 'vitest'
import AppReadings from './AppReadings.vue'

function readings(app, card) {
	return mount(AppReadings, {
		props: { app, widgets: [{ name: 'custom:aaaaaaaa', source: {} }] },
		global: {
			mocks: { $t: key => key },
			stubs: {
				BIcon: true,
				ModuleCard: { render() { return this.$slots.default({ card, state: 'ready' }) } },
			},
		},
	})
}

it('keeps status-only API widgets readable', () => {
	const wrapper = readings('router', { status: { text: 'Online', level: 'ok' }, rows: [] })
	expect(wrapper.text()).toContain('Online')
	wrapper.unmount()
})

it('shares display changes with favorites and keeps other apps independent', async () => {
	const card = { rows: [{ label: 'Disk', value: '72%', bar: 72 }] }
	const app = readings('photos', card)
	const favorite = readings('photos', card)
	const other = readings('speed', card)
	expect(app.get('progress').attributes('value')).toBe('72')
	await app.get('[title="Compact tiles"]').trigger('click')
	expect(favorite.classes()).not.toContain('is-detailed')
	await app.get('[title="Hide"]').trigger('click')
	expect(favorite.find('dl').exists()).toBe(false)
	expect(other.get('dd').text()).toBe('72%')
	await favorite.get('[title="Details"]').trigger('click')
	expect(app.classes()).toContain('is-detailed')
	for (const wrapper of [app, favorite, other])
		wrapper.unmount()
})
