// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import FilePanel from './FilePanel.vue'
import { FILES_CONFIG, LAST_DIRECTORY } from './startupDirectory.js'
// The registry is reached through the namespace so this spec also loads against a
// startupDirectory.js without it: each test then fails on its own, not on import.
import * as startupDirectory from './startupDirectory.js'

vi.mock('clipboard-copy', () => ({ default: vi.fn() }))
vi.mock('lottie-web-vue', () => ({ default: { name: 'lottie-animation', template: '<div/>' } }))
vi.mock('lottie-web', () => ({ default: {} }))

const answer = data => ({ data: { success: 200, data } })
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

// chooseStartupDirectory opens a Buefy modal; capture its options so the test can fire
// the modal's own events (select, close) the way Buefy does.
function picker(vm) {
	let options
	vm.$buefy = {
		modal: {
			open: vi.fn((opts) => {
				options = opts
				// Buefy 3.1.0: events are bound to the child component only (Modal.vue v-on="events"),
				// so a programmatic close() does NOT fire events.close; escape/x/outside cancel via
				// the wrapper's cancelCallback, which forwards to opts.onCancel.
				return { close: vi.fn(() => {}) }
			}),
		},
	}
	vm.chooseStartupDirectory()
	return options
}

afterEach(() => {
	vi.unstubAllGlobals()
	vi.useRealTimers()
})

