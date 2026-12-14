// @vitest-environment happy-dom

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { describe, expect, it, vi } from 'vitest'
import i18n from '@/plugins/i18n'
import StartMenu from './StartMenu.vue'

vi.mock('@/assets/lang', () => ({ default: { en_us: { 'Files': 'Fichiers', 'Search the web for “{q}”': 'Search the web for “{q}”' } } }))

const catalog = [
	{ ref: 'jellyfin', title: 'Jellyfin', kind: 'app', icon: '/j.png' },
	{ ref: 'frigate', title: 'Frigate', kind: 'app', icon: '/f.png' },
	{ ref: 'tool:files', title: 'Files', kind: 'tool', icon: '/files.svg' },
]

function start(extra = {}) {
	const push = vi.fn()
	const commit = vi.fn()
	const wrapper = mount(StartMenu, {
		props: { catalog, pinned: ['jellyfin', 'tool:files'], username: 'anna', ...extra },
		attachTo: document.body,
		global: { plugins: [Buefy, i18n], mocks: { $router: { push }, $store: { commit } } },
	})
	return { wrapper, push, commit }
}

describe('the Start menu', () => {
	it('shows the pinned apps first, and every app below', () => {
		const { wrapper } = start()
		expect(wrapper.findAll('.dk-start-pinned .dk-start-app-name').map(n => n.text())).toEqual(['Jellyfin', 'Fichiers'])
		expect(wrapper.findAll('.dk-start-all .dk-start-app-name').map(n => n.text())).toEqual(['Fichiers', 'Frigate', 'Jellyfin'])
		wrapper.unmount()
	})

	// the account, the desktop's file and the power button on one line, the three worded actions under
	// them: on a single line the account was squeezed under its own picture and the words wrapped
	it('lays the footer out on two lines, in the order Tab goes', () => {
		const { wrapper } = start({ owner: true })
		const parts = wrapper.findAll('.dk-start-foot > *').map(el => el.classes()[0])
		expect(parts).toEqual(['dk-start-account', 'dk-start-export', 'dk-start-import', 'dk-start-power', 'dk-start-foot-break', 'dk-start-settings', 'dk-start-classic', 'dk-start-signout'])
		wrapper.unmount()
	})

	it('puts the focus in its search box', () => {
		const { wrapper } = start()
		expect(document.activeElement).toBe(wrapper.find('input').element)
		wrapper.unmount()
	})

	it('narrows the list as one types, and opens the first result with Enter', async () => {
		const { wrapper } = start()
		await wrapper.find('input').setValue('fri')
		expect(wrapper.findAll('.dk-start-results .dk-start-app-name').map(n => n.text())).toEqual(['Frigate'])
		await wrapper.find('input').trigger('keydown', { key: 'Enter' })
		expect(wrapper.emitted('open')[0][0].ref).toBe('frigate')
		wrapper.unmount()
	})

	it('signs out as the account panel does, the default wallpaper back for the login page', async () => {
		const { wrapper, push, commit } = start()
		await wrapper.find('button.dk-start-signout').trigger('click')
		expect(commit).toHaveBeenCalledWith('SET_DEFAULT_WALLPAPER')
		expect(push).toHaveBeenCalledWith('/logout')
		wrapper.unmount()
	})

	it('closes on Escape', async () => {
		const { wrapper } = start()
		await wrapper.find('.dk-start').trigger('keydown', { key: 'Escape' })
		expect(wrapper.emitted('close')).toHaveLength(1)
		wrapper.unmount()
	})

	it('goes back to the Classic dashboard', async () => {
		const { wrapper } = start()
		await wrapper.find('button.dk-start-classic').trigger('click')
		expect(wrapper.emitted('leave')).toHaveLength(1)
		wrapper.unmount()
	})

	it('opens the dashboard\'s settings', async () => {
		const { wrapper } = start()
		await wrapper.find('button.dk-start-settings').trigger('click')
		expect(wrapper.emitted('settings')).toHaveLength(1)
		wrapper.unmount()
	})

	it('finds a tool by its name in the account\'s language', async () => {
		const { wrapper } = start()
		await wrapper.find('input').setValue('fich')
		expect(wrapper.findAll('.dk-start-results .dk-start-app-name').map(n => n.text())).toEqual(['Fichiers'])
		wrapper.unmount()
	})

	it('finds the desktop\'s own actions too', async () => {
		const { wrapper } = start()
		await wrapper.find('input').setValue('wallp')
		const action = wrapper.findAll('.dk-start-action').find(row => row.text().includes('Change wallpaper'))
		await action.trigger('click')
		expect(wrapper.emitted('action')[0]).toEqual(['wallpaper'])
		wrapper.unmount()
	})

	it('does not search while an input method is composing', async () => {
		const { wrapper } = start()
		await wrapper.find('input').setValue('fri')
		await wrapper.find('input').trigger('keydown', { key: 'Enter', isComposing: true })
		await wrapper.find('input').trigger('keydown', { key: 'Enter', keyCode: 229 })
		expect(wrapper.emitted('open')).toBeUndefined()
		wrapper.unmount()
	})

	it('offers a web search for what it cannot find, with the account\'s search engine', async () => {
		const { wrapper } = start({ searchEngine: 'https://duckduckgo.com/?q=' })
		await wrapper.find('input').setValue('weather paris')
		await wrapper.find('input').trigger('keydown', { key: 'Enter' })
		expect(wrapper.emitted('web')[0]).toEqual(['https://duckduckgo.com/?q=weather%20paris'])
		wrapper.unmount()
	})

	it('starts with what was typed on the desktop', () => {
		const { wrapper } = start({ initialQuery: 'j' })
		expect(wrapper.find('input').element.value).toBe('j')
		wrapper.unmount()
	})

	it('lets this device have bigger text, more contrast or a lighter desktop', async () => {
		const { wrapper } = start({ look: { biggerText: false, highContrast: false, light: 'auto' } })
		await wrapper.find('input[name="dk-bigger-text"]').setValue(true)
		expect(wrapper.emitted('look')[0][0]).toMatchObject({ biggerText: true })
		await wrapper.find('select[name="dk-light"]').setValue('on')
		expect(wrapper.emitted('look')[1][0]).toMatchObject({ light: 'on' })
		wrapper.unmount()
	})

	it('exports and imports the desktop', async () => {
		const { wrapper } = start()
		await wrapper.find('button.dk-start-export').trigger('click')
		await wrapper.find('button.dk-start-import').trigger('click')
		expect(wrapper.emitted('exportDesktop')).toHaveLength(1)
		expect(wrapper.emitted('importDesktop')).toHaveLength(1)
		wrapper.unmount()
	})

	it('says that Enter will search the web when nothing matches', async () => {
		const { wrapper } = start()
		await wrapper.find('input').setValue('zzzzzz')
		expect(wrapper.find('.dk-start-nomatch').text()).not.toBe('')
		wrapper.unmount()
	})

	it('keeps its spoken note in place so the change is announced', async () => {
		const { wrapper } = start()
		await wrapper.find('input').setValue('jel')
		expect(wrapper.find('[aria-live="polite"]').exists()).toBe(true)
		expect(wrapper.find('[aria-live="polite"]').text()).toBe('')
		await wrapper.find('input').setValue('zzzzzz')
		expect(wrapper.find('[aria-live="polite"]').text()).not.toBe('')
		wrapper.unmount()
	})

	it('has its spoken note in place before anything is typed', () => {
		const { wrapper } = start()
		expect(wrapper.find('[aria-live="polite"]').exists()).toBe(true)
		wrapper.unmount()
	})
})

