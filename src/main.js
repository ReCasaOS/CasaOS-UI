import Buefy from 'buefy'
import { createApp } from 'vue'
import VueDOMPurifyHTML from 'vue-dompurify-html'
// vue-fullscreen 5 has no plugin/default export; only the component
import { Fullscreen } from 'vue-fullscreen'
import App from '@/App.vue'
import createEventBus from '@/events/eventBus.js'
import messageBus from '@/events/index.js'
import { applyThemePreference, followDesk, readThemePreference } from '@/mixins/app/themePreference'
import VAnimateCss from '@/plugins/animate-css'
import { assetUrl } from '@/plugins/assetUrl'
import { dompurifyOptions } from '@/plugins/dompurify.js'
import dropdownAppendToBody from '@/plugins/dropdown-append-to-body.js'
import i18n from '@/plugins/i18n'
import socketPlugin, { connectBus } from '@/plugins/socket.js'
import router from '@/router'
import api from '@/service/api.js'
import openAPI from '@/service/index.js'
import { clearTabSession, getUser } from '@/service/session'
import store from '@/store'
import { clearMockSession, seedMockSession } from '../mock/session.js'
import { DEMO } from './demo.js'

// vee-validate 4 throws `No such validator '<name>' exists.` for a rule nobody
// registered, so the rules are defined once here instead of by whichever form
// happens to be imported first. Ports.vue and StorageManagerPanel.vue name
// rules they never registered and only ever worked by that load order.
import '@/plugins/vee-validate'
// Import Styles
import '@/assets/scss/app.scss'

// The inline script in public/index.html stamped data-theme before the first
// paint; from here on the module owns it and follows the OS while on 'system'.
applyThemePreference(readThemePreference())
followDesk(() => router.currentRoute.value.name === 'Home')

const isDev = import.meta.env.DEV
const protocol = document.location.protocol
const wsProtocol = protocol === 'https:' ? 'wss:' : 'ws:'
const devIp = import.meta.env.VUE_APP_DEV_IP
const devPort = import.meta.env.VUE_APP_DEV_PORT
const localhost = document.location.host
const localhostName = document.location.hostname
const baseIp = isDev ? `${devIp}` : `${localhostName}`
const baseURL = isDev ? `${devIp}:${devPort}` : `${localhost}`

const app = createApp(App)
app.config.globalProperties.$asset = assetUrl
// the public demo (src/demo.js): templates hide what can do nothing there
app.config.globalProperties.$demo = DEMO

app.use(Buefy)
app.use(dropdownAppendToBody)
app.component('Fullscreen', Fullscreen)
app.use(VAnimateCss)
app.use(VueDOMPurifyHTML, dompurifyOptions)

app.config.globalProperties.$api = api
app.config.globalProperties.$openAPI = openAPI
app.config.globalProperties.$baseIp = baseIp
app.config.globalProperties.$baseURL = baseURL
app.config.globalProperties.$protocol = protocol
app.config.globalProperties.$wsProtocol = wsProtocol

// Create an EventBus
app.config.globalProperties.$EventBus = createEventBus()
app.config.globalProperties.$messageBus = messageBus

// bus: the socket.io client of the box's message bus, or the demo's stand-in
function start(bus) {
	if (import.meta.env.VUE_APP_MOCK === '1') {
		// a real session of this tab would be read before the mock one
		clearTabSession()
		seedMockSession()
		// the store read the account before the session was seeded: the router's guards read it from there
		const user = getUser()
		user && store.commit('SET_USER', user)
	} else {
		clearMockSession()
		clearMockSession(sessionStorage)
	}
	app.use(socketPlugin, bus)
	app.use(router)
	app.use(store)
	app.use(i18n)
	app.mount('#app')
}

// The public demo (CasaOS#362) answers the page's calls from a service worker: the app starts once the worker
// controls the page. A build without VUE_APP_DEMO=1 drops this branch and the import with it: the test is
// written here, not read from demo.js, so the bundler folds it before it splits the chunks (mock/demo/check-build.mjs).
if (import.meta.env.VUE_APP_DEMO === '1') {
	import('../mock/demo/page.js').then(demo => demo.startDemo()).then(start).catch((error) => {
		// no blank page: say why the demo cannot run in this browser
		document.getElementById('app').textContent = error.message
	})
} else {
	start(connectBus(store))
}
