// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'

// loadHostDevices is the whole of what AppPanel does with the route: it runs on a minimal context,
// as AppPanel.gpu.spec.js runs loadGpu.
vi.mock('lottie-web-vue', () => ({ default: { name: 'lottie-animation', template: '<div/>' } }))
const { default: AppPanel } = await import('./AppPanel.vue')

const list = [{ path: '/dev/video0', kind: 'video', driver: 'mvx', gid: 44, group: 'video' }]

function context(get, over = {}) {
	return { isAdmin: true, hostDevices: null, $api: { hostDevices: { get } }, ...over }
}
const run = ctx => AppPanel.methods.loadHostDevices.call(ctx)
const failing = status => vi.fn().mockRejectedValue(Object.assign(new Error(String(status)), { response: { status } }))

describe('appPanel loadHostDevices', () => {
	it('keeps the list the box answers', async () => {
		const ctx = context(vi.fn().mockResolvedValue({ data: { data: list } }))
		await run(ctx)
		expect(ctx.hostDevices).toEqual(list)
	})

	it('stays null on an older box without the route, and for an account that is not the owner', async () => {
		for (const status of [400, 404, 403, 500]) {
			const ctx = context(failing(status))
			await run(ctx)
			expect(ctx.hostDevices).toBeNull()
		}
		const odd = context(vi.fn().mockResolvedValue({ data: { message: 'x' } }), { hostDevices: list })
		await run(odd)
		expect(odd.hostDevices).toBeNull()
	})

	it('does not ask at all when the account is not an administrator', async () => {
		const get = vi.fn().mockResolvedValue({ data: { data: list } })
		const ctx = context(get, { isAdmin: false })
		await run(ctx)
		expect(get).not.toHaveBeenCalled()
		expect(ctx.hostDevices).toBeNull()
	})
})
