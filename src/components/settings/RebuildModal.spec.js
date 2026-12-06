// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { afterEach, describe, expect, it, vi } from 'vitest'
import en from '@/assets/lang/en_US.json'
import fr from '@/assets/lang/fr_FR.json'
import RebuildModal from './RebuildModal.vue'

// keys are shown as they are, with their values put in, so the assertions read the English
const $t = (key, values) => key.replace(/\{(\w+)\}/g, (_, name) => values?.[name] ?? `{${name}}`)

const answer = (data, status = 200) => () => Promise.resolve({ status, data: { data } })
const none = () => Promise.resolve({ status: 204, data: '' })
const refused = status => () => Promise.reject(Object.assign(new Error('x'), { response: { status, data: { message: 'boom' } } }))

const check = {
	box_stamps: ['2026-11-28T02-00-00Z'],
	need_bytes: 300,
	free_bytes: 1000,
	unknown_sizes: 0,
	apps: [
		{ name: 'wiki', stamp: '2026-11-10T02-00-00Z', bytes: 100 },
		{ name: 'film', stamp: '2026-11-20T02-00-00Z', bytes: 200, missing: ['/mnt/gone/films'] },
		{ name: 'odd', stamp: '2026-11-21T02-00-00Z', bytes: 0, unreadable: 'no manifest' },
	],
}

let wrappers = []
async function open(backup, confirm = vi.fn(), props = {}) {
	const wrapper = mount(RebuildModal, {
		props: { destination: 'nas', ...props },
		attachTo: document.body,
		global: {
			plugins: [Buefy],
			mocks: {
				$t,
				$api: { backup },
				$buefy: { toast: { open() {} }, dialog: { confirm } },
			},
		},
	})
	wrappers.push(wrapper)
	await flushPromises()
	return wrapper
}
afterEach(() => {
	wrappers.forEach(w => w.unmount())
	wrappers = []
	vi.useRealTimers()
})

const button = (wrapper, text) => wrapper.findAll('button').find(b => b.text().includes(text))

describe('the check before a rebuild', () => {
	it('ticks the apps that can be restored, and leaves the others out', async () => {
		const startRebuild = vi.fn(answer(null))
		const wrapper = await open({ getRebuild: none, checkRebuild: answer(check), startRebuild }, options => options.onConfirm())
		expect(wrapper.vm.picked).toEqual(['wiki'])
		expect(wrapper.text()).toContain('/mnt/gone/films')
		expect(wrapper.text()).toContain('no manifest')

		await button(wrapper, 'Rebuild').trigger('click')
		await flushPromises()
		expect(startRebuild).toHaveBeenCalledWith({
			destination: 'nas',
			box_stamp: '2026-11-28T02-00-00Z',
			apps: [{ name: 'wiki', stamp: '2026-11-10T02-00-00Z' }],
			allow_missing: [],
		})
	})

	it('asks before writing an app of a missing disk on the system disk', async () => {
		let confirmed
		const confirm = vi.fn(options => (confirmed = options))
		const startRebuild = vi.fn(answer(null))
		const wrapper = await open({ getRebuild: none, checkRebuild: answer(check), startRebuild }, confirm)

		wrapper.vm.toggle(check.apps[1])
		expect(wrapper.vm.picked).toEqual(['wiki'])
		expect(confirm).toHaveBeenCalledTimes(1)
		expect(confirmed.message).toContain('film')
		confirmed.onConfirm()
		await wrapper.vm.start()
		expect(startRebuild.mock.calls[0][0].allow_missing).toEqual(['film'])
		expect(startRebuild.mock.calls[0][0].apps.map(a => a.name)).toEqual(['wiki', 'film'])
	})

	it('does not start when the room is missing, until enough is left out', async () => {
		const wrapper = await open({ getRebuild: none, checkRebuild: answer({ ...check, free_bytes: 50 }) })
		expect(button(wrapper, 'Rebuild').attributes('disabled')).toBeDefined()
		wrapper.vm.toggle(check.apps[0])
		await flushPromises()
		expect(button(wrapper, 'Rebuild').attributes('disabled')).toBeUndefined()
	})

	// on a box in use, a restore deletes what is newer than the backup
	it('asks before rebuilding, naming the apps whose data is replaced', async () => {
		let confirmed
		const startRebuild = vi.fn(answer(null))
		const installed = { ...check, apps: [{ ...check.apps[0], installed: true }] }
		const wrapper = await open({ getRebuild: none, checkRebuild: answer(installed), startRebuild }, options => (confirmed = options))

		await button(wrapper, 'Rebuild').trigger('click')
		expect(startRebuild).not.toHaveBeenCalled()
		expect(confirmed.message).toContain('wiki')
		expect(confirmed.message).toContain('newer files are removed')
		confirmed.onConfirm()
		await flushPromises()
		expect(startRebuild).toHaveBeenCalledTimes(1)
	})

	it('says why the old box must stay off', async () => {
		const wrapper = await open({ getRebuild: none, checkRebuild: answer(check) })
		expect(wrapper.text()).toContain('The old box must stay off: on the private network it would pass for this one.')
	})

	it('says a repository needs its password', async () => {
		const wrapper = await open({ getRebuild: none, checkRebuild: answer({ ...check, needs_password: true }) })
		expect(wrapper.text()).toContain('enter its password')
	})
})

