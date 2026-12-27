// @vitest-environment happy-dom

import { describe, expect, it, vi } from 'vitest'
import { linkDeleted, unwatchLink, watchLink } from '@/service/linkMonitors'
import updates from '@/service/updates'
import { appUpdates, deleteGitApp, openInstall, powerBox, recreateApp, removeLink, setAppState, setLinkWatch, uninstallApp, updateApp } from './manage'

vi.mock('@/service/linkMonitors', () => ({ linkDeleted: vi.fn(), unwatchLink: vi.fn(async () => true), watchLink: vi.fn(async () => 'm1') }))
vi.mock('@/service/vulnScan', () => ({ refresh: vi.fn() }))
vi.mock('@/service/updates', () => ({ default: { getBeforeUpdate: vi.fn(), restoreBeforeUpdate: vi.fn(async () => ({})), dropBeforeUpdate: vi.fn(async () => ({})), setUpdateChecks: vi.fn(async () => ({})), setUpdateWithoutCopy: vi.fn(async () => ({})), rebuild: vi.fn(async () => ({})) } }))
vi.mock('@/components/Apps/AppPanel.vue', () => ({ default: { name: 'AppPanel' } }))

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

	it('asks before recreating an app, and runs it only once confirmed (CasaOS#398)', () => {
		const { vm } = desktop()
		const run = vi.fn()
		recreateApp(vm, app, run)
		const asked = vm.$buefy.dialog.confirm.mock.calls[0][0]
		expect(run).not.toHaveBeenCalled()
		expect(asked.message).toContain('Volumes, folders and images are kept')
		asked.onConfirm()
		expect(run).toHaveBeenCalled()
	})

	it('watches a link\'s address under the name shown, once for two clicks, and stops', async () => {
		const link = { ref: 'link:nas', title: 'My NAS', kind: 'link', raw: { name: 'nas', hostname: 'http://nas' } }
		const vm = {}
		const changed = vi.fn()
		await Promise.all([setLinkWatch(vm, link, 'watch', changed), setLinkWatch(vm, link, 'watch', changed)])
		expect(watchLink.mock.calls).toEqual([[vm, link.raw, 'My NAS']])
		expect(changed).toHaveBeenCalled()
		expect(link.raw.monitor_id).toBe('m1')
		await setLinkWatch(vm, link, 'unwatch', changed)
		expect(unwatchLink).toHaveBeenCalledWith(vm, link.raw)
	})

	it('removes a link from the account\'s list only after the person confirms', async () => {
		const { vm } = desktop()
		const saveLinkAppDetail = vi.fn(async () => ({ data: { success: 200 } }))
		vm.$api = { users: { getLinkAppDetail: vi.fn(async () => ({ data: { data: [{ name: 'wiki' }, { name: 'bank' }] } })), saveLinkAppDetail } }
		const changed = vi.fn()
		removeLink(vm, { title: 'Wiki', kind: 'link', raw: { name: 'wiki' } }, changed)
		expect(saveLinkAppDetail).not.toHaveBeenCalled()
		await vm.$buefy.dialog.confirm.mock.calls[0][0].onConfirm()
		expect(JSON.parse(saveLinkAppDetail.mock.calls[0][0])).toEqual([{ name: 'bank' }])
		expect(changed).toHaveBeenCalled()
		// its address monitor goes with it
		expect(linkDeleted).toHaveBeenCalledWith(vm, { name: 'wiki' })
		// a list the box did not save keeps the link, and its monitor
		linkDeleted.mockClear()
		saveLinkAppDetail.mockResolvedValueOnce({ data: { success: 500, message: 'disk full' } })
		removeLink(vm, { title: 'Wiki', kind: 'link', raw: { name: 'wiki' } }, changed)
		await vm.$buefy.dialog.confirm.mock.calls[1][0].onConfirm()
		expect(linkDeleted).not.toHaveBeenCalled()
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

	it('reads the box\'s memory before it opens an app\'s window, when the desktop has none yet', async () => {
		const { vm } = desktop()
		const mem = { total: 8 * 2 ** 30 }
		vm.$store = { state: { hardwareInfo: {} }, commit: vi.fn() }
		vm.$api = { container: { getNetworks: vi.fn(async () => ({ data: { data: [] } })) }, sys: { getUtilization: vi.fn(async () => ({ data: { data: { mem } } })) } }
		vm.$buefy.modal = { open: vi.fn() }
		await openInstall(vm, 'custom', vi.fn())
		expect(vm.$buefy.modal.open.mock.calls[0][0].props.configData.memory).toEqual(mem)
		expect(vm.$store.commit).toHaveBeenCalledWith('SET_HARDWARE_INFO', { mem })
		// the box does not say it: no window that cannot work, an error instead (the next click asks again)
		vm.$buefy.modal.open.mockClear()
		vm.$api.sys.getUtilization = vi.fn(async () => {
			throw new Error('offline')
		})
		await openInstall(vm, 'custom', vi.fn())
		expect(vm.$buefy.modal.open).not.toHaveBeenCalled()
		expect(vm.$buefy.toast.open).toHaveBeenCalledWith(expect.objectContaining({ type: 'is-danger' }))
	})

	it('remembers an update asked here, and whether it goes without a copy', async () => {
		const { vm } = desktop()
		vm.$openAPI.appManagement.compose.updateComposeApp = vi.fn(async () => ({ status: 200, data: { message: 'ok' } }))
		vm.$store = { getters: { isAdmin: false } }
		vm.updateAsks = new Map()
		await updateApp(vm, app, vi.fn())
		expect(vm.updateAsks.get('jellyfin')).toMatchObject({ begun: false, withoutCopy: false })
		// a refused request leaves nothing a later update's block could take as its own
		vm.$openAPI.appManagement.compose.updateComposeApp = vi.fn(async () => {
			throw new Error('busy')
		})
		await updateApp(vm, app, vi.fn())
		expect(vm.updateAsks.has('jellyfin')).toBe(false)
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

describe('the copy taken before an app\'s update, from the desktop', () => {
	const copy = { from: '1.0<b>', taken_at: '2026-12-01T00:00:00Z', bytes: 2048 }

	function ready() {
		const { vm } = desktop()
		updates.getBeforeUpdate.mockReset().mockResolvedValue({ data: { data: { copy } } })
		return { vm, changed: vi.fn(), confirm: () => vm.$buefy.dialog.confirm.mock.calls[0][0] }
	}

	it('goes back only once confirmed, and reads the list again', async () => {
		const { vm, changed, confirm } = ready()
		await appUpdates(vm, app, 'goBack', changed)
		expect(updates.restoreBeforeUpdate).not.toHaveBeenCalled()
		expect(confirm().message).not.toContain('<b>')
		await confirm().onConfirm()
		expect(updates.restoreBeforeUpdate).toHaveBeenCalledWith('jellyfin')
		expect(changed).toHaveBeenCalled()
	})

	it('deletes the copy only once confirmed, and reads the list again', async () => {
		const { vm, changed, confirm } = ready()
		await appUpdates(vm, app, 'dropCopy', changed)
		expect(updates.dropBeforeUpdate).not.toHaveBeenCalled()
		await confirm().onConfirm()
		expect(updates.dropBeforeUpdate).toHaveBeenCalledWith('jellyfin')
		expect(changed).toHaveBeenCalled()
	})

	it('sends no second request for an app while one is on its way, and takes one again after', async () => {
		const { vm, changed, confirm } = ready()
		updates.dropBeforeUpdate.mockClear()
		let finish
		updates.dropBeforeUpdate.mockImplementationOnce(() => new Promise((resolve, reject) => {
			finish = reject
		}))
		await appUpdates(vm, app, 'dropCopy', changed)
		const first = confirm().onConfirm()
		await confirm().onConfirm()
		expect(updates.dropBeforeUpdate).toHaveBeenCalledTimes(1)
		finish(new Error('busy'))
		await first
		await confirm().onConfirm()
		expect(updates.dropBeforeUpdate).toHaveBeenCalledTimes(2)
	})

	it('asks nothing when the box has no copy any more', async () => {
		const { vm, changed } = ready()
		updates.getBeforeUpdate.mockResolvedValue({ data: { data: {} } })
		await appUpdates(vm, app, 'goBack', changed)
		expect(vm.$buefy.dialog.confirm).not.toHaveBeenCalled()
		expect(vm.$buefy.toast.open).toHaveBeenCalledWith(expect.objectContaining({ type: 'is-danger' }))
	})

	it('opens the release notes, and rebuilds, saying so when the box refuses', async () => {
		const { vm, changed } = ready()
		const open = vi.spyOn(window, 'open').mockImplementation(() => null)
		await appUpdates(vm, { ...app, raw: { name: 'jellyfin', release_notes: 'https://github.com/x/y/releases' } }, 'notes', changed)
		expect(open).toHaveBeenCalledWith('https://github.com/x/y/releases', '_blank', 'noopener,noreferrer')
		open.mockRestore()
		await appUpdates(vm, app, 'rebuild', changed)
		expect(updates.rebuild).toHaveBeenCalledWith('jellyfin')
		updates.rebuild.mockRejectedValueOnce({ response: { data: { message: '<b>busy</b>' } } })
		await appUpdates(vm, app, 'rebuild', changed)
		expect(vm.$buefy.toast.open).toHaveBeenCalledWith(expect.objectContaining({ message: '&lt;b&gt;busy&lt;/b&gt;', type: 'is-danger' }))
	})

	it('says which disk has no room for the copy, as the card does', async () => {
		const { vm } = ready()
		vm.$store = { getters: { isAdmin: true } }
		updates.getBeforeUpdate.mockResolvedValue({ data: { data: { room: { fits: false, disk: '/DATA', bytes: 1, free: 2, keep: 3 } } } })
		await updateApp(vm, app, vi.fn())
		expect(vm.$buefy.dialog.confirm.mock.calls[0][0].message).toContain('Not enough room on {disk}')
	})

	it('turns the app\'s two update choices the other way', async () => {
		const { vm, changed } = ready()
		await appUpdates(vm, app, 'checks', changed)
		await appUpdates(vm, { ...app, raw: { name: 'jellyfin', update_without_copy: true } }, 'withoutCopy', changed)
		expect(updates.setUpdateChecks).toHaveBeenCalledWith('jellyfin', true)
		expect(updates.setUpdateWithoutCopy).toHaveBeenCalledWith('jellyfin', false)
		expect(changed).toHaveBeenCalledTimes(2)
	})
})
