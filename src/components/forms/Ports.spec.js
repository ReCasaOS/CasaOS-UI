// @vitest-environment happy-dom
/* eslint-disable no-template-curly-in-string -- compose references (`${API_PORT:-8000}`) are the data here */

import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { describe, expect, it, vi } from 'vitest'
import i18n from '@/plugins/i18n'
import Ports from './Ports.vue'
import '@/plugins/vee-validate'

vi.mock('@/assets/lang', () => ({ default: { en_us: { 'Set by {ref}: change it in the .env': 'Set by {ref}: change it in the .env' } } }))

describe('ports', () => {
	// ReCasaOS/CasaOS#91: the blur handler read el._value, which Vue 2's v-model set and
	// Vue 3 never does, so a host port typed by hand was dropped and the field stayed red.
	it('keeps the host port typed in the field', async () => {
		const items = [{ target: 3001, published: '3001', host_ip: '', protocol: 'tcp' }]
		const wrapper = mount(Ports, {
			props: { modelValue: items, showHostPost: true },
			global: { plugins: [Buefy, i18n] },
		})

		const host = wrapper.find('input')
		await host.setValue('12345')
		await host.trigger('blur')
		await flushPromises()

		expect(items[0]).toMatchObject({ published: '12345', host_ip: '' })
		wrapper.unmount()
	})

	// ReCasaOS/CasaOS#285: the box shows the number a container port written `${API_PORT:-8000}`
	// stands for and writes the reference back, so the number is not editable and says why
	it('locks a container port the compose file writes as a reference', async () => {
		const kept = { 'target': 8582, 'published': '${API_PORT:-8000}', 'protocol': 'tcp', 'x-casaos-target': { written: '${API_PORT:-8000}', shown: 8582 } }
		const items = [kept, { target: 91, published: '9001', host_ip: '', protocol: 'tcp' }]
		const wrapper = mount(Ports, {
			props: { modelValue: items, showHostPost: true },
			global: { plugins: [Buefy, i18n] },
		})
		await flushPromises()

		const inputs = wrapper.findAll('input')
		expect(inputs[1].element.disabled).toBe(true) // the kept row's container port
		expect(inputs[3].element.disabled).toBe(false)
		expect(wrapper.text()).toContain('Set by ${API_PORT:-8000}: change it in the .env')
		expect(items[0]['x-casaos-target']).toEqual({ written: '${API_PORT:-8000}', shown: 8582 })
		wrapper.unmount()
	})
})
