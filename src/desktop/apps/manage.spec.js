// @vitest-environment happy-dom

import { describe, expect, it, vi } from 'vitest'
import { powerBox, removeLink, setAppState, uninstallApp } from './manage'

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
