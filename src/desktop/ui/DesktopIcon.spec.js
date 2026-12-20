// @vitest-environment happy-dom

import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { createI18n } from 'vue-i18n'
import DesktopIcon from './DesktopIcon.vue'

const i18n = createI18n({ legacy: true, locale: 'en_us', missingWarn: false, fallbackWarn: false, messages: { en_us: {} } })
const app = { ref: 'jellyfin', title: 'Jellyfin', kind: 'app', status: 'running', url: 'http://box:8096/', icon: '', raw: {} }
const icon = props => mount(DesktopIcon, { props: { app, ...props }, global: { plugins: [i18n] } })

describe('the icon of a watched link', () => {
	const link = { ref: 'link:nas', title: 'Nas', kind: 'link', status: 'running', url: 'http://nas/', icon: '', raw: {} }

	it('says its state by a dot and in words, and unreachable without the color too', () => {
		const up = icon({ app: link, badge: { kind: 'link-ok', said: 'Online' } })
		expect(up.find('.dk-badge.is-link-ok').exists()).toBe(true)
		expect(up.attributes('title')).toBe('Nas: Online')
		expect(up.find('.dk-icon-badge-words').text()).toBe('Online')
		const down = icon({ app: link, badge: { kind: 'link-danger', said: 'Unreachable' } })
		expect(down.find('.dk-badge.is-link-danger').text()).toBe('!')
		const warning = icon({ app: link, badge: { kind: 'link-warning', said: 'Answered 500' } })
		expect(warning.find('.dk-badge.is-link-warning').text()).toBe('?')
	})
})

describe('an icon of an app that opens in a new tab', () => {
	it('carries the arrow, and says so in its hint and to a screen reader', () => {
		const wrapper = icon({ tab: true })
		expect(wrapper.find('.dk-tab-mark').exists()).toBe(true)
		expect(wrapper.attributes('title')).toBe('Jellyfin: Opens in a new tab')
		expect(wrapper.text()).toContain('Opens in a new tab')
	})

	it('carries none when the app opens in a window', () => {
		const wrapper = icon()
		expect(wrapper.find('.dk-tab-mark').exists()).toBe(false)
		expect(wrapper.attributes('title')).toBe('Jellyfin')
	})
})
