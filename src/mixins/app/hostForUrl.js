// A host that goes into a URL: an IPv6 literal needs its brackets
// (`document.location.hostname` has them, an app's x-casaos hostname may not).
export function hostForUrl(host) {
	return host && host.includes(':') && !host.startsWith('[') ? `[${host}]` : host
}
