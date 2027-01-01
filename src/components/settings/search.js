// The rows of the Settings menu, for its search (CasaOS#269). `label` is the row's English key (the text shown
// is its translation); `keywords` are words a user may type that the label does not hold, kept to words that read
// the same in most languages (names, acronyms). TopBar.spec checks each id is on one row of its category.
export const SETTINGS_ROWS = [
	{ id: 'language', category: 'display', label: 'Language', keywords: 'locale' },
	{ id: 'appearance', category: 'display', label: 'Appearance', keywords: 'theme dark' },
	{ id: 'wallpaper', category: 'display', label: 'Wallpaper', keywords: 'background' },
	{ id: 'searchBar', category: 'display', label: 'Show Search Bar', keywords: '' },
	{ id: 'searchEngine', category: 'display', label: 'Search Engine', keywords: 'google bing duckduckgo brave' },
	{ id: 'recommended', category: 'display', label: 'Show Recommended Apps', keywords: '' },
	{ id: 'otherDocker', category: 'display', label: 'Show other Docker container app(s)', keywords: '' },
	{ id: 'dashboardStyle', category: 'display', label: 'Dashboard style', keywords: 'new beta classic desktop mode windows taskbar start' },
	{ id: 'compactTiles', category: 'display', label: 'Compact tiles', keywords: '' },
	{ id: 'fleetApps', category: 'display', label: 'Show the apps of every fleet box', keywords: 'home dashboard' },
	{ id: 'appLaunch', category: 'display', label: 'App launching', keywords: '' },
	{ id: 'terminal', category: 'display', label: 'Open the Terminal full screen', keywords: 'ssh' },
	{ id: 'footerNews', category: 'display', label: 'Footer news', keywords: 'rss' },
	{ id: 'apiWidgets', category: 'display', label: 'API widgets', keywords: 'widget' },
	{ id: 'weather', category: 'display', label: 'Weather', keywords: '' },
	{ id: 'port', category: 'system', label: 'WebUI Port', keywords: 'http' },
	{ id: 'certificate', category: 'system', label: 'HTTPS certificate', keywords: 'https ssl tls certificate' },
	{ id: 'domains', category: 'system', label: 'Domains', keywords: 'domain dns https letsencrypt certificate' },
	{ id: 'ipAddress', category: 'system', label: 'IP address', keywords: 'ip ipv4 static dhcp network ethernet gateway dns netmask' },
	{ id: 'loginBeta', category: 'system', label: 'New login page (beta)', keywords: 'login' },
	{ id: 'sessionEndsWithBrowser', category: 'system', label: 'End the session when the browser closes', keywords: 'login logout session' },
	{ id: 'filesOwner', category: 'system', label: 'Owner of files written by Files', keywords: 'uid gid puid pgid chown root' },
	{ id: 'operatingSystem', category: 'system', label: 'Operating system', keywords: 'debian ubuntu upgrade' },
	{ id: 'power', category: 'system', label: 'Power saving', keywords: 'cpu' },
	{ id: 'usb', category: 'system', label: 'Automount USB Drive', keywords: 'usb' },
	{ id: 'telemetry', category: 'system', label: 'Anonymous usage statistics', keywords: 'telemetry posthog' },
	{ id: 'backupDestinations', category: 'storage', label: 'Backup destinations', keywords: 'backup smb nas s3 webdav google drive dropbox onedrive mega' },
	{ id: 'folderSync', category: 'storage', label: 'Folder sync', keywords: 'sync cloud' },
	{ id: 'dockerData', category: 'docker', label: 'Docker data', keywords: 'docker' },
	{ id: 'dockerCleanup', category: 'docker', label: 'Docker cleanup', keywords: 'docker prune' },
	{ id: 'containerEngines', category: 'docker', label: 'Container engines', keywords: 'docker podman' },
	{ id: 'registries', category: 'docker', label: 'Private registries', keywords: 'docker registry' },
	{ id: 'globalVariables', category: 'docker', label: 'Global variables', keywords: 'env' },
	{ id: 'appAutoUpdate', category: 'docker', label: 'Automatic app updates', keywords: 'update' },
	{ id: 'autoHeal', category: 'docker', label: 'Restart an unhealthy app automatically', keywords: 'healthcheck' },
	{ id: 'accounts', category: 'accounts', label: 'Accounts', keywords: '2fa passkey' },
	{ id: 'shareAccounts', category: 'accounts', label: 'Share accounts', keywords: 'samba smb' },
	{ id: 'fleet', category: 'accounts', label: 'Fleet', keywords: '' },
	{ id: 'remote', category: 'accounts', label: 'Remote access', keywords: 'relay vpn' },
	{ id: 'alerts', category: 'monitoring', label: 'Alerts', keywords: 'notifications email ntfy telegram' },
	{ id: 'logs', category: 'monitoring', label: 'Logs', keywords: '' },
	{ id: 'monitors', category: 'monitoring', label: 'Address monitoring', keywords: 'url uptime ping' },
	{ id: 'version', category: 'updates', label: 'Current version', keywords: 'version' },
	{ id: 'channel', category: 'updates', label: 'Update channel', keywords: 'beta prerelease' },
	{ id: 'autoUpdate', category: 'updates', label: 'Update automatically', keywords: '' },
	{ id: 'packages', category: 'updates', label: 'System packages', keywords: 'apt debian' },
	{ id: 'modules', category: 'updates', label: 'Modules', keywords: 'catalogue catalog' },
]

// lower case, no accents: "Écran" and "ecran" are the same word
export const foldForSearch = text => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()

// the ids of the rows holding every word of the query, in the label shown, the English key or the keywords
export function settingsRowsMatching(query, translate) {
	const words = foldForSearch(query).split(/\s+/).filter(Boolean)
	return new Set(SETTINGS_ROWS
		.filter(({ label, keywords }) => {
			const text = foldForSearch(`${translate(label)} ${label} ${keywords}`)
			return words.every(word => text.includes(word))
		})
		.map(row => row.id))
}

// the "/" key opens the search, unless the user is typing somewhere
export function opensSettingsSearch(event) {
	const target = event.target
	return event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey
		&& !(target?.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName))
}
