// @vitest-environment happy-dom

import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import i18n from '@/plugins/i18n'
import NetCardSelect from './NetCardSelect.vue'

const net = [{ name: 'eth0' }, { name: 'wlan0' }]

function select(picked = '') {
	const $store = { state: { networkInterface: picked }, commit: vi.fn() }
	const $api = { users: { setCustomStorage: vi.fn(async () => ({})) } }
	return { $store, $api, wrapper: mount(NetCardSelect, { props: { net }, global: { plugins: [i18n], mocks: { $store, $api } } }) }
}

describe('the network card picker of the desktop', () => {
	it('is not there for a box with one card', () => {
		const wrapper = mount(NetCardSelect, { props: { net: [net[0]] }, global: { plugins: [i18n], mocks: { $store: { state: {} }, $api: {} } } })
		expect(wrapper.find('select').exists()).toBe(false)
	})

	it('shows the card the account follows, and Automatic when that card is gone', () => {
		expect(select('wlan0').wrapper.find('select').element.value).toBe('wlan0')
		expect(select('usb0').wrapper.find('select').element.value).toBe('')
	})

	it('keeps a pick in the store and in the account, as the dashboard does', async () => {
		const { $store, $api, wrapper } = select()
		await wrapper.find('select').setValue('wlan0')
		expect($store.commit).toHaveBeenCalledWith('SET_NETWORK_INTERFACE', 'wlan0')
		expect($api.users.setCustomStorage).toHaveBeenCalledWith('network_interface', { interface: 'wlan0' })
	})
})
