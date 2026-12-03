// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isOpen, mountPage, settleTransitions } from './__fixtures__/page'
import { aVm, HOST } from './__fixtures__/vm'
import vmApi from './api'

// The English strings, so that what a spec reads is what a person reads.
vi.mock('@/assets/lang', async () => ({ default: { en_us: (await import('@/assets/lang/en_US.json')).default } }))
vi.mock('./api', () => ({
	default: Object.fromEntries(['host', 'list', 'get', 'images', 'action', 'remove', 'create', 'update', 'downloads', 'storageFolder', 'consoleURL'].map(name => [name, vi.fn()])),
}))
// the console of a running VM connects as soon as it opens
vi.mock('@novnc/novnc', () => ({ default: class { addEventListener() {} disconnect() {} focus() {} } }))

// Buefy renders the message of a toast as HTML.
const HOSTILE = '<img src=x onerror="window.pwned = 1">'

const toasts = () => [...document.querySelectorAll('.toast')]

// the form of the real modal, named and sent
async function createFromTheForm(title = 'Debian') {
	document.querySelector('[title="New virtual machine"]').click()
	await flushPromises()
	const name = document.querySelector('.vm-create input[maxlength="128"]')
	name.value = title
	name.dispatchEvent(new Event('input', { bubbles: true }))
	await flushPromises()
	;[...document.querySelectorAll('.vm-create button')].find(b => b.textContent.trim() === 'Create').click()
	await flushPromises()
}

describe('the toasts of the virtual machine page', () => {
	let page

	beforeEach(() => {
		document.body.innerHTML = ''
		vi.clearAllMocks()
	})
	afterEach(() => {
		page?.wrapper.unmount()
		page = null
	})

	it('shows the title and the error of a failed creation as text', async () => {
		page = await mountPage()
		page.fire('vm:create-error', { 'vm:id': 'vm-2', 'vm:title': HOSTILE, 'message': `no such file ${HOSTILE}` })
		await flushPromises()

		expect(toasts()).toHaveLength(1)
		expect(toasts()[0].querySelector('img')).toBeNull()
		expect(toasts()[0].textContent).toContain(`${HOSTILE} could not be created: no such file ${HOSTILE}`)
	})

	it('shows an error of the service as text', async () => {
		page = await mountPage()
		vmApi.action.mockRejectedValue({ response: { data: { message: HOSTILE } } })
		const shutdown = [...document.querySelectorAll('button')].find(b => b.textContent.includes('Shut down'))
		shutdown.click()
		await flushPromises()

		expect(toasts()).toHaveLength(1)
		expect(toasts()[0].querySelector('img')).toBeNull()
		expect(toasts()[0].textContent).toContain(HOSTILE)
	})

	it('shows the title of a VM in the list as text', async () => {
		page = await mountPage({ vms: [aVm({ title: HOSTILE })] })
		expect(document.querySelector('.vm-item img')).toBeNull()
		expect(document.querySelector('.vm-item-title').textContent).toBe(HOSTILE)
	})
})

describe('creating a virtual machine', () => {
	let page

	beforeEach(() => {
		document.body.innerHTML = ''
		vi.clearAllMocks()
	})
	afterEach(() => {
		page?.wrapper.unmount()
		page = null
	})

	it('reads the list again, and says why, when the VM was made and did not start', async () => {
		page = await mountPage({ vms: [] })
		vmApi.create.mockRejectedValue({ response: { status: 409, data: { message: `cannot start ${HOSTILE}` } } })
		expect(vmApi.list).toHaveBeenCalledTimes(1)
		await createFromTheForm(HOSTILE)
		await settleTransitions()

		expect(vmApi.create).toHaveBeenCalledTimes(1)
		expect(vmApi.list).toHaveBeenCalledTimes(2)
		expect(isOpen('.vm-create')).toBe(false)
		const toast = document.querySelector('.toast')
		expect(toast.querySelector('img')).toBeNull()
		expect(toast.textContent).toContain(`${HOSTILE} was created but could not be started: cannot start ${HOSTILE}`)
	})
})

// an answer the test gives when it likes
function deferred() {
	let resolve
	const promise = new Promise((res) => {
		resolve = res
	})
	return { promise, resolve }
}
const answer = vm => ({ data: { data: vm } })
const states = () => [...document.querySelectorAll('.vm-item-state')].map(el => el.textContent.trim())
const stateOf = () => Object.fromEntries([...document.querySelectorAll('.vm-item')].map(item => [item.querySelector('.vm-item-title').textContent, item.querySelector('.vm-item-state').textContent.trim()]))