describe('start as a dialog', () => {
	it('keeps the focus inside: Tab from the last control comes back to the first, Shift+Tab the other way', async () => {
		const { wrapper } = start()
		const stops = [...wrapper.element.querySelectorAll('button, input, select, [tabindex]:not([tabindex="-1"])')].filter(el => !el.disabled)
		stops.at(-1).focus()
		await wrapper.trigger('keydown', { key: 'Tab' })
		expect(document.activeElement).toBe(stops[0])
		await wrapper.trigger('keydown', { key: 'Tab', shiftKey: true })
		expect(document.activeElement).toBe(stops.at(-1))
		expect(wrapper.attributes('aria-modal')).toBe('true')
		wrapper.unmount()
	})
})

describe('a short screen', () => {
	it('shrinks the pins before the footer, then scrolls the whole menu', () => {
		const source = readFileSync(resolve(__dirname, 'StartMenu.vue'), 'utf8').replace(/\r\n/g, '\n')
		expect(source).toMatch(/\.dk-start \{[^}]*overflow-y: auto;/)
		expect(source).toMatch(/\.dk-start-pinned \{[^}]*flex: 0 1 auto;[^}]*min-height: 0;/)
	})
})

describe('the no-match message', () => {
	it('stays rendered when empty, collapsed without display: none', () => {
		const source = readFileSync(resolve(__dirname, 'StartMenu.vue'), 'utf8').replace(/\r\n/g, '\n')
		const empty = source.match(/\.dk-start-nomatch:empty \{([^}]*)\}/)
		expect(empty).not.toBeNull()
		expect(empty[1]).not.toMatch(/display:\s*none/)
		expect(source).toMatch(/<p aria-live="polite" class="dk-start-nomatch">/)
	})
})
