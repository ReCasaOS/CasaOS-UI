// @vitest-environment happy-dom
import Buefy from 'buefy'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import YAML from 'yaml'
import '@/plugins/vee-validate'
import ComposeConfig from './ComposeConfig.vue'

// the vee-validate plugin translates its messages through i18n, whose table needs require.context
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
const t = (key, values = {}) => key.replace(/\{(\w+)\}/g, (_, name) => values[name])

// no network here: every call is one that never settles
const proxy = { get: () => new Proxy(() => {}, proxy), apply: () => new Promise(() => {}) }
const pending = new Proxy(() => {}, proxy)

let wrapper
async function open(gpuInfo) {
	wrapper = mount(ComposeConfig, {
		props: { totalMemory: 4096, networks: [], capArray: [], dockerComposeCommands: compose, gpuInfo },
		global: {
			plugins: [Buefy],
			mocks: { $t: t, $tc: t, $te: () => true, $i18n: { locale: 'en_us', t }, $api: pending, $openAPI: pending, $EventBus: { $on() {}, $off() {}, $emit() {} }, $store: { state: {}, getters: {} } },
		},
	})
	await flushPromises()
	return wrapper
}
const status = () => wrapper.find('[data-gpu-status]')
const toggle = () => wrapper.find('[data-gpu-switch] input')

const card = { vendor: 'intel', name: 'Intel UHD 630', driver: 'i915' }

describe('the "Use the GPU" switch of a service', () => {
	afterEach(() => wrapper?.unmount())

	it('shows neither the switch nor a line when the box did not answer', async () => {
		await open(null)
		expect(toggle().exists()).toBe(false)
		expect(status().exists()).toBe(false)
	})

	it('says there is no GPU, and still lets the switch be used', async () => {
		await open({ cards: [], usable: false, reason: 'no_card' })
		expect(toggle().exists()).toBe(true)
		expect(toggle().element.disabled).toBe(false)
		expect(status().text()).toBe('No GPU on this box')
	})

	it('names the card, and what the service does with it', async () => {
		const usable = state => ({ cards: [card], usable: true, services: { jellyfin: { state } } })
		await open(usable('active'))
		expect(status().text()).toBe('Intel UHD 630 — in use')
		await wrapper.setProps({ gpuInfo: usable('pending') })
		expect(status().text()).toBe('Intel UHD 630 — restart the app to use it')
		await wrapper.setProps({ gpuInfo: usable('off') })
		expect(status().text()).toBe('Intel UHD 630')
		await wrapper.setProps({ gpuInfo: { cards: [card, { ...card, name: 'AMD Radeon' }], usable: true } })
		expect(status().text()).toBe('Intel UHD 630, AMD Radeon')
	})

	it('calls a GPU without a PCI card by its plain name', async () => {
		await open({ cards: [], usable: true, services: { jellyfin: { state: 'off' } } })
		expect(status().text()).toBe('GPU')
		await wrapper.setProps({ gpuInfo: { cards: [], usable: true, services: { jellyfin: { state: 'active' } } } })
		expect(status().text()).toBe('GPU — in use')
	})

	it('gives the switch a name and ties the status line to it', async () => {
		await open({ cards: [card], usable: true })
		// the input sits in a <label> whose text is the name and the status line
		const label = toggle().element.closest('label')
		expect(label.textContent).toContain('Use the GPU')
		expect(label.contains(status().element)).toBe(true)
		expect(status().attributes('id')).toBe('gpu-status-jellyfin')
	})

	it('names the GPU on the folded card only when the switch is there', async () => {
		await open(null)
		wrapper.vm.configData.services.jellyfin.gpu = true
		expect(wrapper.vm.cardSummary('resources', 'jellyfin', wrapper.vm.configData.services.jellyfin)).not.toContain('GPU')
		await wrapper.setProps({ gpuInfo: { cards: [card], usable: true } })
		expect(wrapper.vm.cardSummary('resources', 'jellyfin', wrapper.vm.configData.services.jellyfin)).toContain('GPU')
	})

	it('explains a card the app cannot use', async () => {
		await open({ cards: [card], usable: false, reason: 'no_render_node' })
		expect(status().text()).toBe('Intel UHD 630 — its driver is not loaded. The app runs without the GPU.')
		await wrapper.setProps({ gpuInfo: { cards: [{ vendor: 'nvidia', name: 'RTX', driver: 'nvidia' }], usable: false, reason: 'nvidia_not_supported' } })
		expect(status().text()).toBe('NVIDIA — not supported yet')
	})

	it('writes the intent when the switch is turned on, and puts GPU on the folded card', async () => {
		await open({ cards: [], usable: false, reason: 'no_card' })
		await toggle().setValue(true)
		await flushPromises()
		const emitted = wrapper.emitted('updateDockerComposeCommands')
		expect(YAML.parse(emitted.at(-1)[0]).services.jellyfin['x-casaos']).toEqual({ gpu: true })
		expect(wrapper.vm.cardSummary('resources', 'jellyfin', wrapper.vm.configData.services.jellyfin)).toContain('GPU')
	})
})
