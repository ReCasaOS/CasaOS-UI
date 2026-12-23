/*
 * @LastEditors: zhanghengxin ezreal.zhang@icewhale.org
 * @LastEditTime: 2022/12/1 下午8:21
 * @FilePath: /CasaOS-UI/src/router/index.js
 * @Description:
 *
 * Copyright (c) 2022 by IceWhale, All Rights Reserved.
 */

import { createRouter, createWebHashHistory } from 'vue-router'
import { forgetKey, LOGIN_PORT_KEY, LOGIN_USER_KEY } from '@/components/logsAndTerminal/terminalLogin'
import { forgetDesktop } from '@/desktop/forget'
import api from '@/service/api'
import { clearSession, clearTokens, getAccessToken } from '@/service/session'
import store from '@/store'
import { loginStyleOf } from '@/views/loginStyle'
import route from './route.js'

const routes = route

// `mode: 'hash'` + `base` collapse into the history factory. Keep the argument:
// publicPath is "/", so BASE_URL is "/" and URLs stay /#/login. With no
// argument the base falls back to location.pathname, which differs under a
// test runner where BASE_URL is undefined.
const router = createRouter({
	history: createWebHashHistory(import.meta.env.BASE_URL),
	routes,
})

// The VueRouter.prototype.push catch-monkeypatch that used to live here is
// gone: v4 has no prototype to patch, and it resolves with a NavigationFailure
// instead of rejecting on a duplicate navigation.

// The store too, not only localStorage: the message bus socket follows the
// store's token, and one left there would keep it connected after a logout.
function forgetTokens() {
	clearTokens()
	store.commit('SET_ACCESS_TOKEN', '')
	store.commit('SET_REFRESH_TOKEN', '')
}

async function needInit() {
	if (store.state.needInitialization) {
		return true
	}
	try {
		const userStatusRes = await api.users.getUserStatus()
		// the status says which login page to show, so the login page needs no call of its own
		store.commit('SET_LOGIN_STYLE', loginStyleOf(userStatusRes))
		// and whether the login page offers to keep the session (CasaOS#394)
		store.commit('SET_SESSION_ENDS_WITH_BROWSER', userStatusRes?.data?.data?.session_ends_with_browser === true)
		if (userStatusRes.data.success === 200 && !userStatusRes.data.data.initialized) {
			store.commit('SET_NEED_INITIALIZATION', true)
			store.commit('SET_INIT_KEY', userStatusRes.data.data.key)
			store.commit('SET_FIRST_ADMIN', userStatusRes.data.data.first_admin)
			forgetTokens()
			forgetDesktop()
			return true
		} else {
			return false
		}
	} catch (error) {
		console.error(error)
		return false
	}
}

// the pages of the owner, by route name (the path matches /files/ and /FILES too): any other account,
// an unknown role included, that types the address goes back to the dashboard. The VM page is also
// that of an account with the vm right.
const OWNER_PAGES = ['Files', 'AppStore', 'Terminal', 'Fleet', 'DevelopmentElement']
function pageOpen(to) {
	if (to.name === 'VirtualMachines')
		return store.getters.canReadModule('vm')
	// Files, for an account given folders too (CasaOS#168)
	if (to.name === 'Files')
		return store.getters.canReadModule('files')
	return !OWNER_PAGES.includes(to.name) || store.getters.canWrite
}

router.beforeEach(async (to, from, next) => {
	// Before any await: a refused refresh sends the signed-out login page here (logout() in service.js),
	// and forgetting the tokens after needInit() forgot a sign-in that landed while it was on its way.
	if (to.path === '/logout') {
		forgetTokens()
		store.commit('CLEAR_USER')
		localStorage.removeItem('wallpaper')
		clearSession()
		forgetDesktop()
		// the Terminal's last login is the signed-in person's, not the next one's
		localStorage.removeItem(LOGIN_USER_KEY)
		localStorage.removeItem(LOGIN_PORT_KEY)
		// and the key the Terminal kept for this tab
		forgetKey()
		return next('/login')
	}

	const accessToken = getAccessToken()
	const requireAuth = to.matched.some(record => record.meta.requireAuth)

	// 判断是否需要初始化
	const needInitRes = await needInit()

	if (to.path !== '/welcome') {
		if (needInitRes) {
			next('/welcome')
		} else {
			if (requireAuth && !accessToken) {
				// where it was going, so signing in ends there and not on the dashboard
				next(to.fullPath === '/' ? '/login' : { path: '/login', query: { redirect: to.fullPath } })
			} else {
				// The `return`s matter: both of these used to fall through to the
				// unconditional next() below. v4 applies only the first call, so
				// behaviour is unchanged, but it warns `The "next" callback was
				// called more than once` on every login and logout.
				if (!pageOpen(to)) {
					return next('/')
				}
				switch (to.path) {
					case '/login':
						if (accessToken) {
							return next('/')
						}
						break

					// No `default` that throws the session away when `version` is not in
					// localStorage. Which CasaOS version this is says nothing about
					// whether the person driving the browser is signed in, and nothing
					// else ever read that key: the only way to fill it was to be sent to
					// the login page, so the branch existed to undo itself. What it did
					// in practice was delete the token of somebody who had just signed
					// in, whenever the version call behind it had not answered -- which
					// is exactly the minute after an update, and is why signing in took
					// two attempts.
				}
				next()
			}
		}
	} else {
		if (needInitRes) {
			next()
		} else {
			next('/login')
		}
	}
})

export default router
