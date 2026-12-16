// The public demo (CasaOS#362): a build made with `--mode demo` (VUE_APP_DEMO=1) answers its calls from a
// service worker (mock/demo). What needs a real machine is closed: its calls are refused by the worker
// (mock/demo/doors.js), and the WebSockets and outside calls that never reach the worker are stopped here.
import { ToastProgrammatic } from 'buefy'
import i18n from '@/plugins/i18n'

// .env.production sets VUE_APP_DEMO=0, so the box's build folds every `if (DEMO)` away
export const DEMO = import.meta.env.VUE_APP_DEMO === '1'

export const NOT_IN_DEMO = 'Not available in the demo'

const QUIET_MS = 3000
let last = -Infinity

/** Says, once in a while, that this is not part of the demo. */
export function sayNotInDemo() {
	const now = Date.now()
	if (now - last < QUIET_MS) {
		return
	}
	last = now
	new ToastProgrammatic().open({ message: i18n.global.t(NOT_IN_DEMO), type: 'is-dark', position: 'is-top', duration: 4000 })
}
