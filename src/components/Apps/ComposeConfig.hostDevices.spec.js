// @vitest-environment happy-dom

import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { afterEach, describe, expect, it, vi } from 'vitest'
import YAML from 'yaml'
import ComposeConfig from './ComposeConfig.vue'
import '@/plugins/vee-validate'

vi.mock('@/assets/lang', () => ({ default: { en_us: {} } }))
vi.mock('@/service/appInfo', () => ({ default: { supports: vi.fn().mockResolvedValue(false) } }))

const compose = `name: jellyfin
services:
  jellyfin:
    image: jellyfin/jellyfin:latest
    deploy:
      resources:
        limits:
          memory: 2048M
`
const withService = lines => compose.replace('    image:', `${lines}\n    image:`)
const t = (key, values = {}) => key.replace(/\{(\w+)\}/g, (_, name) => values[name])

const proxy = { get: () => new Proxy(() => {}, proxy), apply: () => new Promise(() => {}) }
const pending = new Proxy(() => {}, proxy)

// what the box answers on a CIX P1
const box = [
	{ path: '/dev/dri/renderD128', kind: 'render', driver: 'panthor', gid: 992, group: 'render' },
	{ path: '/dev/video0', kind: 'video', driver: 'mvx', gid: 44, group: 'video', name: 'linlon-video' },
	{ path: '/dev/video1', kind: 'video', driver: 'mvx', gid: 44, group: 'video' },
	{ path: '/dev/dma_heap/system', kind: 'dma_heap', driver: '', gid: 0, group: 'root' },
	{ path: '/dev/ttyUSB0', kind: 'serial', driver: 'ftdi_sio', gid: 20 },
]

let wrapper
async function open(hostDevices, yaml = compose) {
	wrapper = mount(ComposeConfig, {
		props: { totalMemory: 4096, networks: [], capArray: [], dockerComposeCommands: yaml, hostDevices },
		global: {
			plugins: [Buefy],
			mocks: { $t: t, $tc: t, $te: () => true, $i18n: { locale: 'en_us', t }, $api: pending, $openAPI: pending, $EventBus: { $on() {}, $off() {}, $emit() {} }, $store: { state: {}, getters: {} } },
		},
	})
	await flushPromises()
	return wrapper
}
const button = () => wrapper.find('[data-host-devices-toggle]')
async function tick(path, on = true) {
	await wrapper.find(`[data-host-device="${path}"] input`).setValue(on)
	await flushPromises()
}
const saved = () => YAML.parse(wrapper.emitted('updateDockerComposeCommands').at(-1)[0]).services.jellyfin
const service = () => wrapper.vm.configData.services.jellyfin

