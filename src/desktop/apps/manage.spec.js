// @vitest-environment happy-dom

import { describe, expect, it, vi } from 'vitest'
import { deleteGitApp, openInstall, powerBox, removeLink, setAppState, uninstallApp } from './manage'

function desktop({ fails = false } = {}) {
	const compose = {
		setComposeAppStatus: vi.fn(async () => {
			if (fails)
				throw Object.assign(new Error('nope'), { response: { data: { message: 'port <b>in use</b>' } } })
			return {}
		}),
		uninstallComposeApp: vi.fn(async () => ({ status: 200 })),
	}
	const vm = {
		$openAPI: { appManagement: { compose } },
		$buefy: { toast: { open: vi.fn() }, dialog: { confirm: vi.fn() } },
		$EventBus: { $emit: vi.fn() },
		$t: text => text,
	}
	return { vm, compose }
}
const app = { ref: 'jellyfin', title: 'Jellyfin', kind: 'app', status: 'running', raw: { name: 'jellyfin' } }

describe('managing an app from the desktop', () => {
	it('asks the box to stop an app by its name', async () => {
		const { vm, compose } = desktop()
		await expect(setAppState(vm, app, 'stop')).resolves.toBe(true)
		expect(compose.setComposeAppStatus).toHaveBeenCalledWith('jellyfin', 'stop')
	})

	it('says why the box refused, with nothing of the box\'s words read as HTML', async () => {
		const { vm } = desktop({ fails: true })
		await expect(setAppState(vm, app, 'start')).resolves.toBe(false)
		expect(vm.$buefy.toast.open).toHaveBeenCalledWith(expect.objectContaining({ message: 'port &lt;b&gt;in use&lt;/b&gt;', type: 'is-danger' }))
	})

	it('uninstalls only after the person confirms, keeping the data unless they tick otherwise', async () => {
		const { vm, compose } = desktop()
		const changed = vi.fn()
		uninstallApp(vm, app, changed)
		expect(compose.uninstallComposeApp).not.toHaveBeenCalled()
		await vm.$buefy.dialog.confirm.mock.calls[0][0].onConfirm()
		expect(compose.uninstallComposeApp).toHaveBeenCalledWith('jellyfin', false)
		expect(changed).toHaveBeenCalled()
	})

	it('removes a link from the account\'s list only after the person confirms', async () => {
		const { vm } = desktop()
		const saveLinkAppDetail = vi.fn(async () => ({}))
		vm.$api = { users: { getLinkAppDetail: vi.fn(async () => ({ data: { data: [{ name: 'wiki' }, { name: 'bank' }] } })), saveLinkAppDetail } }
		const changed = vi.fn()
		removeLink(vm, { title: 'Wiki', kind: 'link', raw: { name: 'wiki' } }, changed)
		expect(saveLinkAppDetail).not.toHaveBeenCalled()
		await vm.$buefy.dialog.confirm.mock.calls[0][0].onConfirm()
		expect(JSON.parse(saveLinkAppDetail.mock.calls[0][0])).toEqual([{ name: 'bank' }])
		expect(changed).toHaveBeenCalled()
	})

	it('restarts or shuts down the box only after the person confirms', async () => {
		const { vm } = desktop()
		const power = vi.fn(async () => ({ data: { success: 200, data: 'ok' } }))
		vm.$api = { sys: { power }, users: { getUserStatus: vi.fn(async () => ({ data: { data: {} } })) } }
		powerBox(vm, 'off')
		expect(power).not.toHaveBeenCalled()
		await vm.$buefy.dialog.confirm.mock.calls[0][0].onConfirm()
		expect(power).toHaveBeenCalledWith('off')
	})
})

describe('what the review of part 4 found', () => {
	it('deletes a git app without a container through its own route, after asking, as the Classic card does', async () => {
		const { vm, compose } = desktop()
		const remove = vi.fn(async () => ({}))
		vm.$api = { gitApps: { remove } }
		const changed = vi.fn()
		deleteGitApp(vm, { ref: 'jarvis', title: 'jarvis', kind: 'app', raw: { name: 'jarvis' } }, changed)
		expect(remove).not.toHaveBeenCalled()
		await vm.$buefy.dialog.confirm.mock.calls[0][0].onConfirm()
		expect(remove).toHaveBeenCalledWith('jarvis')
		expect(compose.uninstallComposeApp).not.toHaveBeenCalled()
		expect(changed).toHaveBeenCalled()
	})

	it('sends a start once, whatever the clicks while it runs', async () => {
		const { vm, compose } = desktop()
		let finish
		compose.setComposeAppStatus.mockImplementationOnce(() => new Promise((resolve) => {
			finish = resolve
		}))
		const first = setAppState(vm, app, 'start')
		await expect(setAppState(vm, app, 'start')).resolves.toBe(false)
		finish({})
		await expect(first).resolves.toBe(true)
		expect(compose.setComposeAppStatus).toHaveBeenCalledTimes(1)
	})

	it('checks for image updates once, whatever the clicks while it runs', async () => {
		const { vm } = desktop()
		let finish
		const checkImageUpdates = vi.fn(() => new Promise((resolve) => {
			finish = resolve
		}))
		vm.$openAPI.appManagement.app = { checkImageUpdates }
		const first = openInstall(vm, 'images', vi.fn())
		await openInstall(vm, 'images', vi.fn())
		await vi.waitFor(() => expect(checkImageUpdates).toHaveBeenCalledTimes(1))
		finish({ data: { data: {} } })
		await first
		expect(checkImageUpdates).toHaveBeenCalledTimes(1)
	})

	it('says a refused restart of the box in the top bar\'s words, never the box\'s own', async () => {
		const { vm } = desktop()
		vm.$api = { sys: { power: vi.fn(async () => {
			throw Object.assign(new Error('x'), { response: { status: 500, data: { message: '<b>raw</b>' } } })
		}) } }
		powerBox(vm, 'restart')
		await vm.$buefy.dialog.confirm.mock.calls[0][0].onConfirm()
		const message = vm.$buefy.toast.open.mock.calls.at(-1)[0].message
		expect(message).not.toContain('raw')
	})
})
