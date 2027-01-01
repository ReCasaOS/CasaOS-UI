// @vitest-environment happy-dom

import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { h } from 'vue'
import en from '@/assets/lang/en_US.json'
import fr from '@/assets/lang/fr_FR.json'
import AlertsModal from './AlertsModal.vue'

// GET /v1/sys/alerts as the core answers it: never a URL.
function view(fields = {}) {
	return {
		channels: [
			{ id: 'a', name: 'Phone', service: 'ntfy', host: 'ntfy.sh' },
			{ id: 'b', name: 'Mail', service: 'smtp', host: 'smtp.example.com' },
		],
		categories: { backups: true, disks: true, updates: true, apps: true, fleet: true },
		disk_threshold: 90,
		last_failure: null,
		...fields,
	}
}
const answer = data => vi.fn(() => Promise.resolve({ data: { success: 200, data } }))

// sys: the slice of $api.sys the test drives; the dialogs confirm at once.
async function open(sys) {
	const buefy = {
		dialog: {
			prompt: vi.fn(options => options.onConfirm('Mobile')),
			confirm: vi.fn(options => options.onConfirm()),
		},
	}
	const wrapper = mount(AlertsModal, {
		global: {
			mocks: {
				$t: (key, params) => (params ? key.replace(/\{(\w+)\}/g, (_, k) => params[k]) : key),
				$api: { sys: { getAlerts: answer(view()), setAlerts: answer({}), ...sys } },
				$buefy: buefy,
			},
			// The failure's words are what is checked, so its stub keeps them.
			stubs: {
				'b-button': true,
				'b-field': true,
				'b-checkbox': true,
				'b-input': true,
				'b-select': true,
				'b-loading': true,
				'b-message': { render() { return h('div', this.$slots.default()) } },
			},
		},
	})
	await flushPromises()
	return wrapper
}

