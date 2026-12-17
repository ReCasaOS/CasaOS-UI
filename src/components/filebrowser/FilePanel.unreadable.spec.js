// @vitest-environment happy-dom

import { describe, expect, it, vi } from 'vitest'
import FilePanel from './FilePanel.vue'

vi.mock('clipboard-copy', () => ({ default: vi.fn() }))
vi.mock('lottie-web-vue', () => ({ default: { name: 'lottie-animation', template: '<div/>' } }))
vi.mock('lottie-web', () => ({ default: {} }))

function panel(getList) {
	return {
		...FilePanel.methods,
		unreadable: [],
		allListData: [],
		listData: [],
		$store: { commit: vi.fn(), state: { sort: 'name', order: 'asc' } },
		$api: { folder: { getList } },
		updateVisibleList: vi.fn(),
		handelListChange: vi.fn(),
		hideMobileSidebar: vi.fn(),
	}
}
const answer = data => vi.fn().mockResolvedValue({ data: { success: 200, data } })
const song = { name: 'song.mp3', path: '/DATA/usb/song.mp3' }

describe('a folder with entries the disk cannot read (CasaOS#364)', () => {
	it('lists the others and keeps the names of those', async () => {
		const vm = panel(answer({ content: [song], unreadable: ['.casaos-2105906293'] }))
		vm.getFileList('/DATA/usb')
		await vi.waitFor(() => expect(vm.isLoading).toBe(false))
		expect(vm.allListData.map(item => item.name)).toEqual(['song.mp3'])
		expect(vm.unreadable).toEqual(['.casaos-2105906293'])
	})

	it('says nothing once another folder, or an older box, names none', async () => {
		const vm = panel(answer({ content: [song] }))
		vm.unreadable = ['.casaos-2105906293']
		vm.getFileList('/DATA')
		await vi.waitFor(() => expect(vm.isLoading).toBe(false))
		expect(vm.unreadable).toEqual([])
	})

	it('names the first ones only when there are many', () => {
		const names = FilePanel.computed.unreadableNames
		expect(names.call({ unreadable: ['a', 'b'] })).toBe('a, b')
		expect(names.call({ unreadable: ['a', 'b', 'c', 'd', 'e', 'f'] })).toBe('a, b, c, d, e, …')
	})
})

describe('closing the list of uploads', () => {
	it('tells the box of those it cancels', () => {
		const cancelUpload = vi.fn().mockResolvedValue()
		const uploaderInstance = { cancel: vi.fn(), files: [{ targetPath: '/DATA', relativePath: 'a.mkv', uniqueIdentifier: 'one', isComplete: () => false, chunks: [{ loaded: 5, status: () => 'uploading' }] }] }
		FilePanel.methods.closeUploaderList.call({ uploaderInstance, $api: { file: { cancelUpload } } })
		expect(uploaderInstance.cancel).toHaveBeenCalledOnce()
		expect(cancelUpload).toHaveBeenCalledWith('/DATA', 'a.mkv', 'one')
	})
})
