// @vitest-environment happy-dom

import { config, shallowMount } from '@vue/test-utils'
import Buefy from 'buefy'
import { beforeAll, expect, it } from 'vitest'
import { reactive } from 'vue'
import Network from './Network.vue'

beforeAll(() => {
	config.global.plugins = [Buefy]
})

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
it('follows the busiest interface when this browser never picked one', async () => {
	localStorage.removeItem('networkId')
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
	// the default is not a choice: nothing is kept for this browser
	expect(localStorage.getItem('networkId')).toBeNull()
})

it('keeps the interface this browser picked, and survives a pick the box no longer has', () => {
	const net = [{ name: 'eno1', bytesSent: 1, bytesRecv: 1, time: 1 }, { name: 'enp2s0', bytesSent: 9, bytesRecv: 9, time: 1 }]
	const mount = () => shallowMount(Network, { global: { mocks: { $t: key => key, $store: { state: { hardwareInfo: { net } } } } } })
	localStorage.setItem('networkId', '0')
	expect(mount().vm.networkId).toBe(0)
	// a USB adapter unplugged since: the widget used to throw on initNetwork[5].name
	localStorage.setItem('networkId', '5')
	expect(mount().vm.networkId).toBe(1)
	localStorage.removeItem('networkId')
})

it('keeps a pick made in the dropdown, and only a pick', () => {
	localStorage.removeItem('networkId')
	const net = [{ name: 'eno1', bytesSent: 1, bytesRecv: 1, time: 1 }, { name: 'enp2s0', bytesSent: 9, bytesRecv: 9, time: 1 }]
	const wrapper = shallowMount(Network, { global: { mocks: { $t: key => key, $store: { state: { hardwareInfo: { net: [net[0]] } } } } } })
	// a second interface shows up after the mount: the default stays on the one it follows, and is not kept
	wrapper.vm.buildDatas(net)
	expect(wrapper.vm.networkId).toBe(0)
	expect(localStorage.getItem('networkId')).toBeNull()
	wrapper.vm.pick(1)
	wrapper.vm.buildDatas(net)
	expect(wrapper.vm.networkId).toBe(1)
	expect(localStorage.getItem('networkId')).toBe('1')
	localStorage.removeItem('networkId')
})

it('keeps the interface it follows when two busy ports take the lead in turn', () => {
	localStorage.removeItem('networkId')
	const net = (time, first) => [
		{ name: 'eno1', bytesSent: first ? 9e9 : 1e9, bytesRecv: 0, time },
		{ name: 'enp2s0', bytesSent: first ? 1e9 : 9e9, bytesRecv: 0, time },
	]
	const wrapper = shallowMount(Network, { global: { mocks: { $t: key => key, $store: { state: { hardwareInfo: { net: net(10, true) } } } } } })
	expect(wrapper.vm.networkId).toBe(0)
	for (const [i, first] of [false, true, false].entries()) {
		wrapper.vm.buildDatas(net(12 + i * 2, first))
		expect(wrapper.vm.networkId).toBe(0)
	}
	expect(localStorage.getItem('networkId')).toBeNull()
})

// #270 again: a widget that starts before any interface is known must not take index 0 of the first sample as kept
it('follows the busiest interface of the first sample when it started with none', async () => {
	localStorage.removeItem('networkId')
	const $store = reactive({ state: { hardwareInfo: { net: [] } } })
	const wrapper = shallowMount(Network, { global: { mocks: { $t: key => key, $store } } })
	$store.state.hardwareInfo = { net: [{ name: 'eno1', bytesSent: 10, bytesRecv: 20, time: 10 }, { name: 'enp2s0', bytesSent: 5e6, bytesRecv: 9e6, time: 10 }] }
	await wrapper.vm.$nextTick()
	expect(wrapper.vm.networkId).toBe(1)
})

it('forgets the interface it followed when a sample lists none, then follows the busiest', () => {
	localStorage.removeItem('networkId')
	const wrapper = shallowMount(Network, { global: { mocks: { $t: key => key, $store: { state: { hardwareInfo: { net: [{ name: 'A', bytesSent: 1, bytesRecv: 1, time: 1 }] } } } } } })
	wrapper.vm.buildDatas([])
	wrapper.vm.buildDatas([{ name: 'A', bytesSent: 1, bytesRecv: 1, time: 2 }, { name: 'B', bytesSent: 9e6, bytesRecv: 9e6, time: 2 }])
	expect(wrapper.vm.networkId).toBe(1)
	// an interface still listed is kept: B stays when A takes the lead
	wrapper.vm.buildDatas([{ name: 'A', bytesSent: 9e9, bytesRecv: 1, time: 3 }, { name: 'B', bytesSent: 9e6, bytesRecv: 9e6, time: 3 }])
	expect(wrapper.vm.networkId).toBe(1)
})

it('starts a fresh curve when another interface takes a slot, never mixing two interfaces\' counters', () => {
	localStorage.removeItem('networkId')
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
