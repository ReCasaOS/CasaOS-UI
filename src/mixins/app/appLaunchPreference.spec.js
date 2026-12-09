import { describe, expect, it } from 'vitest'
import {
	builtinOpensInNewTab,
	DEFAULT_APP_LAUNCH_EXCEPTIONS,
	FILES_LAUNCH_ID,
	fromServerPreference,
	readAppLaunchPreference,
	shouldOpenInNewWindow,
	STATS_LAUNCH_ID,
	toServerPreference,
} from './appLaunchPreference'

const qbittorrent = { id: 'org.icewhale.qbittorrent', name: 'qbittorrent' }
const jellyfin = { id: 'org.icewhale.jellyfin', name: 'jellyfin' }

function fakeStorage(entries) {
	return {
		getItem: key => (key in entries ? entries[key] : null),
	}
}

describe('shouldOpenInNewWindow', () => {
	const inIframe = { inIframe: true, exceptions: DEFAULT_APP_LAUNCH_EXCEPTIONS }

	it('keeps ordinary apps in the dialog when the setting is on', () => {
		expect(shouldOpenInNewWindow(jellyfin, inIframe)).toBe(false)
	})

	it('sends an excepted app to a new tab', () => {
		expect(shouldOpenInNewWindow(qbittorrent, inIframe)).toBe(true)
	})

	it('sends every app to a new tab when the setting is off', () => {
		expect(shouldOpenInNewWindow(jellyfin, { inIframe: false, exceptions: [] })).toBe(true)
	})

	it('ignores the exception list entirely when the setting is off', () => {
		expect(shouldOpenInNewWindow(qbittorrent, { inIframe: false, exceptions: [] })).toBe(true)
	})

	it('matches an exception on either the id or the name', () => {
		const byId = { inIframe: true, exceptions: ['org.icewhale.jellyfin'] }
		const byName = { inIframe: true, exceptions: ['jellyfin'] }

		expect(shouldOpenInNewWindow(jellyfin, byId)).toBe(true)
		expect(shouldOpenInNewWindow(jellyfin, byName)).toBe(true)
	})

	it('matches exceptions case-insensitively', () => {
		expect(shouldOpenInNewWindow(jellyfin, { inIframe: true, exceptions: ['JellyFin'] })).toBe(true)
	})

	it('defaults to the dialog when no preference is given', () => {
		expect(shouldOpenInNewWindow(jellyfin, undefined)).toBe(false)
	})

	it('does not throw on an app with neither id nor name', () => {
		expect(shouldOpenInNewWindow({}, inIframe)).toBe(false)
	})
})

describe('builtinOpensInNewTab', () => {
	it('keeps Files in the dialog while apps open inside CasaOS', () => {
		expect(builtinOpensInNewTab(FILES_LAUNCH_ID, { appLaunchInIframe: true, appLaunchExceptions: DEFAULT_APP_LAUNCH_EXCEPTIONS })).toBe(false)
	})

	it('opens Files in a new tab when the setting is off, or when it is excepted', () => {
		expect(builtinOpensInNewTab(FILES_LAUNCH_ID, { appLaunchInIframe: false, appLaunchExceptions: [] })).toBe(true)
		expect(builtinOpensInNewTab(FILES_LAUNCH_ID, { appLaunchInIframe: true, appLaunchExceptions: [FILES_LAUNCH_ID] })).toBe(true)
	})

	it('is not matched by a compose app named files', () => {
		expect(builtinOpensInNewTab(FILES_LAUNCH_ID, { appLaunchInIframe: true, appLaunchExceptions: ['files'] })).toBe(false)
	})
})

