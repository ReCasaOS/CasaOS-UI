// @vitest-environment happy-dom

// The entries the menu of an app card offers, by kind of app and by role (CasaOS#273). Written on the
// flat menu before it was grouped: grouping moves entries, it must not add or drop one.
import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { afterEach, describe, expect, it, vi } from 'vitest'
import AppCard from '@/components/Apps/AppCard.vue'
import i18n from '@/plugins/i18n'
import { publicShare } from '@/service/publicShare'
import { vulnScan } from '@/service/vulnScan'

vi.mock('@/components/Logs/entry', async importOriginal => ({ ...await importOriginal(), openLogs: vi.fn(), hasLogs: vi.fn(() => Promise.resolve(true)) }))
vi.mock('@/service/backupStatus', async () => {
	const { reactive } = await import('vue')
	return { backupStatus: reactive({ states: [], ok: false }), refresh: vi.fn(() => Promise.resolve()) }
})
vi.mock('@/service/publicShare', async () => {
	const { reactive } = await import('vue')
	return { publicShare: reactive({ status: null, ok: false }), refresh: vi.fn(() => Promise.resolve()) }
})
vi.mock('@/service/vulnScan', async () => {
	const { reactive } = await import('vue')
	return { vulnScan: reactive({ apps: {}, ok: false }), refresh: vi.fn(() => Promise.resolve()) }
})
// an empty table: $t gives back its key
vi.mock('@/assets/lang', () => ({ default: { en_us: {} } }))

const OWNER = { canWrite: true, isAdmin: true }
const WRITER = { canWrite: true, isAdmin: false }
const READER = { canWrite: false, isAdmin: false }

async function card(item, role, props = {}) {
	const wrapper = mount(AppCard, {
		props: { item: { name: 'syncthing', app_type: 'v2app', status: 'running', title: { en_us: 'Syncthing' }, ...item }, ...props },
		global: {
			plugins: [Buefy, i18n],
			provide: { homeShowFiles: () => {}, openAppStore: () => {} },
			mocks: { $baseIp: 'localhost', $messageBus: () => {}, $store: { getters: { ...role, canReadModule: () => true } } },
		},
		attachTo: document.body,
	})
	await flushPromises()
	return wrapper
}

// every entry that says what it does in words; the restart and power buttons and the Update row are looked at apart
function entries() {
	return [...document.body.querySelectorAll('.dropdown-item button, .dropdown-item a')]
		.filter(el => !el.matches('[data-power], [data-restart], [data-update-toggle]'))
		.map(el => el.textContent.trim())
		.filter(Boolean)
		.sort()
}

function hasPower() {
	return Boolean(document.body.querySelector('[data-power], [data-restart], .gap button'))
}

afterEach(() => {
	document.body.innerHTML = ''
	publicShare.ok = false
	vulnScan.ok = false
	vulnScan.apps = {}
})

