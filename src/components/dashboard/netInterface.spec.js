// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import mutations from '@/store/mutations'
import { loadAccountNetInterface, migrateNetPick, NET_INTERFACE_KEY, pickNetInterface } from './netInterface'

// the store as far as the choice goes: its mutation writes this browser's copy
function storeWith(networkInterface = '') {
	const store = {
		state: { networkInterface },
		commit: vi.fn((type, val) => {
			store.state.networkInterface = val
			localStorage.setItem(NET_INTERFACE_KEY, val)
		}),
	}
	return store
}
const answer = data => ({ data: { success: 200, data } })
const apiWith = data => ({ users: { getCustomStorage: vi.fn(() => Promise.resolve(answer(data))), setCustomStorage: vi.fn(() => Promise.resolve(answer())) } })
const net = [{ name: 'eno1' }, { name: 'wlan0' }]

beforeEach(() => localStorage.clear())
afterEach(() => vi.unstubAllGlobals())

describe('the network card kept for the account (CasaOS#291)', () => {
	it('keeps a pick by name, here and on the box', () => {
		const api = apiWith()
		const store = storeWith()
		pickNetInterface(api, store, 'wlan0')
		expect(store.state.networkInterface).toBe('wlan0')
		expect(api.users.setCustomStorage).toHaveBeenCalledWith('network_interface', { interface: 'wlan0' })
	})
	// the pick is saved to the account right after the mutation: a throw there would lose it
	it('changes the choice even when this browser cannot keep it', () => {
		const setItem = vi.fn(() => {
			throw new Error('QuotaExceededError')
		})
		vi.stubGlobal('localStorage', { setItem })
		const state = {}
		mutations.SET_NETWORK_INTERFACE(state, 'wlan0')
		expect(state.networkInterface).toBe('wlan0')
		expect(setItem).toHaveBeenCalled()
	})
	it('takes the account\'s choice, Automatic included', async () => {
		const store = storeWith('eno1')
		await loadAccountNetInterface(apiWith({ interface: 'wlan0' }), store)
		expect(store.state.networkInterface).toBe('wlan0')
		await loadAccountNetInterface(apiWith({ interface: '' }), store)
		expect(store.state.networkInterface).toBe('')
	})
	it('keeps this browser\'s copy for an account that never chose, or a box that does not answer', async () => {
		const store = storeWith('eno1')
		for (const data of ['', null, { interface: 3 }])
			await loadAccountNetInterface(apiWith(data), store)
		await loadAccountNetInterface({ users: { getCustomStorage: () => Promise.reject(new Error('offline')) } }, store)
		expect(store.commit).not.toHaveBeenCalled()
	})
	it('drops an answer that a pick has overtaken', async () => {
		const api = apiWith({ interface: 'eno1' })
		const store = storeWith()
		const loading = loadAccountNetInterface(api, store)
		pickNetInterface(api, store, 'wlan0')
		await loading
		expect(store.state.networkInterface).toBe('wlan0')
	})
})

describe('the index this browser kept before (networkId)', () => {
	it('becomes the name it points at, once, and is dropped', () => {
		localStorage.setItem('networkId', '1')
		const store = storeWith()
		migrateNetPick(store, net)
		expect(store.state.networkInterface).toBe('wlan0')
		expect(localStorage.getItem('networkId')).toBeNull()
		migrateNetPick(store, net)
		expect(store.commit).toHaveBeenCalledTimes(1)
	})
	it('waits for a list that names the cards', () => {
		localStorage.setItem('networkId', '1')
		const store = storeWith()
		migrateNetPick(store, [])
		migrateNetPick(store, undefined)
		expect(localStorage.getItem('networkId')).toBe('1')
	})
	it('is Automatic when it points at no card', () => {
		for (const old of ['5', '-1', 'x', '']) {
			localStorage.setItem('networkId', old)
			const store = storeWith()
			migrateNetPick(store, net)
			expect(store.commit, old).not.toHaveBeenCalled()
			expect(localStorage.getItem('networkId')).toBeNull()
		}
	})
	it('does not replace a choice made by name, the account\'s Automatic included', () => {
		for (const choice of ['eno1', '']) {
			localStorage.setItem('networkId', '1')
			localStorage.setItem(NET_INTERFACE_KEY, choice)
			const store = storeWith(choice)
			migrateNetPick(store, net)
			expect(store.commit).not.toHaveBeenCalled()
		}
	})
})
