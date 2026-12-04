// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'

// loadGpu is the whole of what AppPanel does with the GPU route; mounting the panel
// would only add the requests it makes on its way up, so the method runs on a minimal
// context, as it reads one.
vi.mock('lottie-web-vue', () => ({ default: { name: 'lottie-animation', template: '<div/>' } }))
const { default: AppPanel } = await import('./AppPanel.vue')

const info = { cards: [{ vendor: 'intel', name: 'Intel UHD 630', driver: 'i915' }], usable: true }

function context(get, over = {}) {
	return { isAdmin: true, state: 'update', id: 'jarvis', gpuInfo: null, $api: { gpu: { get } }, $buefy: { toast: { open: vi.fn() } }, $toast: vi.fn(), ...over }
}
const run = ctx => AppPanel.methods.loadGpu.call(ctx)

describe('appPanel loadGpu', () => {
	it('reads the data envelope', async () => {
		const ctx = context(vi.fn().mockResolvedValue({ data: { data: info } }))
		await run(ctx)
		expect(ctx.gpuInfo).toEqual(info)
	})

	it('reads a bare object too', async () => {
		const ctx = context(vi.fn().mockResolvedValue({ data: info }))
		await run(ctx)
		expect(ctx.gpuInfo).toEqual(info)
	})

	it('stays null, and says nothing, when the call fails or answers something else', async () => {
		const ctx = context(vi.fn().mockRejectedValue(new Error('403')))
		await run(ctx)
		expect(ctx.gpuInfo).toBeNull()
		expect(ctx.$buefy.toast.open).not.toHaveBeenCalled()
		const odd = context(vi.fn().mockResolvedValue({ data: { message: 'x' } }), { gpuInfo: info })
		await run(odd)
		expect(odd.gpuInfo).toBeNull()
	})

	it('does not ask at all when the account is not an administrator', async () => {
		const get = vi.fn().mockResolvedValue({ data: { data: info } })
		const ctx = context(get, { isAdmin: false })
		await run(ctx)
		expect(get).not.toHaveBeenCalled()
		expect(ctx.gpuInfo).toBeNull()
	})

	it('sends the app only when an installed app is being updated', async () => {
		const get = vi.fn().mockResolvedValue({ data: { data: info } })
		await run(context(get))
		expect(get).toHaveBeenLastCalledWith('jarvis')
		await run(context(get, { state: 'install' }))
		expect(get).toHaveBeenLastCalledWith(undefined)
	})

	it('reads the toolkit job only when the toolkit is what the card lacks', async () => {
		const status = vi.fn().mockResolvedValue({ data: { data: { state: 'idle' } } })
		for (const [nvidia, asked] of [[undefined, false], [{ state: 'ready' }, false], [{ state: 'no_driver' }, false], [{ state: 'no_toolkit' }, true], [{ state: 'not_configured' }, true]]) {
			status.mockClear()
			const ctx = context(vi.fn().mockResolvedValue({ data: { data: { ...info, nvidia } } }))
			ctx.$api.sys = { getNvidiaToolkitStatus: status }
			await run(ctx)
			expect(status).toHaveBeenCalledTimes(asked ? 1 : 0)
			expect(ctx.nvidiaInstall).toBe(asked)
		}
	})

	it('offers the toolkit button only when the job answers, administrators only', async () => {
		const get = vi.fn().mockResolvedValue({ data: { data: { ...info, nvidia: { state: 'no_toolkit' } } } })
		const status = vi.fn().mockResolvedValue({ data: { data: { state: 'idle' } } })
		const ctx = context(get, { nvidiaInstall: false })
		ctx.$api.sys = { getNvidiaToolkitStatus: status }
		await run(ctx)
		expect(ctx.nvidiaInstall).toBe(true)

		status.mockRejectedValue(Object.assign(new Error('404'), { response: { status: 404 } }))
		await run(ctx)
		expect(ctx.nvidiaInstall).toBe(false)

		status.mockClear()
		const guest = context(get, { isAdmin: false })
		guest.$api.sys = { getNvidiaToolkitStatus: status }
		await run(guest)
		expect(status).not.toHaveBeenCalled()
		expect(guest.nvidiaInstall).toBeUndefined()
	})

	it('opens the window, and reads the card again when it closes', () => {
		const open = vi.fn()
		const loadGpu = vi.fn()
		AppPanel.methods.showNvidiaToolkit.call({ $buefy: { modal: { open } }, loadGpu })
		expect(open).toHaveBeenCalledTimes(1)
		expect(open.mock.calls[0][0].component.name).toBe('NvidiaToolkitModal')
		expect(loadGpu).not.toHaveBeenCalled()
		open.mock.calls[0][0].onClose()
		expect(loadGpu).toHaveBeenCalledTimes(1)
	})
})
