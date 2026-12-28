// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import UpdateModal from '@/components/settings/UpdateModal.vue'

// The dialog is opened programmatically, outside the router view, so closing it
// unmounts the component. Its upgrade-log poll used to go on running: the update
// rotates the token keys, that poll 401s, the interceptor sends the browser to
// /login, the owner signs in -- and the orphaned poll then reads its success line
// with the NEW token and calls reloadWhenBackendIsBack, which deletes the session it
// never knew about. That was the second login.
describe('the update dialog leaves nothing running', () => {
	beforeEach(() => {
		vi.useFakeTimers()
		localStorage.clear()
	})
	afterEach(() => vi.useRealTimers())

	function open() {
		const getContent = vi.fn(() => Promise.resolve({ data: { data: 'installing...' } }))
		const wrapper = mount(UpdateModal, {
			global: {
				mocks: {
					$t: k => k,
					$api: { file: { getContent }, sys: { updateCasaOS: vi.fn(() => Promise.resolve({})) } },
					$buefy: { toast: { open: vi.fn() } },
				},
				stubs: { 'b-button': true, 'b-loading': true },
			},
		})
		return { wrapper, getContent }
	}

	it('stops polling the upgrade log when it is closed', async () => {
		const { wrapper, getContent } = open()

		wrapper.vm.getUpdateLogs()
		vi.advanceTimersByTime(600)
		expect(getContent.mock.calls.length).toBeGreaterThan(0)

		const before = getContent.mock.calls.length
		wrapper.unmount()
		vi.advanceTimersByTime(5000)

		expect(getContent.mock.calls.length).toBe(before)
	})

	it('never deletes the session, whoever is signed in by then', () => {
		// The dashboard that drives an upgrade is the OLD one -- the version being
		// replaced -- so the unmount hook above only protects the upgrade AFTER this one.
		// Not clearing is what makes it safe regardless: the tokens the upgrade killed are
		// dead anyway and the first 401 lands on the login page, while a session someone
		// signed in with since must survive.
		const { wrapper } = open()
		localStorage.setItem('access_token', 'signed-in-again')
		localStorage.setItem('refresh_token', 'also-fresh')

		wrapper.vm.reloadWhenBackendIsBack()

		expect(localStorage.getItem('access_token')).toBe('signed-in-again')
		expect(localStorage.getItem('refresh_token')).toBe('also-fresh')
		wrapper.unmount()
	})

	it('keeps no session-clearing timer alive either', () => {
		const { wrapper } = open()

		const cleared = []
		const realClear = globalThis.clearInterval
		globalThis.clearInterval = (id) => {
			cleared.push(id)
			return realClear(id)
		}

		wrapper.vm.getUpdateLogs()
		wrapper.vm.checkUpdateState()
		const running = [wrapper.vm.updateTimer, wrapper.vm.timer]
		wrapper.unmount()
		globalThis.clearInterval = realClear

		for (const id of running)
			expect(cleared).toContain(id)
	})
})

// "See the log" on a paused automatic update opens this same view, on the log the
// night's attempts wrote. It only reads: no update starts from it, nothing polls.
describe('the update dialog opened on the log', () => {
	it('shows the upgrade log once, and offers no upgrade', async () => {
		vi.useFakeTimers()
		const getContent = vi.fn(() => Promise.resolve({ data: { data: 'CasaOS upgrade failed' } }))
		const updateCasaOS = vi.fn()
		const wrapper = mount(UpdateModal, {
			props: { logOnly: true },
			global: {
				mocks: { $t: k => k, $api: { file: { getContent }, sys: { updateCasaOS } }, $buefy: { toast: { open: vi.fn() } } },
				stubs: { 'b-button': true, 'b-icon': true },
			},
		})
		await vi.advanceTimersByTimeAsync(5000)
		vi.useRealTimers()

		expect(getContent).toHaveBeenCalledTimes(1)
		expect(getContent).toHaveBeenCalledWith('/var/log/casaos/upgrade.log')
		expect(wrapper.find('pre').text()).toBe('CasaOS upgrade failed')
		// read-only: a neutral Close, and nothing that starts an update
		expect(wrapper.findAll('b-button-stub').map(b => b.attributes('label'))).toEqual(['Close'])
		expect(updateCasaOS).not.toHaveBeenCalled()
		wrapper.unmount()
	})
})