describe('the check before a clone', () => {
	const clone = (backup, confirm) => open(backup, confirm, { mode: 'clone' })
	const radio = (wrapper, app) => wrapper.findAll(`input[name="clone-${app}"]`).map(input => input.element.checked)

	it('defaults every app to "without data" in clone mode', async () => {
		const wrapper = await clone({ getRebuild: none, checkRebuild: answer(check) })
		expect(wrapper.text()).toContain('Clone to this box')
		expect(button(wrapper, 'Clone to this box')).toBeTruthy()
		expect(wrapper.find('[role="radiogroup"]').attributes('aria-label')).toBe('wiki')
		expect(wrapper.text()).toContain('This box keeps its identity')
		expect(radio(wrapper, 'wiki')).toEqual([false, true, false])
		// an app with a missing disk starts on No, as it starts unticked in a rebuild
		expect(radio(wrapper, 'film')).toEqual([true, false, false])
	})

	it('counts only the apps taken with data in the room needed', async () => {
		const wrapper = await clone({ getRebuild: none, checkRebuild: answer({ ...check, free_bytes: 50 }) })
		expect(button(wrapper, 'Clone').attributes('disabled')).toBeUndefined()
		wrapper.vm.choose(check.apps[0], 'with')
		await flushPromises()
		expect(wrapper.vm.need).toBe(100)
		expect(button(wrapper, 'Clone').attributes('disabled')).toBeDefined()
		wrapper.vm.choose(check.apps[0], 'without')
		await flushPromises()
		expect(wrapper.vm.need).toBe(0)
	})

	it('sends mode clone and data per app, and leaves out the apps on No', async () => {
		const startRebuild = vi.fn(answer(null))
		const confirm = vi.fn()
		const wrapper = await clone({ getRebuild: none, checkRebuild: answer(check), startRebuild }, confirm)
		wrapper.vm.choose(check.apps[0], 'with')
		// an app with a missing disk asks first, as in a rebuild
		wrapper.vm.choose(check.apps[1], 'without')
		expect(confirm).toHaveBeenCalledTimes(1)
		expect(wrapper.vm.picked).toEqual(['wiki'])
		confirm.mock.calls[0][0].onConfirm()
		wrapper.vm.choose(check.apps[1], 'no')
		await wrapper.vm.start()
		expect(startRebuild).toHaveBeenCalledWith({
			destination: 'nas',
			box_stamp: '2026-11-28T02-00-00Z',
			apps: [{ name: 'wiki', stamp: '2026-11-10T02-00-00Z', data: true }],
			allow_missing: [],
			mode: 'clone',
		})
	})

	it('still sends no mode from the rebuild button', async () => {
		const startRebuild = vi.fn(answer(null))
		const wrapper = await open({ getRebuild: none, checkRebuild: answer(check), startRebuild }, options => options.onConfirm())
		await button(wrapper, 'Rebuild').trigger('click')
		await flushPromises()
		expect(startRebuild.mock.calls[0][0]).not.toHaveProperty('mode')
		expect(startRebuild.mock.calls[0][0].apps[0]).not.toHaveProperty('data')
		expect(wrapper.find('input[type="radio"]').exists()).toBe(false)
	})

	it('shows the sign-in line in a clone report', async () => {
		const report = { phase: 'report', mode: 'clone', destination: 'nas', apps: [{ name: 'wiki', state: 'done', data: false }], planned_pauses: [{ kind: 'verification', name: 'verification', reason: 'to look at' }] }
		const wrapper = await open({ getRebuild: answer(report) })
		expect(wrapper.text()).toContain('Sign in again with the account of the other box.')
		expect(wrapper.text()).toContain('Cloud connections are shared with the other box')
		expect(wrapper.text()).toContain('Backup verifications')
		expect(wrapper.text()).toContain('Clone to this box')
	})
})

