// @vitest-environment happy-dom

import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import StarredModal from '../modals/StarredModal.vue'
import { placesFrom, savePlace } from './places.js'
import TreeList from './TreeList.vue'

const listings = {
	'/': ['/DATA', '/media'],
	'/DATA': ['/DATA/Documents', '/DATA/Downloads', '/DATA/Gallery', '/DATA/Media'],
	'/media/disk': ['/media/disk/Films'],
}
let saved, shortcuts, opened
const answer = data => ({ data: { success: 200, data } })

function sidebar(filePanel = {}) {
	const store = {
		state: { currentPath: '/DATA', shortcutData: shortcuts },
		dispatch: vi.fn(async () => {}),
	}
	const api = {
		users: {
			getCustomStorage: vi.fn(async () => answer(saved)),
			setCustomStorage: vi.fn(async (_key, data) => answer(saved = data)),
		},
		folder: { getList: vi.fn(async path => answer({ content: (listings[path] || []).map(p => ({ path: p, is_dir: true, extensions: null })) })) },
		storage: { list: vi.fn(async () => answer([])) },
	}
	const wrapper = mount(TreeList, {
		global: {
			plugins: [Buefy],
			provide: { filePanel: { fileRootReady: true, rootPath: '/DATA', getFileList: vi.fn(), ...filePanel } },
			mocks: {
				$t: s => s,
				$store: store,
				$api: api,
				$EventBus: { $on: vi.fn() },
				$buefy: {
					modal: { open: vi.fn(options => (opened = { ...options, close: vi.fn() })) },
					toast: { open: vi.fn() },
				},
			},
		},
	})
	return { wrapper, api, store }
}
const row = (wrapper, name) => wrapper.findAll('.list-item').find(r => r.find('.one-line').text() === name)

beforeEach(() => {
	saved = ''
	shortcuts = []
	opened = null
})

describe('the home folders of the sidebar', () => {
	it('keeps only names that lead to an absolute path', () => {
		expect(placesFrom({ Media: '/media/disk', Gallery: 'x', Downloads: 3, Documents: '/' })).toEqual({ Media: '/media/disk' })
		for (const nothing of ['', null, undefined, [], ['/a'], 'x'])
			expect(placesFrom(nothing)).toEqual({})
	})

	it('are the default ones until one is changed, and only these can be', async () => {
		const { wrapper } = sidebar()
		await flushPromises()
		expect(wrapper.findAll('.list-item').map(r => r.find('.one-line').text())).toEqual(['Root', 'DATA', 'Documents', 'Downloads', 'Gallery', 'Media'])
		expect(wrapper.findAll('[data-edit]')).toHaveLength(4)
		expect(row(wrapper, 'DATA').find('[data-edit]').exists()).toBe(false)
		expect(row(wrapper, 'Media').find('[aria-label="Back to the default folder"]').exists()).toBe(false)
	})

	it('lead to the folder picked, then back to the default one', async () => {
		const { wrapper } = sidebar()
		await flushPromises()
		await row(wrapper, 'Media').find('[data-edit]').trigger('click')
		await flushPromises()
		expect(opened.props).toMatchObject({ start: '/DATA/Media', folderOnly: true })
		opened.events.select('/media/disk/Films')
		await flushPromises()

		expect(saved).toEqual({ Media: '/media/disk/Films' })
		expect(row(wrapper, 'Media').attributes('title')).toBe('/media/disk/Films')
		await row(wrapper, 'Media').trigger('click')
		expect(wrapper.vm.filePanel.getFileList).toHaveBeenCalledWith('/media/disk/Films')

		await row(wrapper, 'Media').find('[aria-label="Back to the default folder"]').trigger('click')
		await flushPromises()
		expect(saved).toEqual({})
		await row(wrapper, 'Media').trigger('click')
		expect(wrapper.vm.filePanel.getFileList).toHaveBeenLastCalledWith('/DATA/Media')
	})

	it('stay in the list, marked, when the folder is gone', async () => {
		saved = { Media: '/media/disk/Gone' }
		const { wrapper } = sidebar()
		await flushPromises()
		expect(row(wrapper, 'Media').classes()).toContain('is-unavailable')
		await row(wrapper, 'Media').find('[data-edit]').trigger('click')
		await flushPromises()
		expect(opened.props.start).toBe('/DATA')
	})

	it('keep what another tab saved, and the list when the save fails', async () => {
		saved = { Gallery: '/media/disk' }
		const { api } = sidebar()
		expect(await savePlace(api, { name: 'Media', path: '/DATA/Media' }, '/media/disk/Films')).toEqual({ Gallery: '/media/disk', Media: '/media/disk/Films' })

		api.users.getCustomStorage.mockResolvedValueOnce({ data: { success: 500, message: 'no' } })
		await expect(savePlace(api, { name: 'Media', path: '/DATA/Media' }, null)).rejects.toThrow('no')
		expect(saved.Media).toBe('/media/disk/Films')
	})

	it('are not there for an account that has folders of its own', async () => {
		saved = { Media: '/media/disk/Films' }
		const { wrapper, api } = sidebar({ accountFolders: { folders: ['/DATA/Kids'], writable: [] } })
		await flushPromises()
		expect(wrapper.findAll('.list-item').map(r => r.find('.one-line').text())).toEqual(['Kids'])
		expect(wrapper.find('[data-edit]').exists()).toBe(false)
		expect(api.users.getCustomStorage).not.toHaveBeenCalled()
	})
})