// A refusal is a normal answer now: the core says 409 while a package update or a package
// manager is working. The button used to spin for ever.
describe('a refused update', () => {
	it('gives the button back, says why, and does not follow a log that is not there', async () => {
		const getContent = vi.fn(() => Promise.resolve({ data: { data: '' } }))
		const toast = vi.fn()
		const refusal = Object.assign(new Error('Request failed with status code 409'), {
			response: { status: 409, data: { message: 'another update or package operation is running on this box: casaos-package-update is running' } },
		})
		const wrapper = mount(UpdateModal, {
			global: {
				mocks: {
					$t: k => k,
					$api: { file: { getContent }, sys: { updateCasaOS: vi.fn(() => Promise.reject(refusal)) } },
					$buefy: { toast: { open: toast } },
				},
				stubs: { 'b-button': true, 'b-loading': true },
			},
		})

		await wrapper.vm.updateSystem()

		expect(wrapper.vm.isUpdating).toBe(false)
		expect(toast).toHaveBeenCalledTimes(1)
		expect(toast.mock.calls[0][0].message).toContain('The update could not be started.')
		expect(toast.mock.calls[0][0].message).toContain('casaos-package-update is running')
		expect(getContent).not.toHaveBeenCalled()
		wrapper.unmount()
	})
})

describe('the update dialog backs the box up on request', () => {
	function open(backup) {
		const confirm = vi.fn()
		const wrapper = mount(UpdateModal, {
			global: {
				mocks: {
					$t: (k, v) => (v ? k.replace('{name}', v.name) : k),
					$api: { file: { getContent: vi.fn() }, sys: { updateCasaOS: vi.fn(() => Promise.resolve({})) }, backup },
					$buefy: { toast: { open: vi.fn() }, dialog: { confirm }, modal: { open: vi.fn() } },
				},
				stubs: { 'b-button': { props: ['label'], template: '<button>{{ label }}</button>' }, 'b-loading': true },
			},
		})
		return { wrapper, confirm }
	}
	const api = (destinations, runs = []) => ({ getDestinations: () => Promise.resolve({ data: { data: destinations } }), getRuns: () => Promise.resolve({ data: { data: runs } }), backupSystem: vi.fn(() => Promise.resolve()) })

	it('offers it, to the destination of the last backup, and starts nothing before it is confirmed', async () => {
		const backup = api(['usb', 'nas'], [{ started_at: '2026-11-03T03:00:00Z', destination: 'nas' }])
		const { wrapper, confirm } = open(backup)
		await vi.waitFor(() => expect(wrapper.text()).toContain('Back up this box now'))
		wrapper.vm.backupBox()
		expect(confirm.mock.calls[0][0].title).toBe('Back up this box to nas?')
		expect(backup.backupSystem).not.toHaveBeenCalled()
		await confirm.mock.calls[0][0].onConfirm()
		expect(backup.backupSystem).toHaveBeenCalledWith('nas', true)
		expect(wrapper.text()).toContain('Upgrade Now')
	})

	it('leaves the button out when no destination is set up', async () => {
		const { wrapper } = open(api([]))
		await new Promise(resolve => setTimeout(resolve, 0))
		expect(wrapper.text()).not.toContain('Back up this box now')
		expect(wrapper.text()).toContain('Upgrade Now')
	})
})