describe('adding the box\'s devices to a service', () => {
	afterEach(() => wrapper?.unmount())

	it('shows no button when the box cannot say (an older box, not the owner)', async () => {
		await open(null)
		expect(button().exists()).toBe(false)
	})

	it('opens the list grouped by kind, says what it gives, and ties the button to it', async () => {
		await open(box)
		expect(button().attributes('aria-expanded')).toBe('false')
		await button().trigger('click')
		expect(button().attributes('aria-expanded')).toBe('true')
		const panel = wrapper.find(`#${button().attributes('aria-controls')}`)
		expect(panel.isVisible()).toBe(true)
		expect(panel.find('[data-host-devices-warning]').text()).toBe('A device ticked here gives the app direct access to that hardware.')
		expect(panel.findAll('legend').map(l => l.text())).toEqual(['GPU', 'Video', 'DMA buffers', 'Serial and USB'])
		expect(panel.find('[data-host-device="/dev/video0"]').text()).toBe('/dev/video0 — linlon-video, mvxAlso adds the group 44 (video).')
	})

	it('adds the row and the group of a node that is not root\'s, and says so', async () => {
		await open(box)
		expect(wrapper.find('[data-host-device="/dev/video0"] [data-host-device-group-note]').text()).toBe('Also adds the group 44 (video).')
		expect(wrapper.find('[data-host-device="/dev/dma_heap/system"] [data-host-device-group-note]').exists()).toBe(false)
		await tick('/dev/video0')
		await tick('/dev/video1')
		await tick('/dev/dma_heap/system')
		expect(service().devices).toEqual([
			{ host: '/dev/video0', container: '/dev/video0' },
			{ host: '/dev/video1', container: '/dev/video1' },
			{ host: '/dev/dma_heap/system', container: '/dev/dma_heap/system' },
		])
		expect(service().group_add).toEqual([44]) // once for both nodes, none for root's
		expect(saved().devices).toEqual(['/dev/video0:/dev/video0', '/dev/video1:/dev/video1', '/dev/dma_heap/system:/dev/dma_heap/system'])
		expect(saved().group_add).toEqual([44])
	})

	it('names the group by its number alone when the box has no name for it', async () => {
		await open(box)
		expect(wrapper.find('[data-host-device="/dev/ttyUSB0"] [data-host-device-group-note]').text()).toBe('Also adds the group 20.')
	})

	it('shows a row the file already has as ticked, adds no second one, and keeps the file\'s groups', async () => {
		await open(box, withService('    devices:\n      - /dev/dri/renderD128\n    group_add:\n      - render'))
		expect(wrapper.find('[data-host-device="/dev/dri/renderD128"] input').element.checked).toBe(true)
		await tick('/dev/video0')
		await tick('/dev/video1')
		expect(service().group_add).toEqual(['render', 44])
		service().devices.push({ host: '/dev/ttyUSB0', container: '/dev/ttyUSB0' }) // typed by hand in the editor
		await flushPromises()
		expect(wrapper.find('[data-host-device="/dev/ttyUSB0"] input').element.checked).toBe(true)
		await tick('/dev/ttyUSB0') // already ticked: nothing more
		expect(service().devices.map(d => d.host)).toEqual(['/dev/dri/renderD128', '/dev/video0', '/dev/video1', '/dev/ttyUSB0'])
	})

	it('offers the group of a row already there, matching the file\'s groups by number only', async () => {
		// `render` in group_add is the image's group of that name, not the host's 992
		await open(box, withService('    devices:\n      - /dev/dri/renderD128\n      - /dev/video0\n    group_add:\n      - render\n      - "44"'))
		const renderNode = () => wrapper.find('[data-host-device="/dev/dri/renderD128"]').element.parentElement
		expect(renderNode().querySelector('[data-host-device-group-note]')).toBeNull() // it adds nothing on its own
		expect(wrapper.find('[data-host-device="/dev/video0"]').element.parentElement.querySelector('[data-host-device-add-group]')).toBeNull()
		const add = wrapper.find('[data-host-device="/dev/dri/renderD128"]').element.parentElement.querySelector('[data-host-device-add-group]')
		expect(add.textContent.trim()).toBe('Add the group 992 (render)')
		add.click()
		await flushPromises()
		expect(saved().group_add).toEqual(['render', '44', 992])
		expect(renderNode().querySelector('[data-host-device-add-group]')).toBeNull()
		await tick('/dev/video1') // 44 is already in, as a string
		expect(service().group_add).toEqual(['render', '44', 992])
	})

	it('takes the row away when unticked, and the group it added once no row needs it', async () => {
		await open(box)
		await tick('/dev/video0')
		await tick('/dev/video1')
		await tick('/dev/video0', false)
		expect(service().group_add).toEqual([44]) // video1 still needs it
		await tick('/dev/video1', false)
		expect(service().devices).toEqual([])
		expect(saved().devices).toEqual([])
		expect(saved().group_add).toEqual([])
	})

	it('never takes away a group the file had', async () => {
		await open(box, withService('    group_add:\n      - 44'))
		await tick('/dev/video0')
		await tick('/dev/video0', false)
		expect(saved().group_add).toEqual([44])
	})

	it('reads a group_add written as one value', async () => {
		await open(box, withService('    group_add: 20'))
		await tick('/dev/video0')
		expect(saved().group_add).toEqual([20, 44])
	})

	it('keeps a group_add of root\'s 0', async () => {
		await open(box, withService('    group_add: 0'))
		await tick('/dev/video0')
		expect(saved().group_add).toEqual([0, 44])
	})

	it('keeps the long syntax rows with their permissions, and the file\'s groups, on save', async () => {
		await open(box, withService('    devices:\n      - source: /dev/video0\n        target: /dev/video0\n        permissions: r\n    group_add:\n      - "44"'))
		await tick('/dev/dri/renderD128')
		expect(saved().devices).toEqual(['/dev/video0:/dev/video0:r', '/dev/dri/renderD128:/dev/dri/renderD128'])
		expect(saved().group_add).toEqual(['44', 992])
	})

	it('leaves a file without group_add without one until a group is needed', async () => {
		await open(box)
		await tick('/dev/dma_heap/system')
		expect(saved()).not.toHaveProperty('group_add')
	})
})
