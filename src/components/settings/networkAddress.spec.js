import { describe, expect, it } from 'vitest'
import { applyBody, applyProblem, checkForm, confirmUrl, MESSAGES, parsePrefix, REASONS, settingText } from './networkAddress.js'

const good = { method: 'static', address: '192.168.1.50', prefix: '24', gateway: '192.168.1.1', dns: ['192.168.1.1', '', ''] }
const failure = (status, data) => ({ response: { status, data: { success: status, data } } })

describe('the checks of the address form', () => {
	it('accepts a complete fixed setting, and anything for DHCP', () => {
		expect(checkForm(good)).toEqual({})
		expect(checkForm({ method: 'dhcp', address: 'x', prefix: '', gateway: '', dns: [] })).toEqual({})
	})

	it.each(['', '192.168.1', '192.168.1.256', '0.0.0.0', '127.0.0.1', '169.254.3.4', '224.0.0.1', '255.255.255.255', '192.168.01.5', 'a.b.c.d'])('refuses the address %j', (address) => {
		expect(checkForm({ ...good, address }).address).toBe(MESSAGES.address)
	})

	it('refuses the network and the broadcast address of the network', () => {
		expect(checkForm({ ...good, address: '192.168.1.0' }).address).toBe(MESSAGES.addressEdge)
		expect(checkForm({ ...good, address: '192.168.1.255' }).address).toBe(MESSAGES.addressEdge)
	})

	it('reads a prefix as a number or as a dotted mask, from /8 to /30', () => {
		expect(parsePrefix('24')).toBe(24)
		expect(parsePrefix('255.255.255.0')).toBe(24)
		expect(parsePrefix('255.255.252.0')).toBe(22)
		expect(parsePrefix('255.0.255.0')).toBeNull()
		expect(parsePrefix('7')).toBeNull()
		expect(parsePrefix('31')).toBeNull()
		expect(parsePrefix('255.255.255.254')).toBeNull()
		expect(parsePrefix('')).toBeNull()
	})

	it('wants a gateway inside the network and not the box itself', () => {
		expect(checkForm({ ...good, gateway: '' }).gateway).toBe(MESSAGES.gateway)
		expect(checkForm({ ...good, gateway: '10.0.0.1' }).gateway).toBe(MESSAGES.gateway)
		expect(checkForm({ ...good, gateway: '192.168.1.50' }).gateway).toBe(MESSAGES.gatewaySelf)
	})

	it('wants one to three DNS servers that are unicast addresses', () => {
		expect(checkForm({ ...good, dns: ['', '', ''] }).dns).toBe(MESSAGES.dns)
		expect(checkForm({ ...good, dns: ['127.0.0.53', '', ''] }).dns).toBe(MESSAGES.dns)
		expect(checkForm({ ...good, dns: ['9.9.9.9', 'nope', ''] }).dns).toBe(MESSAGES.dns)
		expect(checkForm({ ...good, dns: ['9.9.9.9', '1.1.1.1', '8.8.8.8'] })).toEqual({})
	})

	it('builds the body: a prefix number stays a number, a mask stays text, empty DNS fields are left out', () => {
		expect(applyBody({ ...good, address: ' 192.168.1.50 ' })).toEqual({ method: 'static', address: '192.168.1.50', prefix: 24, gateway: '192.168.1.1', dns: ['192.168.1.1'] })
		expect(applyBody({ ...good, prefix: '255.255.255.0' }).prefix).toBe('255.255.255.0')
		expect(applyBody({ ...good, method: 'dhcp' })).toEqual({ method: 'dhcp' })
	})
})

describe('what the box answers to an apply', () => {
	it('puts a 400 under the field it names', () => {
		expect(applyProblem(failure(400, { error_code: 'bad_request', field: 'gateway' }))).toEqual({ field: 'gateway', key: MESSAGES.gateway })
		expect(applyProblem(failure(400, { error_code: 'bad_request', field: 'body' })).field).toBe('body')
	})

	it('has a sentence for each 409', () => {
		for (const error_code of ['trial_open', 'busy', 'not_editable', 'dhcp_not_possible', 'address_in_use', 'overlaps', 'merge_mismatch', 'apply_failed']) {
			const problem = applyProblem(failure(409, { error_code, reason: 'unknown_manager', network: 'docker0 172.17.0.0/16', detail: 'x' }))
			expect(problem.key, error_code).toMatch(/\w/)
			expect(problem.key, error_code).not.toBe('The address could not be changed.')
		}
		expect(applyProblem(failure(409, { error_code: 'overlaps', network: 'docker0 172.17.0.0/16' })).params).toEqual({ network: 'docker0 172.17.0.0/16' })
		expect(applyProblem(failure(409, { error_code: 'busy', reason: 'an OS upgrade' })).params).toEqual({ reason: 'an OS upgrade' })
		expect(applyProblem(failure(409, { error_code: 'not_editable', reason: 'extra_routes' })).key).toBe(REASONS.extra_routes)
	})

	it('says so when the box does not answer', () => {
		expect(applyProblem(new Error('Network Error')).key).toMatch(/did not answer/)
	})
})

describe('texts', () => {
	const t = (key, p = {}) => key.replace(/\{(\w+)\}/g, (_, k) => p[k])

	it('shows a setting as address/prefix, or the method', () => {
		expect(settingText({ method: 'static', address: '192.168.1.50', prefix: 24 }, t)).toBe('192.168.1.50/24')
		expect(settingText({ method: 'dhcp' }, t)).toBe('DHCP (automatic)')
		expect(settingText({ method: 'dhcp', address: '192.168.1.20' }, t)).toBe('DHCP (automatic), now 192.168.1.20')
	})

	it('puts the confirmation in the fragment, on this page\'s scheme and port', () => {
		expect(confirmUrl('192.168.1.50', { protocol: 'https:', port: '8443' }, 't-1', 'a/b')).toBe('https://192.168.1.50:8443/#/network-confirm?id=t-1&code=a%2Fb')
		expect(confirmUrl('box.local', { protocol: 'http:', port: '' }, 't-1', 'c')).toBe('http://box.local/#/network-confirm?id=t-1&code=c')
	})
})