describe('a rebuild under way', () => {
	const running = { phase: 'apps', destination: 'nas', apps: [{ name: 'wiki', state: 'running' }] }

	it('keeps what it shows while the gateway restarts', async () => {
		vi.useFakeTimers()
		const getRebuild = vi.fn().mockImplementationOnce(answer(running)).mockImplementation(refused(502))
		const wrapper = await open({ getRebuild })
		expect(wrapper.text()).toContain('wiki')
		await vi.advanceTimersByTimeAsync(5000)
		expect(getRebuild).toHaveBeenCalledTimes(2)
		expect(wrapper.text()).toContain('wiki')
		await vi.advanceTimersByTimeAsync(5000)
		expect(getRebuild).toHaveBeenCalledTimes(3)
	})

	it('says to sign in with the old box account once the accounts are replaced', async () => {
		vi.useFakeTimers()
		const getRebuild = vi.fn().mockImplementationOnce(answer(running)).mockImplementation(refused(401))
		const wrapper = await open({ getRebuild })
		await vi.advanceTimersByTimeAsync(5000)
		expect(wrapper.text()).toContain('old box')
	})
})

describe('a rebuild nobody can read', () => {
	// everything stays held until it is closed, so the way to close it must be there
	it('can still be closed', async () => {
		let confirmed
		const closeRebuild = vi.fn(answer([]))
		const wrapper = await open({ getRebuild: refused(500), closeRebuild }, options => (confirmed = options))
		expect(wrapper.text()).toContain('boom')
		await button(wrapper, 'Close the report').trigger('click')
		await confirmed.onConfirm()
		await flushPromises()
		expect(closeRebuild).toHaveBeenCalled()
	})
})

describe('the report of a rebuild', () => {
	const report = {
		phase: 'report',
		destination: 'nas',
		apps: [
			{ name: 'wiki', state: 'done' },
			{ name: 'blog', state: 'partial', missing: [{ volume: 'db' }] },
			{ name: 'film', state: 'skipped', reason: 'not mounted: /mnt/gone' },
		],
		shared: ['/DATA/Media'],
		planned_pauses: [{ kind: 'sync', name: 'photos', destination: 'drive', reason: 'half back' }],
	}

	it('says what came back, what did not, and what stays paused', async () => {
		const resumeRebuild = vi.fn(answer(null))
		const wrapper = await open({ getRebuild: answer(report), resumeRebuild })
		const text = wrapper.text()
		for (const part of ['blog', 'db', 'not mounted: /mnt/gone', '/DATA/Media', 'photos'])
			expect(text).toContain(part)
		await button(wrapper, 'Try the missing ones again').trigger('click')
		expect(resumeRebuild).toHaveBeenCalled()
	})

	it('shows the notes of the box in the report', async () => {
		const wrapper = await open({ getRebuild: answer({ ...report, box_notes: ['first note', 'second note'] }) })
		expect(wrapper.findAll('p').filter(p => p.text().startsWith('first note') || p.text().startsWith('second note'))).toHaveLength(2)
		const quiet = await open({ getRebuild: answer(report) })
		expect(quiet.text()).not.toContain('note')
	})

	it('closes only once confirmed', async () => {
		let confirmed
		const closeRebuild = vi.fn(answer([]))
		const wrapper = await open({ getRebuild: answer(report), closeRebuild }, options => (confirmed = options))
		await button(wrapper, 'Close the report').trigger('click')
		expect(closeRebuild).not.toHaveBeenCalled()
		await confirmed.onConfirm()
		await flushPromises()
		expect(closeRebuild).toHaveBeenCalled()
		expect(wrapper.emitted('close')).toBeTruthy()
	})
})

