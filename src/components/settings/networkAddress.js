// The IPv4 address of the box (CasaOS#387): the checks of the form, and the sentences for what the box answers.
// The box is the authority on every one of these; the form only spares a round trip. Each text is an English key
// of the language files.

// one sentence per reason the box gives for a card it will not change; {name} is the card
export const REASONS = {
	unknown_manager: 'ReCasaOS does not know which tool manages the card {name} on this system. Its address is set from the command line.',
	several_managers: 'Several tools claim the card {name} on this system, so ReCasaOS cannot tell which one to change. Its address is set from the command line.',
	manager_unsupported: 'ReCasaOS cannot yet set the address of a card with the tool that manages {name}. It is set from the command line.',
	multiple_addresses: 'The card {name} has several IPv4 addresses. This screen cannot keep them all, so it leaves the card alone.',
	extra_routes: 'The card {name} has routes besides its gateway. This screen cannot keep them, so it leaves the card alone.',
	gateway_outside: 'The gateway of the card {name} is outside its own network. This screen cannot keep that, so it leaves the card alone.',
	profile_not_bound: 'The profile in use is not tied to the card {name} alone, so a change would reach other cards too.',
	several_netplan_ids: 'More than one netplan entry takes the card {name}, so ReCasaOS cannot tell which one to change.',
	netplan_nm_profile: 'The card {name} is a NetworkManager profile written by netplan: ReCasaOS cannot yet change it safely.',
	ifupdown_variant: 'The card {name} is managed by ifupdown2 or ifupdown-ng, which ReCasaOS cannot change. Its address is set from the command line.',
	interfaces_complex: 'The card {name} has settings in /etc/network/interfaces that this screen cannot keep, so it leaves the card alone.',
	interfaces_cloud_init: 'cloud-init writes the network file of the card {name} and may write it again, so this screen leaves the card alone.',
	dns_tool: 'Another tool, such as systemd-resolved, manages the DNS servers of this box. This screen cannot set them for the card {name}, so it leaves the card alone.',
	trial_open: 'A change of address is waiting for confirmation. Confirm it or go back to the old address first.',
}

export const reasonKey = reason => REASONS[reason] ?? REASONS.unknown_manager

// why a trial that ended did not stay (the answer of GET /last)
export const LAST_REASONS = {
	timeout: 'nobody confirmed the new address.',
	asked: 'you asked to go back.',
	apply_failed: 'the new address could not be applied.',
	restart: 'the box restarted before the new address was confirmed.',
}

export const MESSAGES = {
	address: 'Enter an IPv4 address of your network, such as 192.168.1.50.',
	addressEdge: 'This is the network address or the broadcast address of that network, not an address for the box.',
	prefix: 'Enter a mask between /8 and /30, as a number (24) or as dots (255.255.255.0).',
	gateway: 'Enter the IPv4 address of your router, inside the same network as the address.',
	gatewaySelf: 'The gateway cannot be the address of the box itself.',
	dns: 'Enter one to three IPv4 addresses for the DNS servers.',
	method: 'The box did not accept this method.',
	body: 'The box could not read the request.',
}

function toInt(text) {
	const value = String(text ?? '').trim()
	const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(value)
	if (!m || /(?:^|\.)0\d/.test(value)) {
		return null
	}
	const parts = m.slice(1).map(Number)
	if (parts.some(n => n > 255)) {
		return null
	}
	return (((parts[0] * 256) + parts[1]) * 256 + parts[2]) * 256 + parts[3]
}

// not 0.x, loopback, link-local, multicast or broadcast
function unicast(n) {
	const first = Math.floor(n / 2 ** 24)
	return first !== 0 && first !== 127 && first < 224 && n !== 2 ** 32 - 1 && Math.floor(n / 2 ** 16) !== 169 * 256 + 254
}

// a prefix as a number, or a dotted mask that is a run of ones; null when it is neither, or outside /8-/30
export function parsePrefix(text) {
	const value = String(text ?? '').trim()
	let prefix = null
	if (/^\d{1,2}$/.test(value)) {
		prefix = Number(value)
	} else {
		const mask = toInt(value)
		if (mask !== null) {
			const zeros = 2 ** 32 - 1 - mask
			// ones then zeros: the zeros are 2^k - 1
			if (Number.isInteger(Math.log2(zeros + 1))) {
				prefix = 32 - Math.log2(zeros + 1)
			}
		}
	}
	return prefix !== null && prefix >= 8 && prefix <= 30 ? prefix : null
}

const sizeOf = prefix => 2 ** (32 - prefix)
const networkOf = (n, prefix) => Math.floor(n / sizeOf(prefix)) * sizeOf(prefix)