describe('keeping the state of the VMs true', () => {
	let page

	beforeEach(() => {
		document.body.innerHTML = ''
		vi.clearAllMocks()
	})
	afterEach(() => {
		page?.wrapper.unmount()
		page = null
	})

	it('reads the VMs again when the message bus connects again', async () => {
		page = await mountPage()
		expect(states()).toEqual(['Running'])

		// the guest went off while the browser was away, and the bus does not replay
		vmApi.list.mockResolvedValue({ data: { data: [aVm({ state: 'shut-off' })] } })
		page.socket.receive('connect')
		await flushPromises()

		expect(vmApi.list).toHaveBeenCalledTimes(2)
		expect(states()).toEqual(['Off'])
	})

	it('does not read them twice while the page is still loading', async () => {
		const first = deferred()
		page = await mountPage({ list: first.promise })
		page.socket.receive('connect')
		await flushPromises()
		expect(vmApi.list).toHaveBeenCalledTimes(1)

		first.resolve({ data: { data: [aVm()] } })
		await flushPromises()
		expect(states()).toEqual(['Running'])
	})

	it('does not read them when there is no libvirt to ask', async () => {
		page = await mountPage({ host: { ...HOST, libvirt: 'unavailable' } })
		page.socket.receive('connect')
		await flushPromises()
		expect(vmApi.list).not.toHaveBeenCalled()
	})

	it('does not bring a VM back when the answer about it comes after it was removed', async () => {
		page = await mountPage()
		const late = deferred()
		vmApi.get.mockReturnValue(late.promise)
		page.fire('vm:state-changed', { 'vm:id': 'vm-1', 'vm:event': 'stopped' })
		page.fire('vm:state-changed', { 'vm:id': 'vm-1', 'vm:event': 'undefined' })
		await flushPromises()
		expect(states()).toEqual([])

		late.resolve(answer(aVm()))
		await flushPromises()
		expect(states()).toEqual([])
	})

	it('does not take an older answer for the VM', async () => {
		page = await mountPage()
		const older = deferred()
		vmApi.get.mockReturnValueOnce(older.promise).mockResolvedValueOnce(answer(aVm({ state: 'shut-off' })))
		page.fire('vm:state-changed', { 'vm:id': 'vm-1', 'vm:event': 'started' })
		page.fire('vm:state-changed', { 'vm:id': 'vm-1', 'vm:event': 'stopped' })
		await flushPromises()
		expect(states()).toEqual(['Off'])

		older.resolve(answer(aVm({ state: 'running' })))
		await flushPromises()
		expect(states()).toEqual(['Off'])
	})

	it('does not take an older "no such VM" for the VM either', async () => {
		page = await mountPage()
		const older = deferred()
		vmApi.get.mockReturnValueOnce(older.promise).mockResolvedValueOnce(answer(aVm({ state: 'shut-off' })))
		page.fire('vm:state-changed', { 'vm:id': 'vm-1', 'vm:event': 'started' })
		page.fire('vm:state-changed', { 'vm:id': 'vm-1', 'vm:event': 'stopped' })
		await flushPromises()

		older.resolve(Promise.reject(Object.assign(new Error('Request failed with status code 404'), { response: { status: 404 } })))
		await flushPromises()
		expect(states()).toEqual(['Off'])
	})

	it('does not bring a VM back after it was deleted from the page, whatever answer was on its way', async () => {
		page = await mountPage()
		const late = deferred()
		vmApi.get.mockReturnValue(late.promise)
		vmApi.action.mockResolvedValue(answer(aVm({ state: 'shut-off' })))
		vmApi.remove.mockResolvedValue({ data: { data: {} } })
		page.fire('vm:state-changed', { 'vm:id': 'vm-1', 'vm:event': 'stopped' })

		document.querySelector('.vm-detail [title="Delete"]').click()
		await flushPromises()
		;[...document.querySelectorAll('.vm-delete button')].find(b => b.textContent.trim() === 'Delete').click()
		await flushPromises()
		expect(vmApi.remove).toHaveBeenCalledWith('vm-1', false)
		expect(states()).toEqual([])

		late.resolve(answer(aVm()))
		await flushPromises()
		expect(states()).toEqual([])
	})

	it('drops a VM the service no longer knows', async () => {
		page = await mountPage()
		vmApi.get.mockRejectedValue({ response: { status: 404 } })
		page.fire('vm:state-changed', { 'vm:id': 'vm-1', 'vm:event': 'stopped' })
		await flushPromises()
		expect(states()).toEqual([])
	})

	// the read of the whole list is the same kind of answer: it was true when
	// the service gave it, and it can come after what the page learned since
	describe('when the list is on its way', () => {
		const listOf = vms => ({ data: { data: vms } })

		it('does not bring a VM back that was removed meanwhile', async () => {
			page = await mountPage()
			const late = deferred()
			vmApi.list.mockReturnValue(late.promise)
			page.socket.receive('connect')
			page.fire('vm:state-changed', { 'vm:id': 'vm-1', 'vm:event': 'undefined' })
			await flushPromises()
			expect(states()).toEqual([])

			late.resolve(listOf([aVm()]))
			await flushPromises()
			expect(states()).toEqual([])
		})

		it('does not undo a state the page learned meanwhile, and takes the rest of the list', async () => {
			const other = aVm({ id: 'vm-2', title: 'Alpine' })
			page = await mountPage({ vms: [aVm(), other] })
			const late = deferred()
			vmApi.list.mockReturnValue(late.promise)
			vmApi.get.mockResolvedValue(answer(aVm({ state: 'shut-off' })))
			page.socket.receive('connect')
			page.fire('vm:state-changed', { 'vm:id': 'vm-1', 'vm:event': 'stopped' })
			await flushPromises()
			expect(stateOf()).toEqual({ Debian: 'Off', Alpine: 'Running' })

			// as the service saw them when it was asked
			late.resolve(listOf([aVm(), { ...other, state: 'shut-off' }]))
			await flushPromises()
			expect(stateOf()).toEqual({ Debian: 'Off', Alpine: 'Off' })
		})

		it('keeps a VM that was made meanwhile', async () => {
			page = await mountPage()
			const late = deferred()
			vmApi.list.mockReturnValue(late.promise)
			vmApi.create.mockResolvedValue({ status: 201, data: { data: aVm({ id: 'vm-2', title: 'Debian 2' }) } })
			page.socket.receive('connect')
			await createFromTheForm()
			expect(states()).toHaveLength(2)

			late.resolve(listOf([aVm()]))
			await flushPromises()
			expect(states()).toHaveLength(2)
		})

		it('takes the newest of two reads, whatever the order of the answers', async () => {
			page = await mountPage()
			const older = deferred()
			const newer = deferred()
			vmApi.list.mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise)
			page.socket.receive('connect')
			page.socket.receive('connect')
			newer.resolve(listOf([aVm({ state: 'shut-off' })]))
			await flushPromises()
			expect(states()).toEqual(['Off'])

			older.resolve(listOf([aVm()]))
			await flushPromises()
			expect(states()).toEqual(['Off'])
		})
	})

	// Nobody asked for the read that follows a connection: when it fails, the
	// page stays as it was, and a toast with a raw English error would say nothing
	// a person can use.
	describe('when reading again after the bus connects fails', () => {
		beforeEach(() => {
			vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
		})
		afterEach(() => {
			vi.useRealTimers()
		})
		const refused = () => Object.assign(new Error('Request failed with status code 502'), { response: { status: 502 } })

		it('says nothing, and tries once more a few seconds later', async () => {
			page = await mountPage()
			vmApi.list.mockRejectedValueOnce(refused()).mockResolvedValueOnce({ data: { data: [aVm({ state: 'shut-off' })] } })
			page.socket.receive('connect')
			await flushPromises()
			expect(vmApi.list).toHaveBeenCalledTimes(2)
			expect(toasts()).toHaveLength(0)
			expect(states()).toEqual(['Running'])

			await vi.advanceTimersByTimeAsync(5000)
			expect(vmApi.list).toHaveBeenCalledTimes(3)
			expect(states()).toEqual(['Off'])
			expect(toasts()).toHaveLength(0)
		})

		it('tries only once more', async () => {
			page = await mountPage()
			vmApi.list.mockRejectedValue(refused())
			page.socket.receive('connect')
			await vi.advanceTimersByTimeAsync(60_000)
			expect(vmApi.list).toHaveBeenCalledTimes(3)
			expect(toasts()).toHaveLength(0)
		})

		it('does not try again once the page is closed', async () => {
			page = await mountPage()
			vmApi.list.mockRejectedValue(refused())
			page.socket.receive('connect')
			await flushPromises()
			page.wrapper.unmount()
			await vi.advanceTimersByTimeAsync(60_000)
			expect(vmApi.list).toHaveBeenCalledTimes(2)
		})

		it('does not try again when the page was closed while it was reading', async () => {
			page = await mountPage()
			const late = deferred()
			vmApi.list.mockReturnValue(late.promise)
			page.socket.receive('connect')
			await flushPromises()
			page.wrapper.unmount()
			late.resolve(Promise.reject(refused()))
			await vi.advanceTimersByTimeAsync(60_000)
			expect(vmApi.list).toHaveBeenCalledTimes(2)
		})

		it('forgets the one more try when the next connection reads fine', async () => {
			page = await mountPage()
			vmApi.list.mockRejectedValueOnce(refused()).mockResolvedValueOnce({ data: { data: [aVm()] } })
			page.socket.receive('connect')
			await flushPromises()
			page.socket.receive('connect')
			await vi.advanceTimersByTimeAsync(60_000)
			expect(vmApi.list).toHaveBeenCalledTimes(3)
		})

		it('still says why when a read the person started fails', async () => {
			page = await mountPage({ vms: [] })
			vmApi.create.mockRejectedValue({ response: { status: 409, data: { message: 'cannot start' } } })
			vmApi.list.mockRejectedValue({ response: { data: { message: 'the list is gone' } } })
			await createFromTheForm()
			expect(toasts().map(t => t.textContent)).toEqual(expect.arrayContaining([expect.stringContaining('the list is gone')]))
		})
	})
})

