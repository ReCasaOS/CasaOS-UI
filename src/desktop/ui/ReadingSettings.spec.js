// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { expect, it } from 'vitest'
import { initial } from '../layout/readings'
import ReadingSettings from './ReadingSettings.vue'

const global = { mocks: { $t: key => key } }

it('edits a draft, reorders visible rows and inherits layout without losing field choices', async () => {
	const name = 'custom:aaaaaaaa'
	const cards = new Map([[name, { rows: [{ label: 'Up', value: '12' }, { label: 'Down', value: '25' }] }]])
	const group = { widgets: [{ name }], own: { size: 3 } }
	const wrapper = mount(ReadingSettings, { props: { group, title: 'Speed', cards, defaults: initial }, global, attachTo: document.body })
	wrapper.vm.open()
	await wrapper.vm.$nextTick()
	const [, mode, primary] = wrapper.findAll('select')
	await mode.setValue('2')
	const id = JSON.stringify([name, 'Down'])
	await primary.setValue(id)
	await wrapper.get('[aria-label="Move down"]').trigger('click')
	await wrapper.get('input').setValue(false)
	expect(group.own).toEqual({ size: 3 })
	wrapper.vm.inherit()
	await wrapper.get('form').trigger('submit')
	const [draft, clear] = wrapper.emitted('save')[0]
	expect(clear).toBe(false)
	expect(draft.size).toBeUndefined()
	expect(draft.mode).toBeUndefined()
	expect(draft.primary).toBe(id)
	expect(draft.hidden).toEqual([id])
	expect(draft.order[0]).toBe(id)
	wrapper.unmount()
})

it('only clears individual layout exceptions when explicitly requested', async () => {
	const wrapper = mount(ReadingSettings, { global, attachTo: document.body })
	wrapper.vm.open()
	await wrapper.vm.$nextTick()
	expect(wrapper.findAll('select')).toHaveLength(2)
	expect(wrapper.vm.clear).toBe(false)
	await wrapper.get('input').setValue(true)
	await wrapper.get('form').trigger('submit')
	expect(wrapper.emitted('save')[0]).toEqual([initial, true])
	wrapper.unmount()
})

it('keeps rows editable when a hidden id is stale and no longer delivered by the API', async () => {
	const name = 'custom:aaaaaaaa'
	const cards = new Map([[name, { rows: [{ label: 'A', value: '1' }, { label: 'B', value: '2' }] }]])
	const group = { widgets: [{ name }], own: { hidden: [JSON.stringify([name, 'Gone'])] } }
	const wrapper = mount(ReadingSettings, { props: { group, title: 'Speed', cards, defaults: initial }, global, attachTo: document.body })
	wrapper.vm.open()
	await wrapper.vm.$nextTick()
	const lines = wrapper.findAll('.line')
	expect(lines).toHaveLength(2)
	for (const line of lines)
		expect(line.get('input').element.disabled).toBe(false)
	wrapper.unmount()
})
