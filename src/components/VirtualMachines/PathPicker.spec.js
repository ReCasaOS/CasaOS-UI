import { describe, expect, it, vi } from 'vitest'
import PathPicker from './PathPicker.vue'

// the picker on a box that lists these roots and no other
async function opened(props, listable = ['/DATA', '/media', '/mnt'], list = path => listable.some(r => path === r || path.startsWith(`${r}/`))
	? Promise.resolve({ data: { success: 200, data: { content: [] } } })
	: Promise.reject(new Error(`open ${path}: no such file or directory`))) {
	const getList = vi.fn(list)
	const probe = vi.fn(path => listable.includes(path) ? Promise.resolve() : Promise.reject(new Error(`403 ${path}`)))
	const vm = {
		start: '/DATA/VM/iso',
		isoOnly: false,
		folderOnly: false,
		roots: null,
		...props,
		...PathPicker.data.call({}),
		$api: { folder: { getList, probe } },
	}
	for (const [name, fn] of Object.entries(PathPicker.computed))
		Object.defineProperty(vm, name, { get: () => fn.call(vm) })
	for (const name of Object.keys(PathPicker.methods))
		vm[name] = PathPicker.methods[name].bind(vm)
	await PathPicker.mounted.call(vm)
	await vi.waitFor(() => expect(vm.loading).toBe(false))
	return { vm, listed: getList.mock.calls.map(c => c[0]), probed: probe.mock.calls.map(c => c[0]) }
}

describe('the roots of the folder picker', () => {
	// the virtual machine windows pass none
	it('keeps the data folder and /media for a disk, with no probing', async () => {
		const { vm, listed, probed } = await opened({ folderOnly: true, start: '/DATA/VM' })
		expect(probed).toEqual([])
		expect(vm.choices).toEqual(['/DATA', '/media'])
		expect(listed).toEqual(['/DATA/VM'])
	})

	it('keeps the data folder alone for an image', async () => {
		const { vm, listed } = await opened({})
		expect(vm.choices).toEqual(['/DATA'])
		expect(listed).toEqual(['/DATA/VM/iso'])
	})

	it('offers, of the roots given, those that list, and starts under its own', async () => {
		const { vm } = await opened({ folderOnly: true, start: '/mnt/raid', roots: ['/DATA', '/media', '/mnt', '/srv'] })
		expect(vm.choices).toEqual(['/DATA', '/media', '/mnt'])
		expect(vm.root).toBe('/mnt')
		expect(vm.path).toBe('/mnt/raid')
		expect(vm.error).toBe('')
	})

	it('starts at the first root that lists when its start is under none', async () => {
		const { vm } = await opened({ folderOnly: true, start: '/DATA', roots: ['/DATA', '/home/raid'] }, ['/home/raid'])
		expect(vm.path).toBe('/home/raid')
	})

	// a disk that cannot be read must not turn into its parent, or the folder shown before
	it('stays on a start it cannot list, with nothing to confirm, until another lists', async () => {
		const getList = path => path === '/mnt/raid'
			? Promise.reject(new Error('input/output error'))
			: Promise.resolve({ data: { success: 200, data: { content: [] } } })
		const { vm } = await opened({ folderOnly: true, start: '/mnt/raid', roots: ['/DATA', '/mnt'] }, ['/DATA', '/mnt'], getList)
		expect(vm.path).toBe('/mnt/raid')
		expect(vm.error).toBe('input/output error')
		expect(vm.unusable).toBe(true)

		await vm.open(vm.parent)
		expect(vm.path).toBe('/mnt')
		expect(vm.unusable).toBe(false)
	})

	it('answers for the folder asked last, whatever order the listings come back in', async () => {
		const pending = {}
		const getList = path => path === '/DATA'
			? Promise.resolve({ data: { success: 200, data: { content: [] } } })
			: new Promise((resolve, reject) => (pending[path] = { resolve, reject }))
		const { vm } = await opened({ folderOnly: true, start: '/DATA', roots: ['/DATA', '/media', '/mnt'] }, undefined, getList)

		const mnt = vm.open('/mnt')
		const media = vm.open('/media')
		pending['/media'].resolve({ data: { success: 200, data: { content: [] } } })
		await media
		pending['/mnt'].reject(new Error('too late'))
		await mnt

		expect(vm.path).toBe('/media')
		expect(vm.error).toBe('')
		expect(vm.unusable).toBe(false)
	})

	it('shows nothing, not an error, when none lists', async () => {
		const { vm, listed, probed } = await opened({ folderOnly: true, start: '/DATA', roots: ['/DATA', '/srv'] }, [])
		expect(vm.choices).toEqual([])
		expect(vm.entries).toEqual([])
		expect(vm.error).toBe('')
		expect(vm.unusable).toBe(true)
		expect(probed).toEqual(['/DATA', '/srv'])
		expect(listed).toEqual([])
	})
})

it('files lists only the selected root, without probing other disks', async () => {
	const { vm, listed, probed } = await opened({ folderOnly: true, lazyRoots: true, start: '/media/Pool', roots: ['/DATA', '/media', '/mnt'] })
	expect(probed).toEqual([])
	expect(listed).toEqual(['/media/Pool'])
	expect(vm.path).toBe('/media/Pool')
})
