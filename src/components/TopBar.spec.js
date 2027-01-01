// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { flushPromises, shallowMount } from '@vue/test-utils'
import Buefy from 'buefy'
import { describe, expect, it, vi } from 'vitest'
import en from '@/assets/lang/en_US.json'
import fr from '@/assets/lang/fr_FR.json'
import pt from '@/assets/lang/pt_BR.json'
import { hasLogs } from '@/components/Logs/entry'
import createEventBus from '@/events/eventBus'
import events from '@/events/events'
import { fleetApi } from '@/service/fleet'
import { listMonitors } from '@/service/monitors'
import { listRegistries } from '@/service/registries'
import ApiWidgetEditor from './apiWidgets/ApiWidgetEditor.vue'
import AlertsModal from './settings/AlertsModal.vue'
import ApiWidgetsModal from './settings/ApiWidgetsModal.vue'
import { SETTINGS_CATEGORIES, SETTINGS_CATEGORY_KEY } from './settings/categories'
import DomainsModal from './settings/DomainsModal.vue'
import FleetModal from './settings/FleetModal.vue'
import LogsSettingsModal from './settings/LogsSettingsModal.vue'
import ModulesModal from './settings/ModulesModal.vue'
import MonitorsModal from './settings/MonitorsModal.vue'
import NetworkAddressModal from './settings/NetworkAddressModal.vue'
import OsSupportModal from './settings/OsSupportModal.vue'
import RegistriesModal from './settings/RegistriesModal.vue'
import RemoteAccessModal from './settings/RemoteAccessModal.vue'
import { SETTINGS_ROWS } from './settings/search'
import TelemetryPreviewModal from './settings/TelemetryPreviewModal.vue'
import UpdateModal from './settings/UpdateModal.vue'
import TopBar from './TopBar.vue'

// The locale table is assembled with webpack's `require.context`, which Vite has
// no equivalent for; TopBar only reads the language names from it.
vi.mock('@/assets/lang', () => ({ default: { en_us: { lang_name: 'English' } } }))
vi.mock('@/service/fleet', () => ({ fleetApi: { status: vi.fn(() => new Promise(() => {})) } }))
vi.mock('@/components/Logs/entry', () => ({ hasLogs: vi.fn() }))
vi.mock('@/service/logs', () => ({ logsApi: {} }))
vi.mock('@/service/monitors', () => ({ listMonitors: vi.fn(() => new Promise(() => {})) }))
vi.mock('@/service/registries', () => ({ listRegistries: vi.fn(() => new Promise(() => {})) }))

// From the project root: import.meta.url is not a file URL under happy-dom.
const source = readFileSync('src/components/TopBar.vue', 'utf8')

// The settings menu is a Buefy dropdown whose slot a shallow mount never
// renders, and a full mount of TopBar needs more scaffolding than the row is
// worth (see __tests__/mount.spec.js), so the template is checked as text.
// the bar as mounted for the owner: the box's state is asked through loadBox
function mountBar(vm) {
	vm.canWrite = true
	vm.getPort ??= vi.fn()
	vm.loadBox = TopBar.methods.loadBox
	TopBar.mounted.call(vm)
}

describe('top bar settings', () => {
	// the upstream blog's feed, read with no choice of the owner, went in September; the footer's
	// feeds (CasaOS#180) are the owner's own, off until turned on
	it('has no upstream news feed row', () => {
		expect(source).not.toMatch(/zimaspace|rss_switch|rssSwitch/i)
	})
})

// A core whose system image owns updates and packages says so in GET /v1/sys/version
// (image_managed): no package row, and the update row says how it is updated.
describe('an image-managed core', () => {
	it('shows no system packages row', () => {
		expect(source).toMatch(/<!-- System Package Update Start -->\s*<div v-if="!updateInfo.image_managed"/)
	})

	it('says the image updates it instead of "latest version"', () => {
		expect(source).toMatch(/v-if="updateInfo.image_managed"[^>]*>\s*\{\{ \$t\("Updated with the system"\) \}\}/)
	})

	it('the check-for-updates icon asks the box to look now, and a plain check does not', async () => {
		const getVersion = vi.fn(() => Promise.resolve({ data: { success: 200, data: { current_version: '0.5.154', need_update: true } } }))
		const vm = { $api: { sys: { getVersion } }, $messageBus: vi.fn() }
		TopBar.methods.checkVersion.call(vm)
		expect(getVersion).toHaveBeenLastCalledWith(false)
		TopBar.methods.checkVersion.call(vm, true)
		expect(getVersion).toHaveBeenLastCalledWith(true)
		expect(vm.checkingVersion).toBe(true)
		await flushPromises()
		expect(vm.checkingVersion).toBe(false)
		expect(vm.updateInfo.need_update).toBe(true)
		expect(source).toMatch(/v-if="!updateInfo.image_managed"[^>]*:label="\$t\('Check for updates'\)"/)
		expect(source).toMatch(/@click="checkVersion\(true\)"/)
	})

	it('an older core (no image_managed): the package row and the update row as today', async () => {
		const vm = { $api: { sys: { getVersion: () => Promise.resolve({ data: { success: 200, data: { current_version: '0.4.81', need_update: false } } }) } }, $messageBus: vi.fn() }
		TopBar.methods.checkVersion.call(vm)
		await flushPromises()
		expect(vm.updateInfo.current_version).toBe('0.4.81')
		expect(vm.updateInfo.image_managed).toBeFalsy()
		// the rows' conditions read the field as it came: absent is not image-managed
		expect(source).toMatch(/<div v-if="!updateInfo.image_managed"/)
		expect(source).toMatch(/v-else-if="!updateInfo.need_update"/)
	})

	it('keeps what the core answers', async () => {
		const vm = { $api: { sys: { getVersion: () => Promise.resolve({ data: { success: 200, data: { current_version: '0.4.81', need_update: false, image_managed: true } } }) } }, $messageBus: vi.fn() }
		TopBar.methods.checkVersion.call(vm)
		await flushPromises()
		expect(vm.updateInfo.image_managed).toBe(true)
		expect(vm.$messageBus).not.toHaveBeenCalled()
	})
})

// The same reason keeps the methods and hooks off a mounted TopBar: they run
// against the few fields they touch.
describe('the anonymous statistics switch', () => {
	// sys: the slice of $api.sys the test drives; telemetryEnabled: where the
	// switch starts (null until the core has answered).
	function bar(sys, telemetryEnabled = true) {
		const vm = {
			telemetryEnabled,
			$t: key => key,
			$api: { sys },
			$EventBus: createEventBus(),
			$buefy: { toast: { open: vi.fn() }, modal: { open: vi.fn() } },
			$refs: { settingsDrop: { toggle: vi.fn() } },
			// The rest of mounted(), which these tests do not look at.
			checkVersion: vi.fn(),
			getUserInfo: vi.fn(),
			getUsbStatus: vi.fn(),
			getFilesOwner: vi.fn(),
			getHardwareInfo: vi.fn(),
			getAutoUpdate: vi.fn(),
			getAlerts: vi.fn(),
			getFeeds: vi.fn(),
			getWeather: vi.fn(),
			getMonitors: vi.fn(),
			getRegistries: vi.fn(),
			getModules: vi.fn(),
			getFleet: vi.fn(),
			getSync: vi.fn(),
			getLogs: vi.fn(),
			getOs: vi.fn(),
		}
		for (const name of ['getTelemetry', 'onTelemetryChanged', 'setTelemetry', 'showTelemetryPreview'])
			vm[name] = TopBar.methods[name].bind(vm)

		return vm
	}

	it('is wired to setTelemetry', () => {
		expect(source).toMatch(/:model-value="telemetryEnabled"[^>]*@update:model-value="setTelemetry"/)
	})

	it('asks the core when the bar mounts, and follows the notice\'s Turn off until it unmounts', async () => {
		const getTelemetry = vi.fn(() => Promise.resolve({
			data: { success: 200, data: { enabled: true, notice_seen: false, preview: { event: 'heartbeat', properties: {} } } },
		}))
		const vm = bar({ getTelemetry }, null)

		mountBar(vm)
		await flushPromises()

		expect(getTelemetry).toHaveBeenCalledTimes(1)
		expect(vm.telemetryEnabled).toBe(true)

		vm.$EventBus.$emit(events.TELEMETRY_CHANGED, false)
		expect(vm.telemetryEnabled).toBe(false)

		TopBar.beforeUnmount.call(vm)
		vm.$EventBus.$emit(events.TELEMETRY_CHANGED, true)
		expect(vm.telemetryEnabled).toBe(false)
	})

	it('shows no row when the core cannot be asked', async () => {
		const vm = bar({ getTelemetry: vi.fn(() => Promise.reject(new Error('offline'))) }, null)

		vm.getTelemetry()
		await flushPromises()

		expect(vm.telemetryEnabled).toBe(null)
		expect(source).toMatch(/v-if="telemetryEnabled !== null"/)
	})

	it('sends enabled, marks the notice seen, and shows what the core answered', async () => {
		const setTelemetry = vi.fn(() => Promise.resolve({
			data: { success: 200, data: { enabled: false, notice_seen: true, preview: { event: 'heartbeat', properties: {} } } },
		}))
		const vm = bar({ setTelemetry })

		await vm.setTelemetry(false)

		expect(setTelemetry).toHaveBeenCalledWith({ enabled: false, notice_seen: true })
		expect(vm.telemetryEnabled).toBe(false)
	})

	it('cannot be flipped again while the core is answering', async () => {
		let answer
		const vm = bar({ setTelemetry: vi.fn(() => new Promise((resolve) => {
			answer = resolve
		})) })

		const saving = vm.setTelemetry(false)
		expect(vm.telemetrySaving).toBe(true)
		answer({ data: { success: 200, data: { enabled: false, notice_seen: true } } })
		await saving

		expect(vm.telemetrySaving).toBe(false)
		expect(source).toMatch(/<b-switch :model-value="telemetryEnabled"\s+:disabled="telemetrySaving"/)
	})

	it('goes back where it was when the core refuses', async () => {
		const vm = bar({ setTelemetry: vi.fn(() => Promise.reject(new Error('offline'))) })

		await vm.setTelemetry(false)

		expect(vm.telemetryEnabled).toBe(true)
		expect(vm.$buefy.toast.open).toHaveBeenCalledTimes(1)
	})

	it('opens the preview from See what is sent', () => {
		const vm = bar({})

		vm.showTelemetryPreview()

		expect(vm.$buefy.modal.open).toHaveBeenCalledWith(expect.objectContaining({ component: TelemetryPreviewModal }))
	})
})

