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
async function open(gpuInfo, yaml = compose) {
	wrapper = mount(ComposeConfig, {
		props: { totalMemory: 4096, networks: [], capArray: [], dockerComposeCommands: yaml, gpuInfo },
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

	describe('the NVIDIA line', () => {
		const nvidiaCard = { vendor: 'nvidia', name: 'RTX 3060', driver: 'nvidia' }
		const nv = () => wrapper.find('[data-gpu-nvidia]')
		const texts = {
			no_driver: 'NVIDIA — its driver does not answer. The app runs without it.',
			no_toolkit: 'NVIDIA — the container toolkit is missing.',
			not_configured: 'NVIDIA — Docker is not set up for it yet.',
		}

		it('is not there without the nvidia field, nor when it is ready', async () => {
			await open({ cards: [nvidiaCard], usable: true })
			expect(nv().exists()).toBe(false)
			await wrapper.setProps({ gpuInfo: { cards: [nvidiaCard], usable: true, nvidia: { state: 'ready' } } })
			expect(nv().exists()).toBe(false)
		})

		it.each(Object.entries(texts))('says %s, with a Help link outside the switch label', async (state, text) => {
			await open({ cards: [nvidiaCard], usable: false, nvidia: { state } })
			expect(nv().text()).toContain(text)
			const link = nv().find('a')
			expect(link.text()).toBe('Help')
			expect(link.attributes('href')).toBe('https://github.com/ReCasaOS/CasaOS-Install/blob/main/docs/gpu.md')
			expect(link.attributes('target')).toBe('_blank')
			expect(link.attributes('rel')).toBe('noopener noreferrer')
			expect(toggle().element.closest('label').contains(link.element)).toBe(false)
		})

		it('sits under the first line of an Intel box whose service is not on the GPU yet', async () => {
			await open({ cards: [card, nvidiaCard], usable: true, services: { jellyfin: { state: 'off' } }, nvidia: { state: 'no_toolkit' } })
			expect(status().text()).toBe('Intel UHD 630, RTX 3060')
			expect(nv().text()).toContain(texts.no_toolkit)
		})

		it('leaves the first line bare when the NVIDIA line explains', async () => {
			for (const reason of ['nvidia_no_driver', 'nvidia_no_toolkit', 'nvidia_not_configured']) {
				await wrapper?.unmount()
				await open({ cards: [nvidiaCard], usable: false, reason, nvidia: { state: reason.slice(7) } })
				expect(status().text()).toBe('RTX 3060')
			}
			await wrapper.setProps({ gpuInfo: { cards: [], usable: false, reason: 'nvidia_no_driver' } })
			expect(status().text()).toBe('GPU')
		})
		it('says a service that has the card uses it, whatever the reason, and shows no NVIDIA line for it', async () => {
			await open({ cards: [nvidiaCard], usable: false, reason: 'nvidia_no_driver', services: { jellyfin: { state: 'active' } }, nvidia: { state: 'no_driver' } })
			expect(status().text()).toBe('RTX 3060 — in use')
			expect(nv().exists()).toBe(false)
			await wrapper.setProps({ gpuInfo: { cards: [card], usable: false, reason: 'no_render_node', services: { jellyfin: { state: 'active' } } } })
			expect(status().text()).toBe('Intel UHD 630 — in use')
		})

		it('keeps the NVIDIA line for a pending service', async () => {
			await open({ cards: [card, nvidiaCard], usable: true, services: { jellyfin: { state: 'pending' } }, nvidia: { state: 'no_toolkit' } })
			expect(nv().text()).toContain(texts.no_toolkit)
		})

		it('shows the NVIDIA line under the service without the card only', async () => {
			const two = `${compose}  other:
    image: nginx
`
			await open({ cards: [nvidiaCard], usable: true, services: { jellyfin: { state: 'active' }, other: { state: 'off' } }, nvidia: { state: 'no_driver' } }, two)
			expect(wrapper.findAll('[data-gpu-nvidia]')).toHaveLength(1)
			expect(wrapper.find('[data-gpu-status]').text()).toBe('RTX 3060 — in use')
			expect(wrapper.findAll('[data-gpu-status]')[1].text()).toBe('RTX 3060')
			expect(nv().element.parentElement.querySelector('[data-gpu-status]').textContent).not.toContain('in use')
		})
	})
})
