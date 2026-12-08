// The categories of the Settings menu (CasaOS#269), in their order. `owner`: shown only to an account
// that may write (the owner); the template guards each such section with the same test.
export const SETTINGS_CATEGORIES = [
	{ id: 'display', name: 'Display', hint: 'Language, theme, dashboard', icon: 'palette-outline' },
	{ id: 'system', name: 'System', hint: 'Port, sign-in, power, USB', icon: 'server', owner: true },
	{ id: 'storage', name: 'Storage and backups', hint: 'Destinations, folder sync', icon: 'cloud-outline', owner: true },
	{ id: 'docker', name: 'Docker and apps', hint: 'Data, cleanup, registries', icon: 'docker', owner: true },
	{ id: 'accounts', name: 'Accounts and access', hint: 'Accounts, sharing, fleet', icon: 'account-multiple-outline', owner: true },
	{ id: 'monitoring', name: 'Monitoring', hint: 'Alerts, logs, addresses', icon: 'bell-outline', owner: true },
	{ id: 'updates', name: 'Updates', hint: 'Version, modules', icon: 'update', owner: true },
]

export const settingsCategoriesFor = canWrite => SETTINGS_CATEGORIES.filter(c => canWrite || !c.owner)

// the category last opened, if this account still has it; the first one otherwise
export function pickSettingsCategory(categories, stored) {
	return categories.some(c => c.id === stored) ? stored : categories[0].id
}

export const SETTINGS_CATEGORY_KEY = 'settingsCategory'
