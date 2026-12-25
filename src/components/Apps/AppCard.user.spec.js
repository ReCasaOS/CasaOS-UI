// @vitest-environment happy-dom

import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import AppCard from '@/components/Apps/AppCard.vue'
import i18n from '@/plugins/i18n'

vi.mock('@/components/Logs/entry', async importOriginal => ({ ...await importOriginal(), hasLogs: vi.fn(() => Promise.resolve(false)) }))
vi.mock('@/service/backupStatus', async () => {
	const { reactive } = await import('vue')
	return { backupStatus: reactive({ states: [], ok: false }), refresh: vi.fn(() => Promise.resolve()) }
})
vi.mock('@/service/publicShare', async () => {
	const { reactive } = await import('vue')
	return { publicShare: reactive({ status: null, ok: false }), refresh: vi.fn(() => Promise.resolve()) }
})

const toast = vi.fn()
const dialog = vi.fn()
const setComposeAppStatus = vi.fn()
const updateState = vi.fn()

async function card(role, item = {}, props = {}) {
	const owner = role === 'admin'
	const wrapper = mount(AppCard, {
		props: { item: { name: 'syncthing', app_type: 'v2app', status: 'exited', title: { en_us: 'Syncthing' }, port: '8384', ...item }, ...props },
		global: {
			plugins: [Buefy, i18n],
			provide: { homeShowFiles: () => {}, openAppStore: () => {} },
			mocks: {
				$baseIp: 'localhost',
				$store: { getters: { canWrite: owner, canReadModule: () => owner } },
				$buefy: { toast: { open: toast }, dialog: { alert: dialog, confirm: dialog }, modal: { open: vi.fn() } },
				$openAPI: { appManagement: { compose: { setComposeAppStatus } } },
				$api: { container: { updateState } },
				$messageBus: vi.fn(),
				$EventBus: { $emit: vi.fn(), $on: vi.fn(), $off: vi.fn() },
			},
		},
		attachTo: document.body,
	})
	await nextTick()
	return wrapper
}

beforeEach(() => {
	i18n.global.locale = 'en_us'
	toast.mockReset()
	dialog.mockReset()
	setComposeAppStatus.mockReset()
	updateState.mockReset()
})

afterEach(() => {
	document.body.innerHTML = ''
})

describe('a stopped app clicked by an account that cannot write', () => {
	it.each([[false], [true]])('asks nothing of the box, says only the owner can start it, and never spins (compact %s)', async (compact) => {
		const wrapper = await card('user', {}, { compact })
		if (compact) {
			await wrapper.trigger('click')
		} else {
			await wrapper.find('img, .image').trigger('click')
		}
		await flushPromises()

		expect(setComposeAppStatus).not.toHaveBeenCalled()
		expect(updateState).not.toHaveBeenCalled()
		expect(toast).toHaveBeenCalledTimes(1)
		expect(toast.mock.calls[0][0].message).toBe('Syncthing is stopped: only the owner can start it.')
		expect(wrapper.vm.isStarting).toBe(false)
		wrapper.unmount()
	})

	it('says it in French, in the feminine', async () => {
		i18n.global.locale = 'fr_fr'
		const wrapper = await card('user', {}, { compact: true })
		await wrapper.trigger('click')

		expect(toast.mock.calls[0][0].message).toBe('Syncthing est arrêtée — seul le propriétaire peut la démarrer.')
		wrapper.unmount()
	})

	it('says on the card that the app is stopped and only the owner can start it, and offers no launch', async () => {
		const wrapper = await card('user')
		const labels = [...document.body.querySelectorAll('a, button')].map(b => b.textContent.trim())

		expect(labels).not.toContain('Launch and open')
		expect(wrapper.vm.tooltipLabel).toBe('Syncthing is stopped: only the owner can start it.')
		wrapper.unmount()
	})

	it('still opens a running app', async () => {
		const open = vi.spyOn(window, 'open').mockImplementation(() => null)
		const wrapper = await card('user', { status: 'running' }, { compact: true })
		wrapper.vm.shouldOpenInNewWindow = () => true
		await wrapper.trigger('click')

		expect(toast).not.toHaveBeenCalled()
		expect(open).toHaveBeenCalled()
		open.mockRestore()
		wrapper.unmount()
	})
})

