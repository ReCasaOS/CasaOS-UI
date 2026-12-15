// @vitest-environment happy-dom

import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import i18n from '@/plugins/i18n'
import NoticeBell from './NoticeBell.vue'

vi.mock('@/assets/lang', () => ({ default: { en_us: { '{app} stopped': '{app} stopped' } } }))

function bell({ owner = true } = {}) {
	const notices = {
		list: [{ id: '1', kind: 'app-stopped', subject: 'jellyfin', words: '{app} stopped', params: { app: 'Jellyfin' }, level: 'warn', at: Date.now() - 60000, count: 2 }],
		unread: 1,
		markRead: vi.fn(),
	}
	const wrapper = mount(NoticeBell, { props: { notices, owner }, attachTo: document.body, global: { plugins: [i18n] } })
	return { wrapper, notices }
}

describe('the bell', () => {
	it('says how many notices are new', () => {
		const { wrapper } = bell()
		expect(wrapper.find('.dk-bell-count').text()).toBe('1')
		wrapper.unmount()
	})

	it('opens the list, marks it read and says each thing in words', async () => {
		const { wrapper, notices } = bell()
		await wrapper.find('button.dk-bell-btn').trigger('click')
		expect(notices.markRead).toHaveBeenCalled()
		expect(wrapper.find('.dk-bell-list').text()).toContain('Jellyfin stopped')
		expect(wrapper.find('.dk-bell-list').text()).toContain('×2')
		wrapper.unmount()
	})

	it('still shows a notice whose time was saved wrong, without its time', async () => {
		const { wrapper, notices } = bell()
		notices.list.push({ id: '2', kind: 'x', subject: 'y', words: '{app} stopped', params: { app: 'Frigate' }, level: 'warn', at: 'not a time', count: 1 })
		await wrapper.find('button.dk-bell-btn').trigger('click')
		expect(wrapper.find('.dk-bell-list').text()).toContain('Frigate stopped')
		expect(wrapper.findAll('.dk-bell-list time')).toHaveLength(1)
		wrapper.unmount()
	})

	it('leads an owner to the alert settings, where Telegram is set up', async () => {
		const { wrapper } = bell()
		await wrapper.find('button.dk-bell-btn').trigger('click')
		await wrapper.find('button.dk-bell-settings').trigger('click')
		expect(wrapper.emitted('alertSettings')).toHaveLength(1)
		wrapper.unmount()
	})

	it('leads an owner from a notice to its window, and nobody else', async () => {
		for (const owner of [true, false]) {
			const { wrapper, notices } = bell({ owner })
			notices.list.push({ id: '3', kind: 'backup-failed', subject: 'z', words: '{app} stopped', params: { app: 'Frigate' }, level: 'bad', at: Date.now(), count: 1 })
			await wrapper.find('button.dk-bell-btn').trigger('click')
			const links = wrapper.findAll('button.dk-bell-open')
			expect(links).toHaveLength(owner ? 1 : 0)
			if (owner) {
				await links[0].trigger('click')
				expect(wrapper.emitted('open')).toEqual([['backup-failed']])
			}
			wrapper.unmount()
		}
	})

	it('has no alert settings for other accounts', async () => {
		const { wrapper } = bell({ owner: false })
		await wrapper.find('button.dk-bell-btn').trigger('click')
		expect(wrapper.find('button.dk-bell-settings').exists()).toBe(false)
		wrapper.unmount()
	})
})
