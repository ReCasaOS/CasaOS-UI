// @vitest-environment happy-dom

import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { afterEach, describe, expect, it, vi } from 'vitest'
import YAML from 'yaml'
import ComposeConfig from './ComposeConfig.vue'
import '@/plugins/vee-validate'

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

	it('shows no switch on a box without a GPU', async () => {
		await open({ cards: [], usable: false, reason: 'no_card' })
		expect(toggle().exists()).toBe(false)
		expect(status().exists()).toBe(false)
	})

	it('keeps the switch on a box without a GPU when the service has it on, so it can be turned off', async () => {
		await open({ cards: [], usable: false, reason: 'no_card' }, compose.replace('    image:', '    x-casaos:\n      gpu: true\n    image:'))
		expect(toggle().element.checked).toBe(true)
		expect(toggle().element.disabled).toBe(false)
		expect(status().text()).toBe('No GPU on this box')
	})

	it('puts the name of Privileged inside its switch, on one line', async () => {
		await open(null)
		expect(wrapper.find('[data-privileged-switch]').text()).toBe('Privileged')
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
		await open({ cards: [card], usable: true })
		await toggle().setValue(true)
		await flushPromises()
		const emitted = wrapper.emitted('updateDockerComposeCommands')
		expect(YAML.parse(emitted.at(-1)[0]).services.jellyfin['x-casaos']).toEqual({ gpu: true })
		expect(wrapper.vm.cardSummary('resources', 'jellyfin', wrapper.vm.configData.services.jellyfin)).toContain('GPU')
	})

	describe('a GPU node the file maps by hand', () => {
		const withDevices = devices => compose.replace('    image:', `    devices:\n${devices}\n    image:`)
		const hand = withDevices('      - /dev/dri/renderD128\n      - /dev/video0')
		const folded = () => wrapper.vm.cardSummary('resources', 'jellyfin', wrapper.vm.configData.services.jellyfin)

		it('says the file gives it, on the line and on the folded card, while the switch stays off', async () => {
			await open({ cards: [card], usable: true, services: { jellyfin: { state: 'manual' } } }, hand)
			expect(toggle().element.checked).toBe(false)
			expect(status().text()).toBe('Given by the file (/dev/dri/renderD128)')
			expect(folded()).toContain('GPU (file)')
		})

		it('says it without the box naming the state, and on a box without a GPU card', async () => {
			await open({ cards: [], usable: false, reason: 'no_card' }, withDevices('      - /dev/dri'))
			expect(status().text()).toBe('Given by the file (/dev/dri)')
		})

		it('is not claimed for another device, nor once the switch is on', async () => {
			await open({ cards: [card], usable: true }, withDevices('      - /dev/video0\n      - /dev/drivers'))
			expect(status().text()).toBe('Intel UHD 630')
			expect(folded()).not.toContain('GPU')
			await wrapper.setProps({ dockerComposeCommands: hand })
			await flushPromises()
			await toggle().setValue(true)
			expect(status().text()).toBe('Intel UHD 630')
		})

		it('keeps every device row when saved, the long syntax with its permissions too', async () => {
			const long = withDevices('      - /dev/dri/renderD128\n      - source: /dev/video0\n        target: /dev/video0\n        permissions: r')
			await open({ cards: [card], usable: true }, long)
			await toggle().setValue(true)
			await flushPromises()
			const out = YAML.parse(wrapper.emitted('updateDockerComposeCommands').at(-1)[0]).services.jellyfin
			expect(out.devices).toEqual(['/dev/dri/renderD128:/dev/dri/renderD128', '/dev/video0:/dev/video0:r'])
		})
	})

	describe('the NVIDIA card list', () => {
		const two = [{ index: 0, uuid: 'GPU-aaaa', name: 'NVIDIA GeForce GTX 1080', alone: true }, { index: 1, uuid: 'GPU-bbbb', name: 'Quadro P6000', alone: true }]
		const box = (extra = {}, services = {}) => ({ cards: [card], usable: true, services, nvidia: { state: 'ready', cards: two, choosable: true, ...extra } })
		const select = () => wrapper.find('[data-gpu-card] select')
		const options = () => select().findAll('option').map(option => option.text())
		const withIntent = lines => compose.replace('    image:', `    x-casaos:\n${lines.map(line => `      ${line}\n`).join('')}    image:`)
		const chosen = uuid => withIntent(['gpu: true', `nvidia_card: ${uuid}`])
		const saved = () => YAML.parse(wrapper.emitted('updateDockerComposeCommands').at(-1)[0]).services.jellyfin
		const choose = async (uuid) => {
			await select().setValue(uuid)
			await flushPromises()
		}

		it('is not there with one NVIDIA card, with the switch off, without cards in the answer, or when the box cannot give one card alone', async () => {
			const on = withIntent(['gpu: true'])
			await open(box({ cards: two.slice(0, 1) }), on)
			expect(select().exists()).toBe(false)
			await wrapper.setProps({ gpuInfo: box({ cards: undefined, choosable: undefined }) })
			expect(select().exists()).toBe(false)
			await wrapper.setProps({ gpuInfo: box({ choosable: false }) })
			expect(select().exists()).toBe(false)
			await wrapper.setProps({ gpuInfo: box() })
			expect(select().exists()).toBe(true)
			await toggle().setValue(false)
			expect(select().exists()).toBe(false)
		})

		it('lists all cards, then each card by its index and name', async () => {
			await open(box(), withIntent(['gpu: true']))
			expect(options()).toEqual(['All NVIDIA cards', 'GPU 0 · NVIDIA GeForce GTX 1080', 'GPU 1 · Quadro P6000'])
			expect(select().attributes('aria-label')).toBe('NVIDIA card')
		})

		it('tells two cards of the same model apart', async () => {
			await open(box({ cards: two.map(c => ({ ...c, name: 'X' })) }), withIntent(['gpu: true']))
			expect(options().slice(1)).toEqual(['GPU 0 · X', 'GPU 1 · X'])
		})

		it('writes the chosen card next to the intent', async () => {
			await open(box(), withIntent(['gpu: true']))
			await choose('GPU-bbbb')
			expect(saved()['x-casaos']).toEqual({ gpu: true, nvidia_card: 'GPU-bbbb' })
			expect(saved()).not.toHaveProperty('nvidiaCard')
			expect(saved()).not.toHaveProperty('gpu')
		})

		it('takes the card out when all cards are chosen again, and when the switch is turned off', async () => {
			await open(box(), chosen('GPU-bbbb'))
			expect(select().element.value).toBe('GPU-bbbb')
			await choose('')
			expect(saved()['x-casaos']).toEqual({ gpu: true })
			await choose('GPU-aaaa')
			await toggle().setValue(false)
			await flushPromises()
			expect(saved()).not.toHaveProperty('x-casaos')
			await toggle().setValue(true)
			await flushPromises()
			expect(saved()['x-casaos']).toEqual({ gpu: true, nvidia_card: 'GPU-aaaa' })
		})

		it('keeps the other keys of x-casaos', async () => {
			await open(box(), withIntent(['gpu: true', 'nvidia_card: GPU-bbbb', 'other: 1']))
			await choose('')
			expect(saved()['x-casaos']).toEqual({ gpu: true, other: 1 })
		})

		it('takes out a card an older dashboard left with the switch off', async () => {
			await open(box(), withIntent(['nvidia_card: GPU-bbbb']))
			expect(status().text()).toBe('Intel UHD 630')
			// any edit saves the file; the switch is not touched
			wrapper.vm.configData.services.jellyfin.image = 'jellyfin/jellyfin:10'
			await flushPromises()
			expect(saved().image).toBe('jellyfin/jellyfin:10')
			expect(saved()).not.toHaveProperty('x-casaos')
		})

		it('shows a chosen card that is not on this box, and says the app runs without it', async () => {
			await open(box(), chosen('GPU-zzzz'))
			expect(select().element.value).toBe('GPU-zzzz')
			expect(options()).toContain('GPU-zzzz — not on this box')
			expect(status().text()).toBe('The chosen NVIDIA card is not on this box. The app runs without it.')
			wrapper.vm.configData.services.jellyfin.image = 'jellyfin/jellyfin:10'
			await flushPromises()
			expect(saved().image).toBe('jellyfin/jellyfin:10')
			expect(saved()['x-casaos'].nvidia_card).toBe('GPU-zzzz')
		})

		it('keeps the line of the box when the answer has no card list', async () => {
			await open(box({ cards: undefined, choosable: undefined }, { jellyfin: { state: 'active' } }), chosen('GPU-bbbb'))
			expect(status().text()).toBe('Intel UHD 630 — in use')
			expect(select().exists()).toBe(false)
			await wrapper.setProps({ gpuInfo: { cards: [card], usable: true } })
			expect(status().text()).toBe('Intel UHD 630')
		})

		it('names the chosen card on the status line', async () => {
			await open(box({}, { jellyfin: { state: 'active' } }), chosen('GPU-bbbb'))
			expect(status().text()).toBe('GPU 1 · Quadro P6000 — in use')
		})

		// the box's state is about the card in the file: one picked in the form is not applied before Save
		it('does not call a card picked but not saved yet in use', async () => {
			await open(box({}, { jellyfin: { state: 'active' } }), chosen('GPU-aaaa'))
			expect(status().text()).toBe('GPU 0 · NVIDIA GeForce GTX 1080 — in use')
			await choose('GPU-bbbb')
			expect(status().text()).toBe('GPU 1 · Quadro P6000')
			await choose('GPU-aaaa')
			expect(status().text()).toBe('GPU 0 · NVIDIA GeForce GTX 1080 — in use')
		})

		const notAlone = two.map(c => ({ ...c, alone: false }))
		const cannot = 'GPU 1 · Quadro P6000 — Docker on this box cannot give this card alone. The app runs without it.'
		const quadro = { vendor: 'nvidia', name: 'Quadro P6000', driver: 'nvidia' }

		it('says Docker cannot give the chosen card alone, on an NVIDIA-only box', async () => {
			await open({ cards: [quadro], usable: true, services: { jellyfin: { state: 'unavailable' } }, nvidia: { state: 'ready', cards: notAlone, choosable: false } }, chosen('GPU-bbbb'))
			expect(status().text()).toBe(cannot)
		})

		it('says it even when the service uses another GPU of the box', async () => {
			await open({ cards: [card, quadro], usable: true, services: { jellyfin: { state: 'active' } }, nvidia: { state: 'ready', cards: notAlone, choosable: false } }, chosen('GPU-bbbb'))
			expect(status().text()).toBe(cannot)
		})

		it('leaves it to the NVIDIA line while NVIDIA is not ready', async () => {
			await open({ cards: [card], usable: true, services: { jellyfin: { state: 'active' } }, nvidia: { state: 'no_toolkit', cards: notAlone, choosable: false } }, chosen('GPU-bbbb'))
			expect(status().text()).toBe('Intel UHD 630 — in use')
		})

		describe('a file that asks NVIDIA itself', () => {
			// reservations go under the `resources:` the file already has
			const reservation = `      resources:
        reservations:
          devices:
            - driver: nvidia
              count: all
              capabilities: [gpu]
`
			const asking = lines => withIntent(lines).replace('      resources:\n', reservation)
			const running = () => box({}, { jellyfin: { state: 'active' } })

			it('offers no card and keeps the line of the box', async () => {
				await open(running(), asking(['gpu: true']))
				expect(toggle().element.checked).toBe(true)
				expect(select().exists()).toBe(false)
				expect(status().text()).toBe('Intel UHD 630 — in use')
			})

			it('shows a card the file already has, so it can be cleared, without naming it', async () => {
				await open(running(), asking(['gpu: true', 'nvidia_card: GPU-bbbb']))
				expect(select().element.value).toBe('GPU-bbbb')
				expect(status().text()).toBe('Intel UHD 630 — in use')
			})

			it.each([
				['gpus', '    gpus: all\n'],
				['runtime', '    runtime: nvidia\n'],
				['a CDI device', '    devices:\n      - nvidia.com/gpu=0\n'],
				['a CDI device, long syntax', '    devices:\n      - source: nvidia.com/gpu=0\n        target: nvidia.com/gpu=0\n'],
			])('knows it by %s', async (_, lines) => {
				await open(running(), withIntent(['gpu: true']).replace('    image:', `${lines}    image:`))
				expect(toggle().element.checked).toBe(true)
				expect(select().exists()).toBe(false)
			})

			it('writes no flag of the form when saved', async () => {
				await open(running(), asking(['gpu: true', 'nvidia_card: GPU-bbbb']))
				wrapper.vm.configData.services.jellyfin.image = 'jellyfin/jellyfin:10'
				await flushPromises()
				expect(saved()).not.toHaveProperty('asksNvidiaItself')
				expect(saved()).not.toHaveProperty('fileNvidiaCard')
				expect(saved()['x-casaos']).toEqual({ gpu: true, nvidia_card: 'GPU-bbbb' })
				expect(saved().deploy.resources.reservations.devices).toEqual([{ driver: 'nvidia', count: 'all', capabilities: ['gpu'] }])
			})
		})
	})

	describe('the NVIDIA line', () => {
		const nvidiaCard = { vendor: 'nvidia', name: 'RTX 3060', driver: 'nvidia' }
		const nv = () => wrapper.find('[data-gpu-nvidia]')
		const texts = {
			no_driver: 'NVIDIA — its driver does not answer.',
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

		it('sits under the first line of an Intel box that uses its GPU', async () => {
			await open({ cards: [card, nvidiaCard], usable: true, services: { jellyfin: { state: 'active' } }, nvidia: { state: 'no_toolkit' } })
			expect(status().text()).toBe('Intel UHD 630, RTX 3060 — in use')
			expect(nv().text()).toContain(texts.no_toolkit)
			expect(nv().find('a').text()).toBe('Help')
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
		it('says a service that has the card uses it, whatever the reason, and keeps the NVIDIA line', async () => {
			await open({ cards: [nvidiaCard], usable: false, reason: 'nvidia_no_driver', services: { jellyfin: { state: 'active' } }, nvidia: { state: 'no_driver' } })
			expect(status().text()).toBe('RTX 3060 — in use')
			expect(nv().text()).toContain(texts.no_driver)
			await wrapper.setProps({ gpuInfo: { cards: [card], usable: false, reason: 'no_render_node', services: { jellyfin: { state: 'active' } } } })
			expect(status().text()).toBe('Intel UHD 630 — in use')
		})

		it('keeps the NVIDIA line for a pending service', async () => {
			await open({ cards: [card, nvidiaCard], usable: true, services: { jellyfin: { state: 'pending' } }, nvidia: { state: 'no_toolkit' } })
			expect(nv().text()).toContain(texts.no_toolkit)
		})

		describe('install button', () => {
			const install = () => wrapper.find('[data-nvidia-install]')
			const withButton = async (nvidia) => {
				await open({ cards: [nvidiaCard], usable: false, ...(nvidia ? { nvidia } : {}) })
				await wrapper.setProps({ nvidiaInstall: true })
			}

			it.each([['no_driver'], ['ready'], [undefined]])('is not there for %s', async (state) => {
				await withButton(state ? { state } : null)
				expect(install().exists()).toBe(false)
			})

			it.each([['no_toolkit'], ['not_configured']])('is there for %s, outside the label of the switch', async (state) => {
				await withButton({ state })
				expect(install().exists()).toBe(true)
				expect(install().text()).toBe('Install')
				expect(nv().element.contains(install().element)).toBe(true)
				expect(toggle().element.closest('label').contains(install().element)).toBe(false)
			})

			it('is not there when the core does not have the job', async () => {
				await open({ cards: [nvidiaCard], usable: false, nvidia: { state: 'no_toolkit' } })
				expect(install().exists()).toBe(false)
			})

			it('says so, and does not flip the switch', async () => {
				await withButton({ state: 'no_toolkit' })
				const before = toggle().element.checked
				await install().trigger('click')
				expect(wrapper.emitted('install-nvidia-toolkit')).toHaveLength(1)
				expect(toggle().element.checked).toBe(before)
			})
		})
	})
})