describe('a stopped app clicked by the owner', () => {
	it('starts it', async () => {
		setComposeAppStatus.mockReturnValue(new Promise(() => {}))
		const wrapper = await card('admin', {}, { compact: true })
		await wrapper.trigger('click')

		expect(setComposeAppStatus).toHaveBeenCalledWith('syncthing', 'start')
		expect(wrapper.vm.isStarting).toBe(true)
		wrapper.unmount()
	})

	it.each([
		['an answer of the box', { response: { data: { data: 'compose failed' } } }, 'compose failed'],
		['no answer at all', new Error('Network Error'), 'Network Error'],
		['a refusal told by the client', { response: { status: 403, data: { data: 'You do not have the right to do this.', message: 'You do not have the right to do this.' } } }, 'You do not have the right to do this.'],
	])('does not leave the card spinning when the start fails with %s', async (_, error, shown) => {
		setComposeAppStatus.mockReturnValue(Promise.reject(error))
		const wrapper = await card('admin', {}, { compact: true })
		await wrapper.trigger('click')
		await flushPromises()

		expect(wrapper.vm.isStarting).toBe(false)
		expect(dialog).toHaveBeenCalledTimes(1)
		expect(dialog.mock.calls[0][0].message).toBe(shown)
		wrapper.unmount()
	})
})

describe('recreate on a compose app (CasaOS#398)', () => {
	it('is offered for a compose app, not for a loose container or a link', async () => {
		const offered = async (item, role = 'admin') => {
			const wrapper = await card(role, item)
			const shown = wrapper.vm.menu.recreateApp
			wrapper.unmount()
			return Boolean(shown)
		}
		expect(await offered({ status: 'running' })).toBe(true)
		expect(await offered({ app_type: 'container', name: 'abc' })).toBe(false)
		expect(await offered({ app_type: 'LinkApp' })).toBe(false)
		expect(await offered({ status: 'running' }, 'user')).toBe(false)
	})

	it('draws the entry under Restart, off while the app is not running', async () => {
		const wrapper = await card('admin', { status: 'exited' })
		const entry = document.querySelector('[data-recreate-app]')
		expect(entry).not.toBeNull()
		expect(entry.disabled).toBe(true)
		wrapper.unmount()
	})

	it('sends one request however often it is confirmed, and shuts the row while it runs', async () => {
		setComposeAppStatus.mockReturnValue(new Promise(() => {}))
		const wrapper = await card('admin', { status: 'running' })
		wrapper.vm.recreateAppConfirm()
		wrapper.vm.recreateAppConfirm()
		dialog.mock.calls[0][0].onConfirm()
		dialog.mock.calls[1][0].onConfirm()
		await nextTick()
		expect(setComposeAppStatus).toHaveBeenCalledTimes(1)
		expect(document.querySelector('[data-recreate-app]').disabled).toBe(true)
		wrapper.unmount()
	})

	it('asks first, then sends recreate and says Recreating', async () => {
		setComposeAppStatus.mockReturnValue(Promise.resolve({}))
		const wrapper = await card('admin', { status: 'running' })
		wrapper.vm.recreateAppConfirm()
		expect(setComposeAppStatus).not.toHaveBeenCalled()
		const asked = dialog.mock.calls[0][0]
		expect(asked.message).toContain('Syncthing are removed and created again from its Compose file')
		expect(asked.message).toContain('Volumes, folders and images are kept')
		asked.onConfirm()
		expect(setComposeAppStatus).toHaveBeenCalledWith('syncthing', 'recreate')
		expect(wrapper.vm.isRestarting).toBe(true)
		expect(wrapper.vm.restartKind).toBe('recreate')
		wrapper.unmount()
	})

	it.each([
		['the reason of the box', { response: { status: 500, data: { data: 'image missing: nginx:1' } } }, 'image missing: nginx:1'],
		['busy', { response: { status: 409, data: { message: 'app is busy' } } }, 'app is busy'],
		['an older box', { response: { status: 400, data: { message: 'invalid compose app status' } } }, 'This box is too old for Recreate: update the box first.'],
		['a 400 for another reason', { response: { status: 400, data: { message: 'cannot read the request' } } }, 'cannot read the request'],
	])('shows a refusal as a refused restart does: %s', async (_, error, shown) => {
		setComposeAppStatus.mockReturnValue(Promise.reject(error))
		const wrapper = await card('admin', { status: 'running' })
		wrapper.vm.recreateAppConfirm()
		dialog.mock.calls[0][0].onConfirm()
		await flushPromises()
		expect(wrapper.vm.isRestarting).toBe(false)
		expect(toast.mock.calls[0][0].message).toBe(shown)
		wrapper.unmount()
	})
})

describe('a restart the box refuses', () => {
	it('stops the spinner and says why: an app held for a copy sends nothing on the bus', async () => {
		setComposeAppStatus.mockReturnValue(Promise.reject(Object.assign(new Error('409'), { response: { data: { message: 'app is busy' } } })))
		const wrapper = await card('admin', { status: 'running' })
		wrapper.vm.restartApp()
		expect(wrapper.vm.isRestarting).toBe(true)
		await flushPromises()

		expect(wrapper.vm.isRestarting).toBe(false)
		expect(toast.mock.calls[0][0].message).toBe('app is busy')
		wrapper.unmount()
	})
})
