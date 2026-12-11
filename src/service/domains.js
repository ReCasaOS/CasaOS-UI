import { api } from './service.js'

// The owner's domains (CasaOS#294): a domain pointed at an installed app, served over HTTPS with a certificate from
// Let's Encrypt or one the owner imports. Every answer is the whole list, as GET gives it.
const one = host => `/domains/${encodeURIComponent(host)}`

const domains = {
	// { dashboard_public, locked, caller_local, tos_url, domains: [{ host, app, port, cert, state, not_after, issuer, error, next_try }] }
	list() {
		return api.get('/domains')
	},
	// port '' is the app's web port
	add(host, app, port) {
		return api.post('/domains', { host, app, port })
	},
	edit(host, app, port) {
		return api.put(one(host), { app, port })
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
	retry(host) {
		return api.post(`${one(host)}/retry`)
	},
	// false closes the dashboard to all but the local network and VPNs; refused to a caller from outside
	setDashboardPublic(open) {
		return api.put('/domains/access', { dashboard_public: open })
	},
}

export default domains
