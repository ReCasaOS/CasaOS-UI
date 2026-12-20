// @vitest-environment happy-dom

import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '@/plugins/i18n'
import DesktopWidgets from './DesktopWidgets.vue'

vi.mock('@/assets/lang', () => ({ default: { en_us: { '{n} more': '{n} more' } } }))
vi.mock('@/service/apiWidgets', () => ({
	listWidgets: vi.fn(async () => ({ widgets: ['aaaaaaaa', 'bbbbbbbb', 'cccccccc', 'dddddddd'].map(id => ({ id, recipe: { name: `W-${id[0]}` } })) })),
	widgetCard: vi.fn(async () => ({ title: 'x', rows: [] })),
}))
// a card as ModuleCard gives it: a panel's slot gets one row, a widget is drawn as a plain block
vi.mock('@/components/moduleCards/ModuleCard.vue', () => ({ default: {
	name: 'ModuleCard',
	props: ['module', 'source', 'variant'],
	emits: ['gone', 'loaded'],
	template: `<slot v-if="variant === 'panel'" :card="{ title: module.title, icon: 'x', rows: [{ label: 'Rate', value: '6,70', level: 'ok' }] }" />
		<div v-else class="card-stub" @click="$emit('gone', module.name)">{{ module.title }}</div>`,
} }))
vi.mock('@/components/weather/WeatherWidget.vue', () => ({ default: { name: 'WeatherWidget', template: '<span class="weather-stub" />' } }))

const { listWidgets } = await import('@/service/apiWidgets')
const name = id => `custom:${id.repeat(8)}`

let target
beforeEach(() => {
	// DesktopRoot's place under the clock
	target = document.createElement('div')
	target.id = 'dk-chips'
	document.body.appendChild(target)
	localStorage.setItem('user', JSON.stringify({ username: 'anna' }))
})
afterEach(() => {
	target.remove()
})

async function widgets({ isAdmin = true, saved = [], read, write } = {}) {
	let box = saved
	const getCustomStorage = vi.fn(read || (async () => ({ status: 200, data: { success: 200, data: box } })))
	const setCustomStorage = vi.fn(write || (async (_key, data) => {
		box = data
		return { data: { success: 200, data } }
	}))
	const toast = vi.fn()
	const wrapper = mount(DesktopWidgets, {
		attachTo: document.body,
		global: {
			plugins: [Buefy, i18n],
			mocks: {
				$store: { getters: { isAdmin }, state: { roleConfirmed: true, user: { username: 'anna' } } },
				$EventBus: { $on: vi.fn(), $off: vi.fn() },
				$api: { users: { getCustomStorage, setCustomStorage } },
				$buefy: { toast: { open: toast } },
			},
		},
	})
	await flushPromises()
	return { wrapper, getCustomStorage, setCustomStorage, toast, saved: () => box }
}
const chipNames = () => [...target.querySelectorAll('.dk-chips-box .dk-chip-drop:not(.is-folded) .dk-chip .dk-chip-name')].map(el => el.textContent.trim())
const cardNames = wrapper => wrapper.findAll('.card-stub').map(card => card.text())

