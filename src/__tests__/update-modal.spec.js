// @vitest-environment happy-dom

import { config, shallowMount } from '@vue/test-utils'
import Buefy from 'buefy'
import { beforeAll, expect, it, vi } from 'vitest'
import VueDOMPurifyHTML from 'vue-dompurify-html'
import UpdateModal from '@/components/settings/UpdateModal.vue'

beforeAll(() => {
	config.global.plugins = [Buefy, VueDOMPurifyHTML]
})

it('shows the upgrade log as text, without the installer colour codes', async () => {
	const wrapper = shallowMount(UpdateModal, {
		props: { changeLog: '# hi' },
		global: { mocks: { $t: key => key, $api: {} } },
	})
	const esc = String.fromCharCode(27)
	await wrapper.setData({
		isUpdating: true,
		updateLogs: `${esc}[90m[${esc}[0m${esc}[38;5;154m INFO ${esc}[0m${esc}[90m]${esc}[0m Downloading...\n[  OK  ] Verified`,
	})
	expect(wrapper.find('pre').text()).toBe('[ INFO ] Downloading...\n[  OK  ] Verified')
})

// The session is deliberately NOT cleared any more. It was, from v0.4.49, to avoid a
// /logout that settled late through the router guard -- but this runs from an interval
// that outlived the dialog, so it could fire after the owner had signed in again and
// then deleted a live session. The tokens the upgrade killed are dead either way: the
// first request after the reload 401s and the interceptor lands on the login page. What
// still has to hold is the rest -- the reload waits for the backend, goes through
// location.reload rather than the router, and happens exactly once.
it('reloads once the backend answers again, without going through the router or touching the session', async () => {
	vi.useFakeTimers()
	const replace = vi.fn(() => Promise.resolve())
	const reload = vi.spyOn(window.location, 'reload').mockImplementation(() => {})
	const getContent = vi.fn().mockResolvedValue({ data: { data: '[  OK  ] CasaOS upgrade successfully' } })
	// the services restart: the status route refuses twice, then answers
	const getUserStatus = vi.fn()
		.mockRejectedValueOnce(new Error('Network Error'))
		.mockRejectedValueOnce(new Error('Network Error'))
		.mockResolvedValue({ data: { success: 200, data: { initialized: true } } })
	localStorage.setItem('access_token', 'old')
	localStorage.setItem('refresh_token', 'old')
	localStorage.setItem('user', '{}')
	const wrapper = shallowMount(UpdateModal, {
		props: { changeLog: '' },
		global: { mocks: { $t: key => key, $router: { replace }, $api: { sys: { updateCasaOS: () => Promise.resolve() }, file: { getContent }, users: { getUserStatus } } } },
	})
	try {
		await wrapper.vm.updateSystem()
		await vi.advanceTimersByTimeAsync(200)
		expect(localStorage.getItem('is_update')).toBe('true')
		// left exactly as they were: this code cannot tell whose session it is looking at
		expect(localStorage.getItem('access_token')).toBe('old')
		expect(localStorage.getItem('refresh_token')).toBe('old')
		expect(localStorage.getItem('user')).toBe('{}')
		await vi.advanceTimersByTimeAsync(1000)
		expect(getUserStatus).toHaveBeenCalledTimes(1)
		expect(reload).not.toHaveBeenCalled()
		await vi.advanceTimersByTimeAsync(1000)
		expect(getUserStatus).toHaveBeenCalledTimes(2)
		expect(reload).not.toHaveBeenCalled()
		await vi.advanceTimersByTimeAsync(1000)
		expect(getUserStatus).toHaveBeenCalledTimes(3)
		expect(reload).toHaveBeenCalledTimes(1)
		await vi.advanceTimersByTimeAsync(5000)
		expect(reload).toHaveBeenCalledTimes(1)
		expect(replace).not.toHaveBeenCalled()
	} finally {
		vi.useRealTimers()
		reload.mockRestore()
		localStorage.removeItem('is_update')
	}
})