describe('a Starred entry', () => {
	it('takes another name and another icon, its path and its neighbours unchanged', async () => {
		shortcuts = [{ name: 'Films', path: '/media/disk/Films', type: 'folder' }, { name: 'DATA', path: '/DATA', type: 'folder' }]
		const { wrapper, store } = sidebar()
		await flushPromises()
		await row(wrapper, 'Films').find('[data-edit]').trigger('click')
		expect(opened.props.item).toMatchObject({ name: 'Films', icon: 'folder-outline' })

		opened.events.save({ name: 'Cinema', icon: 'media-outline' })
		expect(store.dispatch).toHaveBeenCalledWith('SET_SHORTCUT_DATA', [{ name: 'Cinema', icon: 'media-outline', path: '/media/disk/Films', type: 'folder' }, shortcuts[1]])
	})

	it('is added with the plus, there from the first one on', async () => {
		const { wrapper, store } = sidebar()
		await flushPromises()
		await wrapper.find('[data-add-star]').trigger('click')
		await flushPromises()
		expect(opened.props).toMatchObject({ start: '/DATA', folderOnly: true })
		opened.events.select('/media/disk/Films')
		expect(opened.props.item).toMatchObject({ name: 'Films', icon: 'folder-outline' })
		opened.events.save({ name: 'Cinema', icon: 'media-outline' })
		expect(store.dispatch).toHaveBeenCalledWith('SET_SHORTCUT_DATA', [{ path: '/media/disk/Films', type: 'folder', name: 'Cinema', icon: 'media-outline' }])
	})

	it('is edited, not doubled, when the folder picked is one already', async () => {
		shortcuts = [{ name: 'Cinema', path: '/media/disk/Films', type: 'folder' }]
		const { wrapper, store } = sidebar()
		await flushPromises()
		await wrapper.find('[data-add-star]').trigger('click')
		await flushPromises()
		opened.events.select('/media/disk/Films')
		expect(opened.props.item.name).toBe('Cinema')
		opened.events.save({ name: 'Films', icon: 'folder-outline' })
		expect(store.dispatch).toHaveBeenCalledWith('SET_SHORTCUT_DATA', [{ name: 'Films', icon: 'folder-outline', path: '/media/disk/Films', type: 'folder' }])
	})

	it('is picked among its own folders by an account', async () => {
		const { wrapper } = sidebar({ accountFolders: { folders: ['/DATA/Kids'], writable: [] } })
		await flushPromises()
		await wrapper.find('[data-add-star]').trigger('click')
		await flushPromises()
		expect(opened.props).toMatchObject({ start: '/DATA/Kids', roots: ['/DATA/Kids'] })
	})

	it('is saved with what the window shows, never without a name', async () => {
		const wrapper = mount(StarredModal, { props: { item: { name: 'Films', icon: 'folder-outline' } }, global: { plugins: [Buefy], mocks: { $t: s => s } } })
		await wrapper.find('input[value="media-outline"]').setValue()
		await wrapper.find('#starred-name').setValue('   ')
		await wrapper.find('form').trigger('submit')
		expect(wrapper.emitted('save')).toBeUndefined()

		await wrapper.find('#starred-name').setValue(' Cinema ')
		await wrapper.find('form').trigger('submit')
		expect(wrapper.emitted('save')).toEqual([[{ name: 'Cinema', icon: 'media-outline' }]])
	})
})
