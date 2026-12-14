// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { forgetDesktop } from './forget'
import { desktopHome } from './home'

// CasaOS#342: an account on Desktop mode's scene gets no dashboard wallpaper before the desktop is up
// the store is imported afresh in each test: slow when the whole suite runs
vi.setConfig({ testTimeout: 30000 })

describe('the wallpaper under an account on Desktop mode', () => {
	beforeEach(() => {
		localStorage.clear()
		localStorage.setItem('user', JSON.stringify({ username: 'alice' }))
		vi.resetModules()
	})
	const newStore = async () => (await import('@/store')).default

	it('is painted on a first visit', async () => {
		expect((await newStore()).getters.ownGround).toBe(false)
	})

	it('is left out from the first render once the desktop showed its scene', async () => {
		(await newStore()).commit('SET_DESKTOP_SCENE', true)
		vi.resetModules()
		expect((await newStore()).getters.ownGround).toBe(true)
	})

	it('comes back when the account leaves the scene, and for another account', async () => {
		const store = await newStore()
		store.commit('SET_DESKTOP_SCENE', true)
		store.commit('SET_USER', { username: 'bob' })
		expect(store.getters.ownGround).toBe(false)
		store.commit('SET_USER', { username: 'alice' })
		store.commit('SET_DESKTOP_SCENE', false)
		expect(store.getters.ownGround).toBe(false)
		expect(localStorage.getItem('recasaos.desktop.scene.alice')).toBeNull()
	})

	it('is forgotten at sign-out', async () => {
		(await newStore()).commit('SET_DESKTOP_SCENE', true)
		forgetDesktop()
		vi.resetModules()
		expect((await newStore()).getters.ownGround).toBe(false)
	})

	it('is not kept in memory past a sign-out, for the same account signing in again', async () => {
		const store = await newStore()
		store.commit('SET_DESKTOP_SCENE', true)
		forgetDesktop()
		store.commit('CLEAR_USER')
		store.commit('SET_USER', { username: 'alice' })
		expect(store.getters.ownGround).toBe(false)
	})

	it('is left out of a page in a desktop window, whatever the account\'s wallpaper', async () => {
		const { default: App } = await import('@/App.vue')
		const page = (name, inDesktopWindow, scene) => App.computed.ownGround.call({ inDesktopWindow, $store: { getters: { ownGround: scene } }, $route: { name } })
		expect(page('AppStore', true, false)).toBe(true)
		expect(page('AppStore', false, false)).toBe(false)
		expect(page('Home', false, true)).toBe(true)
		expect(page('Login', false, true)).toBe(false)
	})

	it('is decided by the home page only once the settings are read', () => {
		const left = barData => desktopHome.computed.leftDesktop.call({ barData })
		expect(left({})).toBe(false)
		expect(left({ dashboard_style: 'desktop' })).toBe(false)
		expect(left({ dashboard_style: 'classic' })).toBe(true)
		expect(left({ lang: 'en_us' })).toBe(true)
	})
})
