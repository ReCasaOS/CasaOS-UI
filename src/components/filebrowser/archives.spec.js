// @vitest-environment happy-dom

import { describe, expect, it, vi } from 'vitest'
import { archiveFormats, isArchive, parentOf } from './archives'
import ContextMenu from './components/ContextMenu.vue'

describe('the archives the box extracts (CasaOS#335)', () => {
	it('are those the core lists, none when it does not answer', async () => {
		const ok = { batch: { archiveFormats: vi.fn().mockResolvedValue({ data: { success: 200, data: { extract: ['zip', 'tar.gz'], compress: ['zip'] } } }) } }
		expect(await archiveFormats(ok)).toEqual({ extract: ['zip', 'tar.gz'], compress: ['zip'] })
		const extractOnly = { batch: { archiveFormats: vi.fn().mockResolvedValue({ data: { success: 200, data: { extract: ['zip'] } } }) } }
		expect(await archiveFormats(extractOnly)).toEqual({ extract: ['zip'], compress: [] })
		const old = { batch: { archiveFormats: vi.fn().mockRejectedValue(new Error('400')) } }
		expect(await archiveFormats(old)).toEqual({ extract: [], compress: [] })
		const odd = { batch: { archiveFormats: vi.fn().mockResolvedValue({ data: { success: 200, data: 'x' } }) } }
		expect(await archiveFormats(odd)).toEqual({ extract: [], compress: [] })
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

	it('are made of the selection, next to it, only where the folder may change', async () => {
		const compress = vi.fn().mockResolvedValue({ data: { success: 200 } })
		const toast = vi.fn()
		const menu = {
			items: [{ path: '/DATA/Photos/a.jpg' }, { path: '/DATA/Photos/b.jpg' }],
			filePanel: { canChangeHere: true, compressFormats: ['zip', 'tar', 'tar.gz'] },
			isMounted: false,
			$refs: { dropDown: { toggle: vi.fn() } },
			$api: { batch: { compress } },
			$buefy: { toast: { open: toast } },
			$t: k => k,
		}
		expect(ContextMenu.computed.canCompress.call(menu)).toBe(true)
		await ContextMenu.methods.compress.call(menu, 'tar.gz')
		expect(compress).toHaveBeenCalledWith(['/DATA/Photos/a.jpg', '/DATA/Photos/b.jpg'], '/DATA/Photos', 'tar.gz')

		compress.mockResolvedValueOnce({ data: { success: 409, message: '<b>same</b>' } })
		await ContextMenu.methods.compress.call(menu, 'zip')
		expect(toast).toHaveBeenCalledWith({ message: '&lt;b&gt;same&lt;/b&gt;', type: 'is-danger' })

		expect(ContextMenu.computed.canCompress.call({ ...menu, filePanel: { canChangeHere: false, compressFormats: ['zip'] } })).toBe(false)
		expect(ContextMenu.computed.canCompress.call({ ...menu, filePanel: { canChangeHere: true, compressFormats: [] } })).toBe(false)
		// a selection that holds a mount point, right-clicked on an ordinary file
		expect(ContextMenu.computed.canCompress.call({ ...menu, items: [{ path: '/DATA/a' }, { path: '/DATA/disk', extensions: { mounted: true } }] })).toBe(false)
	})
	it('are extracted to a folder picked among the writable ones, starting where that is allowed', async () => {
		const open = vi.fn(() => ({ close: vi.fn() }))
		const menu = account => ({
			item: { path: '/DATA/writeX/a.zip', name: 'a.zip' },
			filePanel: account ? { isAccount: true, accountFolders: { writable: ['/DATA/write'] } } : { isAccount: false },
			$refs: { dropDown: { toggle: vi.fn() } },
			$api: { storage: { list: vi.fn().mockResolvedValue({ data: { data: [{ disk_name: 'sdb', children: [{ mount_point: '/home/vault' }] }] } }) } },
			$buefy: { modal: { open } },
		})
		await ContextMenu.methods.extractTo.call(menu(true))
		expect(open.mock.calls[0][0].props).toMatchObject({ start: '/DATA/write', roots: ['/DATA/write'] })
		await ContextMenu.methods.extractTo.call(menu(false))
		expect(open.mock.calls[1][0].props.start).toBe('/DATA/writeX')
		expect(open.mock.calls[1][0].props.roots).toContain('/home/vault')
	})
})
