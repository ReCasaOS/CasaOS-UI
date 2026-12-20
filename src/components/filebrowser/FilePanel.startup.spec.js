// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import FilePanel from './FilePanel.vue'
import { FILES_CONFIG, LAST_DIRECTORY, startupChoice, validDirectory } from './startupDirectory.js'

vi.mock('clipboard-copy', () => ({ default: vi.fn() }))
vi.mock('lottie-web-vue', () => ({ default: { name: 'lottie-animation', template: '<div/>' } }))
vi.mock('lottie-web', () => ({ default: {} }))

const answer = data => ({ data: { success: 200, data } })
const custom = directory => ({ mode: 'custom', directory })
const last = { mode: 'last', directory: '' }

function panel(account, accounts, denied = []) {
	const storage = new Map()
	vi.stubGlobal('localStorage', { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), clear: () => storage.clear() })
	localStorage.setItem('user', JSON.stringify({ username: account }))
	const stored = accounts[account] ||= {}
	const users = {
		getCustomStorage: vi.fn(async key => answer(stored[key] ?? '')),
		setCustomStorage: vi.fn(async (key, value) => {
			stored[key] = value
			return answer(value)
		}),
	}
	const list = vi.fn(async (path) => {
		if (denied.includes(path))
			throw new Error('Forbidden or unavailable')
		return answer({ content: [] })
	})
	return {
		...FilePanel.data.call({ $store: { state: {} } }),
		...FilePanel.methods,
		fileRootReady: true,
		rootPath: '/DATA',
		fileRoots: ['/DATA', '/media'],
		$store: { state: { user: { username: account } }, commit: vi.fn() },
		$api: { users, folder: { getList: list, probe: list } },
		updateVisibleList: vi.fn(),
		handelListChange: vi.fn(),
		hideMobileSidebar: vi.fn(),
	}
}

afterEach(() => {
	vi.unstubAllGlobals()
	vi.useRealTimers()
})

describe('files account startup directory', () => {
	it('preserves the default for an old account', async () => {
		const vm = panel('anna', {})
		await vm.init()
		expect(vm.currentPath).toBe('/DATA')
		expect(vm.$api.users.setCustomStorage).not.toHaveBeenCalled()
	})

	it('persists custom settings across a fresh panel with empty preference storage, preserving other fields and keys', async () => {
		const accounts = { anna: { widgets_config: ['widget'], desktop: { icon: true }, [FILES_CONFIG]: { future: 1 } } }
		const first = panel('anna', accounts)
		await first.init()
		await first.changeStartup('custom', '/media/Pool')
		const second = panel('anna', accounts)
		await second.init()
		expect(second.currentPath).toBe('/media/Pool')
		expect(accounts.anna).toEqual({ widgets_config: ['widget'], desktop: { icon: true }, [FILES_CONFIG]: { future: 1, ...custom('/media/Pool') } })
		const other = panel('bob', accounts)
		await other.init()
		expect(other.currentPath).toBe('/DATA')
	})

	it('falls back without erasing unavailable custom settings and tries another allowed root', async () => {
		const accounts = { anna: { [FILES_CONFIG]: custom('/media/Pool') } }
		const vm = panel('anna', accounts, ['/media/Pool', '/DATA'])
		await vm.init()
		expect(vm.currentPath).toBe('/media')
		expect(accounts.anna[FILES_CONFIG]).toEqual(custom('/media/Pool'))
	})

	it('keeps an explicit path ahead of the saved preference', async () => {
		const vm = panel('anna', { anna: { [FILES_CONFIG]: custom('/media/Pool') } })
		await vm.init('/DATA/Documents')
		expect(vm.$api.folder.getList.mock.calls).toEqual([['/DATA/Documents']])
	})

	it('does not silently change the displayed setting on a refused save', async () => {
		const vm = panel('anna', {})
		await vm.init()
		vm.$api.users.setCustomStorage.mockResolvedValue({ data: { success: 500 } })
		await vm.changeStartup('custom', '/media/Pool')
		expect(vm.startup.mode).toBe('default')
		expect(vm.startupError).toBe(true)
	})

	it('resets to default on the next launch', async () => {
		const accounts = { anna: { [FILES_CONFIG]: custom('/media/Pool') } }
		const vm = panel('anna', accounts)
		await vm.init()
		await vm.changeStartup('default')
		await vm.init()
		expect(vm.currentPath).toBe('/DATA')
	})

	it('coalesces successful last folder visits, ignores refreshes, and restores from a new panel', async () => {
		const accounts = { anna: { [FILES_CONFIG]: last } }
		const vm = panel('anna', accounts)
		await vm.init()
		await vm.getFileList('/DATA/Documents')
		await vm.getFileList('/media/Pool')
		vm.flushLastDirectory()
		await vm.lastWrite
		expect(vm.$api.users.setCustomStorage.mock.calls).toEqual([[LAST_DIRECTORY, '/media/Pool']])
		const second = panel('anna', accounts, ['/media/Pool'])
		await second.init()
		await second.getFileList('/DATA', { remember: false })
		second.flushLastDirectory()
		expect(second.$api.users.setCustomStorage).not.toHaveBeenCalled()
		const third = panel('anna', accounts)
		await third.init()
		expect(third.currentPath).toBe('/media/Pool')
	})

	it('does not write after a different account signs in', async () => {
		const accounts = { anna: { [FILES_CONFIG]: last } }
		const vm = panel('anna', accounts)
		await vm.init()
		await vm.getFileList('/DATA/Documents')
		localStorage.setItem('user', JSON.stringify({ username: 'bob' }))
		vm.flushLastDirectory()
		expect(vm.$api.users.setCustomStorage).not.toHaveBeenCalled()
	})

	it('uses default when an older service refuses custom storage', async () => {
		const vm = panel('anna', {})
		vm.$api.users.getCustomStorage.mockRejectedValue(new Error('404'))
		await vm.init()
		expect(vm.currentPath).toBe('/DATA')
	})

	it('waits for the last directory write when reopening immediately', async () => {
		const accounts = { anna: { [FILES_CONFIG]: last, [LAST_DIRECTORY]: '/DATA' } }
		const vm = panel('anna', accounts)
		await vm.init()
		await vm.getFileList('/media/Pool')
		await vm.init()
		expect(vm.currentPath).toBe('/media/Pool')
		expect(accounts.anna[LAST_DIRECTORY]).toBe('/media/Pool')
	})

	it('keeps a newer user navigation when the saved directory replies late', async () => {
		const vm = panel('anna', { anna: { [FILES_CONFIG]: custom('/media/Pool') } })
		let release
		vm.$api.folder.probe = vi.fn(() => new Promise((resolve) => {
			release = resolve
		}))
		const opening = vm.init()
		await vi.waitFor(() => expect(release).toBeTypeOf('function'))
		await vm.getFileList('/DATA/Documents')
		release(answer({ content: [] }))
		await opening
		expect(vm.currentPath).toBe('/DATA/Documents')
	})

	it('does not overwrite a malformed configuration', async () => {
		const accounts = { anna: { [FILES_CONFIG]: 'unreadable' } }
		const vm = panel('anna', accounts)
		await vm.init()
		await vm.changeStartup('custom', '/media/Pool')
		expect(vm.startupError).toBe(true)
		expect(accounts.anna[FILES_CONFIG]).toBe('unreadable')
	})

	it.each(['../media', '/media/../etc', '/media/./Pool', '/media//Pool', '/media/\0Pool', null])('rejects malformed saved paths %s', (directory) => {
		expect(validDirectory(directory)).toBe(false)
		expect(startupChoice(custom(directory)).mode).toBe('default')
	})
})
