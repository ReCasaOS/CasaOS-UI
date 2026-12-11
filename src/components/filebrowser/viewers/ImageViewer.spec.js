// @vitest-environment happy-dom

import { flushPromises, mount } from '@vue/test-utils'
import { ViewerJs } from 'v-viewer'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ImageViewer from './ImageViewer.vue'

// require.context has no Vite equivalent; an empty table makes $t return its key.
vi.mock('@/assets/lang', () => ({ default: { en_us: {} } }))

const picture = name => ({ name, path: `/DATA/${name}`, is_dir: false })

// v-viewer is the real one: what broke (CasaOS#295) was how it is used
function setup() {
	const list = [picture('one.jpg'), picture('two.jpg'), { name: 'notes.txt', path: '/DATA/notes.txt', is_dir: false }]
	return mount(ImageViewer, {
		props: { item: list[0], list },
		global: {
			mocks: { $store: { state: { access_token: 't' } }, $t: key => key, $protocol: 'http:', $baseURL: 'box' },
			stubs: { 'b-button': true, 'b-icon': true, 'b-tooltip': { template: '<div><slot /></div>' } },
		},
	})
}

const shown = wrapper => wrapper.findAll('.viewer img').map(img => new URL(img.attributes('src'), 'http://box').searchParams.get('path'))
const tool = (wrapper, at) => wrapper.findAll('.img-toolbar .toolbar-item')[at].trigger('click')
// happy-dom loads no picture: the viewer is told they came in
const loaded = wrapper => wrapper.findAll('.viewer img').forEach(img => img.element.dispatchEvent(new Event('load')))

describe('imageViewer', () => {
	afterEach(() => vi.restoreAllMocks())

	it('shows the picture it opened, and the next one', async () => {
		const wrapper = setup()
		await flushPromises()
		expect(shown(wrapper)).toEqual(['/DATA/one.jpg'])

		await tool(wrapper, 5)
		expect(shown(wrapper)).toEqual(['/DATA/two.jpg'])
		await tool(wrapper, 0)
		expect(shown(wrapper)).toEqual(['/DATA/one.jpg'])
		wrapper.unmount()
	})

	it('shows the next picture when the one before is still loading', async () => {
		const wrapper = setup()
		await flushPromises()
		loaded(wrapper)

		await tool(wrapper, 5)
		await vi.waitFor(() => {
			loaded(wrapper)
			expect(wrapper.find('.viewer-canvas img').attributes('src')).toContain('two.jpg')
		})
		wrapper.unmount()
	})

	it('shows its toolbar on opening, and the toolbar drives the viewer', async () => {
		const zoom = vi.spyOn(ViewerJs.prototype, 'zoom')
		const rotate = vi.spyOn(ViewerJs.prototype, 'rotate')
		const reset = vi.spyOn(ViewerJs.prototype, 'reset')
		const wrapper = setup()
		await flushPromises()

		await tool(wrapper, 1)
		await tool(wrapper, 2)
		await tool(wrapper, 3)
		await tool(wrapper, 4)
		expect(zoom.mock.calls).toEqual([[0.1], [-0.1]])
		expect(rotate.mock.calls).toEqual([[90]])
		expect(reset).toHaveBeenCalledOnce()
		wrapper.unmount()
	})
})
