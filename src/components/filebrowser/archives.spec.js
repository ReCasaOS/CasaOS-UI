// @vitest-environment happy-dom

import { describe, expect, it, vi } from 'vitest'
import { extractFormats, isArchive, parentOf } from './archives'
import ContextMenu from './components/ContextMenu.vue'

describe('the archives the box extracts (CasaOS#335)', () => {
	it('are those the core lists, none when it does not answer', async () => {
		const ok = { batch: { archiveFormats: vi.fn().mockResolvedValue({ data: { success: 200, data: { extract: ['zip', 'tar.gz'] } } }) } }
		expect(await extractFormats(ok)).toEqual(['zip', 'tar.gz'])
		const old = { batch: { archiveFormats: vi.fn().mockRejectedValue(new Error('400')) } }
		expect(await extractFormats(old)).toEqual([])
		const odd = { batch: { archiveFormats: vi.fn().mockResolvedValue({ data: { success: 200, data: 'x' } }) } }
		expect(await extractFormats(odd)).toEqual([])
	})

	it('are told by the end of a name, any case', () => {
		const formats = ['zip', 'tar.gz', '7z']
		expect(isArchive('Photos.ZIP', formats)).toBe(true)
		expect(isArchive('a.tar.gz', formats)).toBe(true)
		expect(isArchive('a.gz', formats)).toBe(false)
		expect(isArchive('zip', formats)).toBe(false)
		expect(isArchive('a.zip', [])).toBe(false)
	})

	it('go into a new folder of the folder that holds them, or of one picked', async () => {
		expect(parentOf('/DATA/Downloads/a.zip')).toBe('/DATA/Downloads')
		expect(parentOf('/a.zip')).toBe('/')
		const extract = vi.fn().mockResolvedValue({ data: { success: 200 } })
		const toast = vi.fn()
		const menu = {
			item: { path: '/DATA/Downloads/a.zip', name: 'a.zip' },
			$refs: { dropDown: { toggle: vi.fn() } },
			$api: { batch: { extract } },
			$buefy: { toast: { open: toast } },
			$t: k => k,
		}
		menu.extract = ContextMenu.methods.extract.bind(menu)
		ContextMenu.methods.extractHere.call(menu)
		await Promise.resolve()
		expect(extract).toHaveBeenCalledWith('/DATA/Downloads/a.zip', '/DATA/Downloads')

		extract.mockRejectedValueOnce({ response: { data: { message: 'Forbidden' } } })
		await menu.extract('/DATA/Other')
		expect(toast).toHaveBeenCalledWith({ message: 'Forbidden', type: 'is-danger' })
	})
})
