// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { expect, it } from 'vitest'
import AppReadingButton from './AppReadingButton.vue'

it('shows a status alongside the first value and opens all rows without launching the app', async () => {
	const card = { title: 'Speed', status: { text: 'DOWN', level: 'danger' }, rows: [{ label: 'Down', value: '81 Mbps', bar: 81 }, { label: 'Up', value: '17 Mbps' }] }
	const group = { widgets: [{ name: 'custom:aaaaaaaa' }], view: 'detail' }
	const wrapper = mount(AppReadingButton, {
		props: { group, title: 'MySpeed' },
		attachTo: document.body,
		global: {
			mocks: { $t: key => key },
			stubs: { ModuleCard: { data: () => ({ card }), template: '<slot :card="card" />' } },
		},
	})
	await wrapper.vm.$nextTick()
	const pill = wrapper.get('.pill')
	expect(pill.text()).toContain('81 Mbps')
	expect(pill.attributes('aria-label')).toContain('DOWN')
	expect(pill.classes()).toContain('alert')
	await pill.trigger('click')
	expect(wrapper.get('dialog').element.open).toBe(true)
	expect(wrapper.get('dialog').text()).toContain('17 Mbps')
	expect(wrapper.findAll('progress')).toHaveLength(1)
	await wrapper.setProps({ group: { ...group, view: 'compact' } })
	expect(wrapper.findAll('progress')).toHaveLength(0)
	await wrapper.get('header button').trigger('click')
	expect(wrapper.get('dialog').element.open).toBe(false)
	wrapper.unmount()
})

it('shows the omitted row count of a widget with more rows in the details dialog', async () => {
	const card = { title: 'Speed', rows: [{ label: 'Down', value: '81 Mbps' }], more: 2 }
	const group = { widgets: [{ name: 'custom:aaaaaaaa' }], view: 'detail' }
	const wrapper = mount(AppReadingButton, {
		props: { group, title: 'MySpeed' },
		attachTo: document.body,
		global: {
			mocks: { $t: key => key },
			stubs: { ModuleCard: { data: () => ({ card }), template: '<slot :card="card" />' } },
		},
	})
	await wrapper.vm.$nextTick()
	await wrapper.get('.pill').trigger('click')
	expect(wrapper.get('dialog').text()).toContain('+2')
	wrapper.unmount()
})
