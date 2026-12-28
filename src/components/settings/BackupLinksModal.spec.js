// @vitest-environment happy-dom

import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { afterEach, describe, expect, it, vi } from 'vitest'
import i18n from '@/plugins/i18n'
import { isGateway, lastStop, linkChoices, withoutEmpty } from './backupLinks.js'
import BackupLinksModal from './BackupLinksModal.vue'

// the sentences with a name in them, as en_US.json has them: $t leaves a missing key uninterpolated
vi.mock('@/assets/lang', async () => {
	const { default: en } = await import('../../assets/lang/en_US.json')
	return { default: { en_us: en } }
})

const APPS = [{ name: 'redis', title: 'Redis' }, { name: 'freshrss', title: 'FreshRSS' }, { name: 'npm', title: 'nginx-proxy-manager' }, { name: 'caddy', title: 'Caddy' }]
const answer = links => Promise.resolve({ data: { data: { links } } })

let wrapper

async function open(backup, runs = []) {
	wrapper = mount(BackupLinksModal, {
		props: { apps: APPS, runs },
		global: { plugins: [Buefy, i18n], mocks: { $api: { backup }, $buefy: { toast: { open() {} } } } },
	})
	await flushPromises()
}

const saveButton = () => wrapper.findAll('button').find(b => b.text() === 'Save')
const box = title => wrapper.findAll('.b-checkbox').find(b => b.text() === title)?.find('input')

describe('the apps stopped along with another', () => {
	afterEach(() => wrapper?.unmount())

	it('shows the links of an app, never the app itself, and saves what was changed', async () => {
		const saveStopWith = vi.fn(() => answer({}))
		await open({ getStopWith: () => answer({ redis: ['freshrss'] }), saveStopWith })

		expect(wrapper.find('select').element.value).toBe('redis')
		expect(box('Redis')).toBeUndefined()
		expect(box('FreshRSS').element.checked).toBe(true)

		await box('FreshRSS').setValue(false)
		await wrapper.find('select').setValue('freshrss')
		await box('Redis').setValue(true)
		await saveButton().trigger('click')
		await flushPromises()

		// an app linked to none is no entry
		expect(saveStopWith).toHaveBeenCalledWith({ freshrss: ['redis'] })
		expect(wrapper.emitted('close')).toHaveLength(1)
	})

	it('shows an app that is gone, so it can be taken out', async () => {
		await open({ getStopWith: () => answer({ redis: ['submaker'] }) })

		expect(box('submaker').element.checked).toBe(true)
	})

	it.each([
		['the box refused', () => Promise.reject(new Error('Network Error'))],
		['the answer holds no list', () => Promise.resolve({ data: { data: null } })],
	])('cannot save over links that did not load: %s', async (_, getStopWith) => {
		await open({ getStopWith })

		expect(wrapper.text()).toContain('The linked apps could not be loaded')
		expect(wrapper.find('select').exists()).toBe(false)
		expect(saveButton().element.disabled).toBe(true)
	})

	it('stays open with the reason when the box refuses the save', async () => {
		const refusal = { response: { data: { message: 'at most 500 apps' } } }
		await open({ getStopWith: () => answer({}), saveStopWith: () => Promise.reject(refusal) })
		await saveButton().trigger('click')
		await flushPromises()

		expect(wrapper.text()).toContain('at most 500 apps')
		expect(wrapper.emitted('close')).toBeUndefined()
	})

	it('warns about a proxy, and says how long the last copy took', async () => {
		const runs = [{ app: 'redis', containers_stopped: 1, started_at: '2026-12-10T03:00:00Z', finished_at: '2026-12-10T03:02:00Z' }]
		await open({ getStopWith: () => answer({ redis: ['freshrss'] }) }, runs)

		expect(wrapper.text()).toContain('The last copy that stopped Redis took 2 min')
		expect(wrapper.text()).not.toContain('is cut off')
		await box('Caddy').setValue(true)
		expect(wrapper.text()).toContain('Caddy: what is reached through it')
	})
})

describe('the rules of the linked apps', () => {
	it('lists the apps, then those only a link names', () => {
		expect(linkChoices([{ name: 'redis', title: 'Redis' }], { redis: ['gone'], old: ['redis'] }).map(app => app.name)).toEqual(['redis', 'gone', 'old'])
	})

	it('drops an app linked to none', () => {
		expect(withoutEmpty({ redis: [], blog: ['db'] })).toEqual({ blog: ['db'] })
	})

	it('takes the duration of a copy that stopped the app, not of one that failed or stopped nothing', () => {
		const run = extra => ({ app: 'redis', containers_stopped: 1, started_at: '2026-12-10T03:00:00Z', finished_at: '2026-12-10T03:00:30Z', ...extra })
		expect(lastStop([run({ error: 'x', finished_at: '2026-12-10T04:00:00Z' }), run({ containers_stopped: 0 }), run({ restore: true }), run()], 'redis')).toBe(30000)
		expect(lastStop([run()], 'blog')).toBe(null)
		expect(lastStop([run({ finished_at: undefined })], 'redis')).toBe(null)
	})

	it('knows the usual proxies and tunnels', () => {
		expect(['cloudflared', 'nginx-proxy-manager', 'traefik', 'tailscale'].every(isGateway)).toBe(true)
		expect(isGateway('freshrss')).toBe(false)
	})
})