// field -> English key of the message; empty when the field is fine. DHCP has nothing to check.
export function checkForm(form) {
	const errors = {}
	if (form.method !== 'static') {
		return errors
	}
	const address = toInt(form.address)
	const prefix = parsePrefix(form.prefix)
	const gateway = toInt(form.gateway)
	if (address === null || !unicast(address)) {
		errors.address = MESSAGES.address
	}
	if (prefix === null) {
		errors.prefix = MESSAGES.prefix
	}
	if (!errors.address && !errors.prefix) {
		const network = networkOf(address, prefix)
		if (address === network || address === network + sizeOf(prefix) - 1) {
			errors.address = MESSAGES.addressEdge
		}
		if (gateway !== null && unicast(gateway) && !errors.address) {
			if (networkOf(gateway, prefix) !== network) {
				errors.gateway = MESSAGES.gateway
			} else if (gateway === address) {
				errors.gateway = MESSAGES.gatewaySelf
			}
		}
	}
	if (gateway === null || !unicast(gateway)) {
		errors.gateway = MESSAGES.gateway
	}
	const dns = form.dns.map(d => String(d ?? '').trim()).filter(Boolean)
	if (dns.length < 1 || dns.length > 3 || dns.some(d => toInt(d) === null || !unicast(toInt(d)))) {
		errors.dns = MESSAGES.dns
	}
	return errors
}

// the body of POST apply
export function applyBody(form) {
	if (form.method !== 'static') {
		return { method: 'dhcp' }
	}
	const prefix = String(form.prefix).trim()
	return {
		method: 'static',
		address: form.address.trim(),
		prefix: /^\d+$/.test(prefix) ? Number(prefix) : prefix,
		gateway: form.gateway.trim(),
		dns: form.dns.map(d => d.trim()).filter(Boolean),
	}
}

// the error object of the box: {field} for a 400, {error_code} for the rest, in the answer's data
export function boxError(error) {
	const body = error?.response?.data
	const data = body && typeof body.data === 'object' && body.data ? body.data : (body ?? {})
	return { status: error?.response?.status, code: data.error_code ?? '', field: data.field ?? '', data }
}

// what to tell about a refused apply: {field} when it belongs under one field, {key, params} the English key and its values
export function applyProblem(error) {
	const { status, code, field, data } = boxError(error)
	if (!status) {
		return { key: 'The box did not answer. Check that it is reachable and try again.' }
	}
	if (status === 400) {
		return { field: MESSAGES[field] ? field : 'body', key: MESSAGES[field] ?? MESSAGES.body }
	}
	if (status === 404) {
		return { key: 'This card is not on the box any more. Close this window and open it again.' }
	}
	switch (code) {
		case 'trial_open':
			return { key: REASONS.trial_open }
		case 'busy':
			return data.reason
				? { key: 'Another job is changing the box: {reason}. Try again when it is done.', params: { reason: data.reason } }
				: { key: 'The box is busy with another job. Try again when it is done.' }
		case 'not_editable':
			return { key: reasonKey(data.reason), params: { name: data.iface ?? '' }, reason: data.reason }
		case 'dhcp_not_possible':
			return { key: 'This card cannot go back to DHCP from here: its fixed setting is in a file that ReCasaOS does not own.' }
		case 'address_in_use':
			return { field: 'address', key: 'Another device on your network already answers at this address.' }
		case 'overlaps':
			return { field: 'address', key: 'This network overlaps one the box already uses: {network}.', params: { network: data.network ?? '' } }
		case 'merge_mismatch':
			return { key: 'The system would not take exactly these values, so nothing was changed.' }
		case 'apply_failed':
			return { key: 'The change could not be applied, and the box went back to its old setting. {detail}', params: { detail: data.detail ?? '' } }
		default:
			return { key: 'The address could not be changed.' }
	}
}

// "192.168.1.20/24", or the method alone when the card has no address to show
export function settingText(setting, t) {
	if (!setting) {
		return ''
	}
	if (setting.method === 'dhcp') {
		return setting.address ? t('DHCP (automatic), now {address}', { address: setting.address }) : t('DHCP (automatic)')
	}
	return setting.prefix ? `${setting.address}/${setting.prefix}` : setting.address
}

// where the new address answers: this page's scheme and port, the fragment carrying the confirmation (never a query)
export function confirmUrl(host, { protocol, port }, id, code) {
	return `${protocol}//${host}${port ? `:${port}` : ''}/#/network-confirm?id=${encodeURIComponent(id)}&code=${encodeURIComponent(code)}`
}
