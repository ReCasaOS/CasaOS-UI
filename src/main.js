import Buefy from 'buefy'
import { createApp } from 'vue'
import VueDOMPurifyHTML from 'vue-dompurify-html'
// vue-fullscreen 5 has no plugin/default export; only the component
import { Fullscreen } from 'vue-fullscreen'
import App from '@/App.vue'
import createEventBus from '@/events/eventBus.js'
import messageBus from '@/events/index.js'
import { applyThemePreference, readThemePreference } from '@/mixins/app/themePreference'
import VAnimateCss from '@/plugins/animate-css'
import { assetUrl } from '@/plugins/assetUrl'
import { dompurifyOptions } from '@/plugins/dompurify.js'
import dropdownAppendToBody from '@/plugins/dropdown-append-to-body.js'
import i18n from '@/plugins/i18n'
import socketPlugin, { connectBus } from '@/plugins/socket.js'
import router from '@/router'
import api from '@/service/api.js'
import openAPI from '@/service/index.js'
import store from '@/store'
import { clearMockSession, seedMockSession } from '../mock/session.js'

// vee-validate 4 throws `No such validator '<name>' exists.` for a rule nobody
// registered, so the rules are defined once here instead of by whichever form
// happens to be imported first. Ports.vue and StorageManagerPanel.vue name
// rules they never registered and only ever worked by that load order.
import '@/plugins/vee-validate'
// Import Styles
import '@/assets/scss/app.scss'

// Linter globals for CodeMirror
import { JSHINT } from 'jshint'
import { CSSLint } from 'csslint'
import HTMLHint from 'htmlhint'
import * as jsyaml from 'js-yaml'
import jsonlint from 'jsonlint-mod'

window.JSHINT = JSHINT
window.CSSLint = CSSLint
window.HTMLHint = HTMLHint
window.jsyaml = jsyaml
window.jsonlint = jsonlint

// The inline script in public/index.html stamped data-theme before the first
// paint; from here on the module owns it and follows the OS while on 'system'.
applyThemePreference(readThemePreference())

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

app.use(Buefy)
app.use(dropdownAppendToBody)
app.component('Fullscreen', Fullscreen)
app.use(VAnimateCss)
app.use(socketPlugin, connectBus(store))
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

app.use(router)
app.use(store)
app.use(i18n)
if (import.meta.env.VUE_APP_MOCK === '1') {
	seedMockSession()
} else {
	clearMockSession()
}
app.mount('#app')
