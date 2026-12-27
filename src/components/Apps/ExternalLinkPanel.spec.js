// @vitest-environment happy-dom

import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { describe, expect, it, vi } from 'vitest'
import { linkSaved } from '@/service/linkMonitors'
import ExternalLinkPanel from './ExternalLinkPanel.vue'
import '@/plugins/vee-validate'

vi.mock('@/service/linkMonitors', () => ({ linkSaved: vi.fn() }))

// CasaOS#320: the address of a link is checked when it is saved, and saved completed, with no state
function panel(links = [], props = {}) {
	const saveLinkAppDetail = vi.fn(() => Promise.resolve({ data: { success: 200, data: [] } }))
	const wrapper = mount(ExternalLinkPanel, {
		attachTo: document.body,
		props,
		global: {
			plugins: [Buefy],
			mocks: {
				$t: key => key,
				$store: { state: { networkStorage: [] } },
				$api: { users: { saveLinkAppDetail, getLinkAppDetail: () => Promise.resolve({ data: { data: links } }) } },
			},
		},
	})
	return { wrapper, saveLinkAppDetail }
}

async function submit(wrapper, address, name = 'Docs') {
	wrapper.vm.hostname = address
	wrapper.vm.name = name
	await wrapper.vm.$nextTick()
	await wrapper.find('footer button').trigger('click')
	await flushPromises()
}

describe('the external link panel', () => {
	it('saves a link without a scheme completed, and without a state', async () => {
		const { wrapper, saveLinkAppDetail } = panel()

		await submit(wrapper, ' 192.168.1.1:5000 ')

		expect(JSON.parse(saveLinkAppDetail.mock.calls[0][0])).toEqual([{ hostname: 'http://192.168.1.1:5000', name: 'Docs', icon: '', app_type: 'LinkApp' }])
		wrapper.unmount()
	})

	it('saves nothing for an address that is not a web address, and says so', async () => {
		for (const bad of ['http://', 'javascript:alert(1)', 'data:text/html,x', 'ftp://host']) {
			const { wrapper, saveLinkAppDetail } = panel()

			await submit(wrapper, bad)

			expect(saveLinkAppDetail, bad).not.toHaveBeenCalled()
			expect(wrapper.text(), bad).toContain('An address starts with http:// or https://')
			expect(wrapper.vm.isLoading, bad).toBe(false)
			wrapper.unmount()
		}
	})

	it('keeps the id of the link’s address monitor, and moves the monitor when the address changes', async () => {
		const link = { hostname: 'http://nas:5000', name: 'Docs', icon: '', app_type: 'LinkApp', monitor_id: 'n1' }
		const { wrapper, saveLinkAppDetail } = panel([{ ...link }])

		await submit(wrapper, 'http://nas:6000')

		expect(JSON.parse(saveLinkAppDetail.mock.calls[0][0])[0].monitor_id).toBe('n1')
		expect(linkSaved).toHaveBeenCalledWith(expect.anything(), link, { ...link, hostname: 'http://nas:6000' })
		expect(wrapper.emitted('close')).toBeTruthy()
		wrapper.unmount()
	})

	const nas = { hostname: 'http://nas:5000', name: 'Nas', icon: '', app_type: 'LinkApp', monitor_id: 'n1' }

	it('renames a link: the name it is known by stays, with its place and its monitor', async () => {
		const { wrapper, saveLinkAppDetail } = panel([{ ...nas }], { linkName: 'Nas', linkHost: nas.hostname })

		await submit(wrapper, nas.hostname, ' My NAS ')

		const renamed = { ...nas, label: 'My NAS' }
		expect(JSON.parse(saveLinkAppDetail.mock.calls[0][0])).toEqual([renamed])
		expect(linkSaved).toHaveBeenLastCalledWith(expect.anything(), nas, renamed)
		wrapper.unmount()
	})

	it('opens on the new name, and drops it when the first one comes back', async () => {
		const { wrapper, saveLinkAppDetail } = panel([{ ...nas, label: 'My NAS' }], { linkName: 'Nas', linkLabel: 'My NAS', linkHost: nas.hostname })
		expect(wrapper.vm.name).toBe('My NAS')

		await submit(wrapper, nas.hostname, 'Nas')

		expect(JSON.parse(saveLinkAppDetail.mock.calls[0][0])).toEqual([nas])
		wrapper.unmount()
	})

	it('adds a link under the first name of a renamed one without touching that one', async () => {
		const renamed = { ...nas, label: 'My NAS' }
		const { wrapper, saveLinkAppDetail } = panel([{ ...renamed }])

		await submit(wrapper, 'http://other', 'Nas')

		expect(JSON.parse(saveLinkAppDetail.mock.calls[0][0])).toEqual([renamed, { hostname: 'http://other', name: 'Nas (2)', label: 'Nas', icon: '', app_type: 'LinkApp' }])
		wrapper.unmount()
	})

	it('changes the link known by the name typed, not one renamed to it, and none of several', async () => {
		const asWiki = { ...nas, label: 'Wiki' }
		const wiki = { hostname: 'http://wiki', name: 'Wiki', icon: '', app_type: 'LinkApp' }
		const first = panel([{ ...asWiki }, { ...wiki }])
		await submit(first.wrapper, 'http://wiki2', 'Wiki')
		expect(JSON.parse(first.saveLinkAppDetail.mock.calls[0][0])).toEqual([asWiki, { ...wiki, hostname: 'http://wiki2' }])
		first.wrapper.unmount()

		const both = [asWiki, { ...wiki, name: 'Docs', label: 'Wiki' }]
		const second = panel(both.map(link => ({ ...link })))
		await submit(second.wrapper, 'http://wiki2', 'Wiki')
		expect(JSON.parse(second.saveLinkAppDetail.mock.calls[0][0])).toEqual([...both, { ...wiki, hostname: 'http://wiki2' }])
		second.wrapper.unmount()
	})

	it('keeps the name a link is known by when it was deleted in another tab meanwhile', async () => {
		const { wrapper, saveLinkAppDetail } = panel([], { linkName: 'Nas', linkLabel: 'My NAS', linkHost: nas.hostname })
		await submit(wrapper, nas.hostname, 'My NAS')
		expect(JSON.parse(saveLinkAppDetail.mock.calls[0][0])).toEqual([{ hostname: nas.hostname, name: 'Nas', label: 'My NAS', icon: '', app_type: 'LinkApp' }])
		wrapper.unmount()
	})

	it('drops the state an older dashboard saved when the link is edited', async () => {
		const { wrapper, saveLinkAppDetail } = panel([{ hostname: '//nas:5000', name: 'Docs', icon: '', app_type: 'LinkApp', status: 'running' }])

		await submit(wrapper, '//nas:6000')

		expect(JSON.parse(saveLinkAppDetail.mock.calls[0][0])).toEqual([{ hostname: 'http://nas:6000', name: 'Docs', icon: '', app_type: 'LinkApp' }])
		wrapper.unmount()
	})
})
