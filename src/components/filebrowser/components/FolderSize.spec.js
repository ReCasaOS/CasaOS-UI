// @vitest-environment happy-dom

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import FolderSize from './FolderSize.vue'

function sizeOf(path, getFolderSize) {
	return mount(FolderSize, {
		props: { path },
		global: { mocks: { $t: key => key, $api: { folder: { getFolderSize } } } },
	})
}

describe('a folder\'s size in the list of Files (CasaOS#252)', () => {
	it('measures nothing until asked, then shows the size of the folder and what it holds', async () => {
		let answer
		const getFolderSize = vi.fn(() => new Promise((resolve) => {
			answer = resolve
		}))
		const wrapper = sizeOf('/DATA/AppData/paperless', getFolderSize)

		expect(getFolderSize).not.toHaveBeenCalled()
		expect(wrapper.text()).toBe('Calculate')

		await wrapper.trigger('click')
		expect(wrapper.text()).toBe('Calculating…')
		expect(wrapper.attributes('disabled')).toBeDefined()
		answer({ data: { success: 200, data: 3 * 1024 * 1024 } })
		await flushPromises()

		expect(getFolderSize).toHaveBeenCalledWith('/DATA/AppData/paperless')
		expect(wrapper.text()).toBe('3 MB')
		expect(wrapper.attributes('title')).toBe('Calculate again')
	})

	it('keeps a measured size for the next time the folder is listed, and measures again on a click', async () => {
		const getFolderSize = vi.fn().mockResolvedValue({ data: { data: 2048 } })
		await sizeOf('/DATA/Media', getFolderSize).trigger('click')
		await flushPromises()

		const again = sizeOf('/DATA/Media', getFolderSize)
		expect(again.text()).toBe('2 KB')

		getFolderSize.mockResolvedValue({ data: { data: 4096 } })
		await again.trigger('click')
		await flushPromises()
		expect(again.text()).toBe('4 KB')
		expect(getFolderSize).toHaveBeenCalledTimes(2)
	})

	it('says so when the size could not be calculated, and lets the click try again', async () => {
		const getFolderSize = vi.fn().mockRejectedValueOnce(new Error('403')).mockResolvedValueOnce({ data: { data: 'n/a' } })
		const wrapper = sizeOf('/DATA/Private', getFolderSize)

		await wrapper.trigger('click')
		await flushPromises()
		expect(wrapper.text()).toBe('Failed')
		expect(wrapper.attributes('title')).toBe('The size could not be calculated. Click to try again.')

		// an answer that is not a size is no size either
		await wrapper.trigger('click')
		await flushPromises()
		expect(wrapper.text()).toBe('Failed')
	})

	it('shows the size of the folder the row shows now, not of the one it showed', async () => {
		const getFolderSize = vi.fn().mockResolvedValue({ data: { data: 1024 } })
		const wrapper = sizeOf('/DATA/Gallery', getFolderSize)
		await wrapper.trigger('click')
		await flushPromises()

		await wrapper.setProps({ path: '/DATA/Downloads' })
		expect(wrapper.text()).toBe('Calculate')
	})

	it('is a button that does not open or select the row', () => {
		const wrapper = mount({
			components: { FolderSize },
			template: '<div @click="opened = true" @mousedown="selected = true"><folder-size path="/DATA" /></div>',
			data: () => ({ opened: false, selected: false }),
		}, { global: { mocks: { $t: key => key, $api: { folder: { getFolderSize: vi.fn(() => new Promise(() => {})) } } } } })

		const button = wrapper.find('button.folder-size')
		expect(button.attributes('type')).toBe('button')
		button.trigger('mousedown')
		button.trigger('click')
		expect(wrapper.vm.opened).toBe(false)
		expect(wrapper.vm.selected).toBe(false)
	})

	it('is in every complete language', () => {
		const keys = [
			'Calculate',
			'Calculating…',
			'Failed',
			'Calculate again',
			'Calculate the size of this folder and everything in it',
			'The size could not be calculated. Click to try again.',
		]
		for (const lang of ['en_US', 'fr_FR', 'pt_BR']) {
			const strings = JSON.parse(readFileSync(join(__dirname, '../../../assets/lang', `${lang}.json`), 'utf8'))
			for (const key of keys)
				expect(strings[key], `${lang}: ${key}`).toBeTruthy()
		}
	})
})
