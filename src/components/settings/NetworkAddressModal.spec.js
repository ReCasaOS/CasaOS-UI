// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import en from '@/assets/lang/en_US.json'
import fr from '@/assets/lang/fr_FR.json'
import { REASONS } from './networkAddress.js'
import NetworkAddressModal from './NetworkAddressModal.vue'

const t = (key, params = {}) => key.replace(/\{(\w+)\}/g, (_, n) => params[n] ?? '')

const eth0 = { name: 'eth0', mac: 'aa:bb:cc:dd:ee:ff', default: true, manager: 'netplan', cloud_init: false, method: 'dhcp', address: '192.168.1.20', prefix: 24, gateway: '192.168.1.1', dns: ['192.168.1.1'], editable: true, reason: '', can_dhcp: true }
const eth1 = { ...eth0, name: 'eth1', default: false, address: '10.0.0.5', gateway: '10.0.0.1', dns: [] }
const answer = data => Promise.resolve({ data: { success: 200, data } })
const refused = (status, data) => Promise.reject(Object.assign(new Error(`HTTP ${status}`), { response: { status, data: { success: status, data } } }))
function accepted(over = {}) {
	return answer({
		id: 't-1',
		code: 'c0de',
		seconds: 120,
		iface: 'eth0',
		address_checked: true,
		old: { method: 'dhcp', address: '192.168.1.20' },
		new: { method: 'static', address: '192.168.1.50', prefix: 24, gateway: '192.168.1.1', dns: ['192.168.1.1'] },
		...over,
	})
}

const stubs = {
	'b-icon': true,
	'b-loading': true,
	'b-message': { template: '<div><slot /></div>' },
	'b-button': { props: ['label', 'disabled'], emits: ['click'], template: '<button type="button" :disabled="disabled" @click="$emit(\'click\')">{{ label }}<slot /></button>' },
	'b-checkbox': { props: ['modelValue'], emits: ['update:modelValue'], template: '<label><input type="checkbox" :checked="modelValue" @change="$emit(\'update:modelValue\', $event.target.checked)"><slot /></label>' },
}

async function open({ interfaces = [eth0], trial = null, mdns = '', last = null, domains = [], apply, keep, revert, words } = {}) {
	const networkAddress = {
		list: vi.fn(() => answer({ interfaces, trial, mdns })),
		last: vi.fn(() => answer(last)),
		apply: apply ?? vi.fn(() => accepted()),
		keep: keep ?? vi.fn(() => answer({ state: 'kept' })),
		revert: revert ?? vi.fn(() => answer({ state: 'reverted' })),
	}
	const wrapper = mount(NetworkAddressModal, {
		global: { mocks: { $t: words ? (key, params) => t(words[key] ?? key, params) : t, $api: { networkAddress, domains: { list: vi.fn(() => answer({ domains })) } } }, stubs },
	})
	await flushPromises()
	return { wrapper, networkAddress }
}

const q = (wrapper, name) => wrapper.find(`[data-na-${name}]`)
const type = (wrapper, name, value) => q(wrapper, name).setValue(value)

async function fillStatic(wrapper, over = {}) {
	await q(wrapper, 'static-radio').setValue(true)
	const v = { address: '192.168.1.50', prefix: '24', gateway: '192.168.1.1', dns0: '192.168.1.1', ...over }
	await type(wrapper, 'address', v.address)
	await type(wrapper, 'prefix', v.prefix)
	await type(wrapper, 'gateway', v.gateway)
	await wrapper.find('[data-na-dns="0"]').setValue(v.dns0)
}

async function toConfirm(wrapper, over) {
	await fillStatic(wrapper, over)
	await q(wrapper, 'apply').trigger('click')
}

beforeEach(() => {
	window.happyDOM.setURL('http://box.lan:8080/')
})
afterEach(() => {
	vi.useRealTimers()
	vi.restoreAllMocks()
})

