// The address of an external link app. The text is typed by a person, or saved by an older
// dashboard: only http and https open, in a new tab (`javascript:` and `data:` would run).
// Completed in this order so `//host:port` and `host:port` (what the panel used to suggest)
// keep working: no scheme -> the page's (for //) or http; then parsed and checked.
// Returns the completed address, or null when it is not a web address.
export function normalizeLinkAddress(text, pageProtocol = 'http:') {
	let address = String(text ?? '').trim()
	if (!address)
		return null
	if (address.startsWith('//'))
		address = `${pageProtocol === 'https:' ? 'https:' : 'http:'}${address}`
	else if (!/^https?:\/\//i.test(address) && !address.includes('://'))
		address = `http://${address}`
	try {
		const url = new URL(address)
		return ['http:', 'https:'].includes(url.protocol) && url.hostname && !url.username && !url.password ? address : null
	} catch {
		return null
	}
}