describe('the alerts dialog', () => {
	it('lists each channel by name, service and host', async () => {
		const wrapper = await open({})

		expect(wrapper.text()).toContain('Phone')
		expect(wrapper.text()).toContain('ntfy · ntfy.sh')
		expect(wrapper.text()).toContain('Mail')
		// the service by the form's name, not the URL's scheme
		expect(wrapper.text()).toContain('E-mail · smtp.example.com')
		expect(wrapper.text()).not.toContain('smtp ·')
	})

	it('names telegram once: its host is the service itself', async () => {
		const wrapper = await open({ getAlerts: answer(view({ channels: [{ id: 'c', name: 'Family', service: 'telegram', host: 'telegram' }] })) })

		expect(wrapper.text()).toContain('Telegram')
		expect(wrapper.text()).not.toContain('·')
	})

	it('shows a spinner until the core answers, and a translated failure without the empty state', async () => {
		let fail
		const wrapper = await open({
			getAlerts: vi.fn(() => new Promise((_, reject) => {
				fail = reject
			})),
		})

		expect(wrapper.find('b-loading-stub').attributes('model-value')).toBe('true')

		fail(new Error('Request failed with status code 502'))
		await flushPromises()

		expect(wrapper.text()).toContain('Alerts could not be loaded: Request failed with status code 502')
		expect(wrapper.text()).not.toContain('No channel yet')
		expect(wrapper.find('b-loading-stub').attributes('model-value')).toBe('false')
	})

	it('says nothing is sent without a channel', async () => {
		const wrapper = await open({ getAlerts: answer(view({ channels: null })) })

		expect(wrapper.text()).toContain('No channel yet: nothing is sent. Add one below.')
	})

	it('renames a channel by its id, and its stored URL stays', async () => {
		const setAlerts = answer({})
		const getAlerts = answer(view())
		const wrapper = await open({ setAlerts, getAlerts })

		await wrapper.vm.rename(wrapper.vm.view.channels[0])
		await flushPromises()

		expect(setAlerts).toHaveBeenCalledWith({ channels: [{ id: 'a', name: 'Mobile' }, { id: 'b', name: 'Mail' }] })
		// then what the core says it now is
		expect(getAlerts).toHaveBeenCalledTimes(2)
	})

	it('removes a channel and keeps the others by id', async () => {
		const setAlerts = answer({})
		const wrapper = await open({ setAlerts })

		await wrapper.vm.remove(wrapper.vm.view.channels[1])
		await flushPromises()

		expect(setAlerts).toHaveBeenCalledWith({ channels: [{ id: 'a', name: 'Phone' }] })
	})

	it('adds a channel from the guided form, and does not keep the URL', async () => {
		const setAlerts = answer({})
		const added = view({ channels: [...view().channels, { id: 'c', name: 'Laptop', service: 'ntfy', host: 'ntfy.sh' }] })
		const getAlerts = vi.fn()
			.mockImplementationOnce(answer(view()))
			.mockImplementation(answer(added))
		const wrapper = await open({ setAlerts, getAlerts })

		wrapper.vm.draft.name = 'Laptop'
		wrapper.vm.draft.values.topic = 'my-box'
		expect(wrapper.vm.draftURL).toBe('ntfy://ntfy.sh/my-box')
		await wrapper.vm.add()
		await flushPromises()

		expect(setAlerts).toHaveBeenCalledWith({
			channels: [{ id: 'a', name: 'Phone' }, { id: 'b', name: 'Mail' }, { name: 'Laptop', url: 'ntfy://ntfy.sh/my-box' }],
		})
		expect(wrapper.vm.draft.name).toBe('')
		expect(wrapper.vm.draft.values.topic).toBe('')
		expect(wrapper.vm.view.channels.map(channel => channel.name)).toEqual(['Phone', 'Mail', 'Laptop'])
		expect(wrapper.text()).not.toContain('ntfy://')
	})

	it('keeps the form and the list when the core refuses the URL', async () => {
		const refused = Object.assign(new Error('400'), { response: { data: { message: 'unknown service "foo"' } } })
		const wrapper = await open({ setAlerts: vi.fn(() => Promise.reject(refused)) })

		wrapper.vm.pick('url')
		wrapper.vm.draft.name = 'Other'
		wrapper.vm.draft.values.url = 'foo://bar'
		await wrapper.vm.add()
		await flushPromises()

		expect(wrapper.text()).toContain('unknown service "foo"')
		expect(wrapper.vm.draft.values.url).toBe('foo://bar')
		expect(wrapper.vm.view.channels).toEqual(view().channels)
	})

	it('tests one channel and says how it went', async () => {
		const testAlerts = vi.fn()
			.mockImplementationOnce(answer([{ id: 'a', ok: true, error: '' }]))
			.mockImplementationOnce(answer([{ id: 'b', ok: false, error: 'dial tcp: i/o timeout' }]))
		const wrapper = await open({ testAlerts })

		await wrapper.vm.test(wrapper.vm.view.channels[0])
		await wrapper.vm.test(wrapper.vm.view.channels[1])

		expect(testAlerts).toHaveBeenNthCalledWith(1, { channel_id: 'a' })
		expect(testAlerts).toHaveBeenNthCalledWith(2, { channel_id: 'b' })
		expect(wrapper.text()).toContain('Sent')
		expect(wrapper.text()).toContain('Not sent: dial tcp: i/o timeout')
	})

	// The fields are stubs without their slots: a row is counted, and the rows' keys are read from the dialog.
	const rows = wrapper => wrapper.findAll('b-field-stub.mb-2')
	const RESOURCES = 'A container or a virtual machine uses too much processor or memory, or a virtual machine crashes'

	it('shows the resources category only when the core sends that key, and sends it', async () => {
		const setAlerts = answer({})
		const wrapper = await open({
			getAlerts: answer(view({ categories: { backups: true, disks: true, updates: true, apps: true, resources: true, fleet: true } })),
			setAlerts,
		})

		expect(rows(wrapper)).toHaveLength(6)
		expect(wrapper.vm.shownCategories.map(c => c.key)).toContain('resources')
		expect(wrapper.vm.shownCategories.find(c => c.key === 'resources').label).toBe(RESOURCES)

		await wrapper.vm.save({ categories: { ...wrapper.vm.view.categories, resources: false } })
		expect(setAlerts).toHaveBeenLastCalledWith({ categories: { backups: true, disks: true, updates: true, apps: true, resources: false, fleet: true } })
	})

	it('shows no resources row for a core that does not know the category', async () => {
		const wrapper = await open({})

		expect(rows(wrapper)).toHaveLength(5)
		expect(wrapper.vm.shownCategories.map(c => c.key)).not.toContain('resources')
	})

	it('lists the fleet category, labelled Fleet, only when the core knows it', async () => {
		const wrapper = await open({})
		expect(wrapper.vm.shownCategories.find(c => c.key === 'fleet').label).toBe('Fleet')
		const older = await open({ getAlerts: answer(view({ categories: { backups: true, disks: true, updates: true, apps: true } })) })
		expect(rows(older)).toHaveLength(4)
		expect(older.vm.shownCategories.map(c => c.key)).not.toContain('fleet')
	})

	it('lists the app updates and cleanup categories only when the core knows them (#170)', async () => {
		const wrapper = await open({ getAlerts: answer(view({ categories: { 'backups': true, 'disks': true, 'updates': true, 'apps': true, 'fleet': true, 'app-updates': true, 'cleanup': false } })) })
		expect(rows(wrapper)).toHaveLength(7)
		expect(wrapper.vm.shownCategories.map(c => c.key)).toEqual(expect.arrayContaining(['app-updates', 'cleanup']))
		const older = await open({})
		expect(older.vm.shownCategories.map(c => c.key)).not.toContain('app-updates')
		expect(older.vm.shownCategories.map(c => c.key)).not.toContain('cleanup')
	})

	it('lists the vulnerabilities category only when the core knows it', async () => {
		const wrapper = await open({ getAlerts: answer(view({ categories: { backups: true, disks: true, updates: true, apps: true, vulnerabilities: true } })) })
		expect(rows(wrapper)).toHaveLength(5)
		expect(wrapper.vm.shownCategories.find(c => c.key === 'vulnerabilities').label).toBe('A critical vulnerability, or one that attackers already exploit, in an app that has an update')
		const older = await open({})
		expect(older.vm.shownCategories.map(c => c.key)).not.toContain('vulnerabilities')
	})

	it('sends a category or the threshold alone, and goes back when refused', async () => {
		const setAlerts = answer({})
		const wrapper = await open({ setAlerts })

		await wrapper.vm.save({ categories: { ...wrapper.vm.view.categories, apps: false } })
		expect(setAlerts).toHaveBeenLastCalledWith({ categories: { backups: true, disks: true, updates: true, apps: false, fleet: true } })

		await wrapper.vm.save({ disk_threshold: 80 })
		expect(setAlerts).toHaveBeenLastCalledWith({ disk_threshold: 80 })

		setAlerts.mockImplementation(() => Promise.reject(new Error('offline')))
		await wrapper.vm.save({ disk_threshold: 70 })
		expect(wrapper.vm.view.disk_threshold).toBe(90)
	})

	it('offers a threshold from 50 to 99 percent', async () => {
		const wrapper = await open({})

		expect(wrapper.vm.thresholds[0]).toBe(50)
		expect(wrapper.vm.thresholds.at(-1)).toBe(99)
	})

	it('shows the last failed send, by the channel\'s name', async () => {
		const at = '2026-09-25T06:00:00Z'
		const wrapper = await open({ getAlerts: answer(view({ last_failure: { at, channel: 'a', error: 'unauthorized' } })) })

		expect(wrapper.text()).toContain(`The last alert to Phone could not be sent (${new Date(at).toLocaleString()}): unauthorized`)
	})
})