describe('the address window, read mode', () => {
	it('starts on the card the default route leaves by, and shows what it has now', async () => {
		const { wrapper } = await open({ interfaces: [eth1, eth0] })

		expect(q(wrapper, 'card').element.value).toBe('eth0')
		const state = q(wrapper, 'state').text()
		expect(state).toContain('Automatic (DHCP), 192.168.1.20/24')
		expect(state).toContain('192.168.1.1')
		expect(state).toContain('netplan')
	})

	it('changes to the card picked', async () => {
		const { wrapper } = await open({ interfaces: [eth0, eth1] })
		await q(wrapper, 'card').setValue('eth1')

		expect(q(wrapper, 'state').text()).toContain('10.0.0.5/24')
	})

	it('says why a card cannot be changed, in the words the box asked for', async () => {
		const { wrapper } = await open({ interfaces: [{ ...eth0, editable: false, reason: 'unknown_manager', manager: 'none' }] })

		expect(q(wrapper, 'reason').text()).toBe('ReCasaOS does not know which tool manages the card eth0 on this system. Its address is set from the command line.')
		expect(q(wrapper, 'apply').exists()).toBe(false)
		expect(q(wrapper, 'address').exists()).toBe(false)
	})

	it.each(Object.keys(REASONS))('has a sentence for the reason %s, naming the card', async (reason) => {
		const { wrapper } = await open({ interfaces: [{ ...eth0, editable: false, reason }] })

		expect(q(wrapper, 'reason').text()).toBe(REASONS[reason].replace('{name}', 'eth0'))
	})

	it('says when no card is listed, and when the box offers no such setting', async () => {
		expect((await open({ interfaces: [] })).wrapper.find('[data-na-none]').exists()).toBe(true)

		const wrapper = mount(NetworkAddressModal, { global: { stubs, mocks: { $t: t, $api: { networkAddress: { list: () => refused(404, {}), last: () => answer(null) }, domains: { list: () => answer({}) } } } } })
		await flushPromises()
		expect(q(wrapper, 'error').text()).toContain('manages its own network')
	})

	it('names the cloud-init set-up of a card', async () => {
		const { wrapper } = await open({ interfaces: [{ ...eth0, cloud_init: true }] })

		expect(q(wrapper, 'cloud-init').exists()).toBe(true)
	})

	it('does not offer DHCP to a card that cannot go back to it', async () => {
		const { wrapper } = await open({ interfaces: [{ ...eth0, method: 'static', can_dhcp: false }] })

		expect(q(wrapper, 'dhcp-radio').element.disabled).toBe(true)
		expect(wrapper.text()).toContain('a file that ReCasaOS does not own')
	})

	it('says that a card of ifupdown has no DHCP client to go back to', async () => {
		const { wrapper } = await open({ interfaces: [{ ...eth0, manager: 'ifupdown', method: 'static', can_dhcp: false }] })

		expect(q(wrapper, 'state').text()).toContain('ifupdown')
		expect(q(wrapper, 'dhcp-radio').element.disabled).toBe(true)
		expect(wrapper.text()).toContain('This box has no DHCP client')
	})
})

describe('the address form', () => {
	it('fills the fields with what the card has now', async () => {
		const { wrapper } = await open({ interfaces: [{ ...eth0, dns: ['192.168.1.1', '9.9.9.9'] }] })
		await q(wrapper, 'static-radio').setValue(true)
		await q(wrapper, 'use-current').trigger('click')

		expect(q(wrapper, 'address').element.value).toBe('192.168.1.20')
		expect(q(wrapper, 'prefix').element.value).toBe('24')
		expect(q(wrapper, 'gateway').element.value).toBe('192.168.1.1')
		expect(wrapper.find('[data-na-dns="1"]').element.value).toBe('9.9.9.9')
	})

	it('links each error to its field, after Apply', async () => {
		const { wrapper, networkAddress } = await open()
		await fillStatic(wrapper, { address: '192.168.1', gateway: '' })
		expect(wrapper.find('.help.is-danger').exists()).toBe(false)
		await q(wrapper, 'apply').trigger('click')

		for (const field of ['address', 'gateway']) {
			const input = q(wrapper, field)
			expect(input.attributes('aria-invalid')).toBe('true')
			const error = wrapper.find(`#${input.attributes('aria-describedby')}`)
			expect(error.classes()).toContain('is-danger')
			expect(error.text()).not.toBe('')
		}
		expect(q(wrapper, 'prefix').attributes('aria-invalid')).toBe('false')
		expect(q(wrapper, 'confirm').exists()).toBe(false)
		expect(networkAddress.apply).not.toHaveBeenCalled()
	})

	it('puts the field the box names under it, and other refusals in a message', async () => {
		const apply = vi.fn()
			.mockImplementationOnce(() => refused(400, { error_code: 'bad_request', field: 'gateway' }))
			.mockImplementationOnce(() => refused(409, { error_code: 'overlaps', network: 'docker0 172.17.0.0/16' }))
			.mockImplementationOnce(() => refused(409, { error_code: 'apply_failed', detail: 'timeout' }))
		const { wrapper } = await open({ apply })
		await toConfirm(wrapper)

		await q(wrapper, 'understood').find('input').setValue(true)
		await q(wrapper, 'go').trigger('click')
		await flushPromises()
		const described = wrapper.find(`#${q(wrapper, 'gateway').attributes('aria-describedby')}`)
		expect(described.text()).toContain('router')

		await type(wrapper, 'gateway', '192.168.1.254')
		await q(wrapper, 'apply').trigger('click')
		await q(wrapper, 'understood').find('input').setValue(true)
		await q(wrapper, 'go').trigger('click')
		await flushPromises()
		expect(wrapper.find(`#${q(wrapper, 'address').attributes('aria-describedby')}`).text()).toBe('This network overlaps one the box already uses: docker0 172.17.0.0/16.')

		await type(wrapper, 'address', '192.168.1.51')
		await q(wrapper, 'apply').trigger('click')
		await q(wrapper, 'understood').find('input').setValue(true)
		await q(wrapper, 'go').trigger('click')
		await flushPromises()
		expect(q(wrapper, 'error').text()).toBe('The change could not be applied, and the box went back to its old setting. timeout')
	})

	it('gives the reason another job is changing the box', async () => {
		const apply = vi.fn(() => refused(409, { error_code: 'busy', reason: 'a package update is running' }))
		const { wrapper } = await open({ apply })
		await toConfirm(wrapper)
		await q(wrapper, 'understood').find('input').setValue(true)
		await q(wrapper, 'go').trigger('click')
		await flushPromises()

		expect(q(wrapper, 'error').text()).toBe('Another job is changing the box: a package update is running. Try again when it is done.')
	})
})

