// @vitest-environment happy-dom

import { mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { describe, expect, it, vi } from 'vitest'
import DiscordInvite from '@/components/DiscordInvite.vue'
import i18n from '@/plugins/i18n'

vi.mock('@/assets/lang', () => ({ default: { en_us: {} } }))

describe('discord invitation', () => {
	it('links to the server, and both the link and the cross close it', async () => {
		const wrapper = mount(DiscordInvite, { global: { plugins: [Buefy, i18n] } })
		const link = wrapper.find('a')
		expect(link.attributes('href')).toBe('https://discord.gg/DfPBChsQJs')
		expect(link.attributes('target')).toBe('_blank')
		expect(link.attributes('rel')).toContain('noopener')

		await link.trigger('click')
		await wrapper.find('.discord-invite-close').trigger('click')
		expect(wrapper.emitted('close')).toHaveLength(2)
		wrapper.unmount()
	})
})