it('moves on from a probe that never answers, and reloads only once for several success responses', async () => {
	vi.useFakeTimers()
	const reload = vi.spyOn(window.location, 'reload').mockImplementation(() => {})
	// the first probe hangs (a restarting service keeps the connection), the second answers
	const getUserStatus = vi.fn()
		.mockImplementationOnce(() => new Promise(() => {}))
		.mockResolvedValue({ data: { success: 200, data: { initialized: true } } })
	// the log answers in 700 ms, so four responses carrying the success line are in flight
	// when the first one lands (at 900 ms); the others land at 1100, 1300 and 1500 ms
	const getContent = vi.fn(() => new Promise(resolve => setTimeout(() => resolve({ data: { data: '[  OK  ] CasaOS upgrade successfully' } }), 700)))
	const wrapper = shallowMount(UpdateModal, {
		props: { changeLog: '' },
		global: { mocks: { $t: key => key, $api: { sys: { updateCasaOS: () => Promise.resolve() }, file: { getContent }, users: { getUserStatus } } } },
	})
	try {
		await wrapper.vm.updateSystem()
		await vi.advanceTimersByTimeAsync(1000)
		expect(wrapper.vm.reloading).toBe(true)
		expect(getContent).toHaveBeenCalledTimes(4)
		await vi.advanceTimersByTimeAsync(1000) // t = 2000: the first probe went out at 1900 and hangs
		expect(getUserStatus).toHaveBeenCalledTimes(1)
		await vi.advanceTimersByTimeAsync(3000) // t = 5000: the probe was abandoned at 4900
		expect(reload).not.toHaveBeenCalled()
		await vi.advanceTimersByTimeAsync(1000) // t = 6000: the second probe, at 5900, answered
		expect(getUserStatus).toHaveBeenCalledTimes(2)
		expect(reload).toHaveBeenCalledTimes(1)
		await vi.advanceTimersByTimeAsync(10000)
		expect(reload).toHaveBeenCalledTimes(1) // the three late success responses started no poller
	} finally {
		vi.useRealTimers()
		reload.mockRestore()
		localStorage.removeItem('is_update')
	}
})

it('reloads after two minutes even if the backend never answers', async () => {
	vi.useFakeTimers()
	const reload = vi.spyOn(window.location, 'reload').mockImplementation(() => {})
	const getUserStatus = vi.fn().mockRejectedValue(new Error('Network Error'))
	const wrapper = shallowMount(UpdateModal, {
		props: { changeLog: '' },
		global: { mocks: { $t: key => key, $api: { users: { getUserStatus } } } },
	})
	try {
		wrapper.vm.reloadWhenBackendIsBack()
		await vi.advanceTimersByTimeAsync(119000)
		expect(reload).not.toHaveBeenCalled()
		await vi.advanceTimersByTimeAsync(3000)
		expect(reload).toHaveBeenCalledTimes(1)
	} finally {
		vi.useRealTimers()
		reload.mockRestore()
	}
})

// A box that skipped releases gets the notes of each one from the core (#243), every
// release opening with "## [0.5.N] - date": one tab per release, newest first.
const notesOf = (...versions) => `${versions.map(v => `## [${v}] - 2026-12-04\n\n- change of ${v}\n\n[${v}]: https://example.test/v${v}`).join('\n\n')}\n\n`

function openNotes(changeLog) {
	return shallowMount(UpdateModal, {
		props: { changeLog },
		// the tab items sit in b-tabs' default slot, which a shallow stub leaves out otherwise
		global: { renderStubDefaultSlot: true, mocks: { $t: key => key, $api: {} } },
	})
}

it('shows one tab per release, the newest open, and the next one on a click', async () => {
	const wrapper = openNotes(`${notesOf('0.5.3', '0.5.2', '0.5.1')}Older versions are not shown here: [all releases](https://example.test/releases).\n`)
	expect(wrapper.findAll('b-tab-item-stub').map(t => t.attributes('label'))).toEqual(['v0.5.3', 'v0.5.2', 'v0.5.1'])
	const notes = () => wrapper.find('.update-info-container')
	expect(notes().text()).toContain('change of 0.5.3')
	expect(notes().text()).not.toContain('change of 0.5.2')
	// the heading still links to its release
	expect(notes().find('a').attributes('href')).toBe('https://example.test/v0.5.3')
	await wrapper.setData({ noteTab: 2 })
	expect(notes().text()).toContain('change of 0.5.1')
	// the cut is said once, under the tabs, not inside the oldest one
	expect(notes().text()).not.toContain('Older versions')
	expect(wrapper.find('.release-older a').attributes('href')).toBe('https://example.test/releases')
})

it('keeps a heading inside a code block and a link defined in another release', () => {
	const wrapper = openNotes('## [0.5.2] - d\n\n- see [0.5.1]\n\n```\n## [9.9.9] not a release\n```\n\n## [0.5.1] - d\n\n- one\n\n[0.5.1]: https://example.test/v0.5.1\n')
	expect(wrapper.findAll('b-tab-item-stub').map(t => t.attributes('label'))).toEqual(['v0.5.2', 'v0.5.1'])
	expect(wrapper.find('.update-info-container').text()).toContain('## [9.9.9] not a release')
	expect(wrapper.find('.update-info-container li a').attributes('href')).toBe('https://example.test/v0.5.1')
})

it('shows a single release as before, with no tabs', () => {
	const wrapper = openNotes(`${notesOf('0.5.3')}Older versions are not shown here: [all releases](https://example.test/releases).\n`)
	expect(wrapper.find('b-tabs-stub').exists()).toBe(false)
	expect(wrapper.find('.release-older').exists()).toBe(false)
	expect(wrapper.find('.update-info-container').text()).toContain('Older versions are not shown here')
})