describe('the confirmation before the change', () => {
	it('warns that the card is off during the change with ifupdown, and only then', async () => {
		const { wrapper } = await open({ interfaces: [{ ...eth0, manager: 'ifupdown' }] })
		await toConfirm(wrapper)
		expect(q(wrapper, 'warnings').text()).toContain('off for a few seconds')

		const other = await open()
		await toConfirm(other.wrapper)
		expect(q(other.wrapper, 'warnings').text()).not.toContain('off for a few seconds')
	})

	it('shows old to new, the warnings that apply and the delay, and asks for the tick', async () => {
		const { wrapper, networkAddress } = await open({ interfaces: [{ ...eth0, cloud_init: true }], domains: [{ host: 'a.example.com' }] })
		await toConfirm(wrapper)

		const dialog = q(wrapper, 'confirm').text()
		expect(dialog).toContain('192.168.1.20/24 (DHCP) to 192.168.1.50/24')
		expect(dialog).toContain('within 2 minutes')
		const warnings = q(wrapper, 'warnings').text()
		expect(warnings).toContain('cloud-init set this card up')
		expect(warnings).toContain('If your router forwards ports to 192.168.1.20')
		expect(warnings).toContain('Apps that kept 192.168.1.20')
		expect(warnings).toContain('Network drives mounted by 192.168.1.20')
		expect(warnings).not.toContain('certificate warning')

		expect(q(wrapper, 'go').element.disabled).toBe(true)
		await q(wrapper, 'understood').find('input').setValue(true)
		expect(q(wrapper, 'go').element.disabled).toBe(false)
		await q(wrapper, 'go').trigger('click')
		await flushPromises()

		expect(networkAddress.apply).toHaveBeenCalledWith('eth0', { method: 'static', address: '192.168.1.50', prefix: 24, gateway: '192.168.1.1', dns: ['192.168.1.1'] })
	})

	it('leaves out the domains line when the box has no domain, and the moving warnings when the address stays', async () => {
		const { wrapper } = await open({ interfaces: [{ ...eth0, method: 'static' }] })
		await toConfirm(wrapper)
		expect(q(wrapper, 'warnings').text()).not.toContain('forwards ports')

		await q(wrapper, 'back').trigger('click')
		await fillStatic(wrapper, { address: '192.168.1.20' })
		await q(wrapper, 'apply').trigger('click')
		expect(q(wrapper, 'warnings').text()).not.toContain('Network drives')
	})

	it('warns of the certificate on a bare address when the page is open over HTTPS', async () => {
		window.happyDOM.setURL('https://box.lan:8443/')
		const { wrapper } = await open()
		await toConfirm(wrapper)

		expect(q(wrapper, 'warnings').text()).toContain('certificate warning')
	})

	it('says the new address is unknown when going to DHCP, and offers the name of the box when it has one', async () => {
		const { wrapper } = await open({ interfaces: [{ ...eth0, method: 'static' }], mdns: 'box.local' })
		await q(wrapper, 'dhcp-radio').setValue(true)
		await q(wrapper, 'apply').trigger('click')

		const warnings = q(wrapper, 'warnings').text()
		expect(warnings).toContain('not known yet')
		expect(warnings).toContain('box.local')
		expect(q(wrapper, 'confirm').text()).toContain('to DHCP (automatic)')
	})
})

