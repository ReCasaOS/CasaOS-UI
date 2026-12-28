// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import NetworkConfirm from './NetworkConfirm.vue'

const t = (key, params = {}) => key.replace(/\{(\w+)\}/g, (_, n) => params[n] ?? '')
const answer = data => Promise.resolve({ data: { success: 200, data } })
const refused = status => Promise.reject(Object.assign(new Error(`HTTP ${status}`), { response: { status, data: { success: status, data: {} } } }))
const open = (extra = {}) => answer({ state: 'open', seconds_left: 90, iface: 'eth0', old_address: '192.168.1.20', new_address: '192.168.1.50', ...extra })

function mountPage({ status, keep = vi.fn(() => answer({ state: 'kept' })), query = { id: 't-1', code: 'c0de' } } = {}) {
	const networkAddress = { status: status ?? vi.fn(open), keep }
	const replace = vi.fn()
	const wrapper = mount(NetworkConfirm, {
		global: {
			mocks: { $t: t, $api: { networkAddress }, $route: { path: '/network-confirm', query }, $router: { replace } },
			stubs: { 'b-button': { props: ['disabled'], emits: ['click'], template: '<button type="button" :disabled="disabled" @click="$emit(\'click\')"><slot /></button>' } },
		},
	})
	return { wrapper, networkAddress, replace }
}

const q = (wrapper, name) => wrapper.find(`[data-nc-${name}]`)

afterEach(() => vi.useRealTimers())

