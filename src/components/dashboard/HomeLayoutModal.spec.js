// @vitest-environment happy-dom

import { mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { describe, expect, it } from 'vitest'
import en from '@/assets/lang/en_US.json'
import fr from '@/assets/lang/fr_FR.json'
import pt from '@/assets/lang/pt_BR.json'
import { cardRules, homeLayout } from './homeLayout'
import HomeLayoutModal from './HomeLayoutModal.vue'

const names = ['home:cpu', 'home:mem', 'home:storage', 'home:net', 'home:backup', 'home:attention', 'home:fleet', 'module:scan', 'custom:ab12cd34']
// the cards as the strip hands them: the layout, and what the window says of each
const cards = saved => homeLayout(saved, names).map(card => ({ ...card, title: card.name.split(':')[1], icon: 'harddisk', zones: cardRules(card.name).zones, pinned: Boolean(cardRules(card.name).pinned) }))

function open(saved = [], props = {}) {
	return mount(HomeLayoutModal, {
		props: { cards: cards(saved), order: names, ...props },
		attachTo: document.body,
		global: {
			plugins: [Buefy],
			mocks: { $t: (key, params) => (params ? key.replace(/\{(\w+)\}/g, (_, k) => params[k]) : key) },
		},
	})
}
const rows = (wrapper, zone) => wrapper.findAll(`[data-zone="${zone}"] [data-card]`).map(row => row.attributes('data-card'))
const row = (wrapper, name) => wrapper.find(`[data-card="${name}"]`)
const saved = wrapper => wrapper.emitted('save').at(-1)[0]

describe('the window of the home layout', () => {
	it('lists the drives to show, and hands back the ones hidden only when they changed (CasaOS#354)', async () => {
		const drives = [{ id: 'RTL9210|sda', label: 'RTL9210' }, { id: 'WD Red|sdb', label: 'WD Red' }]
		const wrapper = open([], { drives, hiddenDrives: ['RTL9210|sda'] })
		const boxes = wrapper.findAll('input[data-drive]')
		expect(boxes.map(box => box.element.checked)).toEqual([false, true])
		await wrapper.get('[data-save]').trigger('click')
		expect(saved(wrapper).hiddenDrives).toBeUndefined()
		await boxes[0].setValue(true)
		await boxes[1].setValue(false)
		await wrapper.get('[data-save]').trigger('click')
		expect(saved(wrapper).hiddenDrives).toEqual(['WD Red|sdb'])
		wrapper.unmount()
	})

	it('renames a drive with the pencil, and hands the names back only when they changed (CasaOS#354)', async () => {
		const drives = [{ id: 'SN1', ids: ['SN1', 'RTL9210|sda'], label: 'RTL9210', automatic: 'Backup' }, { id: 'SN2', ids: ['SN2', 'WD Red|sdb'], label: 'WD Red', automatic: 'WD Red' }]
		const wrapper = open([], { drives, hiddenDrives: ['RTL9210|sda'], driveNames: { SN2: 'Photos' } })
		expect(wrapper.findAll('[data-drives] label').map(label => label.text())).toEqual(['Backup', 'Photos'])
		// the id of v0.5.348 is read as the drive's id of today
		expect(wrapper.findAll('input[data-drive]').map(box => box.element.checked)).toEqual([false, true])
		await wrapper.get('[data-save]').trigger('click')
		expect(saved(wrapper).driveNames).toBeUndefined()
		await wrapper.findAll('button[data-drive-edit]')[0].trigger('click')
		expect(wrapper.get('input[data-drive-name]').attributes('placeholder')).toBe('Backup')
		await wrapper.get('input[data-drive-name]').setValue('Offsite')
		await wrapper.get('input[data-drive-name]').trigger('keydown', { key: 'Enter' })
		await wrapper.findAll('button[data-drive-edit]')[1].trigger('click')
		await wrapper.get('input[data-drive-name]').setValue('')
		await wrapper.get('input[data-drive-name]').trigger('keydown', { key: 'Enter' })
		expect(wrapper.findAll('[data-drives] label').map(label => label.text())).toEqual(['Offsite', 'WD Red'])
		await wrapper.get('[data-save]').trigger('click')
		expect(saved(wrapper).driveNames).toEqual({ SN1: 'Offsite' })
		expect(saved(wrapper).hiddenDrives).toEqual(['SN1'])
		wrapper.unmount()
	})

	it('reads a name kept under an older id of the drive, and writes it under the id of today', async () => {
		const drives = [{ id: 'SN1', ids: ['SN1', 'RTL9210|sda'], label: 'RTL9210', automatic: 'RTL9210' }]
		const wrapper = open([], { drives, driveNames: { 'RTL9210|sda': 'Photos' } })
		expect(wrapper.find('[data-drives] label').text()).toBe('Photos')
		await wrapper.get('[data-save]').trigger('click')
		expect(saved(wrapper).driveNames).toEqual({ SN1: 'Photos' })
		wrapper.unmount()
	})

	it('has no list of drives for a box that lists none', () => {
		expect(open().find('[data-drives]').exists()).toBe(false)
	})

	it('skips assigned widgets when moving one visible card up', async () => {
		const order = ['home:attention', 'custom:ab12cd34', 'home:fleet'].map(name => ({ name, show: true }))
		const wrapper = open(order, { targets: { 'custom:ab12cd34': 'photos' } })
		await row(wrapper, 'home:fleet').get('[data-move="up"]').trigger('click')
		expect(rows(wrapper, 'side').slice(0, 2)).toEqual(['home:fleet', 'home:attention'])
		await wrapper.get('[data-save]').trigger('click')
		expect(saved(wrapper).targets['custom:ab12cd34']).toBe('photos')
		wrapper.unmount()
	})

	it('places an API widget on a Compose app and restores standalone placement', async () => {
		const name = 'custom:ab12cd34'
		const wrapper = open([], { apps: [{ name: 'photos', title: 'Immich' }] })
		await row(wrapper, name).get('select').setValue('app:photos')
		expect(rows(wrapper, 'apps')).toEqual([name])
		expect(rows(wrapper, 'side')).not.toContain(name)
		await row(wrapper, name).get('select').setValue('below')
		expect(rows(wrapper, 'apps')).toEqual([])
		expect(rows(wrapper, 'below')).toContain(name)
		await wrapper.get('[data-save]').trigger('click')
		expect(saved(wrapper).targets[name]).toBe('')
		wrapper.unmount()
	})

	it('lists the cards by zone, in their order, with the hidden ones apart', () => {
		const wrapper = open([{ name: 'home:mem', show: false }, { name: 'custom:ab12cd34', show: true, size: 'compact' }, { name: 'module:scan', show: true, zone: 'below' }])
		expect(rows(wrapper, 'bar')).toEqual(['custom:ab12cd34'])
		expect(rows(wrapper, 'top')).toEqual(['home:cpu', 'home:storage', 'home:net', 'home:backup'])
		expect(rows(wrapper, 'side')).toEqual(['home:attention', 'home:fleet'])
		expect(rows(wrapper, 'below')).toEqual(['module:scan'])
		expect(rows(wrapper, 'hidden')).toEqual(['home:mem'])
		wrapper.unmount()
	})

	it('says a zone is empty, and has no card of hidden ones when none is', () => {
		const wrapper = open()
		expect(wrapper.find('[data-zone="bar"] [data-zone-empty]').exists()).toBe(true)
		expect(wrapper.find('[data-zone="below"] [data-zone-empty]').exists()).toBe(true)
		expect(wrapper.find('[data-zone="hidden"]').exists()).toBe(false)
		wrapper.unmount()
	})

	it('offers each card the zones it may go to, and no way to hide what needs attention', () => {
		const wrapper = open()
		const zones = name => row(wrapper, name).findAll('option').map(option => option.attributes('value'))
		expect(zones('home:cpu')).toEqual(['top', 'side', 'below'])
		expect(zones('home:fleet')).toEqual(['side', 'below'])
		expect(zones('custom:ab12cd34')).toEqual(['bar', 'side', 'below'])
		expect(row(wrapper, 'home:attention').find('[data-hide]').exists()).toBe(false)
		expect(row(wrapper, 'home:attention').find('[data-pinned]').attributes('aria-label')).toBe('This card cannot be hidden')
		expect(row(wrapper, 'home:fleet').find('[data-hide]').attributes('aria-label')).toBe('Hide fleet')
		wrapper.unmount()
	})

	it('moves a card up and down in its zone, the ends having nowhere to go, and keeps the focus on the card', async () => {
		const wrapper = open()
		expect(row(wrapper, 'home:cpu').find('[data-move="up"]').attributes('disabled')).toBeDefined()
		expect(row(wrapper, 'home:backup').find('[data-move="down"]').attributes('disabled')).toBeDefined()
		await row(wrapper, 'home:storage').find('[data-move="up"]').trigger('click')
		expect(rows(wrapper, 'top')).toEqual(['home:cpu', 'home:storage', 'home:mem', 'home:net', 'home:backup'])
		await wrapper.vm.$nextTick()
		expect(document.activeElement).toBe(row(wrapper, 'home:storage').find('[data-move="up"]').element)
		// at the top the button that moved it is off: the focus goes to the one that still moves it
		await row(wrapper, 'home:storage').find('[data-move="up"]').trigger('click')
		await wrapper.vm.$nextTick()
		expect(rows(wrapper, 'top')[0]).toBe('home:storage')
		expect(document.activeElement).toBe(row(wrapper, 'home:storage').find('[data-move="down"]').element)
		wrapper.unmount()
	})

	it('moves a card to another zone, hides one and shows it again, and writes nothing before Save', async () => {
		const wrapper = open()
		await row(wrapper, 'home:storage').find('select').setValue('side')
		// the row is drawn again in another card of the window: the focus goes with it, on the same control
		await wrapper.vm.$nextTick()
		expect(document.activeElement).toBe(row(wrapper, 'home:storage').find('select').element)
		expect(row(wrapper, 'home:storage').find('select').attributes('aria-label')).toBe('Where storage goes')
		await row(wrapper, 'custom:ab12cd34').find('select').setValue('bar')
		await row(wrapper, 'home:net').find('[data-hide]').trigger('click')
		expect(rows(wrapper, 'side')).toEqual(['home:attention', 'home:fleet', 'module:scan', 'home:storage'])
		expect(rows(wrapper, 'bar')).toEqual(['custom:ab12cd34'])
		expect(rows(wrapper, 'hidden')).toEqual(['home:net'])
		await wrapper.vm.$nextTick()
		expect(document.activeElement).toBe(row(wrapper, 'home:net').find('[data-show]').element)
		await row(wrapper, 'home:net').find('[data-show]').trigger('click')
		expect(rows(wrapper, 'top')).toEqual(['home:cpu', 'home:mem', 'home:net', 'home:backup'])
		expect(wrapper.emitted('save')).toBeUndefined()

		await wrapper.find('[data-save]').trigger('click')
		const { layout, searchBar } = saved(wrapper)
		expect(layout.filter(card => card.zone !== cardRules(card.name).zone)).toEqual([{ name: 'home:storage', show: true, zone: 'side' }, { name: 'custom:ab12cd34', show: true, zone: 'bar' }])
		expect(layout.every(card => card.show)).toBe(true)
		expect(searchBar).toBe(true)
		// then it closes
		expect(wrapper.emitted('close')).toHaveLength(1)
		wrapper.unmount()
	})

	it('closes without a choice on Cancel, and hands the search bar switch back with the layout', async () => {
		const cancelled = open()
		await row(cancelled, 'home:net').find('[data-hide]').trigger('click')
		await cancelled.find('[data-cancel]').trigger('click')
		expect(cancelled.emitted('save')).toBeUndefined()
		expect(cancelled.emitted('close')).toHaveLength(1)
		cancelled.unmount()

		const wrapper = open([], { searchBar: true })
		await wrapper.find('[data-search-bar] input').setValue(false)
		await wrapper.find('[data-save]').trigger('click')
		expect(saved(wrapper).searchBar).toBe(false)
		wrapper.unmount()
	})

	it('goes back to the home of before any choice, and offers it only when there is something to undo', async () => {
		const wrapper = open([{ name: 'home:net', show: true }, { name: 'home:mem', show: false }, { name: 'module:scan', show: true, zone: 'below' }, { name: 'custom:ab12cd34', show: true, size: 'compact' }])
		expect(wrapper.find('[data-reset]').attributes('disabled')).toBeUndefined()
		await wrapper.find('[data-reset]').trigger('click')
		expect(rows(wrapper, 'top')).toEqual(['home:cpu', 'home:mem', 'home:storage', 'home:net', 'home:backup'])
		expect(rows(wrapper, 'side')).toEqual(['home:attention', 'home:fleet', 'module:scan', 'custom:ab12cd34'])
		expect(rows(wrapper, 'bar')).toEqual([])
		expect(wrapper.find('[data-zone="hidden"]').exists()).toBe(false)
		expect(wrapper.find('[data-reset]').attributes('disabled')).toBeDefined()
		// the button is off: the focus is on Save, not lost
		await wrapper.vm.$nextTick()
		expect(document.activeElement).toBe(wrapper.find('[data-save]').element)
		wrapper.unmount()

		// two cards of modules in another order alone are something to undo
		const reordered = open([{ name: 'custom:ab12cd34', show: true }, { name: 'module:scan', show: true }])
		expect(rows(reordered, 'side')).toEqual(['home:attention', 'home:fleet', 'custom:ab12cd34', 'module:scan'])
		await reordered.find('[data-reset]').trigger('click')
		expect(rows(reordered, 'side')).toEqual(['home:attention', 'home:fleet', 'module:scan', 'custom:ab12cd34'])
		reordered.unmount()
	})

	it('cannot save over a choice that could not be read, and says so', () => {
		const wrapper = open([], { unread: true })
		expect(wrapper.find('[data-layout-unread]').exists()).toBe(true)
		expect(wrapper.find('[data-save]').attributes('disabled')).toBeDefined()
		const read = open()
		expect(read.find('[data-layout-unread]').exists()).toBe(false)
		read.unmount()
		wrapper.unmount()
	})

	it('has every text of its own in the three languages', () => {
		const keys = ['App tiles', 'Customize the dashboard', 'Choose where each card goes, in which order, and the ones you do not want. Nothing changes before you save.', 'The dashboard\'s settings could not be read: the layout cannot be saved for now.', 'Top bar', 'Top row', 'Left column', 'Under the apps', 'Hidden cards', 'Chips beside the bell: API widgets only.', 'The measures of the box and of its backups.', 'As many columns as the width gives.', 'No card here', 'Where {name} goes', 'Move {name} up', 'Move {name} down', 'Hide {name}', 'Show {name}', 'This card cannot be hidden', 'Reset to the default layout', 'Show Search Bar', 'Show', 'Cancel', 'Save']
		for (const lang of [en, fr, pt])
			expect(keys.filter(key => !lang[key])).toEqual([])
		// a name keeps its place in a sentence
		for (const key of keys.filter(key => key.includes('{name}')))
			expect([fr[key], pt[key]].every(text => text.includes('{name}'))).toBe(true)
	})
})
