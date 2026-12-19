// @vitest-environment happy-dom

import { config, shallowMount } from '@vue/test-utils'
import Buefy from 'buefy'
import { beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import Network from './Network.vue'

beforeAll(() => {
	config.global.plugins = [Buefy]
})
beforeEach(() => localStorage.clear())

// the store as far as the widget goes: the load of the box, and the card picked
function storeWith(net, networkInterface = '') {
	const $store = { state: reactive({ hardwareInfo: { net }, networkInterface }) }
	$store.commit = (type, name) => {
		$store.state.networkInterface = name
	}
	return $store
}
const api = () => ({ users: { setCustomStorage: vi.fn(() => Promise.resolve()) } })
const widget = ($store, $api = api()) => shallowMount(Network, { global: { mocks: { $t: key => key, $store, $api } } })

function sample(bytesSent, bytesRecv, time) {
	return { Properties: { sys_net: JSON.stringify([{ name: 'eth0', bytesSent, bytesRecv, time }]) } }
}

it('mounts the chart only once a sample is in, and feeds it through the series prop', async () => {
	const wrapper = shallowMount(Network, {
		global: { mocks: { $t: key => key, $store: { state: { hardwareInfo: { net: [{ name: 'eth0' }] } } } } },
	})
	// apexcharts 4 rejects render() with `series: undefined` and never recovers.
	expect(wrapper.findComponent({ name: 'VueApexCharts' }).exists()).toBe(false)

	const onUtilization = wrapper.vm.$options.sockets['casaos:system:utilization']
	onUtilization.call(wrapper.vm, sample(1000, 2000, 10))
	onUtilization.call(wrapper.vm, sample(1000 + 2048 * 2, 2000 + 4096 * 2, 12))
	await wrapper.vm.$nextTick()

	// The async component is stubbed unresolved, so its props are not readable;
	// the bound expression is `networks[networkId]`.
	expect(wrapper.findComponent({ name: 'VueApexCharts' }).exists()).toBe(true)
	expect(wrapper.vm.networks[wrapper.vm.networkId].map(s => s.data)).toEqual([['0', '2'], ['0', '4']])
	expect(wrapper.vm.currentUpSpeed).toBe('2')
	expect(wrapper.vm.currentDownSpeed).toBe('4')
})

it('follows the network read again into the store', async () => {
	const $store = reactive({ state: { hardwareInfo: { net: [{ name: 'eth0' }] } } })
	const wrapper = shallowMount(Network, { global: { mocks: { $t: key => key, $store } } })
	$store.state.hardwareInfo = { net: [{ name: 'eth0', bytesSent: 1000, bytesRecv: 2000, time: 10 }] }
	await wrapper.vm.$nextTick()
	expect(wrapper.vm.initNetwork).toEqual([{ name: 'eth0', bytesSent: 1000, bytesRecv: 2000, time: 10 }])
})

// #270: a browser that never picked an interface (a phone) followed index 0, a port with no traffic
it('follows the busiest interface when nothing was picked and no card is marked', async () => {
	const net = time => [
		{ name: 'eno1', bytesSent: 1000, bytesRecv: 2000, time },
		{ name: 'enp2s0', bytesSent: time * 2048, bytesRecv: time * 4096, time },
	]
	const wrapper = shallowMount(Network, {
		global: { mocks: { $t: key => key, $store: { state: { hardwareInfo: { net: net(10) } } } } },
	})
	const onUtilization = wrapper.vm.$options.sockets['casaos:system:utilization']
	onUtilization.call(wrapper.vm, { Properties: { sys_net: JSON.stringify(net(10)) } })
	onUtilization.call(wrapper.vm, { Properties: { sys_net: JSON.stringify(net(12)) } })
	await wrapper.vm.$nextTick()

	expect(wrapper.vm.networkId).toBe(1)
	expect(wrapper.vm.currentDownSpeed).toBe('4')
})

const two = [{ name: 'eno1', bytesSent: 1, bytesRecv: 1, time: 1 }, { name: 'enp2s0', bytesSent: 9, bytesRecv: 9, time: 1 }]

it('follows the card picked by name, wherever it is in the list, and shows Automatic while it is gone', async () => {
	const $store = storeWith(two, 'eno1')
	const wrapper = widget($store)
	expect(wrapper.vm.networkId).toBe(0)
	expect(wrapper.vm.chosen).toBe('eno1')
	wrapper.vm.buildDatas([...two].reverse())
	expect(wrapper.vm.networkId).toBe(1)
	// a USB adapter unplugged since: the pick is kept for when it comes back
	const unplugged = widget(storeWith(two, 'usb0'))
	expect(unplugged.vm.networkId).toBe(1)
	expect(unplugged.vm.chosen).toBe('')
	expect(unplugged.vm.$store.state.networkInterface).toBe('usb0')
})

it('follows the card of the default route in Automatic (CasaOS#291)', () => {
	const wrapper = widget(storeWith([two[0], { ...two[1], default: false }]))
	wrapper.vm.buildDatas([{ ...two[0], default: true }, two[1]])
	expect(wrapper.vm.networkId).toBe(0)
	// the route moved: the figures go with it
	wrapper.vm.buildDatas([two[0], { ...two[1], default: true }])
	expect(wrapper.vm.networkId).toBe(1)
})

it('keeps a pick made in the menu for the account, and Automatic chooses afresh', async () => {
	const $api = api()
	const $store = storeWith(two)
	const wrapper = widget($store, $api)
	expect(wrapper.vm.networkId).toBe(1)
	expect($api.users.setCustomStorage).not.toHaveBeenCalled()
	wrapper.vm.pick('eno1')
	await wrapper.vm.$nextTick()
	expect(wrapper.vm.networkId).toBe(0)
	expect($api.users.setCustomStorage).toHaveBeenCalledWith('network_interface', { interface: 'eno1' })
	wrapper.vm.pick('')
	await wrapper.vm.$nextTick()
	expect(wrapper.vm.networkId).toBe(1)
})

it('takes over the index this browser kept before, as a name', () => {
	localStorage.setItem('networkId', '0')
	const $store = storeWith(two)
	expect(widget($store).vm.networkId).toBe(0)
	expect($store.state.networkInterface).toBe('eno1')
	expect(localStorage.getItem('networkId')).toBeNull()
})

it('keeps the interface it follows when two busy ports take the lead in turn', () => {
	// what each moved since boot, one sample every 2 s: the busy one changes at every sample
	const net = (time, one, other) => [{ name: 'eno1', bytesSent: one, bytesRecv: 0, time }, { name: 'enp2s0', bytesSent: other, bytesRecv: 0, time }]
	const wrapper = widget(storeWith(net(10, 9e8, 1e8)))
	expect(wrapper.vm.networkId).toBe(0)
	for (const [time, one, other] of [[12, 903e6, 106e6], [14, 909e6, 109e6], [16, 912e6, 115e6], [18, 918e6, 118e6]]) {
		wrapper.vm.buildDatas(net(time, one, other))
		expect(wrapper.vm.networkId).toBe(0)
	}
})

it('with no card marked, goes over to a card that moves clearly more', () => {
	const net = (time, one, other) => [{ name: 'eno1', bytesSent: one, bytesRecv: 0, time }, { name: 'enp2s0', bytesSent: other, bytesRecv: 0, time }]
	const wrapper = widget(storeWith(net(10, 9e8, 1e8)))
	wrapper.vm.buildDatas(net(12, 9e8, 1e8))
	wrapper.vm.buildDatas(net(14, 9e8, 1e8 + 4e6))
	expect(wrapper.vm.networkId).toBe(1)
	// its curve is its own, from its own counters
	expect(wrapper.vm.networks[1].map(s => s.iface)).toEqual(['enp2s0', 'enp2s0'])
})

// #270 again: a widget that starts before any interface is known must not take index 0 of the first sample as kept
it('follows the busiest interface of the first sample when it started with none', async () => {
	const $store = reactive({ state: { hardwareInfo: { net: [] } } })
	const wrapper = shallowMount(Network, { global: { mocks: { $t: key => key, $store } } })
	$store.state.hardwareInfo = { net: [{ name: 'eno1', bytesSent: 10, bytesRecv: 20, time: 10 }, { name: 'enp2s0', bytesSent: 5e6, bytesRecv: 9e6, time: 10 }] }
	await wrapper.vm.$nextTick()
	expect(wrapper.vm.networkId).toBe(1)
})

it('forgets the interface it followed when a sample lists none, then follows the busiest', () => {
	const wrapper = shallowMount(Network, { global: { mocks: { $t: key => key, $store: { state: { hardwareInfo: { net: [{ name: 'A', bytesSent: 1, bytesRecv: 1, time: 1 }] } } } } } })
	wrapper.vm.buildDatas([])
	wrapper.vm.buildDatas([{ name: 'A', bytesSent: 1, bytesRecv: 1, time: 2 }, { name: 'B', bytesSent: 9e6, bytesRecv: 9e6, time: 2 }])
	expect(wrapper.vm.networkId).toBe(1)
	// an interface still listed is kept: B stays when A moves a little more
	wrapper.vm.buildDatas([{ name: 'A', bytesSent: 4000, bytesRecv: 1, time: 3 }, { name: 'B', bytesSent: 9e6, bytesRecv: 9e6, time: 3 }])
	expect(wrapper.vm.networkId).toBe(1)
})

it('starts a fresh curve when another interface takes a slot, never mixing two interfaces\' counters', () => {
	const wrapper = shallowMount(Network, { global: { mocks: { $t: key => key, $store: { state: { hardwareInfo: { net: [] } } } } } })
	wrapper.vm.buildDatas([{ name: 'A', bytesSent: 0, bytesRecv: 0, time: 1 }, { name: 'C', bytesSent: 1e9, bytesRecv: 1e9, time: 1 }])
	wrapper.vm.buildDatas([])
	wrapper.vm.buildDatas([{ name: 'A', bytesSent: 0, bytesRecv: 0, time: 3 }, { name: 'B', bytesSent: 2048, bytesRecv: 4096, time: 3 }])
	expect(wrapper.vm.networkId).toBe(1)
	// B's first sample: no rate yet, and none of C's points
	expect(wrapper.vm.networks[1].map(s => s.data)).toEqual([['0'], ['0']])
	wrapper.vm.buildDatas([{ name: 'A', bytesSent: 0, bytesRecv: 0, time: 5 }, { name: 'B', bytesSent: 2048 + 4096, bytesRecv: 4096 + 8192, time: 5 }])
	expect(wrapper.vm.currentUpSpeed).toBe('2')
	expect(wrapper.vm.currentDownSpeed).toBe('4')
})

// never drawn (no legend, no tooltip), but apexcharts puts the names in the chart's aria-label
it('names its two series in the user\'s language, sent first, and follows a change of it', async () => {
	const words = { en: { Send: 'Send', Receive: 'Receive' }, fr: { Send: 'Envoi', Receive: 'Réception' } }
	const $i18n = reactive({ locale: 'fr' })
	const wrapper = shallowMount(Network, { global: { mocks: { $t: key => words[$i18n.locale][key] || key, $i18n, $store: storeWith(two) } } })
	wrapper.vm.buildDatas(two)
	expect(wrapper.vm.networks[0].map(s => s.name)).toEqual(['Envoi', 'Réception'])
	$i18n.locale = 'en'
	await wrapper.vm.$nextTick()
	expect(wrapper.vm.networks.flat().map(s => s.name)).toEqual(['Send', 'Receive', 'Send', 'Receive'])
})