describe('the entries of the app menu, by kind of app and role', () => {
	it('gives the owner of a running app every entry it has', async () => {
		publicShare.ok = true
		vulnScan.ok = true
		vulnScan.apps = { syncthing: { critical: 1 } }
		const wrapper = await card({ release_notes: 'https://github.com/x/y/releases', before_update: true }, OWNER, { compact: true })
		expect(entries()).toEqual([
			'Add to favorites',
			'Back up',
			'Check then update',
			'Containers',
			'Delete the copy before the update',
			'Do not check for updates',
			'Go back to the version before',
			'Logs',
			'Open',
			'Recreate',
			'Release notes',
			'Security',
			'Setting',
			'Share on the Internet',
			'Tips',
			'Uninstall',
			'Update without a copy',
		])
		expect(hasPower()).toBe(true)
		wrapper.unmount()
	})

	it('leaves the owner\'s update choices to the owner', async () => {
		const wrapper = await card({ before_update: true }, WRITER)
		expect(entries()).toEqual(['Back up', 'Check then update', 'Containers', 'Logs', 'Open', 'Recreate', 'Setting', 'Tips', 'Uninstall'])
		wrapper.unmount()
	})

	// Open was "Start and open" here: Start now sits beside it, and a click on the card still starts and opens
	it('lets who may write start a stopped app, beside an Open it cannot use yet', async () => {
		const wrapper = await card({ status: 'exited' }, WRITER)
		expect(entries()).toEqual(['Back up', 'Check then update', 'Containers', 'Logs', 'Open', 'Recreate', 'Setting', 'Tips', 'Uninstall'])
		expect(document.querySelector('[data-open]').disabled).toBe(true)
		expect(document.querySelector('[data-restart]').disabled).toBe(true)
		expect(document.querySelector('[data-power]').textContent.trim()).toBe('Start')
		wrapper.unmount()
	})

	it('gives a reader of a running app what only reads', async () => {
		const wrapper = await card({ release_notes: 'https://github.com/x/y/releases' }, READER, { compact: true })
		expect(entries()).toEqual(['Add to favorites', 'Logs', 'Open', 'Release notes'])
		expect(hasPower()).toBe(false)
		wrapper.unmount()
	})

	it('gives a reader of a stopped app no way to start it', async () => {
		const wrapper = await card({ status: 'exited' }, READER)
		expect(entries()).toEqual(['Logs'])
		wrapper.unmount()
	})

	it('offers the rebuild to an app whose images are built on the box', async () => {
		const wrapper = await card({ built: true }, WRITER)
		expect(entries()).toContain('Rebuild images')
		wrapper.unmount()
	})

	it('gives an app built from a repository neither the update checks nor the copy', async () => {
		const wrapper = await card({ before_update: true, built: true, git: { state: 'deployed', new_commits: false, deployed: true } }, OWNER)
		expect(entries()).toEqual(['Back up', 'Check then update', 'Containers', 'Logs', 'Open', 'Recreate', 'Setting', 'Tips', 'Uninstall'])
		wrapper.unmount()
	})

	it('gives an app built from a repository with no container yet its settings and delete alone', async () => {
		let wrapper = await card({ status: '', git: { new_commits: false, state: 'build_failed', deployed: false } }, OWNER, { compact: true })
		expect(entries()).toEqual(['Delete', 'Setting'])
		expect(hasPower()).toBe(false)
		wrapper.unmount()

		wrapper = await card({ status: '', git: { new_commits: false, state: 'build_failed', deployed: false } }, READER, { compact: true })
		expect(entries()).toEqual([])
		wrapper.unmount()
	})

	it('gives a v1 app its own entries', async () => {
		let wrapper = await card({ app_type: 'v1app' }, WRITER)
		expect(entries()).toEqual(['Export as Compose', 'Logs', 'Open', 'Rebuild', 'Uninstall'])
		expect(hasPower()).toBe(true)
		wrapper.unmount()

		wrapper = await card({ app_type: 'v1app' }, READER)
		expect(entries()).toEqual(['Open'])
		wrapper.unmount()
	})

	it('gives a container CasaOS did not install its details, and the recreate when no project owns it', async () => {
		let wrapper = await card({ app_type: 'container' }, WRITER, { compact: true })
		expect(entries()).toEqual(['Details', 'Pull image and recreate'])
		expect(hasPower()).toBe(false)
		wrapper.unmount()

		wrapper = await card({ app_type: 'container', compose_project: 'stack' }, WRITER)
		expect(entries()).toEqual(['Details'])
		wrapper.unmount()

		wrapper = await card({ app_type: 'container' }, READER)
		expect(entries()).toEqual(['Details'])
		wrapper.unmount()
	})

	it('gives a link its settings and delete, and no power', async () => {
		const wrapper = await card({ app_type: 'LinkApp', status: undefined, hostname: 'https://example.org' }, WRITER)
		expect(entries()).toEqual(['Delete', 'Open', 'Setting'])
		// a link has no state: it always opens
		expect(document.querySelector('[data-open]').disabled).toBe(false)
		expect(hasPower()).toBe(false)
		wrapper.unmount()
	})
})

const texts = selector => [...document.body.querySelectorAll(selector)].map(el => el.textContent.trim())