// The bus carries what any signed-in user sends: an id it names is asked of the
// service, with the person's token, so it has to be one that can be a VM.
describe('the events of the message bus', () => {
	let page
	const UUID = '3f2b8c1e-5d4a-4e7b-9a10-6c2d8e4f1a7b'
	const uuid = n => `${n.toString(16).padStart(8, '0')}-0000-4000-8000-000000000000`

	beforeEach(() => {
		document.body.innerHTML = ''
		vi.clearAllMocks()
	})
	afterEach(() => {
		page?.wrapper.unmount()
		page = null
	})

	it('ask nothing of the service for an id that cannot be a VM', async () => {
		page = await mountPage()
		const notNames = ['', 42, null, undefined, {}, ['vm-1']]
		const names = ['../../../v1/users/current', '/v1/users/current', '__proto__', 'constructor']
		for (const id of [...names, ...notNames]) {
			for (const event of ['started', 'undefined']) {
				page.fire('vm:state-changed', { 'vm:id': id, 'vm:event': event })
			}
		}
		// the VM of a creation is not in the list yet, so any name will do, but a name
		for (const id of notNames) {
			page.fire('vm:create-end', { 'vm:id': id })
		}
		await flushPromises()

		expect(vmApi.get).not.toHaveBeenCalled()
		expect(states()).toEqual(['Running'])
	})

	it('ask nothing of the service at the end of a creation for an id of dots, which no route can hold', async () => {
		page = await mountPage()
		for (const id of ['.', '..', '...']) {
			page.fire('vm:create-end', { 'vm:id': id })
		}
		await flushPromises()

		expect(vmApi.get).not.toHaveBeenCalled()
		expect(states()).toEqual(['Running'])
	})

	it('survive an event that says nothing', async () => {
		page = await mountPage()
		for (const res of [null, undefined, {}, { Properties: null }, { Properties: 'vm-1' }]) {
			for (const event of ['vm:state-changed', 'vm:create-end', 'vm:create-error']) {
				page.socket.receive(event, res)
			}
		}
		await flushPromises()
		expect(vmApi.get).not.toHaveBeenCalled()
		expect(states()).toEqual(['Running'])
	})

	it('show a VM made elsewhere, by its UUID', async () => {
		page = await mountPage()
		vmApi.get.mockResolvedValue(answer(aVm({ id: UUID, title: 'Alpine' })))
		page.fire('vm:state-changed', { 'vm:id': UUID, 'vm:event': 'defined' })
		await flushPromises()

		expect(vmApi.get).toHaveBeenCalledWith(UUID)
		expect(states()).toHaveLength(2)
	})

	it('show a VM at the end of its creation, whatever its id', async () => {
		page = await mountPage()
		vmApi.get.mockResolvedValue(answer(aVm({ id: 'vm-2', title: 'Alpine' })))
		page.fire('vm:create-end', { 'vm:id': 'vm-2' })
		await flushPromises()

		expect(vmApi.get).toHaveBeenCalledWith('vm-2')
		expect(states()).toHaveLength(2)
	})

	it('put in the list only what is a VM', async () => {
		page = await mountPage()
		// what a route other than the VM's would answer
		for (const answered of [{ username: 'admin' }, 'admin', null, [], { id: 7 }, { id: { toString: () => 'x' } }]) {
			vmApi.get.mockResolvedValue(answer(answered))
			page.fire('vm:state-changed', { 'vm:id': UUID, 'vm:event': 'defined' })
			page.fire('vm:state-changed', { 'vm:id': 'vm-1', 'vm:event': 'started' })
			await flushPromises()
			expect(states()).toEqual(['Running'])
		}
	})

	it('do not leave a counter for each id they name', async () => {
		page = await mountPage()
		vmApi.get.mockRejectedValue({ response: { status: 404 } })
		for (let i = 1; i <= 1000; i++) {
			page.fire('vm:state-changed', { 'vm:id': uuid(i), 'vm:event': i % 2 ? 'defined' : 'undefined' })
		}
		await flushPromises()

		expect(Object.keys(page.wrapper.vm.asked).length).toBeLessThanOrEqual(200)
		expect(states()).toEqual(['Running'])
	})

	it('still take the answer about a VM it has, among the answers about many ids', async () => {
		page = await mountPage()
		const late = deferred()
		vmApi.get.mockImplementation(async (id) => {
			if (id === 'vm-1') {
				return late.promise
			}
			throw Object.assign(new Error('Request failed with status code 404'), { response: { status: 404 } })
		})
		page.fire('vm:state-changed', { 'vm:id': 'vm-1', 'vm:event': 'stopped' })
		for (let i = 1; i <= 300; i++) {
			page.fire('vm:state-changed', { 'vm:id': uuid(i), 'vm:event': 'defined' })
		}
		await flushPromises()

		late.resolve(answer(aVm({ state: 'shut-off' })))
		await flushPromises()
		expect(states()).toEqual(['Off'])
	})

	it('take the end of a failed creation off the list only for a VM the page has', async () => {
		page = await mountPage()
		page.fire('vm:create-error', { 'vm:id': uuid(1), 'vm:title': 'Alpine', 'message': 'no room' })
		page.fire('vm:create-error', { 'vm:id': '__proto__', 'vm:title': 'Alpine', 'message': 'no room' })
		await flushPromises()
		expect(states()).toEqual(['Running'])
		expect(Object.keys(page.wrapper.vm.asked)).toEqual([])

		page.fire('vm:create-error', { 'vm:id': 'vm-1', 'vm:title': 'Debian', 'message': 'no room' })
		await flushPromises()
		expect(states()).toEqual([])
	})
})