describe('the restart an unhealthy app switch', () => {
	function bar(updates, autoHeal = null) {
		const vm = {
			autoHeal,
			autoHealSaving: false,
			$t: key => key,
			$api: { updates },
			$buefy: { toast: { open: vi.fn() } },
		}
		for (const name of ['getAutoHeal', 'setAutoHeal'])
			vm[name] = TopBar.methods[name].bind(vm)

		return vm
	}

	it('is the owner\'s, and hidden until the box has answered', () => {
		expect(source).toMatch(/<div v-if="\$store\.getters\.isAdmin && autoHeal !== null"/)
		expect(source).toMatch(/<b-switch :model-value="autoHeal"\s+:disabled="autoHealSaving"[^>]*@update:model-value="setAutoHeal"/)
	})

	it('is read when the menu opens, by the owner only', () => {
		for (const isAdmin of [true, false]) {
			const vm = { canWrite: true, $store: { commit: vi.fn(), getters: { isAdmin } }, checkVersion: vi.fn(), getAutoUpdate: vi.fn(), getAutoHeal: vi.fn() }
			TopBar.methods.onOpen.call(vm, true)
			expect(vm.getAutoHeal).toHaveBeenCalledTimes(isAdmin ? 1 : 0)
		}
	})

	it('waits for its write: disabled meanwhile, a second change ignored', async () => {
		let answer
		const setAutoHeal = vi.fn(() => new Promise((resolve) => {
			answer = resolve
		}))
		const vm = bar({ setAutoHeal }, true)
		const first = vm.setAutoHeal(false)
		expect(vm.autoHealSaving).toBe(true)
		await vm.setAutoHeal(true)
		expect(setAutoHeal).toHaveBeenCalledTimes(1)
		answer({ data: { data: { enabled: false } } })
		await first
		expect(vm.autoHealSaving).toBe(false)
		expect(vm.autoHeal).toBe(false)
	})

	it('keeps the getAutoUpdate comment above getAutoUpdate', () => {
		expect(source).toMatch(/\/\/ the row, and a blip once it is shown does not take it away\.\n\t\tgetAutoUpdate\(\)/)
	})

	it('follows the box\'s answer', async () => {
		const vm = bar({ autoHeal: vi.fn(() => Promise.resolve({ data: { data: { enabled: false } } })) })
		await vm.getAutoHeal()
		expect(vm.autoHeal).toBe(false)
	})

	it('stays hidden, without an error, on a box that does not know it (404)', async () => {
		const vm = bar({ autoHeal: vi.fn(() => Promise.reject(Object.assign(new Error('404'), { response: { status: 404 } }))) })
		await vm.getAutoHeal()
		expect(vm.autoHeal).toBe(null)
		expect(vm.$buefy.toast.open).not.toHaveBeenCalled()
	})

	it('sends enabled and shows what the box answered', async () => {
		const setAutoHeal = vi.fn(() => Promise.resolve({ data: { data: { enabled: false } } }))
		const vm = bar({ setAutoHeal }, true)
		await vm.setAutoHeal(false)
		expect(setAutoHeal).toHaveBeenCalledWith(false)
		expect(vm.autoHeal).toBe(false)
	})

	it('goes back where it was and says so when the write fails', async () => {
		const vm = bar({ setAutoHeal: vi.fn(() => Promise.reject(new Error('offline'))) }, true)
		await vm.setAutoHeal(false)
		expect(vm.autoHeal).toBe(true)
		expect(vm.$buefy.toast.open).toHaveBeenCalledWith({ message: 'Unable to update at the moment!', type: 'is-danger' })
	})

	it('has its texts in the three language files', () => {
		for (const lang of [en, fr, pt]) {
			expect(lang['Restart an unhealthy app automatically']).toBeTruthy()
			expect(lang['An app whose health check fails for 5 minutes is restarted, 3 times at most in 6 hours. You get an alert each time.']).toBeTruthy()
		}
		expect(fr['Restart an unhealthy app automatically']).toBe('Redémarrer automatiquement une app malade')
	})
})

// GET /v1/sys/autoupdate's view, as the core answers it.
function view(fields = {}) {
	return { enabled: true, window: { start: '03:00', end: '05:00' }, state: 'up_to_date', next: null, last: null, ...fields }
}