describe('readAppLaunchPreference', () => {
	it('falls back to the previous behaviour when nothing is stored', () => {
		const preference = readAppLaunchPreference(fakeStorage({}))

		expect(preference.inIframe).toBe(true)
		expect(preference.exceptions).toEqual(DEFAULT_APP_LAUNCH_EXCEPTIONS)
	})

	it('reads the setting back', () => {
		expect(readAppLaunchPreference(fakeStorage({ appLaunchInIframe: 'false' })).inIframe).toBe(false)
		expect(readAppLaunchPreference(fakeStorage({ appLaunchInIframe: 'true' })).inIframe).toBe(true)
	})

	it('reads an explicitly emptied exception list', () => {
		const preference = readAppLaunchPreference(fakeStorage({ appLaunchExceptions: '[]' }))

		expect(preference.exceptions).toEqual([])
	})

	// A corrupted entry must not take the whole dashboard down with it.
	it('falls back to the defaults on unparseable stored exceptions', () => {
		const preference = readAppLaunchPreference(fakeStorage({ appLaunchExceptions: 'not json' }))

		expect(preference.exceptions).toEqual(DEFAULT_APP_LAUNCH_EXCEPTIONS)
	})

	it('ignores a stored value that is not a list', () => {
		const preference = readAppLaunchPreference(fakeStorage({ appLaunchExceptions: '{"a":1}' }))

		expect(preference.exceptions).toEqual(DEFAULT_APP_LAUNCH_EXCEPTIONS)
	})
})

describe('builtinOpensInNewTab for Statistics', () => {
	it('opens it in a new tab when excepted, not otherwise', () => {
		expect(builtinOpensInNewTab(STATS_LAUNCH_ID, { appLaunchInIframe: true, appLaunchExceptions: [STATS_LAUNCH_ID] })).toBe(true)
		expect(builtinOpensInNewTab(STATS_LAUNCH_ID, { appLaunchInIframe: true, appLaunchExceptions: [] })).toBe(false)
	})
})

// CasaOS#276: every installed app in a tab, the dashboard's own apps inside
describe('installed apps in a new tab', () => {
	const installed = { inIframe: true, exceptions: [], installedInNewTab: true }

	it('sends every installed app to a tab', () => {
		expect(shouldOpenInNewWindow(jellyfin, installed)).toBe(true)
		expect(shouldOpenInNewWindow({ name: 'my-stack' }, installed)).toBe(true)
	})

	it('keeps the built-in apps inside unless one is ticked', () => {
		expect(builtinOpensInNewTab(FILES_LAUNCH_ID, { appLaunchInIframe: true, appLaunchExceptions: [], appLaunchInstalledNewTab: true })).toBe(false)
		expect(builtinOpensInNewTab(STATS_LAUNCH_ID, { appLaunchInIframe: true, appLaunchExceptions: [STATS_LAUNCH_ID], appLaunchInstalledNewTab: true })).toBe(true)
	})

	it('is off unless stored as true', () => {
		expect(readAppLaunchPreference(fakeStorage({})).installedInNewTab).toBe(false)
		expect(readAppLaunchPreference(fakeStorage({ appLaunchInstalledNewTab: 'true' })).installedInNewTab).toBe(true)
		expect(shouldOpenInNewWindow(jellyfin, { inIframe: true, exceptions: [] })).toBe(false)
	})
})

describe('the account copy on the box', () => {
	it('goes there and back unchanged', () => {
		const preference = { inIframe: true, exceptions: ['qbittorrent', FILES_LAUNCH_ID], installedInNewTab: true }
		expect(toServerPreference(preference)).toEqual({ in_iframe: true, exceptions: ['qbittorrent', FILES_LAUNCH_ID], installed_new_tab: true })
		expect(fromServerPreference(toServerPreference(preference))).toEqual(preference)
	})

	it('is nothing when the key was never saved or holds something else, so the browser copy stays', () => {
		expect(fromServerPreference('')).toBeNull()
		expect(fromServerPreference(null)).toBeNull()
		expect(fromServerPreference({ in_iframe: 'yes', exceptions: [] })).toBeNull()
		expect(fromServerPreference({ in_iframe: true })).toBeNull()
	})

	it('drops what is not a name from the list, and reads a missing switch as off', () => {
		expect(fromServerPreference({ in_iframe: false, exceptions: ['a', 3, null] })).toEqual({ inIframe: false, exceptions: ['a'], installedInNewTab: false })
	})
})