describe('files startup directory hardening (PR #499 review)', () => {
	// 4995270633: the picker is the only modal of the panel that did not set isModalOpen,
	// so document.onpaste reached the panel behind it.
	it('keeps the paste guard while the startup directory picker is open', () => {
		const vm = panel('anna', {})
		const options = picker(vm)
		expect(vm.isModalOpen).toBe(true)
		// Buefy 3.1.0: escape/x/outside run through the programmatic wrapper's cancelCallback
		// (forwarded as onCancel), not through events.close — the guard must reset on that path.
		options.onCancel?.('escape')
		expect(vm.isModalOpen).toBe(false)
	})

	it('closes the picker and saves the chosen directory on select', async () => {
		const vm = panel('anna', {})
		await vm.init()
		const options = picker(vm)
		options.events.select('/media/Pool')
		expect(vm.isModalOpen).toBe(false)
		await vi.waitFor(() => expect(vm.startup.mode).toBe('custom'))
		expect(vm.startup.directory).toBe('/media/Pool')
	})

	// 4995270638: a successful last-directory write cleared neither error field, so a
	// stale "Could not save Files settings" outlived the recovery. The write error is its
	// own field; a refused config save keeps its own.
	it('clears the write error after a successful write and keeps a config-save error', async () => {
		const accounts = { anna: { [FILES_CONFIG]: last } }
		const vm = panel('anna', accounts)
		await vm.init()
		vm.$api.users.setCustomStorage.mockResolvedValue({ data: { success: 500 } })
		await vm.getFileList('/DATA/Documents')
		vm.flushLastDirectory()
		await vm.lastWrite
		expect(vm.lastWriteError).toBe(true)
		vm.startupError = true // as changeStartup sets it on a refused save
		vm.$api.users.setCustomStorage = vi.fn(async (key, value) => {
			accounts.anna[key] = value
			return answer(value)
		})
		await vm.getFileList('/media/Pool')
		vm.flushLastDirectory()
		await vm.lastWrite
		expect(vm.lastWriteError).toBe(false)
		expect(vm.lastDirectory).toBe('/media/Pool')
		expect(vm.startupError).toBe(true)
	})

	// A2: the ack stopped at close, so a return visit queued behind an in-flight write was
	// deduplicated against the stale ack and dropped; the server kept the in-between path.
	it('keeps the ack after a close so a return visit is not deduplicated away', async () => {
		const accounts = { anna: { [FILES_CONFIG]: last, [LAST_DIRECTORY]: '/A' } }
		const vm = panel('anna', accounts)
		await vm.init()
		expect(vm.lastDirectory).toBe('/A')
		let release
		let calls = 0
		vm.$api.users.setCustomStorage = vi.fn((key, value) => {
			calls++
			accounts.anna[key] = value
			return calls === 1
				? new Promise((resolve) => { release = () => resolve(answer(value)) })
				: Promise.resolve(answer(value))
		})
		await vm.getFileList('/X')
		vm.flushLastDirectory() // /X in flight, registered for the account
		await vm.getFileList('/A', { remember: true }) // return visit /A queued behind /X
		vm.isUnmounted = true // window closed
		vm.flushLastDirectory() // the close flush enqueues /A behind /X
		release() // /X commits
		await vm.lastWrite // /A's dedup check runs against /X's ack
		expect(vm.$api.users.setCustomStorage.mock.calls.map(c => c[1])).toEqual(['/X', '/A'])
		expect(accounts.anna[LAST_DIRECTORY]).toBe('/A')
	})

	// A3: a window closed mid-write left no handoff; a fresh panel read the old value.
	it('hands an in-flight write over to a waiter of the same account only', async () => {
		let release
		const write = new Promise((resolve) => {
			release = () => resolve()
		})
		startupDirectory.registerLastDirectoryWrite('anna', write)
		let annaWaited = false
		const anna = startupDirectory.pendingLastDirectoryWrite('anna').then(() => {
			annaWaited = true
		})
		let bobWaited = false
		const bob = startupDirectory.pendingLastDirectoryWrite('bob').then(() => {
			bobWaited = true
		})
		await bob
		expect(bobWaited).toBe(true)
		await Promise.resolve()
		expect(annaWaited).toBe(false)
		release()
		await anna
		expect(annaWaited).toBe(true)
		// releasing a settled write must not remove a newer one
		const next = new Promise(() => {})
		startupDirectory.registerLastDirectoryWrite('anna', next)
		startupDirectory.releaseLastDirectoryWrite('anna', write)
		let nextWaited = false
		startupDirectory.pendingLastDirectoryWrite('anna').then(() => {
			nextWaited = true
		})
		await Promise.resolve()
		expect(nextWaited).toBe(false)
		startupDirectory.releaseLastDirectoryWrite('anna', next)
	})

	it('a fresh window waits for the write a closed window left in flight', async () => {
		const accounts = { anna: { [FILES_CONFIG]: last, [LAST_DIRECTORY]: '/A' } }
		const first = panel('anna', accounts)
		await first.init()
		let release
		first.$api.users.setCustomStorage = vi.fn((key, value) => new Promise((resolve) => {
			release = () => {
				accounts.anna[key] = value
				resolve(answer(value))
			}
		}))
		await first.getFileList('/media/Pool')
		first.flushLastDirectory() // in flight, registered for the account
		await vi.waitFor(() => expect(release).toBeTypeOf('function'))
		first.isUnmounted = true // window closed mid-write
		const second = panel('anna', accounts)
		const opening = second.init()
		// Let the unfixed path reach its LAST_DIRECTORY read (it would open '/A'); the fixed
		// path waits on the registered write instead and has not read yet.
		await vi.waitFor(() => expect(second.$api.users.getCustomStorage.mock.calls.length).toBeGreaterThanOrEqual(1))
		await new Promise(resolve => setTimeout(resolve, 0))
		release() // the closed window's write commits
		await opening
		expect(second.currentPath).toBe('/media/Pool')
	})

	// 4995270626: a visit made while the mode was not resolved (async init window, or an
	// older service left at default) was dropped; the switch to last only saved the folder
	// shown at that moment.
	it('buffers a visit made before the mode resolved and flushes it on the switch to last', async () => {
		const vm = panel('anna', {})
		await vm.init()
		expect(vm.startup.mode).toBe('default')
		await vm.getFileList('/media/Pool') // buffered, nothing sent
		expect(vm.pendingLastDirectory).toBe('/media/Pool')
		vm.$api.folder.getList.mockRejectedValue(new Error('gone'))
		await vm.getFileList('/DATA/Documents') // fails: loadedDirectory stays empty
		expect(vm.loadedDirectory).toBe('')
		await vm.changeStartup('last')
		expect(vm.pendingLastDirectory).toBe('/media/Pool') // the buffered visit, not loadedDirectory
		vm.flushLastDirectory()
		await vm.lastWrite
		expect(vm.$api.users.setCustomStorage.mock.calls.filter(c => c[0] === LAST_DIRECTORY).map(c => c[1])).toEqual(['/media/Pool'])
	})

	it('does not send a buffered visit to the server while the mode is not last', async () => {
		const vm = panel('anna', {})
		await vm.init()
		await vm.getFileList('/media/Pool')
		expect(vm.pendingLastDirectory).toBe('/media/Pool')
		vm.flushLastDirectory() // a close while the mode is still default
		await vm.lastWrite
		expect(vm.$api.users.setCustomStorage.mock.calls.filter(c => c[0] === LAST_DIRECTORY)).toEqual([])
	})
})
