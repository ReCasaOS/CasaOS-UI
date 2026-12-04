// @vitest-environment happy-dom

import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import en from '@/assets/lang/en_US.json'
import fr from '@/assets/lang/fr_FR.json'
import { deleteGlobal, listGlobals, setGlobal } from '@/service/globals'
import GlobalVariablesModal from './GlobalVariablesModal.vue'
import source from './GlobalVariablesModal.vue?raw'

// the name rule is the real one: only the calls to the box are replaced
vi.mock('@/service/globals', async original => ({ ...(await original()), listGlobals: vi.fn(), setGlobal: vi.fn(), deleteGlobal: vi.fn() }))

const app = (name, status = 'running', app_type = 'v2app') => ({ name, status, app_type })

let confirm
let toast
let getAppGrid
async function open(grid = [app('immich'), app('jellyfin'), app('old', 'exited'), app('adopted', 'running', 'container')]) {
	getAppGrid = typeof grid === 'function' ? grid : vi.fn(() => Promise.resolve({ data: { data: grid } }))
	const wrapper = mount(GlobalVariablesModal, {
		global: {
			plugins: [Buefy],
			mocks: {
				$t: (key, params) => (params ? key.replace(/\{(\w+)\}/g, (_, k) => params[k]) : key),
				$openAPI: { appGrid: { getAppGrid } },
				$buefy: { dialog: { confirm }, toast: { open: toast } },
			},
		},
	})
	await flushPromises()
	return wrapper
}

async function fill(wrapper, key, value) {
	await wrapper.find('[data-globals-add]').trigger('click')
	await wrapper.find('[data-globals-key]').setValue(key)
	await wrapper.find('[data-globals-value]').setValue(value)
	await wrapper.find('[data-globals-form]').trigger('submit')
	await flushPromises()
}

beforeEach(() => {
	confirm = vi.fn()
	toast = vi.fn()
	listGlobals.mockReset().mockResolvedValue([{ key: 'OPENAI_API_KEY', value: 'sk-secret' }, { key: 'TZ', value: 'Europe/Paris' }])
	setGlobal.mockReset().mockResolvedValue({})
	deleteGlobal.mockReset().mockResolvedValue({})
})