describe('after the apply', () => {
	async function applied(options) {
		const opened = await open(options)
		await toConfirm(opened.wrapper)
		await q(opened.wrapper, 'understood').find('input').setValue(true)
		await q(opened.wrapper, 'go').trigger('click')
		await flushPromises()
		return opened
	}

	it('links the new address with the confirmation in the fragment, and opens it after 3 seconds', async () => {
		window.happyDOM.setURL('http://192.168.1.20:8080/')
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
		const open = vi.spyOn(window, 'open').mockImplementation(() => null)
		const { wrapper } = await applied()

		expect(q(wrapper, 'link').attributes('href')).toBe('http://192.168.1.50:8080/#/network-confirm?id=t-1&code=c0de')
		await vi.advanceTimersByTimeAsync(2900)
		expect(open).not.toHaveBeenCalled()
		await vi.advanceTimersByTimeAsync(200)
		expect(open).toHaveBeenCalledWith('http://192.168.1.50:8080/#/network-confirm?id=t-1&code=c0de', '_self')
		// the code is in the link only: nowhere else on the page, nowhere stored
		expect(localStorage.length).toBe(0)
		expect(wrapper.text()).not.toContain('c0de')
	})

	it('opens nothing by itself when this page reached the box by a name, and keeps from the window', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
		const open = vi.spyOn(window, 'open').mockImplementation(() => null)
		const { wrapper, networkAddress } = await applied()
		await vi.advanceTimersByTimeAsync(5000)

		expect(open).not.toHaveBeenCalled()
		expect(q(wrapper, 'link').attributes('href')).toBe('http://192.168.1.50:8080/#/network-confirm?id=t-1&code=c0de')
		await q(wrapper, 'keep').trigger('click')
		await flushPromises()
		expect(networkAddress.keep).toHaveBeenCalledWith('t-1', 'c0de')
	})

	it('counts down from the seconds it was given, and announces the time every 30 seconds only', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
		vi.spyOn(window, 'open').mockImplementation(() => null)
		const { wrapper } = await applied()
		const seen = []
		const watch = () => seen.push(q(wrapper, 'announce').text())

		expect(q(wrapper, 'countdown').text()).toBe('2:00')
		expect(q(wrapper, 'countdown').attributes('aria-hidden')).toBe('true')
		expect(q(wrapper, 'announce').attributes('aria-live')).toBe('polite')
		watch()
		for (let s = 0; s < 61; s++) {
			await vi.advanceTimersByTimeAsync(1000)
			watch()
		}

		expect(q(wrapper, 'countdown').text()).toBe('0:59')
		expect(new Set(seen)).toEqual(new Set([
			'2:00 left to confirm the new address.',
			'1:30 left to confirm the new address.',
			'1:00 left to confirm the new address.',
		]))
		// each change of the announced text is 30 seconds after the last
		expect(seen.filter((x, i) => i && x !== seen[i - 1])).toHaveLength(2)
	})

	it('confirms inside the window when the address stays the same, with the code kept in memory', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
		const done = { old: { method: 'static', address: '192.168.1.50' }, new: { method: 'static', address: '192.168.1.50', prefix: 24, dns: ['9.9.9.9'] } }
		const apply = vi.fn(() => accepted(done))
		const { wrapper, networkAddress } = await applied({ interfaces: [{ ...eth0, method: 'static', address: '192.168.1.50' }], apply })

		expect(q(wrapper, 'link').exists()).toBe(false)
		await vi.advanceTimersByTimeAsync(10000)
		expect(q(wrapper, 'countdown').text()).toBe('1:50')
		await q(wrapper, 'keep').trigger('click')
		await flushPromises()

		expect(networkAddress.keep).toHaveBeenCalledWith('t-1', 'c0de')
		expect(q(wrapper, 'outcome').text()).toBe('The new setting is kept.')
		expect(q(wrapper, 'countdown').exists()).toBe(false)
	})

	it('says so when the box already went back, as the keep is answered 409', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
		const keep = vi.fn(() => refused(409, { error_code: 'reverted' }))
		const { wrapper } = await applied({
			interfaces: [{ ...eth0, method: 'static', address: '192.168.1.50' }],
			apply: vi.fn(() => accepted({ old: { method: 'static', address: '192.168.1.50' } })),
			keep,
		})
		await q(wrapper, 'keep').trigger('click')
		await flushPromises()

		expect(q(wrapper, 'outcome').text()).toContain('already went back')
	})

	it('goes back at once when asked', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
		const open = vi.spyOn(window, 'open').mockImplementation(() => null)
		const { wrapper, networkAddress } = await applied()
		await q(wrapper, 'revert').trigger('click')
		await flushPromises()
		await vi.advanceTimersByTimeAsync(5000)

		expect(networkAddress.revert).toHaveBeenCalledTimes(1)
		expect(open).not.toHaveBeenCalled()
		expect(q(wrapper, 'outcome').text()).toBe('The box is going back to the old address.')
	})

	it('offers the name of the box, and the fragment to open on the new address, when the router gives it', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
		const open = vi.spyOn(window, 'open').mockImplementation(() => null)
		const apply = vi.fn(() => accepted({ new: { method: 'dhcp' } }))
		const { wrapper } = await applied({ interfaces: [{ ...eth0, method: 'static' }], mdns: 'box.local', apply })
		expect(q(wrapper, 'dhcp').exists()).toBe(true)
		expect(q(wrapper, 'link').attributes('href')).toBe('http://box.local:8080/#/network-confirm?id=t-1&code=c0de')
		expect(q(wrapper, 'fragment').text()).toBe('#/network-confirm?id=t-1&code=c0de')
		await vi.advanceTimersByTimeAsync(4000)
		expect(open).not.toHaveBeenCalled()
	})

	it('tells when the box could not check that the address is free', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
		vi.spyOn(window, 'open').mockImplementation(() => null)
		const apply = vi.fn(() => accepted({ address_checked: false }))
		const { wrapper } = await applied({ apply })

		expect(q(wrapper, 'unchecked').exists()).toBe(true)
	})

	it('offers no keep beside the link when the page is taken to the new address by itself', async () => {
		window.happyDOM.setURL('http://192.168.1.20:8080/')
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
		vi.spyOn(window, 'open').mockImplementation(() => null)
		const { wrapper } = await applied()

		expect(q(wrapper, 'link').exists()).toBe(true)
		expect(q(wrapper, 'keep').exists()).toBe(false)
		expect(wrapper.text()).not.toContain('The address stays the same')
	})

	it('starts nothing when the window is closed while the apply is still pending', async () => {
		window.happyDOM.setURL('http://192.168.1.20:8080/')
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
		const winOpen = vi.spyOn(window, 'open').mockImplementation(() => null)
		let release
		const apply = vi.fn(() => new Promise(resolve => (release = resolve)))
		const opened = await open({ apply })
		await toConfirm(opened.wrapper)
		await q(opened.wrapper, 'understood').find('input').setValue(true)
		await q(opened.wrapper, 'go').trigger('click')
		opened.wrapper.unmount()
		release(await accepted())
		await vi.advanceTimersByTimeAsync(5000)

		expect(winOpen).not.toHaveBeenCalled()
		expect(vi.getTimerCount()).toBe(0)
	})

	it('keeps counting down when going back is refused, and shows the new state once it is kept', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
		vi.spyOn(window, 'open').mockImplementation(() => null)
		const revert = vi.fn(() => refused(503, {}))
		const keep = vi.fn(() => answer({ state: 'kept' }))
		const { wrapper } = await applied({ revert, keep })
		await q(wrapper, 'revert').trigger('click')
		await flushPromises()
		const before = q(wrapper, 'countdown').text()
		await vi.advanceTimersByTimeAsync(3000)

		expect(q(wrapper, 'error').exists()).toBe(true)
		expect(q(wrapper, 'countdown').text()).not.toBe(before)
		await q(wrapper, 'keep').trigger('click')
		await flushPromises()
		expect(q(wrapper, 'outcome').text()).toBe('The new setting is kept.')
		expect(q(wrapper, 'error').exists()).toBe(false)
	})

	it('reads the box again once the time is up, and shows what it did', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
		vi.spyOn(window, 'open').mockImplementation(() => null)
		const { wrapper, networkAddress } = await applied()
		const at = new Date(2026, 11, 21, 14, 32).toISOString()
		networkAddress.last.mockImplementation(() => answer({ id: 't-1', iface: 'eth0', state: 'reverted', reason: 'timeout', at, old: { method: 'dhcp', address: '192.168.1.20' }, new: {} }))
		await vi.advanceTimersByTimeAsync(121000)
		expect(q(wrapper, 'expired').exists()).toBe(true)
		await vi.advanceTimersByTimeAsync(5000)

		expect(q(wrapper, 'countdown').exists()).toBe(false)
		expect(q(wrapper, 'banner').text()).toContain('The address of eth0 went back to 192.168.1.20 at')
		expect(q(wrapper, 'banner').text()).toContain('nobody confirmed the new address.')
	})
})