describe('the grouped menu (CasaOS#273)', () => {
	it('says which app it is, its state and its version', async () => {
		const wrapper = await card({ version: '4.2.3' }, OWNER)
		expect(texts('.app-menu-name')).toEqual(['Syncthing'])
		expect(texts('.app-menu-facts')).toEqual(['Running · 4.2.3'])
		wrapper.unmount()
	})

	it('puts Open, Restart and Stop first, then the groups in order, then Uninstall alone', async () => {
		publicShare.ok = true
		vulnScan.ok = true
		vulnScan.apps = { syncthing: { critical: 1 } }
		const wrapper = await card({}, OWNER)
		expect(texts('.app-menu-quick .button')).toEqual(['Open', 'Restart', 'Stop'])
		expect(texts('.app-menu-group')).toEqual(['Manage', 'Updates', 'Data and access'])
		expect(texts('.app-menu-section')[0]).toBe('SettingContainersLogsSecurity')
		expect(texts('.app-menu-danger .button')).toEqual(['Uninstall'])
		expect(document.querySelector('.app-menu-danger .button').classList).toContain('has-text-red')
		wrapper.unmount()
	})

	it('keeps the update entries under one Update row, with the card\'s own badge', async () => {
		const wrapper = await card({ update_available: true }, OWNER)
		const toggle = document.querySelector('[data-update-toggle]')
		const more = document.querySelector('[data-update-more]')
		expect(toggle.textContent).toContain('New version')
		expect(toggle.getAttribute('aria-expanded')).toBe('false')
		expect(more.style.display).toBe('none')

		toggle.click()
		await flushPromises()
		expect(toggle.getAttribute('aria-expanded')).toBe('true')
		expect(more.style.display).toBe('')
		wrapper.unmount()
	})

	it('has no badge when the card has none: no update, or a git app whose own badge wins', async () => {
		let wrapper = await card({}, OWNER)
		expect(document.querySelector('[data-update-toggle]').textContent).not.toContain('New version')
		wrapper.unmount()

		wrapper = await card({ update_available: true, git: { state: 'deployed', new_commits: true, deployed: true } }, OWNER)
		expect(document.querySelector('[data-update-toggle]').textContent).not.toContain('New version')
		wrapper.unmount()
	})

	it('never hides an update entry that is alone behind the Update row', async () => {
		let wrapper = await card({ release_notes: 'https://github.com/x/y/releases' }, READER)
		expect(document.querySelector('[data-update-toggle]')).toBeNull()
		expect(document.querySelector('[data-update-more]').style.display).toBe('')
		wrapper.unmount()

		wrapper = await card({ app_type: 'container' }, WRITER)
		expect(document.querySelector('[data-update-toggle]')).toBeNull()
		expect(document.querySelector('[data-update-more]').style.display).toBe('')
		wrapper.unmount()
	})

	it('shows no empty part: no buttons row, no group title, no rule above nothing', async () => {
		const wrapper = await card({ status: 'exited' }, READER)
		expect(document.querySelector('.app-menu-quick')).toBeNull()
		expect(texts('.app-menu-group')).toEqual(['Manage'])
		expect(document.querySelector('.app-menu-danger')).toBeNull()
		wrapper.unmount()
	})

	it('offers the star and the tips as buttons that say what they do', async () => {
		const wrapper = await card({}, WRITER, { compact: true, favorite: true })
		const star = document.querySelector('[data-favorite]')
		expect(star.getAttribute('aria-pressed')).toBe('true')
		expect(star.textContent.trim()).toBe('Remove from favorites')
		star.click()
		expect(wrapper.emitted('toggleFavorite')).toHaveLength(1)
		expect(document.querySelector('[data-tips]').textContent.trim()).toBe('Tips')
		wrapper.unmount()
	})
})

