// @vitest-environment happy-dom

import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { createI18n } from 'vue-i18n'
import ProcessesPage from './ProcessesPage.vue'

vi.mock('@/assets/lang', () => ({ default: { en_us: {} } }))

const i18n = createI18n({ legacy: true, locale: 'en_us', missingWarn: false, fallbackWarn: false, messages: { en_us: {} } })
const jellyfin = { ref: 'jellyfin', title: 'Jellyfin', kind: 'app', status: 'running', icon: '' }
const beszel = { ref: 'beszel', title: 'Beszel', kind: 'app', status: 'stopped', icon: '' }
const items = [
	{ id: 'j1', kind: 'app-container', app: 'jellyfin', name: 'jellyfin / app', state: 'running', cpu_percent: 40, memory_used: 512 * 1048576 },
	{ id: 'j2', kind: 'app-container', app: 'jellyfin', name: 'jellyfin / db', state: 'running', cpu_percent: 0, memory_used: 64 * 1048576 },
]
const sample = { cpu: { percent: 12, cores: 4 }, mem: { percent: 37, total: 8 * 1073741824 } }

function page(props = {}) {
	return mount(ProcessesPage, {
		props: { items, catalog: [jellyfin, beszel], sample, cores: 4, memTotal: 8 * 1073741824, busy: { restarting: new Set(), updating: new Set() }, canWrite: true, loaded: true, ...props },
		global: { plugins: [i18n], stubs: { AppTile: true } },
	})
}
const names = wrapper => wrapper.findAll('.tm-row .tm-title').map(cell => cell.text())

describe('the Task Manager\'s Processes page', () => {
	it('lists the apps with the box\'s totals in the headings', () => {
		const wrapper = page()
		expect(names(wrapper)).toEqual(['Beszel', 'Jellyfin'])
		expect(wrapper.findAll('.tm-total').map(cell => cell.text())).toEqual(['12%', '37%'])
		expect(wrapper.find('.tm-group').text()).toContain('Apps')
	})

	it('offers Start, End task and Restart only for an app the box can do them to', async () => {
		const actions = wrapper => wrapper.findAll('.tm-act').slice(1).map(button => [button.text(), button.attributes('disabled') === undefined])
		// a git app no deployment gave a container: as its menu, no Start
		const gitOnly = { ...beszel, raw: { name: 'beszel', git: { deployed: false } } }
		const wrapper = page({ catalog: [jellyfin, { ...gitOnly, status: '' }] })
		await wrapper.findAll('.tm-row').find(row => row.text().includes('Beszel')).trigger('click')
		expect(actions(wrapper)).toEqual([['Restart', false], ['End task', false]])
		// a deployed v2 app keeps them
		await wrapper.findAll('.tm-row').find(row => row.text().includes('Jellyfin')).trigger('click')
		expect(actions(wrapper)).toEqual([['Restart', true], ['End task', true]])
	})

	it('says a list the box did not give, not that nothing runs', () => {
		const wrapper = page({ items: [], catalog: [], failed: true })
		expect(wrapper.find('.tm-failed').exists()).toBe(true)
		expect(wrapper.find('.tm-empty').exists()).toBe(false)
		expect(page({ items: [], catalog: [] }).find('.tm-empty').text()).toBe('Nothing is running.')
	})

	it('opens an app\'s containers under it', async () => {
		const wrapper = page()
		await wrapper.find('.tm-twist').trigger('click')
		expect(wrapper.findAll('.tm-row.is-child .tm-title').map(cell => cell.text())).toEqual(['app', 'db'])
	})

	it('sorts by memory, most first, when its heading is clicked', async () => {
		const wrapper = page()
		await wrapper.findAll('.tm-th')[3].trigger('click')
		expect(names(wrapper)).toEqual(['Jellyfin', 'Beszel'])
	})

	it('ends, starts and restarts the app chosen', async () => {
		const wrapper = page()
		const rows = wrapper.findAll('.tm-row')
		await rows[1].trigger('click')
		const end = wrapper.findAll('.tm-act').find(button => button.text() === 'End task')
		await end.trigger('click')
		expect(wrapper.emitted('manage')).toEqual([[jellyfin, 'stop']])
		await wrapper.findAll('.tm-act').find(button => button.text() === 'Restart').trigger('click')
		expect(wrapper.emitted('manage')[1]).toEqual([jellyfin, 'restart'])
		await rows[0].trigger('click')
		await wrapper.findAll('.tm-act').find(button => button.text() === 'Start').trigger('click')
		expect(wrapper.emitted('manage')[2]).toEqual([beszel, 'start'])
	})

	it('opens an app at a double-click and asks for its menu at a right-click', async () => {
		const wrapper = page()
		const row = wrapper.findAll('.tm-row')[1]
		await row.trigger('dblclick')
		expect(wrapper.emitted('open')).toEqual([[jellyfin]])
		await row.trigger('contextmenu', { clientX: 5, clientY: 6 })
		expect(wrapper.emitted('menu')).toEqual([[jellyfin, { x: 5, y: 6 }]])
	})

	it('finds by name, and offers no controls to an account that may not manage apps', async () => {
		const wrapper = page({ canWrite: false })
		expect(wrapper.find('.tm-actions').exists()).toBe(false)
		await wrapper.find('.tm-search').setValue('bes')
		expect(names(wrapper)).toEqual(['Beszel'])
	})
})
