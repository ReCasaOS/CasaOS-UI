// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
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