describe('cutting a virtual machine off', () => {
	let page

	beforeEach(() => {
		document.body.innerHTML = ''
		vi.clearAllMocks()
	})
	afterEach(() => {
		page?.wrapper.unmount()
		page = null
	})

	const dialog = () => document.querySelector('.dialog')
	const button = (text, root = document) => [...root.querySelectorAll('button, .dropdown-item')].find(b => b.textContent.trim() === text)
	const forceOff = () => button('Force off', document.querySelector('.power-bar')).click()
	const settle = () => settleTransitions()

	it('asks before Force off, and does nothing when it is cancelled', async () => {
		page = await mountPage()
		forceOff()
		await settle()

		expect(dialog().querySelector('.modal-card-title').textContent.trim()).toBe('Force off Debian?')
		expect(dialog().textContent).toContain('switched off at once')
		expect(button('Force off', dialog()).classList).toContain('is-danger')
		expect(vmApi.action).not.toHaveBeenCalled()

		button('Cancel', dialog()).click()
		await settle()
		expect(vmApi.action).not.toHaveBeenCalled()
		expect(isOpen('.dialog')).toBe(false)
	})

	it('switches the VM off once Force off is confirmed', async () => {
		page = await mountPage()
		vmApi.action.mockResolvedValue(answer(aVm({ state: 'shut-off' })))
		forceOff()
		await settle()
		button('Force off', dialog()).click()
		await settle()

		expect(vmApi.action).toHaveBeenCalledTimes(1)
		expect(vmApi.action).toHaveBeenCalledWith('vm-1', 'force-off')
		expect(states()).toEqual(['Off'])
	})

	it('asks before Force reset the same way', async () => {
		page = await mountPage()
		vmApi.action.mockResolvedValue(answer(aVm()))
		button('Force reset').click()
		await settle()

		expect(dialog().querySelector('.modal-card-title').textContent.trim()).toBe('Force reset Debian?')
		expect(dialog().textContent).toContain('restarted at once')
		expect(vmApi.action).not.toHaveBeenCalled()

		button('Force reset', dialog()).click()
		await settle()
		expect(vmApi.action).toHaveBeenCalledWith('vm-1', 'reset')
	})

	it('puts Cancel in focus, and shows the name of the VM as text', async () => {
		page = await mountPage({ vms: [aVm({ title: HOSTILE })] })
		const focus = vi.spyOn(HTMLElement.prototype, 'focus')
		forceOff()
		await settle()

		// Enter on the dialog must not be enough to cut the guest off
		expect(focus.mock.contexts).toContain(button('Cancel', dialog()))
		expect(focus.mock.contexts).not.toContain(button('Force off', dialog()))
		focus.mockRestore()
		expect(dialog().querySelector('img')).toBeNull()
		expect(dialog().querySelector('.modal-card-title').textContent).toContain(HOSTILE)
	})

	// the dialog is open for as long as the person thinks: the VM does not wait
	describe('while the dialog is open', () => {
		const learn = async (state, event = 'stopped') => {
			vmApi.get.mockResolvedValue(answer(aVm({ state })))
			page.fire('vm:state-changed', { 'vm:id': 'vm-1', 'vm:event': event })
			await settle()
		}

		it('does not cut a VM that went off meanwhile, and closes without a word', async () => {
			page = await mountPage()
			forceOff()
			await settle()
			await learn('shut-off')
			expect(states()).toEqual(['Off'])

			button('Force off', dialog()).click()
			await settle()
			expect(vmApi.action).not.toHaveBeenCalled()
			expect(isOpen('.dialog')).toBe(false)
			expect(toasts()).toHaveLength(0)
		})

		it('does not restart a VM that went off meanwhile either', async () => {
			page = await mountPage()
			button('Force reset').click()
			await settle()
			await learn('shut-off')

			button('Force reset', dialog()).click()
			await settle()
			expect(vmApi.action).not.toHaveBeenCalled()
			expect(isOpen('.dialog')).toBe(false)
		})

		// Force off can pull the plug on a VM that is shutting down; a reset cannot
		it('restarts only what can be restarted, and switches off what can be switched off', async () => {
			page = await mountPage()
			vmApi.action.mockResolvedValue(answer(aVm({ state: 'shut-off' })))
			button('Force reset').click()
			await settle()
			await learn('shutting-down', 'stopped')
			button('Force reset', dialog()).click()
			await settle()
			expect(vmApi.action).not.toHaveBeenCalled()

			forceOff()
			await settle()
			button('Force off', dialog()).click()
			await settle()
			expect(vmApi.action).toHaveBeenCalledWith('vm-1', 'force-off')
		})

		it('cuts a VM that is paused now, as it can be', async () => {
			page = await mountPage()
			vmApi.action.mockResolvedValue(answer(aVm({ state: 'shut-off' })))
			forceOff()
			await settle()
			await learn('paused', 'suspended')

			button('Force off', dialog()).click()
			await settle()
			expect(vmApi.action).toHaveBeenCalledWith('vm-1', 'force-off')
		})

		it('closes when the VM is deleted', async () => {
			page = await mountPage()
			forceOff()
			await settle()
			expect(isOpen('.dialog')).toBe(true)

			page.fire('vm:state-changed', { 'vm:id': 'vm-1', 'vm:event': 'undefined' })
			await settle()
			expect(states()).toEqual([])
			expect(isOpen('.dialog')).toBe(false)
			expect(vmApi.action).not.toHaveBeenCalled()
		})

		it('closes when a read of the list no longer has the VM', async () => {
			page = await mountPage()
			forceOff()
			await settle()

			vmApi.list.mockResolvedValue({ data: { data: [] } })
			page.socket.receive('connect')
			await settle()
			expect(states()).toEqual([])
			expect(isOpen('.dialog')).toBe(false)
		})

		// the dialog fades for a moment after it closes, and its button still works
		it('does nothing for a VM that is gone when its button is pressed', async () => {
			page = await mountPage()
			forceOff()
			await settle()
			const confirm = button('Force off', dialog())

			page.fire('vm:state-changed', { 'vm:id': 'vm-1', 'vm:event': 'undefined' })
			await settle()
			confirm.click()
			await settle()
			expect(vmApi.action).not.toHaveBeenCalled()
		})

		it('stays open when another VM is deleted', async () => {
			// Debian comes first, and is the one on show
			page = await mountPage({ vms: [aVm(), aVm({ id: 'vm-2', title: 'Zeta' })] })
			forceOff()
			await settle()

			page.fire('vm:state-changed', { 'vm:id': 'vm-2', 'vm:event': 'undefined' })
			await settle()
			expect(isOpen('.dialog')).toBe(true)
		})

		it('has nothing to close once it is closed', async () => {
			page = await mountPage()
			forceOff()
			await settle()
			button('Cancel', dialog()).click()
			await settle()

			page.fire('vm:state-changed', { 'vm:id': 'vm-1', 'vm:event': 'undefined' })
			await settle()
			expect(states()).toEqual([])
		})
	})

	it('leaves Shut down and Restart at one click', async () => {
		page = await mountPage()
		vmApi.action.mockResolvedValue(answer(aVm()))
		button('Shut down').click()
		await settle()
		button('Restart').click()
		await settle()

		expect(vmApi.action.mock.calls).toEqual([['vm-1', 'shutdown'], ['vm-1', 'reboot']])
		expect(dialog()).toBeNull()
	})
})