describe('the dashboard address of the messages', () => {
	it('is hidden for a core that does not send it', async () => {
		const wrapper = await open({})

		expect(wrapper.text()).not.toContain('Link in the messages')
	})

	it('shows the stored address and saves the one typed, trimmed', async () => {
		const setAlerts = answer({})
		const wrapper = await open({ setAlerts, getAlerts: answer(view({ dashboard_url: 'http://192.168.1.10' })) })

		expect(wrapper.text()).toContain('Link in the messages')
		expect(wrapper.vm.address).toBe('http://192.168.1.10')
		wrapper.vm.address = ' https://nas.example.com '
		await wrapper.vm.saveAddress()

		expect(setAlerts).toHaveBeenCalledWith({ dashboard_url: 'https://nas.example.com' })
	})

	it('keeps an address being typed when another setting is saved, and shows the core\'s form once saved', async () => {
		const getAlerts = vi.fn()
			.mockImplementationOnce(answer(view({ dashboard_url: '' })))
			.mockImplementationOnce(answer(view({ dashboard_url: '', disk_threshold: 80 })))
			.mockImplementation(answer(view({ dashboard_url: 'http://nas.lan' })))
		const wrapper = await open({ getAlerts })

		wrapper.vm.address = 'nas.lan'
		await wrapper.vm.save({ disk_threshold: 80 })
		expect(wrapper.vm.address).toBe('nas.lan')

		await wrapper.vm.saveAddress()
		expect(wrapper.vm.address).toBe('http://nas.lan')
	})

	it('sends one save at a time, and keeps what was typed meanwhile', async () => {
		const setAlerts = answer({})
		const wrapper = await open({ setAlerts, getAlerts: answer(view({ dashboard_url: '' })) })

		wrapper.vm.address = 'nas.lan'
		const first = wrapper.vm.saveAddress()
		wrapper.vm.saveAddress()
		wrapper.vm.address = 'other.lan'
		await first
		await flushPromises()

		expect(setAlerts).toHaveBeenCalledTimes(1)
		expect(wrapper.vm.address).toBe('other.lan')
	})

	it('shows the core\'s refusal and keeps the stored address', async () => {
		const setAlerts = vi.fn(() => Promise.reject(Object.assign(new Error('400'), { response: { data: { message: 'invalid alerts settings: dashboard_url: only http and https are allowed' } } })))
		const wrapper = await open({ setAlerts, getAlerts: answer(view({ dashboard_url: '' })) })

		wrapper.vm.address = 'ftp://nas'
		await wrapper.vm.saveAddress()
		await flushPromises()

		expect(wrapper.text()).toContain('only http and https are allowed')
		expect(wrapper.vm.view.dashboard_url).toBe('')
		// what was typed stays, to be fixed
		expect(wrapper.vm.address).toBe('ftp://nas')
	})
})