describe('the page that confirms a new IP address', () => {
	it('reads the id and the code, then takes them out of the address', async () => {
		const { wrapper, networkAddress, replace } = mountPage()
		await flushPromises()

		expect(replace).toHaveBeenCalledWith({ path: '/network-confirm' })
		expect(networkAddress.status).toHaveBeenCalledWith('t-1', 'c0de')
		expect(wrapper.html()).not.toContain('c0de')
	})

	it('asks to keep the setting once the box answers, with the time left', async () => {
		const { wrapper } = mountPage()
		await flushPromises()

		expect(q(wrapper, 'ask').text()).toBe('The box answers at its new address. Keep this setting?')
		expect(q(wrapper, 'addresses').text()).toBe('192.168.1.20 to 192.168.1.50')
		expect(q(wrapper, 'left').text()).toContain('90 seconds')
	})

	it('asks the box every 2 seconds, and goes on while the box is not up yet', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
		const status = vi.fn()
			.mockImplementationOnce(() => Promise.reject(new Error('Network Error')))
			.mockImplementation(open)
		const { wrapper } = mountPage({ status })
		await vi.advanceTimersByTimeAsync(0)
		expect(q(wrapper, 'waiting').exists()).toBe(true)

		await vi.advanceTimersByTimeAsync(1900)
		expect(status).toHaveBeenCalledTimes(1)
		await vi.advanceTimersByTimeAsync(200)
		expect(status).toHaveBeenCalledTimes(2)
		expect(q(wrapper, 'keep').exists()).toBe(true)
		await vi.advanceTimersByTimeAsync(2000)
		expect(status).toHaveBeenCalledTimes(3)
	})

	it('keeps the setting with one click, with the id and the code', async () => {
		const { wrapper, networkAddress } = mountPage()
		await flushPromises()
		await q(wrapper, 'keep').trigger('click')
		await flushPromises()

		expect(networkAddress.keep).toHaveBeenCalledWith('t-1', 'c0de')
		expect(q(wrapper, 'kept').exists()).toBe(true)
		expect(q(wrapper, 'keep').exists()).toBe(false)
	})

	it('says the box went back when the keep comes too late', async () => {
		const { wrapper } = mountPage({ keep: vi.fn(() => refused(409)) })
		await flushPromises()
		await q(wrapper, 'keep').trigger('click')
		await flushPromises()

		expect(q(wrapper, 'reverted').exists()).toBe(true)
	})

	it('says there is nothing to confirm for an unknown trial, or a link without its code', async () => {
		const gone = mountPage({ status: vi.fn(() => refused(404)) })
		await flushPromises()
		expect(q(gone.wrapper, 'none').exists()).toBe(true)

		const bare = mountPage({ query: {} })
		await flushPromises()
		expect(q(bare.wrapper, 'none').exists()).toBe(true)
		expect(bare.networkAddress.status).not.toHaveBeenCalled()
	})

	it('shows a trial that already ended', async () => {
		const reverted = mountPage({ status: vi.fn(() => answer({ state: 'reverted', reason: 'timeout' })) })
		await flushPromises()
		expect(q(reverted.wrapper, 'reverted').exists()).toBe(true)

		const kept = mountPage({ status: vi.fn(() => answer({ state: 'kept', reason: '' })) })
		await flushPromises()
		expect(q(kept.wrapper, 'kept').exists()).toBe(true)
	})

	it('says it is rate limited, and asks again less often', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
		const status = vi.fn(() => refused(429))
		const { wrapper } = mountPage({ status })
		await vi.advanceTimersByTimeAsync(0)

		expect(q(wrapper, 'limited').exists()).toBe(true)
		await vi.advanceTimersByTimeAsync(5000)
		expect(status).toHaveBeenCalledTimes(1)
		await vi.advanceTimersByTimeAsync(5500)
		expect(status).toHaveBeenCalledTimes(2)
	})

	it('says it is rate limited when the keep is refused for it, and lets the person try again', async () => {
		const keep = vi.fn(() => refused(429))
		const { wrapper } = mountPage({ keep })
		await flushPromises()
		await q(wrapper, 'keep').trigger('click')
		await flushPromises()

		expect(q(wrapper, 'limited').attributes('role')).toBe('alert')
		expect(q(wrapper, 'keep').element.disabled).toBe(false)
	})

	it('stops asking when the page is left', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
		const { wrapper, networkAddress } = mountPage()
		await vi.advanceTimersByTimeAsync(0)
		wrapper.unmount()
		await vi.advanceTimersByTimeAsync(10000)

		expect(networkAddress.status).toHaveBeenCalledTimes(1)
	})

	it('does not ask again when the page is left while an answer is pending', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
		let release
		const status = vi.fn(() => new Promise(resolve => (release = resolve)))
		const { wrapper } = mountPage({ status })
		await vi.advanceTimersByTimeAsync(0)
		wrapper.unmount()
		release(await open())
		await vi.advanceTimersByTimeAsync(10000)

		expect(status).toHaveBeenCalledTimes(1)
	})

	it('keeps what a kept setting shows when an older answer arrives after it', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
		let release
		const status = vi.fn()
			.mockImplementationOnce(open)
			.mockImplementationOnce(() => new Promise(resolve => (release = resolve)))
			.mockImplementation(open)
		const { wrapper } = mountPage({ status })
		await vi.advanceTimersByTimeAsync(2100)
		await q(wrapper, 'keep').trigger('click')
		await flushPromises()
		expect(q(wrapper, 'kept').exists()).toBe(true)
		release(await open())
		await vi.advanceTimersByTimeAsync(10000)

		expect(q(wrapper, 'kept').exists()).toBe(true)
		expect(q(wrapper, 'keep').exists()).toBe(false)
		expect(status).toHaveBeenCalledTimes(2)
	})

	it('says the box goes back when the time is up and the new address stops answering', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
		const status = vi.fn()
			.mockImplementationOnce(() => open({ seconds_left: 1 }))
			.mockImplementation(() => new Promise(() => {}))
		const { wrapper } = mountPage({ status })
		await vi.advanceTimersByTimeAsync(3500)
		expect(q(wrapper, 'keep').exists()).toBe(true)
		await vi.advanceTimersByTimeAsync(1000)

		expect(q(wrapper, 'expired').text()).toContain('The box goes back to 192.168.1.20 by itself')
		expect(q(wrapper, 'keep').exists()).toBe(false)
	})

	it('shows how the trial ended when the box answers again after the time is up', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
		let release
		const status = vi.fn()
			.mockImplementationOnce(() => open({ seconds_left: 1 }))
			.mockImplementationOnce(() => new Promise(resolve => (release = resolve)))
		const { wrapper } = mountPage({ status })
		await vi.advanceTimersByTimeAsync(5000)
		expect(q(wrapper, 'expired').exists()).toBe(true)
		release(await answer({ state: 'kept' }))
		await vi.advanceTimersByTimeAsync(10000)

		expect(q(wrapper, 'kept').exists()).toBe(true)
		expect(q(wrapper, 'expired').exists()).toBe(false)
	})

	it('does not say the time is up once the setting is kept', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
		const { wrapper } = mountPage({ status: vi.fn(() => open({ seconds_left: 1 })) })
		await vi.advanceTimersByTimeAsync(0)
		await q(wrapper, 'keep').trigger('click')
		await vi.advanceTimersByTimeAsync(10000)

		expect(q(wrapper, 'kept').exists()).toBe(true)
	})

	it('goes on saying the time is up when a later answer is a rate limit', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
		let refuse
		const status = vi.fn()
			.mockImplementationOnce(() => open({ seconds_left: 1 }))
			.mockImplementationOnce(() => new Promise((_, reject) => (refuse = reject)))
			.mockImplementation(() => Promise.reject(new Error('Network Error')))
		const { wrapper } = mountPage({ status })
		await vi.advanceTimersByTimeAsync(5000)
		refuse(Object.assign(new Error('HTTP 429'), { response: { status: 429 } }))
		await vi.advanceTimersByTimeAsync(5000)
		expect(status).toHaveBeenCalledTimes(2)
		await vi.advanceTimersByTimeAsync(10000)

		expect(q(wrapper, 'expired').exists()).toBe(true)
	})
})
