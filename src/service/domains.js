import { api } from './service.js'

// The owner's domains (CasaOS#294): a domain pointed at an installed app, served over HTTPS with a certificate from
// Let's Encrypt or one the owner imports. Every answer is the whole list, as GET gives it.
const one = host => `/domains/${encodeURIComponent(host)}`

const domains = {
	// { dashboard_public, locked, caller_local, tos_url, dashboard_host,
	//   domains: [{ host, app, port, cert, challenge, state, not_after, issuer, error, next_try, wildcard, local_only, dashboard }],
	//   dns: { cloudflare: { set, zones } }, wildcards: [{ host: '*.<parent>', state, not_after, issuer, error, next_try }] }
	// dns, wildcards and wildcard are absent from an older core; dashboard_host, local_only and dashboard too, from
	// one without local-only domains
	list() {
		return api.get('/domains')
	},
	// port '' is the app's web port; challenge 'http' (port 80) or 'dns' (Cloudflare), left out for an older core.
	// switches: { wildcard, local_only, dashboard }; wildcard true serves it by one certificate for every name under
	// its parent, checked by DNS; dashboard true is the dashboard's own name, with no app
	add(host, app, port, challenge, switches) {
		return api.post('/domains', { host, app, port, challenge, ...switches })
	},
	// true: the domain answers on the local network and through a VPN only
	setLocalOnly(host, on) {
		return api.put(`${one(host)}/access`, { local_only: on })
	},
	// no challenge keeps the one the domain has
	edit(host, app, port, challenge) {
		return api.put(one(host), { app, port, challenge })
	},
	remove(host) {
		return api.delete(one(host))
	},
	// both PEM text; the gateway checks them before the box keeps anything
	importCertificate(host, certificate, key) {
		return api.put(`${one(host)}/certificate`, { certificate, key })
	},
	useLetsEncrypt(host) {
		return api.delete(`${one(host)}/certificate`)
	},
	// host may be a wildcard, *.<parent>
	retry(host) {
		return api.post(`${one(host)}/retry`)
	},
	// refused while a domain is served by it
	removeWildcard(parent) {
		return api.delete(`/domains/wildcards/${encodeURIComponent(parent)}`)
	},
	// the token goes in once and never comes back: the answer is the whole list, whose dns says set and the zones
	setCloudflareToken(token) {
		return api.put('/domains/dns/cloudflare', { token })
	},
	removeCloudflareToken() {
		return api.delete('/domains/dns/cloudflare')
	},
	// false closes the dashboard to all but the local network and VPNs; refused to a caller from outside
	setDashboardPublic(open) {
		return api.put('/domains/access', { dashboard_public: open })
	},
}

export default domains
