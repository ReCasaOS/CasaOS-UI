// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cardsMixin } from './cardsMixin'

vi.mock('@/router', () => ({ default: { replace: vi.fn() } }))
vi.mock('@/store', () => ({ default: { commit() {} } }))

const Probe = {
	mixins: [cardsMixin],
	template: '<div class="cards"><span v-for="card in moduleCards" :key="card.name" class="card">{{ card.title }}</span></div>',
}

let fetchMock
let wrapper
const toast = vi.fn()
const unhandled = vi.fn()

function mountProbe() {
	wrapper = mount(Probe, {
		global: { mocks: { $store: { getters: { isAdmin: true }, state: { roleConfirmed: true } }, $buefy: { toast: { open: toast } } } },
	})
	return flushPromises()
}

beforeEach(() => {
	toast.mockClear()
	unhandled.mockClear()
	process.on('unhandledRejection', unhandled)
})
afterEach(() => {
	process.off('unhandledRejection', unhandled)
	wrapper?.unmount()
	vi.unstubAllGlobals()
})

// On a box where no module can be installed (AlmaLinux, Rocky) nothing is installed: the core's handler answers 200 with an empty list
// (route/v1/system_module.go GetModuleCards, "[] when there is none"). The cards then read nothing more.
describe('the module cards of the dashboard on a box with no module', () => {
	it('shows no card, asks no card, and says nothing, when the core lists no module', async () => {
		fetchMock = vi.fn(() => Promise.resolve(new Response('{"success":200,"message":"ok","data":{"modules":[]}}', { status: 200 })))
		vi.stubGlobal('fetch', fetchMock)
		await mountProbe()

		expect(fetchMock).toHaveBeenCalledTimes(1)
		expect(fetchMock.mock.calls[0][0]).toBe('/v1/sys/modules/cards')
		expect(wrapper.findAll('.card')).toHaveLength(0)
		expect(toast).not.toHaveBeenCalled()
		expect(unhandled).not.toHaveBeenCalled()
	})

	// the core has no failing path for this box, but a refusal status must still leave the home as it is, without a word
	it.each([409, 500, 501])('shows no card and says nothing when the list is answered with %s', async (status) => {
		fetchMock = vi.fn(() => Promise.resolve(new Response('{"success":0,"message":"System package updates are supported on Debian-family Linux systems only."}', { status })))
		vi.stubGlobal('fetch', fetchMock)
		await mountProbe()

		expect(wrapper.findAll('.card')).toHaveLength(0)
		expect(toast).not.toHaveBeenCalled()
		expect(unhandled).not.toHaveBeenCalled()
	})
})