describe('the API widgets on the desktop', () => {
	it('draws the cards in the saved order, without the hidden ones, and the compact ones as chips under the clock', async () => {
		const saved = [
			{ name: name('c'), show: true },
			{ name: name('a'), show: true, size: 'compact' },
			{ name: name('b'), show: false },
			{ name: name('d'), show: true, size: 'compact' },
		]
		const { wrapper } = await widgets({ saved })
		expect(cardNames(wrapper)).toEqual(['W-c'])
		expect(chipNames()).toEqual(['W-a', 'W-d'])
		expect(target.querySelector('.weather-stub')).not.toBeNull()
		// the desktop keeps a column free of icons for the cards only
		expect(wrapper.emitted('count').at(-1)).toEqual([1])
		wrapper.unmount()
	})

	it('reads a choice saved before chips existed: every shown widget a card', async () => {
		const { wrapper } = await widgets({ saved: [{ name: name('b'), show: true }, { name: name('a'), show: true }] })
		expect(cardNames(wrapper)).toEqual(['W-b', 'W-a', 'W-c', 'W-d'])
		expect(chipNames()).toEqual([])
		wrapper.unmount()
	})

	it('shows no widget when the choice cannot be read, not to show one that was hidden', async () => {
		const { wrapper } = await widgets({
			read: async () => {
				throw new Error('offline')
			},
		})
		expect(cardNames(wrapper)).toEqual([])
		expect(chipNames()).toEqual([])
		wrapper.unmount()
	})

	it('takes an answer that does not say success for a failure, and an empty body for a choice never saved', async () => {
		const refused = await widgets({ read: async () => ({ status: 200, data: { success: 500, data: null } }) })
		expect(cardNames(refused.wrapper)).toEqual([])
		refused.wrapper.unmount()
		const never = await widgets({ read: async () => ({ status: 200, data: '' }) })
		expect(cardNames(never.wrapper)).toEqual(['W-a', 'W-b', 'W-c', 'W-d'])
		never.wrapper.unmount()
	})

	it('folds the chips that do not fit behind "+N"', async () => {
		const saved = ['a', 'b', 'c', 'd'].map(id => ({ name: name(id), show: true, size: 'compact' }))
		const { wrapper } = await widgets({ saved })
		// what measure() reads in a browser: each chip 100 px, room for two beside "+N"
		wrapper.vm.widths = Object.fromEntries(saved.map(entry => [entry.name, 100]))
		wrapper.vm.room = 260
		await flushPromises()
		expect(chipNames()).toEqual(['W-a', 'W-b'])
		const more = target.querySelector('.dk-chip.is-more')
		expect(more.textContent.trim()).toBe('+2')
		expect(more.getAttribute('aria-label')).toBe('2 more')
		expect(wrapper.vm.foldedChips.map(item => item.title)).toEqual(['W-c', 'W-d'])
		// the folded ones stay drawn, hidden, so that their width is measured before they come back
		expect(target.querySelectorAll('.dk-chips-box [data-chip]')).toHaveLength(4)
		expect(target.querySelectorAll('.dk-chips-box .is-folded[aria-hidden="true"]')).toHaveLength(2)
		// and the "+N" list gives each its details, from what its chip read
		const folded = [...target.querySelectorAll('.dk-chip-fold')]
		expect(folded.map(el => el.querySelector('summary .dk-chip-name').textContent.trim())).toEqual(['W-c', 'W-d'])
		expect(folded[0].querySelector('.is-line').textContent).toContain('Rate')
		expect(folded[0].querySelector('.is-line').textContent).toContain('6,70')
		// all of them again once there is room
		wrapper.vm.room = 1000
		await flushPromises()
		expect(chipNames()).toEqual(['W-a', 'W-b', 'W-c', 'W-d'])
		expect(target.querySelector('.dk-chip.is-more')).toBeNull()
		wrapper.unmount()
	})

	it('drops a widget whose card says it is gone', async () => {
		const { wrapper } = await widgets()
		await wrapper.find('.card-stub').trigger('click')
		expect(cardNames(wrapper)).toEqual(['W-b', 'W-c', 'W-d'])
		wrapper.unmount()
	})

	it('asks for the menu of a chip or a card, by the mouse or the keyboard', async () => {
		const { wrapper } = await widgets({ saved: [{ name: name('a'), show: true, size: 'compact' }] })
		target.querySelector('.dk-chips-box .dk-chip').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 40, clientY: 50 }))
		expect(wrapper.emitted('menu')[0]).toEqual([{ name: name('a'), compact: true }, { x: 40, y: 50 }])
		await wrapper.find('.dk-widget').trigger('keydown', { key: 'F10', shiftKey: true })
		expect(wrapper.emitted('menu')[1][0]).toEqual({ name: name('b'), compact: false })
		wrapper.unmount()
	})

	it('makes a card a chip, written over the choice the box has now, and the other way back', async () => {
		const { wrapper, saved } = await widgets({ saved: [{ name: 'module:virt', show: false }, { name: name('a'), show: true }] })
		await wrapper.vm.setSize(name('a'), true)
		await flushPromises()
		expect(saved()).toEqual([{ name: 'module:virt', show: false }, { name: name('a'), show: true, size: 'compact' }])
		expect(chipNames()).toEqual(['W-a'])
		expect(cardNames(wrapper)).toEqual(['W-b', 'W-c', 'W-d'])
		await wrapper.vm.setSize(name('a'), false)
		await flushPromises()
		expect(saved()[1]).toEqual({ name: name('a'), show: true })
		expect(chipNames()).toEqual([])
		wrapper.unmount()
	})

	it('changes nothing and says so when the choice cannot be saved', async () => {
		const { wrapper, toast } = await widgets({ write: async () => ({ data: { success: 500 } }) })
		await wrapper.vm.setSize(name('a'), true)
		await flushPromises()
		expect(toast).toHaveBeenCalledWith(expect.objectContaining({ type: 'is-danger' }))
		expect(chipNames()).toEqual([])
		wrapper.unmount()
	})

	it('writes nothing over a choice it cannot read', async () => {
		const { wrapper, setCustomStorage } = await widgets()
		wrapper.vm.$api.users.getCustomStorage = vi.fn(async () => ({ status: 200, data: { success: 500, data: null } }))
		await wrapper.vm.setSize(name('a'), true)
		expect(setCustomStorage).not.toHaveBeenCalled()
		wrapper.unmount()
	})

	it('shows nothing and asks nothing for another account', async () => {
		listWidgets.mockClear()
		const { wrapper } = await widgets({ isAdmin: false })
		expect(cardNames(wrapper)).toEqual([])
		expect(chipNames()).toEqual([])
		expect(listWidgets).not.toHaveBeenCalled()
		wrapper.unmount()
	})

	it('makes two changes one after the other: the second keeps the first', async () => {
		const { wrapper, saved } = await widgets({ saved: [{ name: name('a'), show: true }, { name: name('b'), show: true }] })
		wrapper.vm.setSize(name('a'), true)
		await wrapper.vm.setSize(name('b'), true)
		await flushPromises()
		expect(saved().map(entry => entry.size)).toEqual(['compact', 'compact'])
		wrapper.unmount()
	})

	it('writes nothing once the browser is signed in as someone else', async () => {
		const { wrapper, setCustomStorage, toast } = await widgets()
		localStorage.setItem('user', JSON.stringify({ username: 'bob' }))
		await wrapper.vm.setSize(name('a'), true)
		expect(setCustomStorage).not.toHaveBeenCalled()
		expect(toast).not.toHaveBeenCalled()
		wrapper.unmount()
	})

	it('makes the first chip of an account that never saved a choice', async () => {
		const { wrapper, setCustomStorage, toast } = await widgets({ read: async () => ({ status: 200, data: { success: 200, data: '' } }) })
		await wrapper.vm.setSize(name('a'), true)
		expect(setCustomStorage).toHaveBeenCalledWith('widgets_config', [{ name: name('a'), show: true, size: 'compact' }])
		expect(toast).not.toHaveBeenCalled()
		wrapper.unmount()
	})

	it('writes nothing over a choice that answers with something else than a list', async () => {
		const { wrapper, setCustomStorage } = await widgets({ read: async () => ({ status: 200, data: { success: 200, data: { name: 'x' } } }) })
		expect(cardNames(wrapper)).toEqual([])
		await wrapper.vm.setSize(name('a'), true)
		expect(setCustomStorage).not.toHaveBeenCalled()
		wrapper.unmount()
	})
})

it('passes an account placement to the phone without drawing desktop cards or weather', async () => {
	const { wrapper } = await widgets({ saved: [{ name: name('a'), app: 'photos' }] })
	await wrapper.setProps({ phone: true, targets: new Set(['photos']) })
	expect(wrapper.emitted('readings').at(-1)[0].get('photos').widgets[0].name).toBe(name('a'))
	expect(cardNames(wrapper)).toEqual([])
	expect(target.querySelector('.weather-stub')).toBeNull()
	wrapper.unmount()
})