// A call about a VM is answered with the VM as the service had it when it
// answered: that can be before what the page learned of it since, or of a VM
// that has gone.
describe('an answer to a call about a VM that comes late', () => {
	let page

	beforeEach(() => {
		document.body.innerHTML = ''
		vi.clearAllMocks()
	})
	afterEach(() => {
		page?.wrapper.unmount()
		page = null
	})

	const button = (text, root = document) => [...root.querySelectorAll('button, .dropdown-item')].find(b => b.textContent.trim() === text)
	const dialog = () => document.querySelector('.dialog')
	// what the service says when it is asked, as the bus tells the page to
	const learn = async (state) => {
		vmApi.get.mockResolvedValue(answer(aVm({ state })))
		page.fire('vm:state-changed', { 'vm:id': 'vm-1', 'vm:event': 'stopped' })
		await flushPromises()
	}
	const remove = async () => {
		page.fire('vm:state-changed', { 'vm:id': 'vm-1', 'vm:event': 'undefined' })
		await flushPromises()
	}
	// the call is on its way, and its answer is the test's to give
	const held = () => {
		const call = deferred()
		vmApi.action.mockReturnValue(call.promise)
		vmApi.update.mockReturnValue(call.promise)
		return call
	}
	const shutDown = async () => {
		button('Shut down', document.querySelector('.power-bar')).click()
		await flushPromises()
	}
	const confirmCut = async (text) => {
		button(text, document.querySelector('.power-bar') || document).click()
		await flushPromises()
		button(text, dialog()).click()
		await flushPromises()
	}
	// the host says its network, or a fixed address cannot be checked and Save stays off
	const mountForSave = () => mountPage({ host: { ...HOST, network_subnet: '10.8.0.0/24' } })
	const rename = async (title) => {
		const input = document.querySelector('.vm-detail input[maxlength="128"]')
		input.value = title
		input.dispatchEvent(new Event('input', { bubbles: true }))
		await flushPromises()
	}

	it('does not undo what a read learned meanwhile, for Shut down', async () => {
		page = await mountPage()
		const call = held()
		await shutDown()
		await learn('shut-off')
		expect(states()).toEqual(['Off'])

		call.resolve(answer(aVm({ state: 'shutting-down' })))
		await flushPromises()
		expect(states()).toEqual(['Off'])
	})

	it('does not bring the VM back when it was deleted meanwhile, for Shut down', async () => {
		page = await mountPage()
		const call = held()
		await shutDown()
		await remove()
		expect(states()).toEqual([])

		call.resolve(answer(aVm({ state: 'shutting-down' })))
		await flushPromises()
		expect(states()).toEqual([])
		expect(document.querySelector('.vm-detail')).toBeNull()
	})

	it('still takes the answer when nothing was learned meanwhile', async () => {
		page = await mountPage()
		const call = held()
		await shutDown()
		call.resolve(answer(aVm({ state: 'shutting-down' })))
		await flushPromises()
		expect(states()).toEqual(['Shutting down…'])
	})

	// the count of the VM has moved before the call: the answer is still the newest
	it('takes the answer when the read came before the call was made', async () => {
		page = await mountPage()
		await learn('running')
		const call = held()
		await shutDown()
		call.resolve(answer(aVm({ state: 'shutting-down' })))
		await flushPromises()
		expect(states()).toEqual(['Shutting down…'])
	})

	it('does not undo what a read learned meanwhile, for a confirmed Force off', async () => {
		page = await mountPage()
		const call = held()
		await confirmCut('Force off')
		expect(vmApi.action).toHaveBeenCalledWith('vm-1', 'force-off')
		await learn('shut-off')

		call.resolve(answer(aVm({ state: 'running' })))
		await flushPromises()
		expect(states()).toEqual(['Off'])
	})

	it('does not bring the VM back when it was deleted meanwhile, for a confirmed Force reset', async () => {
		page = await mountPage()
		const call = held()
		await confirmCut('Force reset')
		expect(vmApi.action).toHaveBeenCalledWith('vm-1', 'reset')
		await remove()

		call.resolve(answer(aVm()))
		await flushPromises()
		expect(states()).toEqual([])
	})

	it('does not open the console of a VM that was deleted while it started', async () => {
		page = await mountPage({ vms: [aVm({ state: 'shut-off' })] })
		const call = held()
		button('Start').click()
		await flushPromises()
		await remove()

		call.resolve(answer(aVm()))
		await flushPromises()
		expect(states()).toEqual([])
		expect(document.querySelector('.vm-console')).toBeNull()
	})

	it('opens the console on the VM as a read since showed it', async () => {
		page = await mountPage({ vms: [aVm({ state: 'shut-off' })] })
		const call = held()
		button('Start').click()
		await flushPromises()
		await learn('running')

		call.resolve(answer(aVm({ state: 'shut-off' })))
		await flushPromises()
		expect(states()).toEqual(['Running'])
		expect(document.querySelector('.vm-console')).not.toBeNull()
		expect(document.querySelector('.vm-console-bar .is-size-7').textContent.trim()).toBe('Running')
	})

	it('does not undo what a read learned meanwhile, for a change saved from the detail', async () => {
		page = await mountForSave()
		const call = held()
		await rename('Renamed')
		button('Save', document.querySelector('.vm-detail')).click()
		await flushPromises()
		expect(vmApi.update).toHaveBeenCalledTimes(1)
		await learn('shut-off')
		expect(stateOf()).toEqual({ Debian: 'Off' })

		call.resolve(answer(aVm({ title: 'Renamed' })))
		await flushPromises()
		expect(stateOf()).toEqual({ Debian: 'Off' })
	})

	it('takes the answer of a change saved from the detail when nothing was learned meanwhile', async () => {
		page = await mountForSave()
		vmApi.update.mockResolvedValue(answer(aVm({ title: 'Renamed' })))
		await rename('Renamed')
		button('Save', document.querySelector('.vm-detail')).click()
		await flushPromises()
		expect(stateOf()).toEqual({ Renamed: 'Running' })
	})

	it('takes the answer of a change saved from the detail when the read came before the save', async () => {
		page = await mountForSave()
		await learn('running')
		vmApi.update.mockResolvedValue(answer(aVm({ title: 'Renamed' })))
		await rename('Renamed')
		button('Save', document.querySelector('.vm-detail')).click()
		await flushPromises()
		expect(stateOf()).toEqual({ Renamed: 'Running' })
	})

	it('does not bring the VM back when it was deleted while a change was saved', async () => {
		page = await mountForSave()
		const call = held()
		await rename('Renamed')
		button('Save', document.querySelector('.vm-detail')).click()
		await flushPromises()
		await remove()

		call.resolve(answer(aVm({ title: 'Renamed' })))
		await flushPromises()
		expect(states()).toEqual([])
	})
})