describe('the rebuild texts', () => {
	const KEY = /\$?\bt\(\s*(['"`])((?:\\.|(?!\1).)*)\1/g
	const text = readFileSync(resolve(__dirname, 'RebuildModal.vue'), 'utf8')
	const keys = [...new Set([...text.matchAll(KEY)].map(m => m[2].replace(/\\(['"`])/g, '$1')))]

	it('has each of them in English and in French', () => {
		expect(keys.length).toBeGreaterThan(5)
		expect(keys.filter(key => !(key in en) || !(key in fr))).toEqual([])
	})
})

describe('the modules of the old box', () => {
	const moduleKeys = [
		'Modules installed again: {list}',
		'Modules already installed: {list}',
		'Installing the modules again…',
		'installed again',
		'already installed',
		'installing…',
		'not installed: refused ({code})',
		'not installed: failed at {step} ({code})',
		'not installed: failed ({code})',
		'not installed: the install was cut short',
		'not installed: the rebuild was stopped',
		'Install it from the Modules window.',
	]

	it('names in the check the modules that come back', async () => {
		const withModules = { ...check, modules: [{ name: 'virt', installed: false }, { name: 'vuln-scan', installed: false }, { name: 'mcp', installed: true }] }
		const wrapper = await open({ getRebuild: none, checkRebuild: answer(withModules) })
		expect(wrapper.text()).toContain('Modules installed again: virt, vuln-scan')
		expect(wrapper.text()).toContain('Modules already installed: mcp')

		const quiet = await open({ getRebuild: none, checkRebuild: answer(check) })
		expect(quiet.text()).not.toContain('Modules')
		const allHere = await open({ getRebuild: none, checkRebuild: answer({ ...check, modules: [{ name: 'mcp', installed: true }] }) })
		expect(allHere.text()).not.toContain('Modules installed again')
	})

	it('shows the modules being installed once the apps are back', async () => {
		const job = { phase: 'apps', destination: 'nas', apps: [{ name: 'wiki', state: 'done' }], modules: [{ name: 'mcp', state: 'running' }, { name: 'virt', state: 'todo' }] }
		const wrapper = await open({ getRebuild: answer(job) })
		expect(wrapper.text()).toContain('Installing the modules again…')
		expect(wrapper.text()).toContain('mcp · installing…')
		expect(wrapper.text()).toContain('virt · waiting')

		const apps = await open({ getRebuild: answer({ ...job, apps: [{ name: 'wiki', state: 'running' }] }) })
		expect(apps.text()).toContain('Restoring the apps, one after the other…')
	})

	it('says in the report what came of each module', async () => {
		const resumeRebuild = vi.fn(answer(null))
		const job = {
			phase: 'report',
			destination: 'nas',
			apps: [{ name: 'wiki', state: 'done' }],
			modules: [
				{ name: 'a', state: 'installed' },
				{ name: 'b', state: 'present' },
				{ name: 'c', state: 'refused', code: 'catalogue' },
				{ name: 'd', state: 'failed', step: 'packages', code: 'packages_failed' },
				{ name: 'e', state: 'failed', code: 'timeout' },
				{ name: 'f', state: 'cut' },
				{ name: 'g', state: 'skipped' },
			],
		}
		const wrapper = await open({ getRebuild: answer(job), resumeRebuild })
		const text = wrapper.text()
		for (const part of [
			'a · installed again',
			'b · already installed',
			'c · not installed: refused (catalogue)',
			'd · not installed: failed at packages (packages_failed)',
			'e · not installed: failed (timeout)',
			'f · not installed: the install was cut short',
			'g · not installed: the rebuild was stopped',
		])
			expect(text).toContain(part)
		expect(text.split('Install it from the Modules window.')).toHaveLength(6)
		// a module that did not come back can be tried again, like an app
		await button(wrapper, 'Try the missing ones again').trigger('click')
		expect(resumeRebuild).toHaveBeenCalled()

		const fine = await open({ getRebuild: answer({ ...job, modules: [{ name: 'a', state: 'installed' }] }) })
		expect(button(fine, 'Try the missing ones again')).toBeUndefined()
	})

	it('has its sentences in English and in French', () => {
		const pt = JSON.parse(readFileSync(resolve(__dirname, '../../assets/lang/pt_BR.json'), 'utf8'))
		for (const key of moduleKeys) {
			expect(en[key], key).toBe(key)
			expect(fr[key], key).toBeTruthy()
			expect(fr[key], key).not.toBe(key)
			expect(pt[key], key).toBeTruthy()
		}
	})
})

describe('the virtual machines of the old box', () => {
	const vmKeys = [
		'Virtual machines put back: {list}',
		'Virtual machines whose disk is not on this machine: {list}',
		'Virtual machines',
		'Putting the virtual machines back…',
		'put back',
		'already here',
		'not put back: disk not found ({detail})',
		'not put back: refused ({detail})',
		'not put back: {detail}',
		'not put back: the rebuild was stopped',
	]

	it('names in the check the machines that come back and those whose disk is missing', async () => {
		const withVMs = { ...check, vms: [{ title: 'Debian', disks_found: true }, { title: 'Home', disks_found: true }, { title: 'Windows 11', disks_found: false }] }
		const wrapper = await open({ getRebuild: none, checkRebuild: answer(withVMs) })
		expect(wrapper.text()).toContain('Virtual machines put back: Debian, Home')
		expect(wrapper.text()).toContain('Virtual machines whose disk is not on this machine: Windows 11')

		const quiet = await open({ getRebuild: none, checkRebuild: answer(check) })
		expect(quiet.text()).not.toContain('Virtual machines')
	})

	it('says nothing of machines before a clone: a clone brings none', async () => {
		const withVMs = { ...check, vms: [{ title: 'Debian', disks_found: true }, { title: 'Windows 11', disks_found: false }] }
		const wrapper = await open({ getRebuild: none, checkRebuild: answer(withVMs) }, undefined, { mode: 'clone' })
		expect(wrapper.text()).not.toContain('Virtual machines')
	})

	it('shows the machines being put back once the apps and the modules are done', async () => {
		const job = { phase: 'apps', destination: 'nas', apps: [{ name: 'wiki', state: 'done' }], modules: [{ name: 'virt', state: 'installed' }], vms: [{ name: 'aa11', title: 'Debian', state: 'todo' }] }
		const wrapper = await open({ getRebuild: answer(job) })
		expect(wrapper.text()).toContain('Putting the virtual machines back…')
		expect(wrapper.text()).toContain('Debian · waiting')

		const modules = await open({ getRebuild: answer({ ...job, modules: [{ name: 'virt', state: 'running' }] }) })
		expect(modules.text()).toContain('Installing the modules again…')
	})

	it('says in the report what came of each machine', async () => {
		const resumeRebuild = vi.fn(answer(null))
		const job = {
			phase: 'report',
			destination: 'nas',
			apps: [{ name: 'wiki', state: 'done' }],
			vms: [
				{ name: 'a', title: 'Debian', state: 'restored', notes: ['the shared folder /DATA/Media is not on this machine', 'its USB device was left out'] },
				{ name: 'b', title: 'Old', state: 'present' },
				{ name: 'c', title: 'Windows 11', state: 'missing_disk', detail: '/DATA/VM/c.qcow2' },
				{ name: 'd', title: 'Odd', state: 'refused', detail: 'unsupported machine type' },
				{ name: 'e', title: 'Lost', state: 'not_restored', detail: 'the VM module is not installed' },
				{ name: 'f', title: 'Late', state: 'skipped' },
			],
		}
		const wrapper = await open({ getRebuild: answer(job), resumeRebuild })
		const text = wrapper.text()
		for (const part of [
			'Debian · put back',
			'the shared folder /DATA/Media is not on this machine',
			'its USB device was left out',
			'Old · already here',
			'Windows 11 · not put back: disk not found (/DATA/VM/c.qcow2)',
			'Odd · not put back: refused (unsupported machine type)',
			'Lost · not put back: the VM module is not installed',
			'Late · not put back: the rebuild was stopped',
		])
			expect(text).toContain(part)
		// a machine that did not come back can be tried again: its disk may be plugged in now
		await button(wrapper, 'Try the missing ones again').trigger('click')
		expect(resumeRebuild).toHaveBeenCalled()

		const fine = await open({ getRebuild: answer({ ...job, vms: [{ name: 'a', title: 'Debian', state: 'restored' }] }) })
		expect(button(fine, 'Try the missing ones again')).toBeUndefined()
		expect(fine.text()).toContain('Virtual machines')
		const bare = await open({ getRebuild: answer({ ...job, vms: undefined }) })
		expect(bare.text()).not.toContain('Virtual machines')
	})

	it('has its sentences in English, French and Portuguese', () => {
		const pt = JSON.parse(readFileSync(resolve(__dirname, '../../assets/lang/pt_BR.json'), 'utf8'))
		for (const key of vmKeys) {
			expect(en[key], key).toBe(key)
			expect(fr[key], key).toBeTruthy()
			expect(fr[key], key).not.toBe(key)
			expect(pt[key], key).toBeTruthy()
		}
	})
})