describe('the global variables settings', () => {
	it('lists the names with their values hidden, and shows one value on request', async () => {
		const wrapper = await open()
		expect(wrapper.findAll('[data-global-name]').map(n => n.text())).toEqual(['OPENAI_API_KEY', 'TZ'])
		expect(wrapper.text()).not.toContain('sk-secret')

		await wrapper.find('[data-global="OPENAI_API_KEY"] [data-global-reveal]').trigger('click')
		expect(wrapper.find('[data-global="OPENAI_API_KEY"] [data-global-value]').text()).toBe('sk-secret')
		expect(wrapper.text()).not.toContain('Europe/Paris')
	})

	it('refuses a name the screen does not take, and one that exists, before it asks anything of the box', async () => {
		const wrapper = await open()
		await fill(wrapper, '2FAST', 'x')
		expect(wrapper.text()).toContain('Letters, digits and _ only, and no digit first.')

		await wrapper.find('[data-globals-key]').setValue('TZ')
		await wrapper.find('[data-globals-form]').trigger('submit')
		await flushPromises()
		expect(wrapper.text()).toContain('A variable of this name exists already: edit it.')
		expect(getAppGrid).not.toHaveBeenCalled()
		expect(confirm).not.toHaveBeenCalled()
		expect(setGlobal).not.toHaveBeenCalled()
	})

	it('says how many running apps restart before it saves, and saves on a yes', async () => {
		const wrapper = await open()
		await fill(wrapper, 'PUID', '1000')
		expect(setGlobal).not.toHaveBeenCalled()
		// the stopped app and the container no app owns are not counted
		expect(confirm.mock.calls[0][0].message).toBe('2 running apps restart to take the change.')

		listGlobals.mockResolvedValue([{ key: 'PUID', value: '1000' }])
		await confirm.mock.calls[0][0].onConfirm()
		await flushPromises()
		expect(setGlobal).toHaveBeenCalledWith('PUID', '1000')
		expect(toast.mock.calls[0][0].message).toBe('Saved. The apps restart in the background.')
		expect(wrapper.findAll('[data-global-name]').map(n => n.text())).toEqual(['PUID'])
		expect(wrapper.find('[data-globals-form]').exists()).toBe(false)
	})

	it('saves without a question when no app runs', async () => {
		const wrapper = await open([app('old', 'exited')])
		await fill(wrapper, 'PUID', '1000')
		expect(confirm).not.toHaveBeenCalled()
		expect(setGlobal).toHaveBeenCalledWith('PUID', '1000')
		expect(toast.mock.calls[0][0].message).toBe('Saved.')
	})

	it('still warns, without a number, when the apps could not be counted', async () => {
		const wrapper = await open(vi.fn(() => Promise.reject(new Error('502'))))
		await fill(wrapper, 'PUID', '1000')
		expect(confirm.mock.calls[0][0].message).toBe('The apps that run restart to take the change.')
		expect(setGlobal).not.toHaveBeenCalled()
	})

	it('edits a value under the name it has, which cannot be changed', async () => {
		const wrapper = await open([app('immich')])
		await wrapper.find('[data-global="TZ"] [data-global-edit]').trigger('click')
		expect(wrapper.find('[data-globals-key]').element.disabled).toBe(true)
		await wrapper.find('[data-globals-value]').setValue('UTC')
		await wrapper.find('[data-globals-form]').trigger('submit')
		await flushPromises()
		expect(confirm.mock.calls[0][0].message).toBe('1 running app restarts to take the change.')
		await confirm.mock.calls[0][0].onConfirm()
		expect(setGlobal).toHaveBeenCalledWith('TZ', 'UTC')
	})

	it('asks before it deletes, with the name escaped, and deletes on a yes', async () => {
		listGlobals.mockResolvedValue([{ key: '<b>x</b>', value: '1' }])
		const wrapper = await open()
		await wrapper.find('[data-global-delete]').trigger('click')
		await flushPromises()
		expect(deleteGlobal).not.toHaveBeenCalled()
		expect(confirm.mock.calls[0][0].message).toBe('Delete the variable &lt;b&gt;x&lt;/b&gt;? 2 running apps restart to take the change.')

		await confirm.mock.calls[0][0].onConfirm()
		await flushPromises()
		expect(deleteGlobal).toHaveBeenCalledWith('<b>x</b>')
	})

	it('says why the box refused, and keeps the form open', async () => {
		setGlobal.mockRejectedValue(Object.assign(new Error('400'), { response: { data: { message: 'the value no line break' } } }))
		const wrapper = await open([])
		await fill(wrapper, 'PUID', '1000')
		expect(wrapper.find('[data-globals-error]').text()).toBe('The change could not be saved: the value no line break')
		expect(wrapper.find('[data-globals-form]').exists()).toBe(true)
		expect(toast).not.toHaveBeenCalled()
	})

	it('does not call a saved change unsaved when the list cannot be read again', async () => {
		const wrapper = await open([])
		listGlobals.mockRejectedValue(new Error('Network Error'))
		await fill(wrapper, 'PUID', '1000')
		expect(toast.mock.calls[0][0].message).toBe('Saved.')
		expect(wrapper.find('[data-globals-error]').text()).toBe('The variables could not be loaded: Network Error')
	})

	it('says a list that could not be read, and offers nothing to change', async () => {
		listGlobals.mockRejectedValue(new Error('Network Error'))
		const wrapper = await open()
		expect(wrapper.find('[data-globals-error]').text()).toBe('The variables could not be loaded: Network Error')
		expect(wrapper.find('[data-globals-add]').exists()).toBe(false)
	})

	it('has every sentence in English and in French', () => {
		const keys = [...source.matchAll(/\$t\((?:[^'()]*\? )?'((?:[^'\\]|\\.)+)'(?: : '((?:[^'\\]|\\.)+)')?/g)].flatMap(m => [m[1], m[2]]).filter(Boolean)
		expect(keys.length).toBeGreaterThan(15)
		for (const key of keys) {
			expect(en[key], key).toBe(key)
			expect(fr[key], key).toBeTruthy()
		}
	})
})
