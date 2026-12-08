// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { focusSettingsReturn, openFromSettings } from './reopen'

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

	it('does not come back after a window that reloads the page or leaves it (reopen: false)', () => {
		const vm = bar()
		const params = openFromSettings(vm, {}, { reopen: false })

		expect(vm.$refs.settingsDrop.isActive).toBe(false)
		params.onClose()
		vi.runAllTimers()

		expect(vm.$refs.settingsDrop.isActive).toBe(false)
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
		focusSettingsReturn(vm.settingsReturn)

		expect(document.activeElement).toBe(control)
		control.remove()
		expect(() => focusSettingsReturn(vm.settingsReturn)).not.toThrow()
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
		'showTelemetryPreview',
		'showUpdateModal',
		'showUpgradeLog',
		'showSystemPackageUpdateModal',
		'showAppLaunchModal',
	])('%s brings the menu back', (name) => {
		expect(opener(name)).toContain('openFromSettings(this, {')
		expect(opener(name)).not.toContain('$buefy.modal.open')
	})

	// after these the page reloads (an update) or goes to the new address (the port): the menu would only flash
	it.each(['showUpdateModal', 'showUpgradeLog', 'showPortPanel'])('%s does not bring the menu back', (name) => {
		expect(opener(name)).toMatch(/\}, \{ reopen: false \}\)/)
	})

	it('reopens nowhere else: the other windows are not told reopen: false', () => {
		expect(source.match(/reopen: false/g)).toHaveLength(3)
	})

	it('opens on the category, the search and the phone screen it left', () => {
		expect(opener('onOpen')).toMatch(/settingsReturn/)
	})
})