describe('the menu from the keyboard', () => {
	const key = (name) => {
		document.querySelector('.app-menu').dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }))
	}
	const focused = () => document.activeElement?.textContent.trim()

	it('is opened by a real button', async () => {
		const wrapper = await card({}, WRITER)
		const trigger = wrapper.find('.app-menu-trigger')
		expect(trigger.element.tagName).toBe('BUTTON')
		expect(trigger.attributes('aria-label')).toBe('App menu')
		// a disclosure of native buttons, not an ARIA menu: it names the panel it opens
		expect(trigger.attributes('aria-haspopup')).toBeUndefined()
		expect(document.getElementById(trigger.attributes('aria-controls')).classList).toContain('app-menu')
		// Buefy's own box around it is no second tab stop
		expect(wrapper.find('.dropdown-trigger').attributes('tabindex')).toBe('-1')
		wrapper.unmount()
	})

	it('opens from its button with the focus on its first entry, where the arrows go on', async () => {
		const wrapper = await card({}, WRITER)
		wrapper.find('.app-menu-trigger').element.click()
		await flushPromises()
		// placed, then focused, after Buefy shows it
		await new Promise(resolve => setTimeout(resolve, 20))
		await flushPromises()
		expect(wrapper.vm.$refs.dro.isActive).toBe(true)
		expect(focused()).toBe('Tips')
		document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
		expect(focused()).toBe('Open')
		wrapper.unmount()
	})

	it('moves with the arrows, Home and End, past the update entries while they are folded', async () => {
		const wrapper = await card({}, WRITER)
		key('ArrowDown')
		// the head first: Tips, then the buttons
		expect(focused()).toBe('Tips')
		key('ArrowDown')
		expect(focused()).toBe('Open')
		key('ArrowDown')
		expect(focused()).toBe('Restart')
		key('ArrowUp')
		key('ArrowUp')
		key('ArrowUp')
		expect(focused()).toBe('Uninstall')
		key('Home')
		expect(focused()).toBe('Tips')
		key('End')
		expect(focused()).toBe('Uninstall')
		key('ArrowUp')
		expect(focused()).toBe('Back up')
		key('ArrowUp')
		// the Update row, not Check then update under it
		expect(document.activeElement.matches('[data-update-toggle]')).toBe(true)

		document.activeElement.click()
		await flushPromises()
		key('ArrowDown')
		expect(focused()).toContain('Check then update')
		wrapper.unmount()
	})

	it('skips what cannot be used: Open and Restart of a stopped app', async () => {
		const wrapper = await card({ status: 'exited' }, READER, { compact: true })
		// a reader: the star, then nothing of the buttons row, which it has not
		key('End')
		key('Home')
		expect(focused()).toBe('Add to favorites')
		wrapper.unmount()

		const owner = await card({ status: 'exited' }, WRITER)
		key('ArrowDown')
		key('ArrowDown')
		expect(focused()).toBe('Start')
		owner.unmount()
	})

	it('gives the focus back to its button after the star, used from the keyboard', async () => {
		const wrapper = await card({}, WRITER, { compact: true })
		document.querySelector('[data-favorite]').focus()
		document.querySelector('[data-favorite]').click()
		await flushPromises()
		expect(wrapper.emitted('toggleFavorite')).toHaveLength(1)
		expect(document.activeElement.matches('.app-menu-trigger')).toBe(true)
		wrapper.unmount()
	})

	it('closes before it opens the Logs window', async () => {
		const wrapper = await card({}, WRITER)
		wrapper.vm.$refs.dro.isActive = true
		await flushPromises()
		;[...document.querySelectorAll('.app-menu .button')].find(b => b.textContent.trim() === 'Logs').click()
		await flushPromises()
		expect(wrapper.vm.$refs.dro.isActive).toBe(false)
		wrapper.unmount()
	})

	it('closes on Escape and gives the focus back to its button', async () => {
		const wrapper = await card({}, WRITER)
		wrapper.vm.$refs.dro.isActive = true
		await flushPromises()
		key('ArrowDown')
		key('Escape')
		await flushPromises()
		expect(wrapper.vm.$refs.dro.isActive).toBe(false)
		expect(document.activeElement.matches('.app-menu-trigger')).toBe(true)
		wrapper.unmount()
	})

	// the opening moves the focus into the menu a moment later: closed before that, the focus stays on the button
	it('keeps the focus on its button when Escape comes before the menu took it', async () => {
		const wrapper = await card({}, WRITER)
		wrapper.vm.$refs.dro.isActive = true
		await wrapper.vm.$nextTick()
		key('Escape')
		await new Promise(resolve => setTimeout(resolve, 50))
		await flushPromises()
		expect(wrapper.vm.$refs.dro.isActive).toBe(false)
		expect(document.activeElement.matches('.app-menu-trigger')).toBe(true)
		wrapper.unmount()
	})
})

describe('the group entries of the app menu (CasaOS#327)', () => {
	const groups = [{ id: 'm', name: 'Media' }, { id: 'n', name: 'Network' }]

	it('offers none without the groups', async () => {
		const wrapper = await card({}, READER, { compact: true })
		expect(document.body.querySelector('[data-group-toggle]')).toBeNull()
		wrapper.unmount()
	})

	it('offers the groups, a new one, and taking the app out of its own', async () => {
		const wrapper = await card({}, READER, { compact: true, appGroups: groups, groupId: 'm' })
		expect(entries()).toEqual(['Add to favorites', 'Logs', 'Media', 'Network', 'New group', 'Open', 'Put in a group…', 'Remove from the group'])
		const current = document.body.querySelector('[data-group-choice][aria-current]')
		expect(current.textContent.trim()).toBe('Media')
		expect(current.disabled).toBe(true)

		document.body.querySelectorAll('[data-group-choice]')[1].click()
		document.body.querySelector('[data-group-remove]').click()
		document.body.querySelector('[data-group-new]').click()
		expect(wrapper.emitted('groupApp').map(([{ id }]) => id)).toEqual(['n', '', 'new'])
		wrapper.unmount()
	})

	it('gives the focus, from the keyboard, to the card, or to its group\'s header when the group is folded', () => {
		document.body.innerHTML = `<section data-app-group="m"><div class="app-group-head"><button class="app-group-toggle"></button></div>
			<div class="app-group-list"><div id="app-plex"><div class="app-card" tabindex="0"></div></div></div></section>`
		const vm = { item: { name: 'plex' }, $refs: { menu: { contains: () => true } }, closeMenu: vi.fn(), $emit: vi.fn(), $nextTick: callback => callback() }
		AppCard.methods.chooseGroup.call(vm, 'm')
		expect(document.activeElement.matches('.app-card')).toBe(true)

		document.querySelector('.app-group-list').style.display = 'none'
		AppCard.methods.chooseGroup.call(vm, 'm')
		expect(document.activeElement.matches('.app-group-toggle')).toBe(true)
		document.body.innerHTML = ''
	})
})