// The window checks the download servers when it opens (CasaOS#317): a line, green, orange or red,
// and the update stays one click away in every state.
describe('the update window checks the download servers', () => {
	async function open(check) {
		const updateCasaOS = vi.fn(() => Promise.resolve({}))
		const checkUpdateNetwork = vi.fn(check)
		const wrapper = mount(UpdateModal, {
			global: {
				mocks: {
					$t: k => k,
					$api: { file: { getContent: vi.fn(() => Promise.resolve({ data: { data: '' } })) }, sys: { updateCasaOS, checkUpdateNetwork } },
					$buefy: { toast: { open: vi.fn() } },
				},
				stubs: { 'b-button': { props: ['label'], template: '<button @click="$emit(\'click\')">{{ label }}</button>' }, 'b-loading': true, 'b-icon': true },
			},
		})
		return { wrapper, updateCasaOS, checkUpdateNetwork }
	}
	const answer = (status, reason = '') => () => Promise.resolve({ data: { success: 200, data: { status, reason, probes: [] } } })
	const line = wrapper => wrapper.find('.net-check')
	const upgrade = wrapper => wrapper.findAll('button').at(-1)

	it('says it is checking, without holding the update back', async () => {
		const { wrapper, updateCasaOS } = await open(() => new Promise(() => {}))
		await flushPromises()
		expect(line(wrapper).text()).toBe('Checking the download servers…')
		await upgrade(wrapper).trigger('click')
		expect(updateCasaOS).toHaveBeenCalled()
		wrapper.unmount()
	})

	it('shows a green line when they answer, and the usual button', async () => {
		const { wrapper } = await open(answer('ok'))
		await flushPromises()
		expect(line(wrapper).classes()).toContain('has-text-success-on-scheme')
		expect(line(wrapper).text()).toBe('The download servers answer.')
		expect(line(wrapper).find('a').exists()).toBe(false)
		expect(upgrade(wrapper).text()).toBe('Upgrade Now')
		wrapper.unmount()
	})

	it('shows an orange line when they are slow, with the reason, a retry and Update anyway', async () => {
		const { wrapper, updateCasaOS, checkUpdateNetwork } = await open(answer('slow', 'github.com sends 12 KB/s'))
		await flushPromises()
		expect(line(wrapper).classes()).toContain('has-text-warning-on-scheme')
		expect(line(wrapper).text()).toContain('(github.com sends 12 KB/s)')
		expect(upgrade(wrapper).text()).toBe('Update anyway')
		expect(updateCasaOS).not.toHaveBeenCalled() // nothing starts by itself

		await line(wrapper).find('a').trigger('click')
		expect(checkUpdateNetwork).toHaveBeenCalledTimes(2)
		await upgrade(wrapper).trigger('click')
		expect(updateCasaOS).toHaveBeenCalled()
		wrapper.unmount()
	})

	it('shows a red line when they do not answer, and still lets the update go', async () => {
		const { wrapper, updateCasaOS } = await open(answer('unreachable', 'github.com does not answer: no answer in 10s'))
		await flushPromises()
		expect(line(wrapper).classes()).toContain('has-text-danger-on-scheme')
		expect(line(wrapper).text()).toContain('The download servers do not answer')
		await upgrade(wrapper).trigger('click')
		expect(updateCasaOS).toHaveBeenCalled()
		wrapper.unmount()
	})

	it('shows nothing on a core without the check', async () => {
		const { wrapper } = await open(() => Promise.reject(Object.assign(new Error('400'), { response: { status: 400 } })))
		await flushPromises()
		expect(line(wrapper).exists()).toBe(false)
		expect(upgrade(wrapper).text()).toBe('Upgrade Now')
		wrapper.unmount()
	})

	it('says when the check could not be done, and a core without it stays silent', async () => {
		const { wrapper } = await open(() => Promise.reject(Object.assign(new Error('timeout of 60000ms exceeded'), { code: 'ECONNABORTED' })))
		await flushPromises()
		expect(line(wrapper).text()).toContain('The download servers could not be checked.')
		expect(line(wrapper).find('a').exists()).toBe(true)
		wrapper.unmount()
		const odd = await open(() => Promise.resolve({ data: { data: { status: 'weird' } } }))
		await flushPromises()
		expect(line(odd.wrapper).text()).toContain('could not be checked')
		odd.wrapper.unmount()
	})

	it('keeps the line, without the retry, once the update runs', async () => {
		const { wrapper } = await open(answer('slow', 'github.com sends 12 KB/s'))
		await flushPromises()
		await upgrade(wrapper).trigger('click')
		await flushPromises()
		expect(line(wrapper).text()).toContain('The download servers are slow')
		expect(line(wrapper).find('a').exists()).toBe(false)
		wrapper.unmount()
	})

	it('keeps "checking" visible when the update is started before the check ends', async () => {
		const { wrapper } = await open(() => new Promise(() => {}))
		await flushPromises()
		await upgrade(wrapper).trigger('click')
		await flushPromises()
		expect(line(wrapper).text()).toBe('Checking the download servers…')
		wrapper.unmount()
	})

	it('does not check on the log of the last update', async () => {
		const checkUpdateNetwork = vi.fn()
		const wrapper = mount(UpdateModal, {
			props: { logOnly: true },
			global: {
				mocks: { $t: k => k, $api: { file: { getContent: vi.fn(() => Promise.resolve({ data: { data: '' } })) }, sys: { checkUpdateNetwork } }, $buefy: { toast: { open: vi.fn() } } },
				stubs: { 'b-button': true, 'b-icon': true },
			},
		})
		await flushPromises()
		expect(checkUpdateNetwork).not.toHaveBeenCalled()
		wrapper.unmount()
	})
})