describe('the automatic update row', () => {
	// sys: the slice of $api.sys the test drives; autoUpdate: the view the row
	// starts from (null until the core has answered).
	function bar(sys, autoUpdate = view()) {
		const vm = {
			autoUpdate,
			autoUpdateSaving: false,
			$t: (key, params) => (params ? key.replace(/\{(\w+)\}/g, (_, k) => params[k]) : key),
			$api: { sys },
			$EventBus: createEventBus(),
			$store: { commit: vi.fn(), getters: { isAdmin: true } },
			$buefy: { toast: { open: vi.fn() }, modal: { open: vi.fn() } },
			$refs: { settingsDrop: { toggle: vi.fn() } },
			// The rest of mounted() and onOpen(), which these tests do not look at.
			checkVersion: vi.fn(),
			getUserInfo: vi.fn(),
			getUsbStatus: vi.fn(),
			getTelemetry: vi.fn(),
			getFilesOwner: vi.fn(),
			getAutoHeal: vi.fn(),
			getHardwareInfo: vi.fn(),
			onTelemetryChanged: vi.fn(),
			getAlerts: vi.fn(),
			getFeeds: vi.fn(),
			getWeather: vi.fn(),
			getMonitors: vi.fn(),
			getRegistries: vi.fn(),
			getModules: vi.fn(),
			getFleet: vi.fn(),
			getSync: vi.fn(),
			getLogs: vi.fn(),
			getOs: vi.fn(),
		}
		for (const name of ['getAutoUpdate', 'setAutoUpdate', 'showUpgradeLog'])
			vm[name] = TopBar.methods[name].bind(vm)

		return vm
	}
	const stateText = vm => TopBar.computed.autoUpdateStateText.call(vm)
	const answer = data => vi.fn(() => Promise.resolve({ data: { success: 200, data } }))

	it('sits below the update row', () => {
		expect(source.indexOf('<!-- Automatic update Start -->')).toBeGreaterThan(source.indexOf('<!-- Update End -->'))
		expect(source.indexOf('<!-- Automatic update Start -->')).toBeLessThan(source.indexOf('<!-- System Package Update Start -->'))
	})

	it('asks the core when the bar mounts and each time the settings open', async () => {
		const getAutoUpdate = answer(view({ state: 'updating' }))
		const vm = bar({ getAutoUpdate }, null)

		mountBar(vm)
		await flushPromises()
		expect(vm.autoUpdate.state).toBe('updating')

		getAutoUpdate.mockImplementation(answer(view()))
		TopBar.methods.onOpen.call(vm, true)
		await flushPromises()

		expect(getAutoUpdate).toHaveBeenCalledTimes(2)
		expect(vm.autoUpdate.state).toBe('up_to_date')
	})

	// A core older than the feature answers 404: no row that could not work.
	it('shows no row against an older core', async () => {
		const vm = bar({ getAutoUpdate: vi.fn(() => Promise.reject(new Error('404'))) }, null)

		vm.getAutoUpdate()
		await flushPromises()

		expect(vm.autoUpdate).toBe(null)
		expect(source).toMatch(/<div v-if="autoUpdate" /)
	})

	it('turns on from the switch, and shows what the core answered', async () => {
		const setAutoUpdate = answer(view({ enabled: true, state: 'waiting' }))
		const vm = bar({ setAutoUpdate }, view({ enabled: false, state: 'off' }))

		const saving = vm.setAutoUpdate({ enabled: true })
		expect(vm.autoUpdate.enabled).toBe(true)
		expect(vm.autoUpdateSaving).toBe(true)
		await saving

		expect(setAutoUpdate).toHaveBeenCalledWith({ enabled: true })
		expect(vm.autoUpdate.state).toBe('waiting')
		expect(vm.autoUpdateSaving).toBe(false)
		expect(source).toMatch(/<b-switch :model-value="autoUpdate.enabled"\s+:disabled="autoUpdateSaving"[^>]*@update:model-value="setAutoUpdate\(\{ enabled: \$event \}\)"/)
	})

	it('shows the window, the note and the state only when on', () => {
		const block = source.slice(source.indexOf('<template v-if="autoUpdate.enabled">'), source.indexOf('<!-- Automatic update End -->'))

		expect(block).toMatch(/setAutoUpdate\(\{ window_start: \$event \}\)/)
		expect(block).toMatch(/setAutoUpdate\(\{ window_end: \$event \}\)/)
		expect(block).toContain('New releases install at night, one day after they come out, never during a backup or an app operation.')
		expect(block).toContain('{{ autoUpdateStateText }}')
	})

	it('moves one end of the window, and sends only that end', async () => {
		const setAutoUpdate = answer(view({ window: { start: '23:00', end: '05:00' } }))
		const vm = bar({ setAutoUpdate })

		await vm.setAutoUpdate({ window_start: '23:00' })

		expect(setAutoUpdate).toHaveBeenCalledWith({ window_start: '23:00' })
		expect(vm.autoUpdate.window).toEqual({ start: '23:00', end: '05:00' })
	})

	// The hour selects offer whole hours, across midnight too; the one window
	// they can still make that the core refuses is an empty one.
	it('offers every whole hour, but not the other end\'s', () => {
		expect(TopBar.data.call({ $store: { state: { user: {} } }, getInitLang: () => 'en_us' }).hours).toEqual(
			Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, '0')}:00`),
		)
		expect(source).toMatch(/:disabled="hour === autoUpdate.window.end"/)
		expect(source).toMatch(/:disabled="hour === autoUpdate.window.start"/)
	})

	it('goes back where it was when the core refuses', async () => {
		const vm = bar({ setAutoUpdate: vi.fn(() => Promise.reject(new Error('400'))) })

		await vm.setAutoUpdate({ window_end: '03:00' })

		expect(vm.autoUpdate.window).toEqual({ start: '03:00', end: '05:00' })
		expect(vm.$buefy.toast.open).toHaveBeenCalledWith(expect.objectContaining({ message: 'The setting could not be saved.', type: 'is-danger' }))
		expect(vm.autoUpdateSaving).toBe(false)
	})

	it.each([
		['up_to_date', {}, 'Up to date'],
		['updating', { last: { version: 'v0.5.8', started_at: '2026-09-24T03:10:00Z', result: 'running' } }, 'Updating…'],
		['paused', { last: { version: 'v0.5.8', started_at: '2026-09-24T03:10:00Z', result: 'failed' } }, 'Paused: v0.5.8 failed twice'],
		['off', {}, ''],
	])('says %s in words', (state, fields, text) => {
		expect(stateText(bar({}, view({ state, ...fields })))).toBe(text)
	})

	it('says when a waiting release will be installed', () => {
		const notBefore = '2026-09-26T03:00:00+02:00'
		const vm = bar({}, view({ state: 'waiting', next: { version: 'v0.5.8', not_before: notBefore } }))

		expect(stateText(vm)).toBe(`v0.5.8 will be installed after ${new Date(notBefore).toLocaleString()}`)
	})

	// a release without a publication date is never installed by itself
	it('says a waiting release with no date is left to the owner', () => {
		const vm = bar({}, view({ state: 'waiting', next: null }))

		expect(stateText(vm)).toBe('A newer release is out: install it by hand')
	})

	it('offers See the log and Try again when paused', () => {
		expect(source).toMatch(/v-if="autoUpdate.state === 'paused'"[\s\S]*?showUpgradeLog[\s\S]*?See the log[\s\S]*?setAutoUpdate\(\{ resume: true \}\)[\s\S]*?Try again/)
	})

	it('tries again by resuming', async () => {
		const setAutoUpdate = answer(view({ state: 'waiting', next: { version: 'v0.5.8', not_before: '2026-09-25T03:00:00Z' } }))
		const vm = bar({ setAutoUpdate }, view({ state: 'paused' }))

		await vm.setAutoUpdate({ resume: true })

		expect(setAutoUpdate).toHaveBeenCalledWith({ resume: true })
		expect(vm.autoUpdate.state).toBe('waiting')
	})

	it('opens the upgrade log from See the log, without starting an update', () => {
		const vm = bar({})

		vm.showUpgradeLog()

		expect(vm.$refs.settingsDrop.toggle).toHaveBeenCalled()
		expect(vm.$buefy.modal.open).toHaveBeenCalledWith(expect.objectContaining({ component: UpdateModal, props: { logOnly: true } }))
	})

	it.each([
		'Update automatically',
		'Between',
		'and',
		'New releases install at night, one day after they come out, never during a backup or an app operation.',
		'Up to date',
		'{version} will be installed after {date}',
		'Updating…',
		'Paused: {version} failed twice',
		'See the log',
		'Try again',
		// the notice after an automatic update (CoreService)
		'ReCasaOS updated itself to {version} last night',
		'Release notes',
		// an image-managed core
		'Updated with the system',
	])('says "%s" in English and French', (key) => {
		expect(en[key]).toBe(key)
		expect(fr[key]).toBeTruthy()
		expect(fr[key]).not.toBe(key)
		for (const param of key.match(/\{\w+\}/g) || [])
			expect(fr[key]).toContain(param)
	})
})

describe('the alerts row', () => {
	function bar(sys) {
		const vm = {
			alertsAvailable: false,
			$api: { sys },
			$buefy: { modal: { open: vi.fn() } },
			$refs: { settingsDrop: { toggle: vi.fn() } },
		}
		for (const name of ['getAlerts', 'showAlerts'])
			vm[name] = TopBar.methods[name].bind(vm)

		return vm
	}

	it('shows once the core answers', async () => {
		const vm = bar({ getAlerts: vi.fn(() => Promise.resolve({ data: { success: 200, data: { channels: [] } } })) })

		vm.getAlerts()
		await flushPromises()

		expect(vm.alertsAvailable).toBe(true)
	})

	// A core older than the feature answers 404: no row that could not work.
	it('shows no row against an older core', async () => {
		const vm = bar({ getAlerts: vi.fn(() => Promise.reject(new Error('404'))) })

		vm.getAlerts()
		await flushPromises()

		expect(vm.alertsAvailable).toBe(false)
		expect(source).toMatch(/<div v-if="alertsAvailable"/)
	})

	it('asks the core when the bar mounts', () => {
		const vm = {
			$EventBus: createEventBus(),
			getAlerts: vi.fn(),
			getFeeds: vi.fn(),
			getWeather: vi.fn(),
			getMonitors: vi.fn(),
			getRegistries: vi.fn(),
			getModules: vi.fn(),
			getFleet: vi.fn(),
			getSync: vi.fn(),
			getLogs: vi.fn(),
			getOs: vi.fn(),
			// The rest of mounted(), which this test does not look at.
			checkVersion: vi.fn(),
			getUserInfo: vi.fn(),
			getUsbStatus: vi.fn(),
			getTelemetry: vi.fn(),
			getFilesOwner: vi.fn(),
			getAutoUpdate: vi.fn(),
			getHardwareInfo: vi.fn(),
			onTelemetryChanged: vi.fn(),
		}

		mountBar(vm)

		expect(vm.getAlerts).toHaveBeenCalledTimes(1)
	})

	it('opens the dialog from Change', () => {
		const vm = bar({})

		vm.showAlerts()

		expect(source).toMatch(/<!-- Alerts Start -->[\s\S]*?@click="showAlerts"[\s\S]*?<!-- Alerts End -->/)
		expect(vm.$refs.settingsDrop.toggle).toHaveBeenCalled()
		expect(vm.$buefy.modal.open).toHaveBeenCalledWith(expect.objectContaining({ component: AlertsModal }))
	})

	it('says "Alerts" in English and French', () => {
		expect(en.Alerts).toBe('Alerts')
		expect(fr.Alerts).toBe('Alertes')
	})
})

describe('the modules row', () => {
	function bar(sys) {
		const vm = {
			modulesAvailable: false,
			$api: { sys },
			$t: key => key,
			$buefy: { modal: { open: vi.fn() } },
			$refs: { settingsDrop: { toggle: vi.fn() } },
		}
		for (const name of ['getModules', 'showModules'])
			vm[name] = TopBar.methods[name].bind(vm)

		return vm
	}

	// What the row does with an answer of the core.
	const mod = (name, installed = null) => ({ name, installed })
	async function shows(data) {
		const vm = bar({ getModules: vi.fn(() => Promise.resolve({ data: { success: 200, data } })) })

		vm.getModules()
		await flushPromises()

		return vm.modulesAvailable
	}

	it('shows no row for an empty catalogue with nothing installed', async () => {
		expect(await shows({ catalogue: { ok: true }, modules: [] })).toBe(false)
	})

	it('shows no row for a failed catalogue with nothing installed', async () => {
		expect(await shows({ catalogue: { ok: false, error: 'none' }, modules: [] })).toBe(false)
	})

	it('shows no row for modules listed under a failed catalogue when none is installed', async () => {
		expect(await shows({ catalogue: { ok: false, error: 'bad' }, modules: [mod('a')] })).toBe(false)
	})

	it('shows a row for one offered module', async () => {
		expect(await shows({ catalogue: { ok: true }, modules: [mod('a')] })).toBe(true)
	})

	it('shows a row for an installed module even when the catalogue is missing', async () => {
		expect(await shows({ catalogue: { ok: false, error: 'none' }, modules: [mod('a', { version: '1' })] })).toBe(true)
	})

	// A core older than the feature answers 404: no row that could not work.
	it('shows no row against an older core', async () => {
		const vm = bar({ getModules: vi.fn(() => Promise.reject(new Error('404'))) })

		vm.getModules()
		await flushPromises()

		expect(vm.modulesAvailable).toBe(false)
		expect(source).toMatch(/<div v-if="modulesAvailable"/)
	})

	// How many updates the row and the settings icon announce.
	const full = (name, installed, tag, update) => ({
		name,
		title: name,
		tier: 'core',
		tag,
		catalogue: true,
		installed: installed ? { version: installed } : null,
		system: { supported: true, reasons: [] },
		...(update ? { update: { available: true, installed, latest: tag } } : {}),
	})
	async function counts(modules, catalogue = { ok: true }) {
		const vm = bar({ getModules: vi.fn(() => Promise.resolve({ data: { success: 200, data: { catalogue, modules } } })) })
		vm.moduleUpdates = 0

		vm.getModules()
		await flushPromises()

		return vm.moduleUpdates
	}

	it('counts the installed modules that have a later version waiting', async () => {
		expect(await counts([full('mcp', 'v0.2.0', 'v0.2.1', true), full('virt', 'v0.2.6', 'v0.2.6', false)])).toBe(1)
		expect(await counts([full('mcp', 'v0.2.0', 'v0.2.1', true), full('virt', 'v0.2.5', 'v0.2.6', true)])).toBe(2)
	})

	it('counts nothing for a module that is not installed, or that is up to date', async () => {
		expect(await counts([full('mcp', null, 'v0.2.1', false), full('virt', 'v0.2.6', 'v0.2.6', false)])).toBe(0)
	})

	it('counts nothing when the list cannot be read, or the call fails', async () => {
		expect(await counts([full('mcp', 'v0.2.0', 'v0.2.1', true)], { ok: false, error: 'unreadable' })).toBe(0)

		const vm = bar({ getModules: vi.fn(() => Promise.reject(new Error('404'))) })
		vm.moduleUpdates = 0
		vm.getModules()
		await flushPromises()
		expect(vm.moduleUpdates).toBe(0)
	})

	it('puts a dot on the settings icon and on the row, and says how many updates wait', () => {
		expect(source).toMatch(/'update-icon-dot': updateInfo\.need_update \|\| moduleUpdates > 0/)
		expect(source).toMatch(/'update-text-dot': moduleUpdates > 0/)
		expect(source).toMatch(/moduleUpdates === 1 \? \$t\("1 update"\) : \$t\("\{n\} updates", \{ n: moduleUpdates \}\)/)
	})

	it('asks again when the Modules window closes, by its button or from outside', () => {
		const vm = bar({ getModules: vi.fn(() => Promise.resolve({ data: { success: 200, data: { catalogue: { ok: true }, modules: [] } } })) })

		vm.showModules()
		const opened = vm.$buefy.modal.open.mock.calls[0][0]
		opened.onCancel()
		opened.events.close()

		expect(vm.$api.sys.getModules).toHaveBeenCalledTimes(2)
	})

	it('has the two sentences in French and in Brazilian Portuguese', () => {
		for (const lang of [fr, pt]) {
			expect(lang['1 update']).toBeTruthy()
			expect(lang['1 update']).not.toBe('1 update')
			expect(lang['{n} updates']).toContain('{n}')
		}
		expect(en['1 update']).toBe('1 update')
		expect(en['{n} updates']).toBe('{n} updates')
	})

	it('asks the core when the bar mounts', () => {
		const vm = {
			$EventBus: createEventBus(),
			getAlerts: vi.fn(),
			getFeeds: vi.fn(),
			getWeather: vi.fn(),
			getMonitors: vi.fn(),
			getRegistries: vi.fn(),
			getModules: vi.fn(),
			getFleet: vi.fn(),
			getSync: vi.fn(),
			getLogs: vi.fn(),
			getOs: vi.fn(),
			// The rest of mounted(), which this test does not look at.
			checkVersion: vi.fn(),
			getUserInfo: vi.fn(),
			getUsbStatus: vi.fn(),
			getTelemetry: vi.fn(),
			getFilesOwner: vi.fn(),
			getAutoUpdate: vi.fn(),
			getHardwareInfo: vi.fn(),
			onTelemetryChanged: vi.fn(),
		}

		mountBar(vm)

		expect(vm.getModules).toHaveBeenCalledTimes(1)
	})

	it('sits below the system packages, and opens the window from Manage with the focus left to its heading', () => {
		const vm = bar({})

		vm.showModules()

		expect(source.indexOf('<!-- Modules Start')).toBeGreaterThan(source.indexOf('<!-- System Package Update End -->'))
		expect(source).toMatch(/<!-- Modules Start[\s\S]*?@click="showModules"[\s\S]*?<!-- Modules End -->/)
		expect(vm.$refs.settingsDrop.toggle).toHaveBeenCalled()
		expect(vm.$buefy.modal.open).toHaveBeenCalledWith(expect.objectContaining({
			component: ModulesModal,
			hasModalCard: true,
			trapFocus: true,
			autoFocus: false,
			ariaRole: 'dialog',
			ariaModal: true,
			ariaLabel: 'Modules',
			canCancel: ['escape', 'outside'],
		}))
	})

	it('says "Modules" and "Manage" in English and French', () => {
		expect(en.Modules).toBe('Modules')
		expect(en.Manage).toBe('Manage')
		expect(fr.Modules).toBe('Modules')
		expect(fr.Manage).toBe('Gérer')
	})
})

// GET /v1/sys/os, as the core answers it
function osView(support, fields = {}) {
	return {
		id: 'debian',
		version_id: '11',
		codename: 'bullseye',
		pretty_name: 'Debian GNU/Linux 11 (bullseye)',
		arch: 'amd64',
		known: true,
		support,
		next: { id: 'debian', version_id: '12', codename: 'bookworm', pretty_name: 'Debian 12 (bookworm)', state: 'report' },
		...fields,
	}
}

// The badge is in the bar's own row, so a shallow mount renders it for real.
describe('the system support badge', () => {
	const never = () => new Promise(() => {})
	const answer = data => vi.fn(() => Promise.resolve({ data: { success: 200, data } }))

	// getOs: the one call under test; every other call of the bar waits for ever.
	function mountBar(getOs, options = {}) {
		const sys = new Proxy({ getOs }, { get: (target, name) => target[name] ?? never })
		const open = vi.fn()
		const toast = vi.fn()
		const wrapper = shallowMount(TopBar, {
			...options,
			props: { initBarData: { lang: 'en_us', search_engine: 'https://duckduckgo.com/?q=', search_switch: true, recommend_switch: true, existing_apps_switch: true } },
			global: {
				plugins: [Buefy],
				mocks: {
					$t: key => key,
					$te: () => true,
					$i18n: { locale: 'en_us' },
					$api: { sys, sync: { getTasks: never }, file: { getOwner: never } },
					$EventBus: createEventBus(),
					$messageBus: () => {},
					$buefy: { modal: { open }, toast: { open: toast } },
					$store: {
						state: { isMobile: false, sidebarOpen: false, notImportList: [], appLaunchInIframe: false, user: { username: 'tester' } },
						commit: () => {},
						getters: { isAdmin: true, canWrite: true, canReadModule: () => true },
					},
				},
			},
		})
		return { wrapper, open, toast }
	}
	const badge = wrapper => wrapper.find('.os-support-badge')

	it('asks the core once, when the bar mounts', async () => {
		const getOs = answer(osView({ state: 'supported', ends: '2028-06-30', precision: 'day' }))
		mountBar(getOs)
		await flushPromises()

		expect(getOs).toHaveBeenCalledTimes(1)
	})

	it('says in amber that the support ends soon', async () => {
		const { wrapper } = mountBar(answer(osView({ state: 'ending_soon', ends: '2027-06-01', precision: 'month' })))
		await flushPromises()

		expect(badge(wrapper).text()).toBe('System support ends soon')
		expect(badge(wrapper).classes()).toContain('is-warning')
		expect(badge(wrapper).classes()).not.toContain('is-danger')
		expect(badge(wrapper).find('b-icon-stub').attributes('icon')).toBe('alert-outline')
	})

	it('says in red-orange that the system support ended', async () => {
		const { wrapper } = mountBar(answer(osView({ state: 'security_ended', ends: '2026-08-31', precision: 'day' })))
		await flushPromises()

		expect(badge(wrapper).text()).toBe('System support ended')
		expect(badge(wrapper).classes()).toContain('is-danger')
		expect(badge(wrapper).classes()).not.toContain('is-warning')
	})

	it('is a button in the bar\'s row, which a phone shows, and opens a dialog', async () => {
		const { wrapper } = mountBar(answer(osView({ state: 'security_ended', ends: '2026-08-31', precision: 'day' })))
		await flushPromises()

		expect(badge(wrapper).element.tagName).toBe('BUTTON')
		expect(badge(wrapper).attributes('type')).toBe('button')
		expect(badge(wrapper).attributes('aria-haspopup')).toBe('dialog')
		// .navbar-menu is hidden below 1024px
		expect(wrapper.find('.navbar-brand .os-support-badge').exists()).toBe(true)
		expect(wrapper.find('.navbar-menu .os-support-badge').exists()).toBe(false)
	})

	// the upgrade is offered whatever the end of support
	it('says quietly until when a supported system is supported', async () => {
		const { wrapper } = mountBar(answer(osView({ state: 'supported', ends: new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10), precision: 'day' })))
		await flushPromises()

		expect(badge(wrapper).text()).toBe('System supported until {date}')
		expect(badge(wrapper).classes()).toContain('is-neutral')
		expect(badge(wrapper).find('b-icon-stub').attributes('icon')).toBe('information-outline')
	})

	it('leaves the badge out while the end is more than 12 months away, and keeps the row of the settings', async () => {
		const { wrapper } = mountBar(answer(osView({ state: 'supported', ends: '2999-06-30', precision: 'day' })))
		await flushPromises()

		expect(badge(wrapper).exists()).toBe(false)
		expect(wrapper.vm.osSupportBadge.far).toBe(true)
		expect(source).toMatch(/data-os-support[^>]*@click="showOsSupport"/)
	})

	it('names the operating system when the core gives no end', async () => {
		const { wrapper } = mountBar(answer(osView({ state: 'unknown' })))
		await flushPromises()

		expect(badge(wrapper).text()).toBe('Operating system')
		expect(badge(wrapper).classes()).toContain('is-neutral')
	})

	it.each([
		['a system the core does not know', osView({ state: 'unknown' }, { id: 'linuxmint', known: false, next: undefined })],
		// recorded on AlmaLinux 9.9: GET /v1/sys/os
		['an AlmaLinux box', { id: 'almalinux', version_id: '9.9', pretty_name: 'AlmaLinux 9.9 (Chartreuse Bobcat)', arch: 'amd64', known: false, support: { state: 'unknown' } }],
		['a known flag of false with a state that would show', osView({ state: 'security_ended' }, { known: false })],
		// Raspberry Pi OS and its kind say debian: the core says known:false and a variant, nothing more
		['a Raspberry Pi OS (variant)', osView({ state: 'unknown' }, { known: false, variant: 'raspberrypi', next: undefined })],
		['a variant, even with a state that would show', osView({ state: 'security_ended' }, { variant: 'proxmox' })],
		['an answer that is not a view', {}],
		['an empty answer', null],
	])('shows nothing for %s', async (_, view) => {
		const { wrapper, toast } = mountBar(answer(view))
		await flushPromises()

		expect(badge(wrapper).exists()).toBe(false)
		expect(toast).not.toHaveBeenCalled()
	})

	// an older core has no route (404); the others are a core that is busy or gone
	it.each([404, 401, 500, undefined])('shows nothing, and says nothing, when the call fails (%s)', async (status) => {
		const getOs = vi.fn(() => Promise.reject(Object.assign(new Error(`status ${status}`), { response: status && { status } })))
		const { wrapper, toast } = mountBar(getOs)
		await flushPromises()

		expect(getOs).toHaveBeenCalledTimes(1)
		expect(badge(wrapper).exists()).toBe(false)
		expect(toast).not.toHaveBeenCalled()
	})

	it('shows nothing while the core has not answered', async () => {
		const { wrapper } = mountBar(vi.fn(never))
		await flushPromises()

		expect(badge(wrapper).exists()).toBe(false)
	})

	it('opens the Operating system window on the view the core gave, with its focus left to the window', async () => {
		const view = osView({ state: 'security_ended', ends: '2026-08-31', precision: 'day' })
		const { wrapper, open } = mountBar(answer(view))
		await flushPromises()

		await badge(wrapper).trigger('click')

		expect(open).toHaveBeenCalledTimes(1)
		const options = open.mock.calls[0][0]
		expect(options.component).toBe(OsSupportModal)
		expect(options.props.os).toEqual(view)
		expect(options.hasModalCard).toBe(true)
		expect(options.trapFocus).toBe(true)
		expect(options.autoFocus).toBe(false)
		expect(options.canCancel).toEqual(expect.arrayContaining(['escape', 'outside']))
		// a dialog with a name, for a screen reader
		expect(options.ariaRole).toBe('dialog')
		expect(options.ariaModal).toBe(true)
		expect(options.ariaLabel).toBe('Operating system')
	})

	// Buefy leaves the focus on nothing when a window closes
	it.each([
		['Escape or a click outside', options => options.onCancel('escape')],
		['its Close button', options => options.events.close()],
	])('gives the focus back to the badge when the window closes by %s', async (_, close) => {
		const { wrapper, open } = mountBar(answer(osView({ state: 'security_ended', ends: '2026-08-31', precision: 'day' })), { attachTo: document.body })
		await flushPromises()
		await badge(wrapper).trigger('click')
		document.activeElement?.blur()
		expect(document.activeElement).not.toBe(badge(wrapper).element)

		close(open.mock.calls[0][0])

		expect(document.activeElement).toBe(badge(wrapper).element)
		wrapper.unmount()
	})
})

// The restart and the shutdown of the bar, while an upgrade of the operating system works on the machine: the core refuses, and the bar says why in a sentence
// of its own language files.
describe('the restart and the shutdown while an upgrade works on the machine', () => {
	const refusal = (error_code, data = {}) => ({ response: { status: 409, data: { success: 409, message: 'a sentence of the core <b>in English</b>', data: { error_code, error: 'x', data } } } })

	// the bar after the first click, which asks "Are you sure?"
	function bar(power) {
		const vm = {
			restart: 'Are you sure?',
			shutdown: 'Are you sure?',
			showPower: false,
			$t: key => key,
			$api: { sys: { power } },
			$buefy: { toast: { open: vi.fn() } },
			$messageBus: vi.fn(),
			$refs: { settingsDrop: { toggle: vi.fn() } },
		}
		vm.resetPower = TopBar.methods.resetPower.bind(vm)
		vm.power = TopBar.methods.power.bind(vm)
		return vm
	}

	it.each([
		['Restart', 'restart', 'os_upgrade_open', 'An upgrade of the operating system is changing the machine: it cannot be restarted or switched off until the upgrade stops or asks for it.'],
		['Shutdown', 'off', 'os_upgrade_open', 'An upgrade of the operating system is changing the machine: it cannot be restarted or switched off until the upgrade stops or asks for it.'],
		['Restart', 'restart', 'barrier_failed', 'Something that stands before the restart is not well. Mend it first.'],
	])('says the refusal of %s (%s, %s) in a sentence of the language files, never in the words of the core', async (key, path, code, sentence) => {
		const power = vi.fn(() => Promise.reject(refusal(code)))
		const vm = bar(power)

		vm.power(key)
		await flushPromises()

		expect(power).toHaveBeenCalledWith(path)
		expect(vm.$buefy.toast.open).toHaveBeenCalledWith({ message: sentence, type: 'is-danger' })
		expect(vm.showPower).toBe(false)
		expect(vm.restart).toBe('Restart')
		expect(vm.shutdown).toBe('Shutdown')
	})

	// a toast renders its message as HTML: what the core says never reaches it, whatever the failure
	it('says a sentence of its own for any other failure, and nothing the core wrote', async () => {
		const markup = '<b>in English</b><img src=x onerror=alert(1)>'
		const failures = [
			refusal('not_terminal'),
			{ response: { status: 500, data: { message: markup } } },
			{ response: { status: 502, data: { message: markup, data: markup } } },
			{ message: markup },
			new Error(markup),
			{},
		]
		for (const failure of failures) {
			const vm = bar(vi.fn(() => Promise.reject(failure)))

			vm.power('Restart')
			await flushPromises()

			expect(vm.$buefy.toast.open).toHaveBeenCalledTimes(1)
			expect(vm.$buefy.toast.open).toHaveBeenCalledWith({ message: 'Failed to perform power operation.', type: 'is-danger' })
		}
	})

	it('says it too when the core answers that it did not do it, in words of its own', async () => {
		const vm = bar(vi.fn(() => Promise.resolve({ data: { success: 500, message: '<b>no</b>', data: '' } })))

		vm.power('Shutdown')
		await flushPromises()

		expect(vm.$buefy.toast.open).toHaveBeenCalledWith({ message: 'Failed to perform power operation.', type: 'is-danger' })
		expect(vm.showPower).toBe(false)
	})

	it('has the sentence in English and in French', () => {
		expect(en['Failed to perform power operation.']).toBe('Failed to perform power operation.')
		expect(fr['Failed to perform power operation.']).toBeTruthy()
		expect(fr['Failed to perform power operation.']).not.toBe('Failed to perform power operation.')
	})
})

// The Fleet row: visible only when the core answers GET /v1/fleet, like the alerts row.
describe('the fleet row', () => {
	function bar() {
		const vm = {
			fleetAvailable: false,
			$buefy: { modal: { open: vi.fn() } },
			$refs: { settingsDrop: { toggle: vi.fn() } },
		}
		for (const name of ['getFleet', 'showFleet'])
			vm[name] = TopBar.methods[name].bind(vm)

		return vm
	}

	it('shows the Fleet row only when the core answers /v1/fleet', async () => {
		fleetApi.status.mockReturnValueOnce(Promise.resolve({ data: { success: 200, data: { role: 'none' } } }))
		const vm = bar()
		vm.getFleet()
		await flushPromises()
		expect(vm.fleetAvailable).toBe(true)

		fleetApi.status.mockReturnValueOnce(Promise.reject(new Error('404')))
		const older = bar()
		older.getFleet()
		await flushPromises()
		expect(older.fleetAvailable).toBe(false)
		expect(source).toMatch(/<!-- Fleet Start -->\s*<div v-if="fleetAvailable"/)
	})

	it('asks the core when the bar mounts', () => {
		const vm = {
			$EventBus: createEventBus(),
			getAlerts: vi.fn(),
			getFeeds: vi.fn(),
			getWeather: vi.fn(),
			getMonitors: vi.fn(),
			getRegistries: vi.fn(),
			getModules: vi.fn(),
			getOs: vi.fn(),
			getFleet: vi.fn(),
			getSync: vi.fn(),
			getLogs: vi.fn(),
			checkVersion: vi.fn(),
			getUserInfo: vi.fn(),
			getUsbStatus: vi.fn(),
			getTelemetry: vi.fn(),
			getFilesOwner: vi.fn(),
			getAutoUpdate: vi.fn(),
			getHardwareInfo: vi.fn(),
			onTelemetryChanged: vi.fn(),
		}
		mountBar(vm)
		expect(vm.getFleet).toHaveBeenCalledTimes(1)
	})

	it('opens the dialog from Configure', async () => {
		const vm = bar()
		await vm.showFleet()
		expect(source).toMatch(/<!-- Fleet Start -->[\s\S]*?@click="showFleet"[\s\S]*?<!-- Fleet End -->/)
		expect(vm.$refs.settingsDrop.toggle).toHaveBeenCalled()
		expect(vm.$buefy.modal.open).toHaveBeenCalledWith(expect.objectContaining({ component: FleetModal }))
	})

	it('shows the remote access row with the fleet row and opens its window', async () => {
		expect(source).toMatch(/<!-- Fleet End -->\s*<!-- Remote access Start -->\s*<div v-if="fleetAvailable"[\s\S]*?icon="cellphone-link"[\s\S]*?@click="showRemoteAccess"[\s\S]*?<!-- Remote access End -->/)
		const vm = bar()
		vm.showRemoteAccess = TopBar.methods.showRemoteAccess.bind(vm)
		await vm.showRemoteAccess()
		expect(vm.$refs.settingsDrop.toggle).toHaveBeenCalled()
		expect(vm.$buefy.modal.open).toHaveBeenCalledWith(expect.objectContaining({ component: RemoteAccessModal }))
	})

	// an icon name the installed font lacks draws nothing
	it('has an icon the installed Material Design font draws', () => {
		const icon = source.match(/<!-- Fleet Start -->[\s\S]*?icon="([^"]+)"/)[1]
		const mdi = readFileSync('node_modules/@mdi/font/css/materialdesignicons.css', 'utf8')
		expect(mdi).toContain(`.mdi-${icon}::before`)
	})

	it('says "Fleet" in English and French', () => {
		expect(en.Fleet).toBe('Fleet')
		expect(fr.Fleet).toBe('Flotte')
	})
})

describe('the logs row', () => {
	function bar() {
		const vm = {
			logsAvailable: false,
			$buefy: { modal: { open: vi.fn() } },
			$refs: { settingsDrop: { toggle: vi.fn() } },
		}
		for (const name of ['getLogs', 'showLogsSettings'])
			vm[name] = TopBar.methods[name].bind(vm)

		return vm
	}

	it('shows, after Alerts, once AppManagement answers the logs settings', async () => {
		hasLogs.mockResolvedValue(true)
		const vm = bar()

		await vm.getLogs()

		expect(vm.logsAvailable).toBe(true)
		expect(source).toMatch(/<!-- Alerts End -->\s*<!-- Logs Start -->\s*<div v-if="logsAvailable"[\s\S]*?text-box-outline[\s\S]*?\$t\("Logs"\)[\s\S]*?@click="showLogsSettings"[\s\S]*?\$t\("Configure"\)[\s\S]*?<!-- Logs End -->/)
	})

	// an AppManagement older than the feature answers 404: no row
	it('shows no row against an older AppManagement', async () => {
		hasLogs.mockResolvedValue(false)
		const vm = bar()

		await vm.getLogs()

		expect(vm.logsAvailable).toBe(false)
	})

	it('asks when the bar mounts', () => {
		const vm = { $EventBus: createEventBus() }
		for (const name of ['getAlerts', 'getFeeds', 'getWeather', 'getMonitors', 'getRegistries', 'getLogs', 'getModules', 'getFleet', 'getSync', 'getOs', 'checkVersion', 'getUserInfo', 'getUsbStatus', 'getTelemetry', 'getFilesOwner', 'getAutoUpdate', 'getHardwareInfo', 'onTelemetryChanged'])
			vm[name] = vi.fn()

		mountBar(vm)

		expect(vm.getLogs).toHaveBeenCalledTimes(1)
	})

	it('opens the settings from Configure', async () => {
		const vm = bar()

		await vm.showLogsSettings()

		expect(vm.$refs.settingsDrop.toggle).toHaveBeenCalled()
		expect(vm.$buefy.modal.open).toHaveBeenCalledWith(expect.objectContaining({ component: LogsSettingsModal, hasModalCard: true, canCancel: ['escape'] }))
	})
})

// The new login page switch: the box keeps the choice, for every browser.
describe('the new login page switch', () => {
	function bar(setLoginStyle) {
		const vm = {
			loginBeta: true,
			loginBetaSaving: false,
			$api: { users: { setLoginStyle } },
			$buefy: { toast: { open: vi.fn() } },
			$store: { commit: vi.fn() },
			$t: s => s,
		}
		return vm
	}

	it('sits under the new dashboard switch', () => {
		expect(source.indexOf('<!-- Beta login page Switch Start')).toBeGreaterThan(source.indexOf('<!-- Beta dashboard Switch End -->'))
	})

	// the router's status call has the answer already: no call of its own, so a
	// late answer can never move the switch back
	it('starts from the store and asks nothing when the bar mounts', () => {
		expect(TopBar.data.call({ $store: { state: { loginStyle: 'beta' } }, getInitLang: () => 'en_us' }).loginBeta).toBe(true)
		expect(TopBar.data.call({ $store: { state: { loginStyle: 'classic' } }, getInitLang: () => 'en_us' }).loginBeta).toBe(false)
		expect(source).not.toMatch(/getLoginStyle|getUserStatus\(\)\.then\(\(res\) => \{\s*this\.loginBeta/)
	})

	it('tells the box, and the store (and this browser) follow', async () => {
		const setLoginStyle = vi.fn(() => Promise.resolve({ data: { success: 200 } }))
		const vm = bar(setLoginStyle)
		await TopBar.methods.setLoginBeta.call(vm, true)
		expect(setLoginStyle).toHaveBeenCalledWith('beta')
		expect(vm.$store.commit).toHaveBeenCalledWith('SET_LOGIN_STYLE', 'beta')
		expect(vm.loginBeta).toBe(true)
		expect(vm.loginBetaSaving).toBe(false)

		vm.loginBeta = false
		await TopBar.methods.setLoginBeta.call(vm, false)
		expect(setLoginStyle).toHaveBeenLastCalledWith('classic')
		expect(vm.$store.commit).toHaveBeenLastCalledWith('SET_LOGIN_STYLE', 'classic')
	})

	it('goes back where it was when the box refuses, and says so', async () => {
		const vm = bar(() => Promise.reject(new Error('500')))
		await TopBar.methods.setLoginBeta.call(vm, true)
		expect(vm.loginBeta).toBe(false)
		expect(vm.$buefy.toast.open).toHaveBeenCalledWith(expect.objectContaining({ message: 'The login page could not be changed', type: 'is-danger' }))
		expect(vm.$store.commit).not.toHaveBeenCalled()
		expect(vm.loginBetaSaving).toBe(false)
	})
})

// The box can end every session it opens with the browser (CasaOS#394): the admin's, as the box refuses it to the others.
describe('the switch that ends every session with the browser', () => {
	function bar(setSessionEndsWithBrowser) {
		return {
			sessionEndsWithBrowser: true,
			sessionEndsWithBrowserSaving: false,
			$api: { users: { setSessionEndsWithBrowser } },
			$buefy: { toast: { open: vi.fn() } },
			$store: { commit: vi.fn() },
			$t: s => s,
		}
	}

	it('sits under the login page switch, for the admin only', () => {
		const start = source.indexOf('<!-- Session ends with the browser Switch Start')
		const row = source.slice(start, source.indexOf('<!-- Session ends with the browser Switch End -->'))
		expect(start).toBeGreaterThan(source.indexOf('<!-- Beta login page Switch End -->'))
		expect(row).toMatch(/v-if="\$store.getters.isAdmin"/)
		expect(row).toMatch(/settingsRowOut\('sessionEndsWithBrowser'\)/)
		expect(row).toMatch(/\$t\("End the session when the browser closes"\)/)
	})

	it('starts from the store', () => {
		expect(TopBar.data.call({ $store: { state: { sessionEndsWithBrowser: true } }, getInitLang: () => 'en_us' }).sessionEndsWithBrowser).toBe(true)
		expect(TopBar.data.call({ $store: { state: {} }, getInitLang: () => 'en_us' }).sessionEndsWithBrowser).toBe(false)
	})

	it('tells the box, and the store follows', async () => {
		const set = vi.fn(() => Promise.resolve({ data: { success: 200 } }))
		const vm = bar(set)
		await TopBar.methods.setSessionEndsWithBrowser.call(vm, true)
		expect(set).toHaveBeenCalledWith(true)
		expect(vm.$store.commit).toHaveBeenCalledWith('SET_SESSION_ENDS_WITH_BROWSER', true)
		expect(vm.sessionEndsWithBrowserSaving).toBe(false)
		await TopBar.methods.setSessionEndsWithBrowser.call(vm, false)
		expect(set).toHaveBeenLastCalledWith(false)
	})

	it('goes back where it was when the box refuses, and says so', async () => {
		const vm = bar(() => Promise.reject(new Error('500')))
		await TopBar.methods.setSessionEndsWithBrowser.call(vm, true)
		expect(vm.sessionEndsWithBrowser).toBe(false)
		expect(vm.$buefy.toast.open).toHaveBeenCalledWith(expect.objectContaining({ message: 'The setting could not be changed', type: 'is-danger' }))
		expect(vm.$store.commit).not.toHaveBeenCalled()
		expect(vm.sessionEndsWithBrowserSaving).toBe(false)
	})
})

describe('top bar dropdown widths (#106)', () => {
	const styles = source.slice(source.indexOf('<style'))

	it('makes only the settings panel wide on a PC, not the Account menu', () => {
		expect(source).toMatch(/<b-dropdown ref="settingsDrop"[^>]*class="navbar-item settings-drop is-glass"/)
		// the 72rem width sits under .settings-drop, never on every dropdown of the bar
		expect(styles).toMatch(/\.settings-drop \.dropdown-menu \{\s*@media screen and \(min-width: 1024px\) \{\s*width: min\(72rem/)
		expect(styles.match(/72rem/g)).toHaveLength(1)
	})
})

// CasaOS#269: the two columns of cards stack on their own. jsdom has no layout, so this only holds the rule's scope: floating
// during a search would leave a hole where a hidden card was, and without the list the grid has three columns.
describe('the settings cards', () => {
	it('float in two columns only with the list of categories and outside a search', () => {
		expect(source).toMatch(/@container \(min-width: 45rem\) \{\s*\._settings-panel\.has-nav:not\(\.is-searching\) \._settings-card \{\s*float: left;/)
	})
})

describe('the update channel (pre-releases)', () => {
	it('is a row of the updates section, shown when the core says its channel', () => {
		expect(source).toMatch(/<!-- Update channel Start[\s\S]*?v-if="!updateInfo.image_managed && updateInfo.channel"[\s\S]*?value="release"[\s\S]*?value="prerelease"[\s\S]*?<!-- Update channel End -->/)
		expect(source).toMatch(/v-if="updateInfo.version && updateInfo.version.prerelease"/)
	})

	it('saves the channel, then asks for the version again at once', async () => {
		const setUpdateChannel = vi.fn(() => Promise.resolve({ data: { success: 200 } }))
		const vm = { updateInfo: { channel: 'release', need_update: false }, channelSaving: false, $api: { sys: { setUpdateChannel } }, checkVersion: vi.fn(), $buefy: { toast: { open: vi.fn() } }, $t: key => key }
		await TopBar.methods.setUpdateChannel.call(vm, 'prerelease')
		expect(setUpdateChannel).toHaveBeenCalledWith('prerelease')
		expect(vm.updateInfo.channel).toBe('prerelease')
		expect(vm.checkVersion).toHaveBeenCalledWith(true)
		expect(vm.channelSaving).toBe(false)
	})

	it('says when the channel could not be saved, and keeps the one shown', async () => {
		const vm = { updateInfo: { channel: 'release' }, channelSaving: false, $api: { sys: { setUpdateChannel: vi.fn(() => Promise.reject(new Error('500'))) } }, checkVersion: vi.fn(), $buefy: { toast: { open: vi.fn() } }, $t: key => key }
		await TopBar.methods.setUpdateChannel.call(vm, 'prerelease')
		expect(vm.updateInfo.channel).toBe('release')
		expect(vm.$buefy.toast.open).toHaveBeenCalledTimes(1)
		expect(vm.checkVersion).not.toHaveBeenCalled()
	})
})

// The API widgets are the administrator's: the row asks the box nothing, and the window says so itself when the core is too old.
describe('the API widgets row of the settings', () => {
	const row = source.match(/<!-- API widgets Start -->([\s\S]*?)<!-- API widgets End -->/)?.[1] ?? ''

	it('is next to the footer news, for the administrator only, with a real button', () => {
		expect(source).toMatch(/<!-- Footer news End -->\s*<!-- API widgets Start -->/)
		expect(row).toMatch(/^\s*<div v-if="\$store\.getters\.isAdmin"/)
		expect(row).toMatch(/\{\{ \$t\("API widgets"\) \}\}/)
		expect(row).toMatch(/<b-button data-api-widgets-configure[^>]*@click="showApiWidgets"/)
	})

	it('asks the box nothing to show the row', () => {
		expect(source).not.toMatch(/getApiWidgets|listWidgets/)
	})

	it('opens the window, which is left to say when the widgets change', () => {
		const open = vi.fn()
		const toggle = vi.fn()
		TopBar.methods.showApiWidgets.call({ $refs: { settingsDrop: { toggle } }, $buefy: { modal: { open } } })
		expect(toggle).toHaveBeenCalledTimes(1)
		expect(open).toHaveBeenCalledTimes(1)
		// Escape is not Buefy's: it would close this window under the editor it opens (modalStack.js)
		expect(open.mock.calls[0][0]).toMatchObject({ component: ApiWidgetsModal, hasModalCard: true, trapFocus: true, canCancel: [], customClass: expect.stringMatching(/^settings-window-\d+ vm-escape-\d+$/) })
	})

	// what the window asks for: the editor of a widget or of a new one, an import, an export
	function opened() {
		const open = vi.fn()
		const vm = { $refs: { settingsDrop: { toggle: vi.fn() } }, $t: key => key, $buefy: { modal: { open }, toast: { open: vi.fn() }, dialog: { confirm: vi.fn() } } }
		vm.editApiWidget = TopBar.methods.editApiWidget.bind(vm)
		TopBar.methods.showApiWidgets.call(vm)
		return { vm, open, asked: open.mock.calls[0][0].events }
	}
	const widget = { id: 'ab12cd34', base: 'http://192.168.1.10', recipe: { recasaos_widget: 1, name: 'NAS', query: { limit: '5' } } }

	it('opens the editor on the widget to change, or on nothing for a new one, over the window', () => {
		const { open, asked } = opened()
		asked.edit(widget)
		asked.edit(null)
		expect(open.mock.calls[1][0]).toMatchObject({ component: ApiWidgetEditor, props: { widget, recipe: null }, hasModalCard: true, trapFocus: true, canCancel: false })
		expect(open.mock.calls[2][0].props).toEqual({ widget: null, recipe: null })
	})

	it('opens the editor on an imported recipe, as a new widget, and on nothing for a file that is not one', () => {
		const { vm, open, asked } = opened()
		asked.import('{ not a recipe')
		expect(open).toHaveBeenCalledTimes(1)
		expect(vm.$buefy.toast.open).toHaveBeenCalledTimes(1)
		asked.import(JSON.stringify(widget.recipe))
		expect(open.mock.calls[1][0]).toMatchObject({ component: ApiWidgetEditor, props: { widget: null, recipe: widget.recipe } })
	})

	it('shows what a recipe holds before it exports it', () => {
		const { vm, asked } = opened()
		asked.export(widget)
		expect(vm.$buefy.dialog.confirm.mock.calls[0][0].message).toContain('query.limit: 5')
	})
})

// The bar's settings and the home share one object: a switch saved once must still reach the dashboard the next time.
describe('the domains row of the settings', () => {
	it('opens the window with Escape for the window on top only, as a removal asks over it', () => {
		const open = vi.fn()
		TopBar.methods.showDomains.call({ $refs: { settingsDrop: { toggle: vi.fn() } }, $buefy: { modal: { open } } })
		expect(open.mock.calls[0][0]).toMatchObject({ component: DomainsModal, hasModalCard: true, trapFocus: true, canCancel: [], customClass: expect.stringMatching(/^settings-window-\d+ vm-escape-\d+$/) })
	})
})

describe('the IP address row of the settings', () => {
	it('opens the window from the settings menu, for the owner only', () => {
		const open = vi.fn()
		TopBar.methods.showNetworkAddress.call({ $refs: { settingsDrop: { toggle: vi.fn() } }, $buefy: { modal: { open } } })
		expect(open.mock.calls[0][0]).toMatchObject({ component: NetworkAddressModal, hasModalCard: true, trapFocus: true })
		expect(source).toMatch(/<div v-if="\$store\.getters\.canWrite"\s+class="[^"]*" :class="\{ 'is-out': settingsRowOut\('ipAddress'\) \}">/)
	})
})

describe('the dashboard settings saved from the bar', () => {
	const never = () => new Promise(() => {})
	const waiting = new Proxy({}, { get: () => never })

	it('keeps the object the home shares after a save, so the compact tiles switch still reaches the dashboard', async () => {
		const shared = { lang: 'en_us', search_engine: 'https://duckduckgo.com/?q=', search_switch: true, recommend_switch: true, existing_apps_switch: true, dashboard_beta: true }
		const setCustomStorage = vi.fn((_, data) => Promise.resolve({ data: { success: 200, data: { ...data } } }))
		const wrapper = shallowMount(TopBar, {
			props: { initBarData: shared },
			global: {
				plugins: [Buefy],
				mocks: {
					$t: key => key,
					$te: () => true,
					$i18n: { locale: 'en_us' },
					$api: new Proxy({ users: new Proxy({ setCustomStorage }, { get: (target, name) => target[name] ?? never }) }, { get: (target, name) => target[name] ?? waiting }),
					$EventBus: createEventBus(),
					$messageBus: () => {},
					$buefy: { modal: { open: vi.fn() }, toast: { open: vi.fn() } },
					$store: {
						state: { isMobile: false, sidebarOpen: false, notImportList: [], appLaunchInIframe: false, user: { username: 'tester' } },
						commit: () => {},
						getters: { isAdmin: true, canWrite: true, canReadModule: () => true },
					},
				},
			},
		})

		localStorage.setItem('user', JSON.stringify({ username: 'tester' }))
		wrapper.vm.barData.dashboard_beta = true
		await wrapper.vm.saveData()
		wrapper.vm.barData.dashboard_compact_tiles = true
		await wrapper.vm.saveData()

		expect(shared.dashboard_compact_tiles).toBe(true)
		expect(setCustomStorage).toHaveBeenLastCalledWith('system', expect.objectContaining({ dashboard_compact_tiles: true }))

		// another tab signed in as someone else: this page's settings are not written as theirs
		setCustomStorage.mockClear()
		localStorage.setItem('user', JSON.stringify({ username: 'other' }))
		wrapper.vm.barData.dashboard_style = 'desktop'
		await wrapper.vm.saveData()
		expect(setCustomStorage).not.toHaveBeenCalled()
		localStorage.removeItem('user')
	})

	// CasaOS#425
	it('offers the fleet\'s apps on the home of a master only, not under Desktop mode, and saves the choice', async () => {
		const setCustomStorage = vi.fn((_, data) => Promise.resolve({ data: { success: 200, data: { ...data } } }))
		const shared = { lang: 'en_us', search_engine: 'https://duckduckgo.com/?q=', search_switch: true, recommend_switch: true, existing_apps_switch: true, dashboard_beta: true, dashboard_style: 'beta' }
		const bus = createEventBus()
		fleetApi.status.mockResolvedValue({ data: { data: { role: 'none' } } })
		const wrapper = shallowMount(TopBar, {
			props: { initBarData: shared },
			global: {
				plugins: [Buefy],
				renderStubDefaultSlot: true,
				stubs: { BDropdown: { template: '<div><slot name="trigger" /><slot /></div>' }, BDropdownItem: { template: '<div><slot /></div>' }, BField: { template: '<div><slot /></div>' } },
				mocks: {
					$t: key => key,
					$te: () => true,
					$i18n: { locale: 'en_us' },
					$api: new Proxy({ users: new Proxy({ setCustomStorage }, { get: (target, name) => target[name] ?? never }) }, { get: (target, name) => target[name] ?? waiting }),
					$EventBus: bus,
					$messageBus: () => {},
					$buefy: { modal: { open: vi.fn() }, toast: { open: vi.fn() } },
					$store: {
						state: { isMobile: false, sidebarOpen: false, notImportList: [], appLaunchInIframe: false, user: { username: 'tester' } },
						commit: () => {},
						getters: { isAdmin: true, canWrite: true, canReadModule: () => true },
					},
				},
			},
		})
		const row = () => wrapper.find('[data-fleet-apps]')
		await vi.waitFor(() => expect(wrapper.vm.fleetAvailable).toBe(true))
		expect(row().exists()).toBe(false)

		// it becomes a master, without a reload
		fleetApi.status.mockResolvedValue({ data: { data: { role: 'master' } } })
		bus.$emit(events.FLEET_CHANGED)
		await vi.waitFor(() => expect(row().exists()).toBe(true))

		localStorage.setItem('user', JSON.stringify({ username: 'tester' }))
		wrapper.vm.barData.dashboard_fleet_apps = true
		await wrapper.vm.saveData()
		expect(shared.dashboard_fleet_apps).toBe(true)
		expect(setCustomStorage).toHaveBeenLastCalledWith('system', expect.objectContaining({ dashboard_fleet_apps: true }))
		localStorage.removeItem('user')

		wrapper.vm.barData.dashboard_style = 'desktop'
		await wrapper.vm.$nextTick()
		expect(row().exists()).toBe(false)
		wrapper.unmount()
		fleetApi.status.mockImplementation(() => new Promise(() => {}))
	})

	it('has the compact tiles switch under the beta one, and its words in en, fr and pt_BR', () => {
		expect(source).toMatch(/v-if="readsAModule && barData.dashboard_beta"[\s\S]*?\{\{ \$t\("Compact tiles"\) \}\}[\s\S]*?v-model="barData.dashboard_compact_tiles"/)
		expect(en['Compact tiles']).toBe('Compact tiles')
		expect(fr['Compact tiles']).toBe('Tuiles compactes')
		expect(pt['Compact tiles']).toBeTruthy()
	})

	// CasaOS#277: the beta dashboard has no sidebar, so a phone's three-lines button there toggled nothing
	it('shows the sidebar button with the classic dashboard only', async () => {
		const commit = vi.fn()
		const mountWith = (dashboard_beta, sidebarOpen = false, dashboardStyle = 'classic') => shallowMount(TopBar, {
			props: { initBarData: { lang: 'en_us', search_engine: 'https://duckduckgo.com/?q=', search_switch: true, recommend_switch: true, existing_apps_switch: true, dashboard_beta } },
			global: {
				plugins: [Buefy],
				mocks: {
					$t: key => key,
					$te: () => true,
					$i18n: { locale: 'en_us' },
					$api: new Proxy({}, { get: () => waiting }),
					$EventBus: createEventBus(),
					$messageBus: () => {},
					$buefy: { modal: { open: vi.fn() }, toast: { open: vi.fn() } },
					$store: {
						state: { isMobile: true, sidebarOpen, notImportList: [], appLaunchInIframe: false, user: { username: 'tester' }, dashboardStyle },
						commit,
						getters: { isAdmin: true, canWrite: true, canReadModule: () => true },
					},
				},
			},
		})

		expect(mountWith(false).find('#sidebar-btn').exists()).toBe(true)
		// Desktop mode has none either: on a phone the bar is shown above it
		expect(mountWith(false, false, 'desktop').find('#sidebar-btn').exists()).toBe(false)
		const beta = mountWith(true)
		expect(beta.find('#sidebar-btn').exists()).toBe(false)
		// leaving the beta dashboard brings the button back
		beta.vm.barData.dashboard_beta = false
		await beta.vm.$nextTick()
		expect(beta.find('#sidebar-btn').exists()).toBe(true)

		// a sidebar left open when the button goes is closed, or the classic content would stay hidden
		const open = mountWith(false, true)
		open.vm.barData.dashboard_beta = true
		await open.vm.$nextTick()
		expect(commit).toHaveBeenCalledWith('SET_SIDEBAR_CLOSE')
	})
})

// The Address monitoring row: the owner's, and only against a core that has the route (an older one answers 400).
describe('the address monitoring row', () => {
	function bar(isAdmin) {
		const vm = {
			monitorsAvailable: false,
			$store: { getters: { isAdmin } },
			$buefy: { modal: { open: vi.fn() } },
			$refs: { settingsDrop: { toggle: vi.fn() } },
		}
		for (const name of ['getMonitors', 'showMonitors'])
			vm[name] = TopBar.methods[name].bind(vm)
		return vm
	}

	it('shows once the core answers, and opens the window', async () => {
		listMonitors.mockReset().mockResolvedValue([])
		const vm = bar(true)
		vm.getMonitors()
		await flushPromises()
		expect(vm.monitorsAvailable).toBe(true)

		vm.showMonitors()
		expect(vm.$buefy.modal.open.mock.calls[0][0].component).toBe(MonitorsModal)
		expect(source).toMatch(/<div v-if="\$store\.getters\.isAdmin && monitorsAvailable"/)
	})

	it('shows no row against an older core, and does not ask for another account', async () => {
		listMonitors.mockReset().mockRejectedValue(new Error('400'))
		const vm = bar(true)
		vm.getMonitors()
		await flushPromises()
		expect(vm.monitorsAvailable).toBe(false)

		listMonitors.mockReset()
		bar(false).getMonitors()
		expect(listMonitors).not.toHaveBeenCalled()
	})
})

// The Private registries row: the owner's, and only against an app management that has the route (an older one answers 400).
describe('the private registries row', () => {
	function bar(isAdmin) {
		const vm = {
			registriesAvailable: false,
			$store: { getters: { isAdmin } },
			$buefy: { modal: { open: vi.fn() } },
			$refs: { settingsDrop: { toggle: vi.fn() } },
		}
		for (const name of ['getRegistries', 'showRegistries'])
			vm[name] = TopBar.methods[name].bind(vm)
		return vm
	}

	it('shows once the box answers, and opens the window', async () => {
		listRegistries.mockReset().mockResolvedValue([])
		const vm = bar(true)
		vm.getRegistries()
		await flushPromises()
		expect(vm.registriesAvailable).toBe(true)

		vm.showRegistries()
		expect(vm.$buefy.modal.open.mock.calls[0][0].component).toBe(RegistriesModal)
		expect(source).toContain('<div v-if="$store.getters.isAdmin && registriesAvailable"')
	})

	it('shows no row against an older box, and does not ask for another account', async () => {
		listRegistries.mockReset().mockRejectedValue(new Error('400'))
		const vm = bar(true)
		vm.getRegistries()
		await flushPromises()
		expect(vm.registriesAvailable).toBe(false)

		listRegistries.mockReset()
		bar(false).getRegistries()
		expect(listRegistries).not.toHaveBeenCalled()
	})
})

// CasaOS#269: the rows of the menu are put in categories. Only Display is an account's; every other
// category is the owner's, and so is the box-wide card of Display.
describe('the settings categories', () => {
	const panel = source.slice(source.indexOf('class="_settings-panel"'), source.indexOf('<!-- Restart or Shutdown Start -->'))
	const sections = [...panel.matchAll(/<section ([^>]*)data-settings-category="([a-z]+)"/g)].map(m => ({ attrs: m[1], id: m[2] }))
	const sectionText = id => panel.slice(panel.indexOf(`data-settings-category="${id}"`), panel.indexOf('</section>', panel.indexOf(`data-settings-category="${id}"`)))

	it('has one section per category, in the order of the list', () => {
		expect(sections.map(s => s.id)).toEqual(SETTINGS_CATEGORIES.map(c => c.id))
	})

	it('guards every category of the owner as a whole, and shows Display to any account', () => {
		for (const { attrs, id } of sections) {
			const owner = SETTINGS_CATEGORIES.find(c => c.id === id).owner === true
			expect(attrs.startsWith('v-if="$store.getters.canWrite" '), id).toBe(owner)
		}
	})

	it('keeps all 46 rows, each in one category', () => {
		// the dashboard style row draws its own (DashboardStyleRow.vue)
		const rows = panel.match(/class="[^"]*\b_row\b[^"]*"/g)
		expect(rows).toHaveLength(46)
		expect(panel).toContain('<DashboardStyleRow')
		const perCategory = Object.fromEntries(sections.map(({ id }) => [id, (sectionText(id).match(/class="[^"]*\b_row\b[^"]*"/g) ?? []).length]))
		expect(perCategory).toEqual({ display: 14, system: 11, storage: 2, docker: 7, accounts: 4, monitoring: 3, updates: 5 })
	})

	it('shows an account only its own rows of Display', () => {
		const display = sectionText('display')
		// the box-wide card is the owner's
		expect(display).toMatch(/<div v-if="\$store\.getters\.canWrite" class="_settings-card">\s*<p class="_settings-group">\s*\{\{ \$t\("For the whole box"\) \}\}[\s\S]*?Footer news[\s\S]*?API widgets[\s\S]*?Weather/)
		// and the full-screen Terminal keeps its own guard
		expect(display).toMatch(/<div v-if="\$store\.getters\.canWrite"\s+class="is-flex is-align-items-center _row _box"[^>]*>[\s\S]{0,300}Open the Terminal full screen/)
	})

	it('marks the Updates category when the system or a module has an update', () => {
		expect(panel).toMatch(/'update-icon-dot': category\.id === 'updates' && \(updateInfo\.need_update \|\| moduleUpdates > 0\)/)
	})

	it('remembers the category opened, and a phone opens on the list', () => {
		localStorage.clear()
		const vm = { settingsIn: false }
		TopBar.methods.openSettingsCategory.call(vm, 'docker')
		expect(vm.settingsCategory).toBe('docker')
		expect(vm.settingsIn).toBe(true)
		expect(localStorage.getItem(SETTINGS_CATEGORY_KEY)).toBe('docker')
		expect(source).toMatch(/onOpen\(isOpen\) \{\s*if \(isOpen\) \{\s*\/\/ a phone opens on the list of categories, unless a window of the menu just closed: then where it was\s*const back = this\.settingsReturn\s*this\.settingsReturn = null\s*this\.settingsIn = Boolean\(back\?\.inside\)/)
	})

	it('moves between categories with the arrows, Home and End, round the list', async () => {
		const vm = {
			settingsCategories: SETTINGS_CATEGORIES,
			openSettingsCategory: vi.fn(),
			$nextTick: fn => fn(),
			$el: { querySelector: vi.fn(() => ({ focus: vi.fn() })) },
		}
		const key = (k, index) => {
			const event = { key: k, preventDefault: vi.fn() }
			TopBar.methods.onSettingsTabKey.call(vm, event, index)
			return event
		}
		key('ArrowDown', 0)
		expect(vm.openSettingsCategory).toHaveBeenLastCalledWith('system')
		key('ArrowUp', 0)
		expect(vm.openSettingsCategory).toHaveBeenLastCalledWith('updates')
		key('ArrowDown', 6)
		expect(vm.openSettingsCategory).toHaveBeenLastCalledWith('display')
		key('End', 2)
		expect(vm.openSettingsCategory).toHaveBeenLastCalledWith('updates')
		key('Home', 4)
		expect(vm.openSettingsCategory).toHaveBeenLastCalledWith('display')
		expect(vm.$el.querySelector).toHaveBeenLastCalledWith('[data-settings-tab="display"]')
		vm.openSettingsCategory.mockClear()
		expect(key('Tab', 1).preventDefault).not.toHaveBeenCalled()
		expect(vm.openSettingsCategory).not.toHaveBeenCalled()
	})

	it('names a button by what it does: Configure opens a window of settings', () => {
		const button = handler => panel.match(new RegExp(String.raw`@click="${handler}">\s*\{\{ \$t\("([^"]+)"\)`))[1]
		for (const handler of ['showChangeWallpaperModal', 'showPortPanel', 'showDockerLocation', 'showAppAutoUpdate'])
			expect(button(handler), handler).toBe('Configure')
		expect(button('showDockerCleanup')).toBe('Clean up…')
	})

	// a choice that hides apps from the dashboard always keeps its way back
	it('always offers the switch of the other Docker containers', () => {
		const row = panel.slice(panel.indexOf('Show other Docker container app(s) Switch Start'), panel.indexOf('Show other Docker container app(s) Switch End'))
		expect(row).toContain('v-model="barData.existing_apps_switch"')
		expect(row).not.toContain('v-if')
	})

	it('ties each row of the search to one row of its category', () => {
		for (const { id, category } of SETTINGS_ROWS) {
			const binding = `settingsRowOut('${id}')`
			expect(panel.split(binding), id).toHaveLength(2)
			expect(sectionText(category), id).toContain(binding)
		}
		// and no row of the panel is left out of the search
		expect(panel.match(/settingsRowOut\('/g)).toHaveLength(47)
	})

	it('shows every category while searching, and no tab as the open one', () => {
		for (const { attrs, id } of sections)
			expect(attrs, id).toContain(`v-show="settingsSearching || currentSettingsCategory === '${id}'"`)
		expect(panel).toContain(':aria-selected="!settingsSearching && category.id === currentSettingsCategory"')
	})

	it('hides only the rows without the words while searching', () => {
		const vm = { settingsSearching: false, settingsMatches: new Set(['language']) }
		expect(TopBar.methods.settingsRowOut.call(vm, 'port')).toBe(false)
		vm.settingsSearching = true
		expect(TopBar.methods.settingsRowOut.call(vm, 'port')).toBe(true)
		expect(TopBar.methods.settingsRowOut.call(vm, 'language')).toBe(false)
	})

	it('empties the search when the menu opens or a category is picked, and "/" focuses it', () => {
		const vm = { settingsQuery: 'docker' }
		TopBar.methods.openSettingsCategory.call(vm, 'system')
		expect(vm.settingsQuery).toBe('')
		expect(source).toMatch(/this\.settingsIn = Boolean\(back\?\.inside\)\s*this\.settingsQuery = back\?\.query \?\? ''\s*\/\/ the focus back on the control that opened the window, once the menu is drawn\s*if \(back\)\s*setTimeout\(focusSettingsReturn, 200, back, this\.\$refs\.settingsDrop\)\s*document\.addEventListener\('keydown', this\.onSettingsSlash\)/)
		const focus = vi.fn()
		const event = { key: '/', target: { tagName: 'BODY' }, preventDefault: vi.fn() }
		TopBar.methods.onSettingsSlash.call({ $refs: { settingsSearch: { focus } } }, event)
		expect(focus).toHaveBeenCalled()
		expect(event.preventDefault).toHaveBeenCalled()
		// an account with one category has no search: the key is left alone
		const alone = { ...event, preventDefault: vi.fn() }
		TopBar.methods.onSettingsSlash.call({ $refs: {} }, alone)
		expect(alone.preventDefault).not.toHaveBeenCalled()
	})
})

describe('what Desktop mode asks of the bar it covers', () => {
	it('opens the Backups window and the update window on their events', () => {
		const vm = { $EventBus: createEventBus(), $store: { state: {}, getters: {} }, canWrite: false, showBackupDestinations: vi.fn(), openUpdate: vi.fn() }
		// not the owner's box reads: only the listeners matter here
		for (const name of ['getUserInfo', 'getUsbStatus', 'getHardwareInfo', 'getLogs'])
			vm[name] = vi.fn()
		TopBar.mounted.call(vm)
		vm.$EventBus.$emit('casaUI:openBackups')
		vm.$EventBus.$emit('casaUI:openUpdate')
		expect(vm.showBackupDestinations).toHaveBeenCalled()
		expect(vm.openUpdate).toHaveBeenCalled()
	})

	it('opens the update window only when a fresh check still finds one', async () => {
		// undefined: the check failed, whatever an earlier one had said
		for (const found of [{ need_update: true }, { need_update: false }, undefined]) {
			const vm = { updateInfo: { need_update: true }, checkVersion: vi.fn(async () => found), showUpdateModal: vi.fn() }
			await TopBar.methods.openUpdate.call(vm)
			expect(vm.showUpdateModal).toHaveBeenCalledTimes(found?.need_update ? 1 : 0)
		}
	})
})

describe('closing the Settings menu on a phone (CasaOS#420)', () => {
	it('has a close button with its name, shown below the desktop width', () => {
		expect(source).toMatch(/<button :aria-label="\$t\('Close'\)" class="close-button _settings-close" type="button" @click="closeMenu\(\$refs\.settingsDrop\)">/)
		expect(source).toMatch(/\._settings-close\.close-button \{\s*display: none;/)
		expect(source).toMatch(/\._settings-head \._settings-close \{\s*display: flex;/)
	})
})

describe('closing a menu of the bar by its Close button (CasaOS#420)', () => {
	it('closes it and gives the focus back to what opened it', () => {
		const menu = { toggle: vi.fn(), $refs: { trigger: { focus: vi.fn() } } }
		TopBar.methods.closeMenu(menu)
		expect(menu.toggle).toHaveBeenCalledOnce()
		expect(menu.$refs.trigger.focus).toHaveBeenCalledOnce()
		expect(source).toContain('@close="closeMenu($refs.accountDrop)"')
	})
})