// Buefy opens its menu in a timeout
async function settle() {
	await new Promise(resolve => setTimeout(resolve, 20))
	await flushPromises()
}
// a right-click: true when nothing called preventDefault on it
function rightClick(el, init = {}) {
	const event = new PointerEvent('contextmenu', { bubbles: true, cancelable: true, ...init })
	el.dispatchEvent(event)
	return !event.defaultPrevented
}

describe('a right-click on the card (CasaOS#327)', () => {
	afterEach(() => vi.restoreAllMocks())

	it.each([true, false])('opens the menu of the button, and opens no app (compact: %s)', async (compact) => {
		const openApp = vi.spyOn(AppCard.methods, 'openApp').mockImplementation(() => {})
		const wrapper = await card({}, WRITER, { compact })
		expect(rightClick(wrapper.find('.app-text').element)).toBe(false)
		await settle()
		expect(wrapper.vm.$refs.dro.isActive).toBe(true)
		expect(openApp).not.toHaveBeenCalled()
		wrapper.unmount()
	})

	it('leaves a menu that is already open open', async () => {
		const wrapper = await card({}, WRITER)
		rightClick(wrapper.find('.app-text').element)
		await settle()
		rightClick(wrapper.find('.app-text').element)
		await settle()
		expect(wrapper.vm.$refs.dro.isActive).toBe(true)
		wrapper.unmount()
	})

	it('still opens from the button, once, and does not close it again', async () => {
		const wrapper = await card({}, WRITER)
		const handled = rightClick(wrapper.find('.app-menu-trigger').element)
		await settle()
		expect(wrapper.vm.$refs.dro.isActive).toBe(true)
		// Buefy took it (it prevents the default itself)
		expect(handled).toBe(false)
		wrapper.unmount()
	})

	it('opens nothing on a system app, and leaves the event alone', async () => {
		const wrapper = await card({ app_type: 'system' }, WRITER)
		expect(wrapper.vm.$refs.dro).toBeUndefined()
		expect(rightClick(wrapper.find('.app-text').element)).toBe(true)
		wrapper.unmount()
	})

	it('opens on a touch long press, and the finger lifting sends no click (CasaOS#420)', async () => {
		const openApp = vi.spyOn(AppCard.methods, 'openApp').mockImplementation(() => {})
		const wrapper = await card({}, WRITER, { compact: true })
		const text = wrapper.find('.app-text').element
		const lift = () => !text.dispatchEvent(new Event('touchend', { bubbles: true, cancelable: true }))
		expect(rightClick(text, { pointerType: 'touch' })).toBe(false)
		await settle()
		expect(wrapper.vm.$refs.dro.isActive).toBe(true)
		expect(lift()).toBe(true)
		// a plain tap afterwards is left to make its click
		text.dispatchEvent(new Event('touchstart', { bubbles: true }))
		expect(lift()).toBe(false)
		expect(openApp).not.toHaveBeenCalled()
		// the lift is used up: the keyboard and the mouse open the app as before
		expect(wrapper.vm.heldByTouch).toBe(false)
		await wrapper.find('.app-card').trigger('keydown.enter')
		await wrapper.find('.app-text').trigger('click')
		expect(openApp).toHaveBeenCalledTimes(2)
		wrapper.unmount()
	})

	it('closes the menu left open on another card', async () => {
		const first = await card({ name: 'one' }, WRITER)
		const second = await card({ name: 'two' }, WRITER)
		rightClick(first.find('.app-text').element)
		await settle()
		expect(first.vm.$refs.dro.isActive).toBe(true)
		rightClick(second.find('.app-text').element)
		await settle()
		expect(first.vm.$refs.dro.isActive).toBe(false)
		expect(second.vm.$refs.dro.isActive).toBe(true)
		first.unmount()
		second.unmount()
	})
})