describe('the disks\' temperature thresholds', () => {
	it('are hidden for a core that does not send them', async () => {
		const wrapper = await open({})

		expect(wrapper.vm.shownTemps).toEqual([])
	})

	it('show the core\'s values in its bounds and save the one picked', async () => {
		const setAlerts = answer({})
		const wrapper = await open({ setAlerts, getAlerts: answer(view({ disk_temp_hdd: 50, disk_temp_ssd: 70, cpu_temp: 85 })) })

		expect(wrapper.vm.shownTemps.map(temp => [temp.key, temp.range[0], temp.range.at(-1)])).toEqual([['disk_temp_hdd', 35, 70], ['disk_temp_ssd', 40, 90], ['cpu_temp', 60, 105]])
		expect(wrapper.text()).toContain('A hard disk is too hot from')
		await wrapper.vm.save({ disk_temp_ssd: 75 })

		expect(setAlerts).toHaveBeenCalledWith({ disk_temp_ssd: 75 })
	})
})

describe('the alerts dialog\'s words', () => {
	it.each([
		'Alerts',
		'The processor is too hot from (sent with the processor and memory alerts)',
		'Be told on your phone or by e-mail when something needs you: a backup that failed, a disk failing or full, an app that stopped, an update that paused.',
		'The last alert to {channel} could not be sent ({date}): {error}',
		'Channels',
		'No channel yet: nothing is sent. Add one below.',
		'Test',
		'A channel\'s address and its secrets stay on this box and are never shown again: to change them, remove the channel and add it again.',
		'Add a channel',
		'Phone',
		'Add channel',
		'What to send',
		'A backup or a restore fails',
		'A disk is failing, missing or full, or a RAID array lacks a disk',
		'An update fails or pauses, or a new release is out',
		'An app operation fails, or an app stops or keeps restarting',
		'A disk counts as full above',
		'New name for {name}',
		'Remove {name}? Alerts are no longer sent there.',
		'Sent',
		'Not sent: {error}',
		'Alerts could not be loaded: {error}',
		'Link in the messages',
		'Messages end with a link to this dashboard. Leave empty for the address the box picks, or type the one to use: an IP address, a host name or an https address.',
		'A hard disk is too hot from',
		'An SSD or NVMe drive is too hot from',
	])('says "%s" in English and French', (key) => {
		expect(en[key]).toBe(key)
		expect(fr[key]).toBeTruthy()
		expect(fr[key]).not.toBe(key)
		for (const param of key.match(/\{\w+\}/g) || [])
			expect(fr[key]).toContain(param)
	})
})
