import { api } from './service.js'

// The IPv4 address of the box (CasaOS#387). Owner only, except the two trial routes: they are public, as the page
// that confirms a new address has no session, and they work only with the id and the code the apply gave.
const base = '/sys/network/ipv4'

const networkAddress = {
	// { interfaces: [{ name, mac, default, manager, cloud_init, method, address, prefix, gateway, dns, editable, reason, can_dhcp }],
	//   trial: { id, iface, deadline, seconds_left, old, new } | null, mdns: 'box.local' | '' }
	list() {
		return api.get(base)
	},
	// { method: 'static', address, prefix, gateway, dns } or { method: 'dhcp' }; 202 gives { id, code, seconds, old, new, address_checked }
	// the code is given once: the caller keeps it in memory
	apply(iface, body) {
		return api.post(`${base}/${encodeURIComponent(iface)}/apply`, body)
	},
	// { state: 'open', seconds_left, iface, old_address, new_address } or { state: 'kept' | 'reverted', reason }
	status(id, code) {
		return api.post(`${base}/trial/status`, { id, code })
	},
	keep(id, code) {
		return api.post(`${base}/trial/keep`, { id, code })
	},
	// back to the old setting now
	revert() {
		return api.post(`${base}/revert`)
	},
	// null, or { id, iface, state: 'kept' | 'reverted', reason, at, old, new }
	last() {
		return api.get(`${base}/last`)
	},
}

export default networkAddress
