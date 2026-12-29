// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { expect, it } from 'vitest'
import { initial, present } from '../layout/readings'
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

it('keeps a repeated row hideable while the tile still shows other rows, and guards the last one', async () => {
	const name = 'custom:aaaaaaaa'
	// the tile shows all three rows, the editor lists the unique one only
	const cards = new Map([[name, { rows: [{ label: 'Up', value: '1' }, { label: 'Up', value: '2' }, { label: 'Down', value: '3' }] }]])
	const group = { widgets: [{ name }], own: {} }
	const wrapper = mount(ReadingSettings, { props: { group, title: 'Speed', cards, defaults: initial }, global, attachTo: document.body })
	wrapper.vm.open()
	await wrapper.vm.$nextTick()
	const lines = wrapper.findAll('.line')
	expect(lines).toHaveLength(1)
	expect(lines[0].get('input').element.disabled).toBe(false)
	await lines[0].get('input').setValue(false)
	expect(present(group.widgets, cards, wrapper.vm.draft).visible.map(row => row.label)).toEqual(['Up', 'Up'])
	wrapper.unmount()

	// with two rows, hiding one leaves the last: its checkbox goes off, un-hiding stays on
	const pair = new Map([[name, { rows: [{ label: 'A', value: '1' }, { label: 'B', value: '2' }] }]])
	const second = mount(ReadingSettings, { props: { group: { widgets: [{ name }], own: {} }, title: 'Speed', cards: pair, defaults: initial }, global, attachTo: document.body })
	second.vm.open()
	await second.vm.$nextTick()
	await second.get('.line input').setValue(false)
	expect(second.vm.draft.hidden).toEqual([JSON.stringify([name, 'A'])])
	expect(second.findAll('.line')[1].get('input').element.disabled).toBe(true)
	expect(second.findAll('.line')[0].get('input').element.disabled).toBe(false)
	second.unmount()
})

it('drops hidden ids the API no longer delivers when saving, so the hide takes effect', async () => {
	const name = 'custom:aaaaaaaa'
	const cards = new Map([[name, { rows: [{ label: 'A', value: '1' }, { label: 'B', value: '2' }] }]])
	const a = JSON.stringify([name, 'A'])
	const group = { widgets: [{ name }], own: { hidden: [JSON.stringify([name, 'Gone'])] } }
	const wrapper = mount(ReadingSettings, { props: { group, title: 'Speed', cards, defaults: initial }, global, attachTo: document.body })
	wrapper.vm.open()
	await wrapper.vm.$nextTick()
	await wrapper.get('.line input').setValue(false)
	await wrapper.get('form').trigger('submit')
	const [draft] = wrapper.emitted('save')[0]
	expect(draft.hidden).toEqual([a])
	expect(present(group.widgets, cards, draft).visible.map(row => row.label)).toEqual(['B'])
	wrapper.unmount()

	// control: without a stale id the hide works as before
	const clean = mount(ReadingSettings, { props: { group: { widgets: [{ name }], own: {} }, title: 'Speed', cards, defaults: initial }, global, attachTo: document.body })
	clean.vm.open()
	await clean.vm.$nextTick()
	await clean.get('.line input').setValue(false)
	await clean.get('form').trigger('submit')
	const [saved] = clean.emitted('save')[0]
	expect(saved.hidden).toEqual([a])
	expect(present([{ name }], cards, saved).visible.map(row => row.label)).toEqual(['B'])
	clean.unmount()
})

it('drops a hidden id on a repeated row too, and the hide of a unique row then takes effect', async () => {
	const name = 'custom:aaaaaaaa'
	const cards = new Map([[name, { rows: [{ label: 'Up', value: '1' }, { label: 'Up', value: '2' }, { label: 'Down', value: '3' }] }]])
	const down = JSON.stringify([name, 'Down'])
	// the stale id is the repeated Up row's, which the editor cannot toggle at all
	const group = { widgets: [{ name }], own: { hidden: [JSON.stringify([name, 'Up'])] } }
	const wrapper = mount(ReadingSettings, { props: { group, title: 'Speed', cards, defaults: initial }, global, attachTo: document.body })
	wrapper.vm.open()
	await wrapper.vm.$nextTick()
	await wrapper.get('.line input').setValue(false)
	await wrapper.get('form').trigger('submit')
	const [draft] = wrapper.emitted('save')[0]
	expect(draft.hidden).toEqual([down])
	const model = present(group.widgets, cards, draft)
	expect(model.stale).toBe(false)
	expect(model.visible.map(row => row.label)).toEqual(['Up', 'Up'])
	wrapper.unmount()
})