// A VM tile of the app grid that cannot show a console opens the page on its VM.
describe('the page opened on a VM', () => {
	beforeEach(() => {
		document.body.innerHTML = ''
		vi.clearAllMocks()
	})

	it('selects the VM it was opened on', async () => {
		const vms = [aVm({ id: 'vm-1', title: 'Alpha' }), aVm({ id: 'vm-2', title: 'Beta', state: 'shut-off' })]
		const { wrapper } = await mountPage({ vms, props: { selectId: 'vm-2' } })

		expect(wrapper.find('.vm-item.is-selected').text()).toContain('Beta')
		// opening it on a VM starts nothing
		expect(vmApi.action).not.toHaveBeenCalled()
		wrapper.unmount()
	})
})

// An account that only reads the vm module sees the list and the state, and nothing that changes or opens a VM.
describe('the virtual machine page of an account that cannot write', () => {
	let page

	beforeEach(() => {
		document.body.innerHTML = ''
		vi.clearAllMocks()
	})
	afterEach(() => {
		page?.wrapper.unmount()
		page = null
	})

	it('lists the VMs with their state, without the detail, the new VM and settings buttons, or the ISO files', async () => {
		page = await mountPage({ vms: [aVm({ title: 'Debian' })], store: { getters: { canWrite: false } } })

		expect(document.querySelector('.vm-item-title').textContent).toBe('Debian')
		expect(document.querySelector('[title="New virtual machine"]')).toBeNull()
		expect(document.querySelector('[title="Virtual machine settings"]')).toBeNull()
		expect(document.querySelector('.vm-detail-pane').children).toHaveLength(0)
		expect([...document.querySelectorAll('button')].some(b => /Shut down|Start|Console/.test(b.textContent))).toBe(false)
		expect(vmApi.images).not.toHaveBeenCalled()
	})

	it('has no button to make one when there is none', async () => {
		page = await mountPage({ vms: [], store: { getters: { canWrite: false } } })

		expect(document.body.textContent).toContain('No virtual machines yet')
		expect([...document.querySelectorAll('button')].some(b => b.textContent.includes('New virtual machine'))).toBe(false)
	})
})
