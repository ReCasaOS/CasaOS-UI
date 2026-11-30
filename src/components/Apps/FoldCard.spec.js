// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import FoldCard from './FoldCard.vue'

function card(props = {}) {
	return mount(FoldCard, {
		props: { name: 'Network', icon: 'lan', summary: 'bridge · 8096', ...props },
		slots: { default: '<input class="inside">', side: '<input class="beside" type="checkbox">' },
		global: { stubs: { 'b-icon': true } },
	})
}

describe('a card that folds', () => {
	it('keeps its content in the page when folded, hidden: its fields are still saved and checked', () => {
		const wrapper = card({ open: false })
		const button = wrapper.find('button')
		const body = wrapper.find(`#${button.attributes('aria-controls')}`)
		expect(body.find('.inside').exists()).toBe(true)
		expect(body.attributes('style')).toContain('display: none')
		expect(button.attributes('aria-expanded')).toBe('false')
	})

	it('asks to fold or open from its name, says what it holds and names what it controls', async () => {
		const wrapper = card({ open: true })
		const button = wrapper.find('button')
		expect(button.text()).toContain('Network')
		expect(button.text()).toContain('bridge · 8096')
		expect(button.attributes('aria-expanded')).toBe('true')
		expect(wrapper.find(`#${button.attributes('aria-controls')}`).find('.inside').exists()).toBe(true)
		await button.trigger('click')
		expect(wrapper.emitted('update:open')).toEqual([[false]])
	})

	it('holds no other control inside its folding button: a switch stands beside it', () => {
		const wrapper = card()
		expect(wrapper.find('button').find('input').exists()).toBe(false)
		expect(wrapper.find('.beside').exists()).toBe(true)
	})

	it('says on its head that something inside needs a look', () => {
		expect(card({ tone: 'is-bad' }).find('.fold-card').classes()).toContain('is-flagged')
		expect(card({ tone: 'is-warn' }).find('._tile').classes()).toContain('is-warn')
		// folded with nothing to say, the tile is plain
		expect(card({ open: false }).find('._tile').classes()).toContain('is-plain')
	})

	it('shows a short word beside its name, outside the folding button, and reads it with the button', () => {
		const wrapper = card({ chip: { text: '1 field to correct', tone: 'is-bad' } })
		const button = wrapper.find('button')
		const chip = wrapper.find('._chip')
		expect(chip.text()).toBe('1 field to correct')
		expect(chip.classes()).toContain('is-bad')
		expect(button.find('._chip').exists()).toBe(false)
		expect(button.attributes('aria-describedby').split(' ')).toContain(chip.attributes('id'))
		expect(card().find('._chip').exists()).toBe(false)
	})
})
