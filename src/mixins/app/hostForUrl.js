// A host that goes into a URL: an IPv6 literal needs its brackets
// (`document.location.hostname` has them, an app's x-casaos hostname may not).
export function hostForUrl(host) {
	if (host === null || host === undefined || host === '')
		return host
	const h = String(host)
	return h.includes(':') && !h.startsWith('[') ? `[${h}]` : h
}