describe('reading the cards again', () => {
	it('keeps the countdown when the read at the end fails, and clears the message once a read works', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
		vi.spyOn(window, 'open').mockImplementation(() => null)
		const opened = await open()
		await toConfirm(opened.wrapper)
		await q(opened.wrapper, 'understood').find('input').setValue(true)
		await q(opened.wrapper, 'go').trigger('click')
		await flushPromises()
		const { wrapper, networkAddress } = opened
		networkAddress.list.mockImplementation(() => refused(503, {}))
		await vi.advanceTimersByTimeAsync(126000)

		expect(q(wrapper, 'expired').exists()).toBe(true)
		expect(q(wrapper, 'error').text()).toBe('The network cards could not be read.')
		networkAddress.list.mockImplementation(() => answer({ interfaces: [eth0], trial: null, mdns: '' }))
		await vi.advanceTimersByTimeAsync(5000)

		expect(q(wrapper, 'error').exists()).toBe(false)
		expect(q(wrapper, 'expired').exists()).toBe(false)
	})
})

describe('the open trial and the last one', () => {
	it('shows a change waiting for confirmation, with the way back and no form', async () => {
		const trial = { id: 't-9', iface: 'eth0', seconds_left: 80, old: { method: 'dhcp', address: '192.168.1.20' }, new: { method: 'static', address: '192.168.1.50', prefix: 24 } }
		const { wrapper, networkAddress } = await open({ trial })

		expect(q(wrapper, 'open').text()).toContain('192.168.1.50/24')
		expect(q(wrapper, 'apply').exists()).toBe(false)
		await q(wrapper, 'revert').trigger('click')
		expect(networkAddress.revert).toHaveBeenCalledTimes(1)
	})

	it.each([
		['timeout', 'nobody confirmed the new address.'],
		['asked', 'you asked to go back.'],
		['apply_failed', 'the new address could not be applied.'],
		['restart', 'the box restarted before the new address was confirmed.'],
	])('tells a reverted trial (%s) in a banner', async (reason, text) => {
		const at = new Date(2026, 11, 21, 14, 32).toISOString()
		const { wrapper } = await open({ last: { id: 't-1', iface: 'eth0', state: 'reverted', reason, at, old: { method: 'dhcp', address: '192.168.1.20' }, new: {} } })

		expect(q(wrapper, 'banner').text()).toMatch(/^The address of eth0 went back to 192\.168\.1\.20 at .+: /)
		expect(q(wrapper, 'banner').text()).toContain(text)
	})

	it('shows no banner for a kept trial, or none at all', async () => {
		expect((await open({ last: { id: 't-1', iface: 'eth0', state: 'kept', reason: '', at: new Date().toISOString(), old: {}, new: {} } })).wrapper.find('[data-na-banner]').exists()).toBe(false)
		expect((await open()).wrapper.find('[data-na-banner]').exists()).toBe(false)
	})
})

// with the real words of a language: a key can carry the words of another screen
describe('the words of the window', () => {
	it.each([
		['English', en, 'Current setting: ', ['Network card', 'IPv4 address', 'Mask', 'Gateway', 'DNS servers']],
		['French', fr, 'Réglage actuel: ', ['Carte réseau', 'Adresse IPv4', 'Masque', 'Passerelle', 'Serveurs DNS']],
	])('names its fields in %s', async (_, words, now, labels) => {
		const { wrapper } = await open({ words })
		await wrapper.find('[data-na-static-radio]').setValue(true)

		expect(wrapper.findAll('label.label').map(l => l.text())).toEqual(labels)
		expect(wrapper.find('[data-na-state] dt').element.textContent).toBe(now)
	})
})
