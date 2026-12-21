// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { focusSettingsReturn, leaveSettings, openFromSettings } from './reopen'

// A fake TopBar: the menu (a dropdown open or shut), where it stood, and the windows it opened.
function bar({ open = true, inside = true, query = '', route = '/' } = {}) {
	const drop = { isActive: open }
	drop.toggle = vi.fn(() => {
		drop.isActive = !drop.isActive
	})
	return {
		settingsIn: inside,
		settingsQuery: query,
		settingsReturn: null,
		$route: { fullPath: route },
		$refs: { settingsDrop: drop },
		$buefy: { modal: { open: vi.fn(params => params) } },
	}
}

describe('a window opened from the Settings menu (CasaOS#269)', () => {
	beforeEach(() => vi.useFakeTimers())
	afterEach(() => {
		vi.useRealTimers()
		document.body.innerHTML = ''
	})

	it('shuts the menu, then opens it again where it was when the window closes', () => {
		const vm = bar({ inside: true, query: 'docker' })

		const params = openFromSettings(vm, { component: 'Alerts', canCancel: ['escape'] })
		expect(vm.$refs.settingsDrop.isActive).toBe(false)
		expect(params).toMatchObject({ component: 'Alerts', canCancel: ['escape'] })

		params.onClose()
		vi.runAllTimers()
		expect(vm.$refs.settingsDrop.isActive).toBe(true)
		expect(vm.settingsReturn).toMatchObject({ inside: true, query: 'docker' })
	})

	it('leaves a shut menu shut while the window opens', () => {
		const vm = bar({ open: false })

		openFromSettings(vm, {})

		expect(vm.$refs.settingsDrop.toggle).not.toHaveBeenCalled()
	})

	it('does not come back when the window led to another page', () => {
		const vm = bar({ route: '/' })
		const params = openFromSettings(vm, {})

		vm.$route.fullPath = '/fleet'
		params.onClose()
		vi.runAllTimers()

		expect(vm.$refs.settingsDrop.isActive).toBe(false)
	})

	it('does not come back while another window is still open, one this window opened', () => {
		const vm = bar()
		const params = openFromSettings(vm, {})

		document.body.innerHTML = '<div class="modal is-active"></div>'
		params.onClose()
		vi.runAllTimers()

		expect(vm.$refs.settingsDrop.isActive).toBe(false)
	})

	it('comes back while its own window still fades out', () => {
		const vm = bar()
		const params = openFromSettings(vm, { customClass: 'mine' })

		document.body.innerHTML = `<div class="modal is-active ${params.customClass}"></div>`
		params.onClose()
		vi.runAllTimers()

		expect(params.customClass).toMatch(/^mine settings-window-\d+$/)
		expect(vm.$refs.settingsDrop.isActive).toBe(true)
	})

	it('does not come back for a window opened while the menu was shut (from a card, an alert)', () => {
		const vm = bar({ open: false })
		const params = openFromSettings(vm, {})

		params.onClose()
		vi.runAllTimers()

		expect(vm.$refs.settingsDrop.toggle).not.toHaveBeenCalled()
	})

	it('gives the focus back to the control that opened the window, if it is still shown', () => {
		document.body.innerHTML = '<button id="row">Configure</button>'
		const control = document.getElementById('row')
		control.focus()
		const vm = bar()
		const params = openFromSettings(vm, {})
		control.blur()

		params.onClose()
		vi.runAllTimers()
		expect(vm.settingsReturn.focus).toBe(control)
		focusSettingsReturn(vm.settingsReturn, vm.$refs.settingsDrop)

		expect(document.activeElement).toBe(control)
		control.remove()
		expect(() => focusSettingsReturn(vm.settingsReturn, vm.$refs.settingsDrop)).not.toThrow()
	})

	it('leaves the focus alone when the menu was shut again before the timer', () => {
		document.body.innerHTML = '<button id="row">Configure</button>'
		const control = document.getElementById('row')

		focusSettingsReturn({ focus: control }, { isActive: false })

		expect(document.activeElement).not.toBe(control)
	})

	it('comes back once when the window says close twice in the same tick', () => {
		const vm = bar()
		const params = openFromSettings(vm, {})

		params.onClose()
		params.onClose()
		vi.runAllTimers()

		expect(vm.$refs.settingsDrop.toggle).toHaveBeenCalledTimes(2)
		expect(vm.$refs.settingsDrop.isActive).toBe(true)
	})

	it('shuts the menu at the click and notes where it was, for a window that loads after', () => {
		const vm = bar({ inside: true, query: 'fleet' })

		const left = leaveSettings(vm)
		expect(vm.$refs.settingsDrop.isActive).toBe(false)
		const params = openFromSettings(vm, {}, { left })
		expect(vm.$refs.settingsDrop.toggle).toHaveBeenCalledTimes(1)

		params.onClose()
		vi.runAllTimers()
		expect(vm.$refs.settingsDrop.isActive).toBe(true)
		expect(vm.settingsReturn).toMatchObject({ inside: true, query: 'fleet' })
	})

	it('keeps an onClose of its own', () => {
		const own = vi.fn()
		const params = openFromSettings(bar(), { onClose: own })

		params.onClose()

		expect(own).toHaveBeenCalled()
	})
})

describe('the windows of the Settings menu', () => {
	const source = readFileSync(join(import.meta.dirname, '../TopBar.vue'), 'utf8')
	const opener = name => source.slice(source.indexOf(`\n\t\t${name}(`), source.indexOf('\n\t\t},', source.indexOf(`\n\t\t${name}(`)))

	it.each([
		'showAppAutoUpdate',
		'showDockerCleanup',
		'showDockerLocation',
		'showContainerEngines',
		'showShareAccounts',
		'showBackupDestinations',
		'showCloudSync',
		'showWeather',
		'showFeeds',
		'showMonitors',
		'showRegistries',
		'showGlobalVariables',
		'showApiWidgets',
		'showAlerts',
		'showPowerTuning',
		'showLogsSettings',
		'showAccounts',
		'showFleet',
		'showRemoteAccess',
		'showModules',
		'showPortPanel',
		'showNetworkAddress',
		'showTelemetryPreview',
		'showUpdateModal',
		'showUpgradeLog',
		'showSystemPackageUpdateModal',
		'showAppLaunchModal',
	])('%s brings the menu back', (name) => {
		expect(opener(name)).toContain('openFromSettings(this, {')
		expect(opener(name)).not.toContain('$buefy.modal.open')
	})

	// The page reloads (an update) or moves (the port) without closing the window: no window is told not to come back
	it('lets every window bring the menu back', () => {
		expect(source).not.toMatch(/reopen: false/)
	})

	it.each(['showPowerTuning', 'showLogsSettings', 'showAccounts', 'showFleet', 'showRemoteAccess'])('%s shuts the menu before its window loads', (name) => {
		expect(opener(name)).toMatch(/const left = leaveSettings\(this\)\s*return import\(/)
		expect(opener(name)).toMatch(/\}, \{ left \}\)/)
	})

	it('opens on the category, the search and the phone screen it left', () => {
		expect(opener('onOpen')).toMatch(/settingsReturn/)
	})
})
