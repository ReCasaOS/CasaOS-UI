// @vitest-environment happy-dom

import { flushPromises, mount } from '@vue/test-utils'
import Buefy from 'buefy'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import AppCard from '@/components/Apps/AppCard.vue'
import { askUpdate, canUpdate, updateAvailable } from '@/components/Apps/appUpdaters'
import SecurityModal from '@/components/Apps/SecurityModal.vue'
import UpdateBlockedModal from '@/components/Apps/UpdateBlockedModal.vue'
import BackupBadge from '@/components/backup/BackupBadge.vue'
import cTooltip from '@/components/basicComponents/tooltip/tooltip.vue'
import { FLEET_APP_NAME, openFleet } from '@/components/Fleet/entry'
import { hasLogs, LOGS_APP_NAME, openLogs } from '@/components/Logs/entry'
import { alertBadge } from '@/components/Stats/alertBadge'
import events from '@/events/events'
import i18n from '@/plugins/i18n'
import { backupStatus, refresh } from '@/service/backupStatus'
import { publicShare } from '@/service/publicShare'
import updates from '@/service/updates'
import { refresh as refreshVulnScan, vulnScan } from '@/service/vulnScan'

vi.mock('@/components/Fleet/entry', async importOriginal => ({ ...await importOriginal(), openFleet: vi.fn() }))
vi.mock('@/components/Logs/entry', async importOriginal => ({ ...await importOriginal(), openLogs: vi.fn(), hasLogs: vi.fn(() => Promise.resolve(false)) }))

// the service reads the box's backup routes: the card is given its answers instead
vi.mock('@/service/backupStatus', async () => {
	const { reactive } = await import('vue')
	return { backupStatus: reactive({ states: [], stoppedFor: {}, ok: false }), refresh: vi.fn(() => Promise.resolve()) }
})

// the service reads the box's /v1/share: the card is given its answer instead
vi.mock('@/service/publicShare', async () => {
	const { reactive } = await import('vue')
	return { publicShare: reactive({ status: null, ok: false }), refresh: vi.fn(() => Promise.resolve()) }
})

// the service reads the scan module's routes: the card is given its answer instead
vi.mock('@/service/vulnScan', async () => {
	const { reactive } = await import('vue')
	return { vulnScan: reactive({ apps: {}, ok: false }), refresh: vi.fn(() => Promise.resolve()) }
})

// require.context has no Vite equivalent; a near-empty table makes $t return its key.
// The one entry is the message the update failure needs: $t leaves a MISSING key
// uninterpolated, which would hide whether the backend's reason reaches the toast.
// It maps to itself, exactly as en_US.json does.
vi.mock('@/assets/lang', () => ({
	default: {
		en_us: {
			'Statistics, {count} active alert': 'Statistics, {count} active alert',
			'Statistics, {count} active alerts': 'Statistics, {count} active alerts',
			'Updating {name} failed: {reason}': 'Updating {name} failed: {reason}',
			'Backed up {when} to {destination}': 'Backed up {when} to {destination}',
			'Backup failed: {reason}': 'Backup failed: {reason}',
			'Stopped during the backup of {app}': 'Stopped during the backup of {app}',
			'{count} critical · update': '{count} critical · update',
			'{count} critical · update (one)': '{count} critical · update (one)',
			'{count} exploited · update (one)': '{count} exploited · update (one)',
			'{count} critical (one)': '{count} critical (one)',
			'{count} exploited (one)': '{count} exploited (one)',
			'{count} high (one)': '{count} high (one)',
			'{count} critical': '{count} critical',
			'{count} exploited · update': '{count} exploited · update',
			'{count} exploited': '{count} exploited',
			'{name} now runs the image that was just pulled.': '{name} now runs the image that was just pulled.',
			'{name} already runs the newest image, so it was left as it is.': '{name} already runs the newest image, so it was left as it is.',
			'Could not check whether a newer image exists for {name}. It keeps the image it has.': 'Could not check whether a newer image exists for {name}. It keeps the image it has.',
			'Go back to {from}, as it was on {date}? Everything {app} wrote since the update is lost.': 'Go back to {from}, as it was on {date}? Everything {app} wrote since the update is lost.',
			' Not put back: {paths}.': ' Not put back: {paths}.',
			'No room for the copy before the update ({size} needed).': 'No room for the copy before the update ({size} needed).',
			'Not enough room on {disk} for the copy before the update: it needs {size}, {free} is free and {keep} must stay free.': 'Not enough room on {disk} for the copy before the update: it needs {size}, {free} is free and {keep} must stay free.',
			'The room for the copy before the update could not be measured: {reason}.': 'The room for the copy before the update could not be measured: {reason}.',
			'Delete the copy of {app} taken before its last update ({size})? Going back will no longer be possible.': 'Delete the copy of {app} taken before its last update ({size})? Going back will no longer be possible.',
		},
	},
}))

async function card(item, mocks = {}) {
	// mount, not shallowMount: the badge sits in a Buefy tooltip's default slot,
	// and a stub does not render its slots
	const wrapper = mount(AppCard, {
		props: { item: { name: 'syncthing', app_type: 'v2app', status: 'running', title: { en_us: 'Syncthing' }, ...item } },
		global: {
			plugins: [Buefy, i18n],
			provide: { homeShowFiles: () => {}, openAppStore: () => {} },
			mocks: { $baseIp: 'localhost', $store: { getters: { canWrite: true, canReadModule: () => true } }, ...mocks },
		},
		// the card's menu is rendered with append-to-body, so it lands outside
		// the wrapper and has to be looked for in the document
		attachTo: document.body,
	})
	// the NEW marker is read from sessionStorage in mounted(), one tick after
	// the first render
	await nextTick()

	return wrapper
}

// A failed assertion skips the unmount that follows it, and the button tests below
// look at the whole document, so one broken card left behind would make them pass
// on someone else's markup.
afterEach(() => {
	document.body.innerHTML = ''
	backupStatus.states = []
	backupStatus.stoppedFor = {}
	backupStatus.ok = false
	publicShare.status = null
	publicShare.ok = false
	vulnScan.apps = {}
	vulnScan.ok = false
	vi.mocked(refresh).mockClear()
	vi.mocked(refreshVulnScan).mockClear()
})

function badges(wrapper) {
	return wrapper.findAllComponents(cTooltip).map(c => c.props('content'))
}

describe('app card update badge', () => {
	it('marks an app the last image check found something newer for', async () => {
		const wrapper = await card({ update_available: true })
		expect(badges(wrapper)).toEqual(['Update available'])
		wrapper.unmount()
	})

	it('says nothing about an app that has not been checked', async () => {
		// absent is not false: nobody has looked, and a badge either way would be a
		// claim this app cannot back up
		const wrapper = await card({})
		expect(badges(wrapper)).toEqual([])
		wrapper.unmount()
	})

	it('says nothing about an app that is up to date', async () => {
		const wrapper = await card({ update_available: false })
		expect(badges(wrapper)).toEqual([])
		wrapper.unmount()
	})

	it('does not stack the update badge on top of the NEW marker', async () => {
		// both are absolutely positioned over the icon, so only one may render
		sessionStorage.setItem('newAppTag', JSON.stringify(['syncthing']))
		const wrapper = await card({ update_available: true })
		expect(badges(wrapper)).toEqual(['NEW'])
		sessionStorage.removeItem('newAppTag')
		wrapper.unmount()
	})
})

describe('app card for an account that cannot manage', () => {
	it('keeps Open and the read-only entries, and hides everything that changes the box', async () => {
		const wrapper = await card({ update_available: true }, { $store: { getters: { canWrite: false, canReadModule: () => false } } })
		const labels = [...document.body.querySelectorAll('button')].map(b => b.textContent.trim())
		// Open is a link, not a button
		expect(document.body.textContent).toContain('Open')
		expect(labels).not.toContain('Tips')
		for (const hidden of ['Uninstall', 'Delete', 'Setting', 'Check then update', 'Back up'])
			expect(labels).not.toContain(hidden)
		expect(document.body.querySelector('.has-text-red')).toBeNull()
		expect(document.body.querySelector('[class*="shutdown"], .restart-outline')).toBeNull()
		wrapper.unmount()
	})

	it('keeps the whole menu for the admin', async () => {
		const wrapper = await card({}, { $store: { getters: { canWrite: true, canReadModule: () => true } } })
		const labels = [...document.body.querySelectorAll('button')].map(b => b.textContent.trim())
		expect(labels).toEqual(expect.arrayContaining(['Setting', 'Uninstall']))
		wrapper.unmount()
	})
})

describe('app card git badge', () => {
	// the grid's item for a git app no deployment has given a container
	const withoutContainer = { name: 'jarvis', app_type: 'v2app', status: '', title: { en_us: 'jarvis' }, git: { new_commits: false, state: 'build_failed', deployed: false } }

	it('shows the state of a git app, in red when it failed', async () => {
		const wrapper = await card({ git: { state: 'build_failed', new_commits: true } })
		expect(badges(wrapper)).toEqual(['Build failed'])
		expect(wrapper.findComponent(cTooltip).props('modal')).toBe('is-danger')
		wrapper.unmount()
	})

	it('says new commits wait on an idle git app', async () => {
		const wrapper = await card({ git: { state: 'idle', new_commits: true } })
		expect(badges(wrapper)).toEqual(['New commits'])
		expect(wrapper.findComponent(cTooltip).props('modal')).toBe('is-success')
		wrapper.unmount()
	})

	it('says nothing of an idle git app with nothing new', async () => {
		const wrapper = await card({ git: { state: 'idle', new_commits: false } })
		expect(badges(wrapper)).toEqual([])
		wrapper.unmount()
	})

	it('offers a git app with no container only its panel and its deletion', async () => {
		const wrapper = await card(withoutContainer)
		expect([...document.body.querySelectorAll('.dropdown-item button')].map(b => b.textContent.trim())).toEqual(['Setting', 'Delete'])
		wrapper.unmount()
	})

	it('opens the panel of a git app with no container, which has nothing to start', async () => {
		const wrapper = await card(withoutContainer, { $messageBus: () => {} })
		wrapper.vm.openApp(wrapper.props('item'))
		expect(wrapper.emitted('configApp')).toEqual([[wrapper.props('item'), true]])
		wrapper.unmount()
	})

	it('deletes a git app with no container through its own route, once confirmed', async () => {
		const confirm = vi.fn()
		const remove = vi.fn().mockResolvedValue({ data: {} })
		const wrapper = await card(withoutContainer, { $buefy: { dialog: { confirm } }, $api: { gitApps: { remove } } })
		document.body.querySelectorAll('button').forEach((b) => {
			if (b.textContent.trim() === 'Delete')
				b.click()
		})
		expect(remove).not.toHaveBeenCalled()

		await confirm.mock.calls[0][0].onConfirm()
		expect(remove).toHaveBeenCalledWith('jarvis')
		expect(wrapper.emitted('updateState')).toHaveLength(1)
		wrapper.unmount()
	})

	it('keeps the whole menu of a git app whose first deployment left containers', async () => {
		const wrapper = await card({ ...withoutContainer, status: 'exited' })
		const labels = [...document.body.querySelectorAll('button')].map(b => b.textContent.trim())
		expect(labels).toContain('Uninstall')
		expect(labels).not.toContain('Delete')
		wrapper.unmount()
	})

	it('puts a git state before the image badge, and the NEW marker before both', async () => {
		const building = await card({ git: { state: 'building', new_commits: false }, update_available: true })
		expect(badges(building)).toEqual(['Building'])
		building.unmount()

		sessionStorage.setItem('newAppTag', JSON.stringify(['syncthing']))
		const fresh = await card({ git: { state: 'building', new_commits: false } })
		expect(badges(fresh)).toEqual(['NEW'])
		sessionStorage.removeItem('newAppTag')
		fresh.unmount()
	})
})

// CasaOS#300: the icon of a compact card is beside its name, so a badge of words there is drawn over it
describe('app card git badge placement', () => {
	const compactCard = async (item) => {
		const wrapper = mount(AppCard, {
			props: { compact: true, item: { name: 'syncthing', app_type: 'v2app', status: 'running', title: { en_us: 'Syncthing' }, ...item } },
			global: { plugins: [Buefy, i18n], provide: { homeShowFiles: () => {}, openAppStore: () => {} }, mocks: { $baseIp: 'localhost', $store: { getters: { canWrite: true, canReadModule: () => true } } } },
			attachTo: document.body,
		})
		await nextTick()
		return wrapper
	}
	const chips = wrapper => wrapper.findAll('.update-chip').map(chip => [chip.text(), chip.classes('is-critical')])

	it('carries it on the icon of a classic card, its words whole on hover, with no chip', async () => {
		const wrapper = await card({ git: { state: 'unreachable', new_commits: false } })
		expect(wrapper.find('[data-git-badge]').attributes('title')).toBe('Repository unreachable')
		expect(wrapper.find('.update-chip').exists()).toBe(false)
		wrapper.unmount()
	})

	it('says it in the chip of a compact card, and puts nothing on the icon', async () => {
		const wrapper = await compactCard({ git: { state: 'idle', new_commits: true } })
		expect(chips(wrapper)).toEqual([['New commits', false]])
		expect(badges(wrapper)).toEqual([])
		wrapper.unmount()
	})

	it('gives the compact chip to a failed build, in red, before an update and its vulnerabilities', async () => {
		vulnScan.ok = true
		vulnScan.apps = { syncthing: { critical: 2, high: 5, actionable: true } }
		const wrapper = await compactCard({ git: { state: 'build_failed', new_commits: true }, update_available: true })
		expect(chips(wrapper)).toEqual([['Build failed', true]])
		expect(badges(wrapper)).toEqual([])
		wrapper.unmount()
	})

	it('gives a compact card with an idle git app and nothing new neither', async () => {
		const wrapper = await compactCard({ git: { state: 'idle', new_commits: false } })
		expect(chips(wrapper)).toEqual([])
		expect(badges(wrapper)).toEqual([])
		wrapper.unmount()
	})
})

describe('app card update button', () => {
	function offersUpdate() {
		return [...document.body.querySelectorAll('button')]
			.some(b => b.textContent.includes('Check then update'))
	}

	it('offers the update to an app installed from a store', async () => {
		const wrapper = await card({ is_uncontrolled: false })
		expect(offersUpdate()).toBe(true)
		wrapper.unmount()
	})

	it('offers it to an imported app too', async () => {
		// for those the update is a pull of the tags they already name, which is the
		// only kind of update they can have; before this they had no update path at all
		const wrapper = await card({ is_uncontrolled: true })
		expect(offersUpdate()).toBe(true)
		wrapper.unmount()
	})
})

describe('imported container', () => {
	// an adopted container is keyed by its Docker ID, and carries its Docker name
	// as the only title the grid has for it
	const imported = { name: 'ab12cd34ef56', app_type: 'container', title: { en_us: 'plex' } }

	function labels() {
		return [...document.body.querySelectorAll('.dropdown-item button')].map(b => b.textContent.trim())
	}

	function offersRecreate() {
		return labels().some(l => l.includes('Pull image and recreate'))
	}

	// the card's menu and the confirmation dialog are both appended to the body
	function click(label) {
		document.body.querySelectorAll('button').forEach((b) => {
			if (b.textContent.trim() === label)
				b.click()
		})
	}

	async function recreateSpy(item) {
		const recreateContainerByID = vi.fn(() => Promise.resolve({}))
		const wrapper = await card(item, {
			$openAPI: { appManagement: { container: { recreateContainerByID } } },
		})
		return { wrapper, recreateContainerByID }
	}

	it('offers to pull and recreate a container CasaOS did not install', async () => {
		const wrapper = await card(imported)
		expect(offersRecreate()).toBe(true)
		wrapper.unmount()
	})

	it('offers it to no other kind of app', async () => {
		// the endpoint takes a raw container ID and is not compose-aware: run on a
		// container of a compose app it would leave the project's own state behind
		for (const app_type of ['v2app', 'v1app', 'LinkApp']) {
			const wrapper = await card({ app_type })
			expect(offersRecreate(), app_type).toBe(false)
			wrapper.unmount()
		}
	})

	it('does not offer it for a container a compose project owns', async () => {
		// app_type is 'container' for anything the backend's compose list did not
		// claim, and that list skips a project whose config file it cannot read -- a
		// Portainer or Dockge stack lands here with app_type 'container'. Recreating
		// one of its containers clones it out of the project and leaves the project's
		// state behind, so the project label the container carries has to win.
		const wrapper = await card({ ...imported, compose_project: 'immich' })
		expect(offersRecreate()).toBe(false)
		wrapper.unmount()
	})

	it('offers a compose-owned container the one thing it can do', async () => {
		// It used to have no menu at all: with the recreate refused, every remaining
		// entry was for an app CasaOS installed. That left these cards with no way to
		// find out what they even were, which is what the details panel is for --
		// and it is still the only entry, because everything else would act on a
		// project this dashboard does not manage.
		const wrapper = await card({ ...imported, compose_project: 'immich' })
		expect(wrapper.find('.action-btn').exists()).toBe(true)
		expect(labels()).toEqual(['Details'])
		wrapper.unmount()
	})

	it('offers an imported container nothing it cannot do', async () => {
		// Open, Uninstall and the start/stop pair all route through code that only
		// handles v1 and v2 apps
		const wrapper = await card(imported)
		expect(labels()).toEqual(['Details', 'Pull image and recreate'])
		wrapper.unmount()
	})

	it('recreates nothing until the dialog is confirmed', async () => {
		const { wrapper, recreateContainerByID } = await recreateSpy(imported)

		click('Pull image and recreate')
		await nextTick()
		expect(recreateContainerByID).not.toHaveBeenCalled()

		click('Cancel')
		await nextTick()
		expect(recreateContainerByID).not.toHaveBeenCalled()
		expect(wrapper.vm.isRecreating).toBe(false)
		wrapper.unmount()
	})

	it('asks for a pull, no force, and a tag of its own', async () => {
		const { wrapper, recreateContainerByID } = await recreateSpy(imported)

		click('Pull image and recreate')
		await nextTick()
		click('Recreate container')
		await nextTick()

		// pull on, force off: without a newer image there is nothing to gain from
		// destroying a container whose definition exists nowhere else. The tag rides
		// along as a query parameter and comes back on this recreate's events.
		expect(recreateContainerByID).toHaveBeenCalledWith('ab12cd34ef56', true, undefined, {
			params: { 'recreate:container:id': 'ab12cd34ef56' },
		})
		expect(wrapper.vm.isRecreating).toBe(true)
		wrapper.unmount()
	})

	it('words the confirmation as both halves of what a recreate does', async () => {
		// A copy check, not a guarantee: what the clone keeps is decided backend-side.
		// It is here so the dialog cannot quietly go back to promising only the good
		// half -- the writable layer does not survive, and the sentence has to say so.
		const { wrapper } = await recreateSpy(imported)

		click('Pull image and recreate')
		await nextTick()

		const dialog = document.body.textContent
		expect(dialog).toContain('volumes and bind mounts are carried over')
		expect(dialog).toContain('anything written elsewhere inside the container is lost')
		wrapper.unmount()
	})

	it('follows the recreate by the tag it sent, not by the name the events carry', async () => {
		const wrapper = await card(imported, { $EventBus: { $emit: () => {} } })
		const updateEnd = wrapper.vm.$options.sockets['app:update-end']
		wrapper.vm.isRecreating = true

		// another app finishing an update is not our recreate
		updateEnd.call(wrapper.vm, { Properties: { 'app:name': 'plex', 'recreate:container:id': '99ffee00' } })
		expect(wrapper.vm.isRecreating).toBe(true)

		// app:name is the container's `name` LABEL when it has one, and Config.Labels
		// carries what the image declared: for any UBI-derived image the event names
		// the image and never the container. The tag still identifies the recreate.
		updateEnd.call(wrapper.vm, { Properties: { 'app:name': 'ubi9/nginx-120', 'recreate:container:id': 'ab12cd34ef56' } })
		expect(wrapper.vm.isRecreating).toBe(false)
		// the recreate leaves a new container with a new ID behind, so the grid the
		// card came from has to be read again
		expect(wrapper.emitted('updateState')).toHaveLength(1)
		wrapper.unmount()
	})

	it('reports the failure whichever of the two events lands first', async () => {
		// the backend publishes update-error from a goroutine and update-end from a
		// defer, so the order is a race. Gating on isRecreating meant whichever arrived
		// first cleared the flag and the second was dropped: a recreate that pulled and
		// then failed to clone reported nothing at all, and the spinner just stopped.
		const open = vi.fn()
		const wrapper = await card(imported, { $buefy: { toast: { open } }, $EventBus: { $emit: () => {} } })
		wrapper.vm.isRecreating = true

		const fire = (event, Properties) =>
			wrapper.vm.$options.sockets[event].call(wrapper.vm, { Properties })

		// update-end first, carrying a pull that worked and so saying nothing itself
		fire('app:update-end', { 'recreate:container:id': 'ab12cd34ef56', 'docker:image:updated': 'true' })
		expect(open).not.toHaveBeenCalled()

		fire('app:update-error', { 'recreate:container:id': 'ab12cd34ef56', 'message': 'no space left on device' })
		expect(open).toHaveBeenCalledTimes(1)
		expect(open.mock.calls[0][0].message).toContain('no space left on device')
		expect(open.mock.calls[0][0].type).toBe('is-danger')
		wrapper.unmount()
	})
	it('stops waiting when the recreate reports an error', async () => {
		const wrapper = await card(imported)
		wrapper.vm.isRecreating = true

		wrapper.vm.$options.sockets['app:update-error'].call(wrapper.vm, {
			Properties: { 'recreate:container:id': 'ab12cd34ef56', 'message': 'no space left on device' },
		})
		expect(wrapper.vm.isRecreating).toBe(false)
		wrapper.unmount()
	})
})

describe('app store update outcome', () => {
	// the App Store update returns 200 straight away and reports what happened over
	// the socket: update-error carries the reason, update-end carries nothing at all
	async function updating(item = {}) {
		const open = vi.fn()
		const wrapper = await card(item, { $buefy: { toast: { open } } })
		wrapper.vm.isUpdating = true
		const fire = (event, Properties) =>
			wrapper.vm.$options.sockets[event].call(wrapper.vm, { Properties })
		return { wrapper, open, fire }
	}

	it('shows the reason a failed update gave, and stops waiting', async () => {
		const { wrapper, open, fire } = await updating()

		fire('app:update-error', { 'app:name': 'syncthing', 'message': 'no space left on device' })

		expect(wrapper.vm.isUpdating).toBe(false)
		expect(open).toHaveBeenCalledTimes(1)
		expect(open.mock.calls[0][0].type).toBe('is-danger')
		expect(open.mock.calls[0][0].message).toBe('Updating Syncthing failed: no space left on device')
		wrapper.unmount()
	})

	it('leaves another app\'s failure to that app\'s card', async () => {
		const { wrapper, open, fire } = await updating()

		fire('app:update-error', { 'app:name': 'jellyfin', 'message': 'no space left on device' })

		expect(open).not.toHaveBeenCalled()
		expect(wrapper.vm.isUpdating).toBe(true)
		wrapper.unmount()
	})

	it('claims nothing on an update-end that says nothing', async () => {
		// a compose update publishes this whether it worked or failed; the green
		// "latest version" toast used to fire on both
		const { wrapper, open, fire } = await updating()

		fire('app:update-end', { 'app:name': 'syncthing' })

		expect(wrapper.vm.isUpdating).toBe(false)
		expect(open).not.toHaveBeenCalled()
		wrapper.unmount()
	})

	it('still says an app is up to date when the event says so', async () => {
		const { wrapper, open, fire } = await updating()

		fire('app:update-end', { 'app:name': 'syncthing', 'docker:image:updated': 'false' })

		expect(open).toHaveBeenCalledTimes(1)
		expect(open.mock.calls[0][0].type).toBe('is-success')
		wrapper.unmount()
	})

	it('leaves the word on a successful update to the section that reloads the grid', async () => {
		// app:updated is the only thing a compose update ends with, and the card is
		// about to be replaced by the reloaded one: two toasts for one update
		const { wrapper, open, fire } = await updating()

		fire('app:update-end', { 'app:name': 'syncthing', 'app:updated': 'true' })

		expect(open).not.toHaveBeenCalled()
		wrapper.unmount()
	})
})

describe('the update a card offers to the windows that know its app by name', () => {
	const openAPI = updateComposeApp => ({ appManagement: { compose: { updateComposeApp } } })

	it('offers it while it is on screen, with what the grid knows of an update', async () => {
		const wrapper = await card({ name: 'blog', update_available: true })
		expect(canUpdate('blog')).toBe(true)
		expect(updateAvailable('blog')).toBe(true)

		await wrapper.setProps({ item: { ...wrapper.props('item'), update_available: false } })
		expect(updateAvailable('blog')).toBe(false)

		wrapper.unmount()
		expect(canUpdate('blog')).toBe(false)
	})

	it('offers none for an app that is not a compose app, nor to an account that cannot write', async () => {
		const container = await card({ name: 'blog', app_type: 'container' })
		expect(canUpdate('blog')).toBe(false)
		container.unmount()

		const reader = await card({ name: 'blog' }, { $store: { getters: { canWrite: false, canReadModule: () => true } } })
		expect(canUpdate('blog')).toBe(false)
		reader.unmount()
	})

	// nobody looked for an update of an app whose update checks are off
	it('says it cannot know when the update checks of its app are off', async () => {
		const wrapper = await card({ name: 'blog', update_available: false, update_checks_off: true })
		expect(updateAvailable('blog')).toBe(null)
		wrapper.unmount()
	})

	it('updates its app when asked, as its menu does, and starts no second update while the box has not answered', async () => {
		let answer
		const updateComposeApp = vi.fn(() => new Promise((resolve) => {
			answer = () => resolve({ status: 200, data: { message: 'In the process of asynchronous updating.' } })
		}))
		const wrapper = await card({ name: 'blog', update_available: true }, { $buefy: { toast: { open: vi.fn() } }, $openAPI: openAPI(updateComposeApp), $messageBus: vi.fn() })

		expect(askUpdate('blog')).toBe(true)
		expect(updateComposeApp).toHaveBeenCalledTimes(1)
		expect(updateComposeApp).toHaveBeenCalledWith('blog')

		expect(askUpdate('blog')).toBe(true)
		expect(updateComposeApp).toHaveBeenCalledTimes(1)

		answer()
		await flushPromises()
		wrapper.unmount()
	})

	// a favourite and its place in the grid: the update one of them is asking for is not asked again by the other
	it('starts none on a second card of the app while the first is asking', async () => {
		const updateComposeApp = vi.fn(() => new Promise(() => {}))
		const mocks = { $buefy: { toast: { open: vi.fn() } }, $openAPI: openAPI(updateComposeApp), $messageBus: vi.fn() }
		const first = await card({ name: 'blog', update_available: true }, mocks)
		const second = await card({ name: 'blog', update_available: true }, mocks)

		second.vm.checkAppVersion('blog')
		expect(askUpdate('blog')).toBe(true)
		expect(updateComposeApp).toHaveBeenCalledTimes(1)
		first.unmount()
		second.unmount()
	})
})

describe('an update the box blocked for its vulnerabilities', () => {
	const added = [{ id: 'CVE-2026-1234', package: 'openssl', fixed: '3.0.15', title: 'overflow', url: '' }]
	const images = JSON.stringify([{ service: 'syncthing', image: 'syncthing/syncthing:latest', repo_digests: [], id: 'sha256:ab', current: 0, candidate: 1, added }])
	const blocked = (raw = images) => ({ 'app:name': 'syncthing', 'message': 'the new image carries 1 more critical vulnerability', 'app:update-blocked-images': raw })

	async function setup(getters = {}) {
		const toast = vi.fn()
		const modal = vi.fn()
		const updateComposeApp = vi.fn(() => Promise.resolve({ status: 200, data: { message: 'In the process of asynchronous updating.' } }))
		// the owner's update first measures the room for the copy before it
		vi.spyOn(updates, 'getBeforeUpdate').mockResolvedValue({ data: { data: { room: { fits: true, bytes: 0 } } } })
		const wrapper = await card({}, {
			$buefy: { toast: { open: toast }, modal: { open: modal } },
			$openAPI: { appManagement: { compose: { updateComposeApp } } },
			$messageBus: () => {},
			$store: { getters: { canWrite: true, canReadModule: () => true, isAdmin: true, ...getters } },
		})
		const fire = (event, Properties) =>
			wrapper.vm.$options.sockets[event].call(wrapper.vm, { Properties })
		// what the Update entry of the menu does
		const ask = async () => {
			wrapper.vm.checkAppVersion('syncthing')
			await flushPromises()
			wrapper.vm.isUpdating = true
		}
		return { wrapper, toast, modal, fire, ask }
	}

	// the server checks the app again before it answers: "is up to date" under a badge
	// that still says "update" is the badge of before the check
	it('reads the offers again once the server answered the update', async () => {
		const { wrapper, ask } = await setup()
		vi.mocked(refreshVulnScan).mockClear()

		await ask()

		expect(refreshVulnScan).toHaveBeenCalledWith({ force: true })
		expect(wrapper.emitted('updateState')).toHaveLength(1)
	})

	it('opens the blocked window when this card asked for the update', async () => {
		const { wrapper, modal, fire, ask } = await setup()
		await ask()

		fire('app:update-blocked', blocked())
		fire('app:update-end', { 'app:name': 'syncthing' })

		expect(wrapper.vm.isUpdating).toBe(false)
		expect(modal).toHaveBeenCalledTimes(1)
		expect(modal.mock.calls[0][0]).toMatchObject({
			component: UpdateBlockedModal,
			hasModalCard: true,
			props: { name: 'syncthing', title: 'Syncthing', images: [{ service: 'syncthing', current: 0, candidate: 1, added }], canOverride: true },
		})
		wrapper.unmount()
	})

	it('opens it when blocked arrives after update-end', async () => {
		const { wrapper, modal, fire, ask } = await setup()
		await ask()

		fire('app:update-end', { 'app:name': 'syncthing' })
		fire('app:update-blocked', blocked())

		expect(modal).toHaveBeenCalledTimes(1)
		expect(wrapper.vm.isUpdating).toBe(false)
		// once only: a second event of the same kind finds nobody waiting
		fire('app:update-blocked', blocked())
		expect(modal).toHaveBeenCalledTimes(1)
		wrapper.unmount()
	})

	it('does not open it for an update this card did not ask for', async () => {
		// Update every app, or the box at night: the card stops spinning and says nothing
		const { wrapper, modal, fire } = await setup()
		wrapper.vm.isUpdating = true

		fire('app:update-blocked', blocked())

		expect(wrapper.vm.isUpdating).toBe(false)
		expect(modal).not.toHaveBeenCalled()
		wrapper.unmount()
	})

	it('leaves another app\'s block to that app\'s card', async () => {
		const { wrapper, modal, fire, ask } = await setup()
		await ask()

		fire('app:update-blocked', { ...blocked(), 'app:name': 'jellyfin' })

		expect(wrapper.vm.isUpdating).toBe(true)
		expect(modal).not.toHaveBeenCalled()
		wrapper.unmount()
	})

	it('forgets the update it asked for once it failed or went through', async () => {
		const { wrapper, modal, fire, ask } = await setup()
		await ask()
		fire('app:update-error', { 'app:name': 'syncthing', 'message': 'no space left on device' })
		fire('app:update-blocked', blocked())

		await ask()
		fire('app:update-end', { 'app:name': 'syncthing', 'app:updated': 'true' })
		fire('app:update-blocked', blocked())

		expect(modal).not.toHaveBeenCalled()
		wrapper.unmount()
	})

	it('opens it with the sentence alone when the images cannot be read', async () => {
		const { wrapper, modal, fire, ask } = await setup()
		await ask()

		fire('app:update-blocked', blocked('{not json'))

		expect(modal).toHaveBeenCalledTimes(1)
		expect(modal.mock.calls[0][0].props.images).toEqual([])
		wrapper.unmount()
	})

	it('gives canOverride only to the owner', async () => {
		const { wrapper, modal, fire, ask } = await setup({ isAdmin: false })
		await ask()

		fire('app:update-blocked', blocked())

		expect(modal.mock.calls[0][0].props.canOverride).toBe(false)
		wrapper.unmount()
	})

	// "update anyway" must not ask for the copy the owner already went without
	it('tells the window the update went without a copy', async () => {
		const { wrapper, modal, fire } = await setup()
		wrapper.vm.updateApp('syncthing', true)
		await flushPromises()
		fire('app:update-blocked', blocked())
		expect(modal.mock.calls[0][0].props.withoutCopy).toBe(true)
		wrapper.unmount()
	})

	describe('the ask belongs to one update', () => {
		afterEach(() => {
			vi.useRealTimers()
		})

		it('opens it when its own begin was seen, however long the update took', async () => {
			vi.useFakeTimers({ toFake: ['Date'] })
			const { wrapper, modal, fire, ask } = await setup()
			await ask()

			fire('app:update-begin', { 'app:name': 'syncthing' })
			vi.setSystemTime(Date.now() + 30 * 60 * 1000)
			fire('app:update-blocked', blocked())

			expect(modal).toHaveBeenCalledTimes(1)
			wrapper.unmount()
		})

		it('does not open the window for a night block after this card\'s update ended plainly', async () => {
			vi.useFakeTimers({ toFake: ['Date'] })
			const { wrapper, modal, fire, ask } = await setup()
			await ask()
			fire('app:update-begin', { 'app:name': 'syncthing' })
			fire('app:update-end', { 'app:name': 'syncthing' })

			// hours later, the box's night run
			vi.setSystemTime(Date.now() + 6 * 60 * 60 * 1000)
			fire('app:update-begin', { 'app:name': 'syncthing' })
			fire('app:update-blocked', blocked())

			expect(modal).not.toHaveBeenCalled()
			wrapper.unmount()
		})

		it('does not open it when the ask is older than five minutes and another update begins', async () => {
			vi.useFakeTimers({ toFake: ['Date'] })
			const { wrapper, modal, fire, ask } = await setup()
			await ask()

			vi.setSystemTime(Date.now() + 6 * 60 * 1000)
			fire('app:update-begin', { 'app:name': 'syncthing' })
			fire('app:update-blocked', blocked())

			expect(modal).not.toHaveBeenCalled()
			wrapper.unmount()
		})

		it('does not open it on a lost begin once the ask is older than five minutes', async () => {
			vi.useFakeTimers({ toFake: ['Date'] })
			const { wrapper, modal, fire, ask } = await setup()
			await ask()

			vi.setSystemTime(Date.now() + 6 * 60 * 1000)
			fire('app:update-blocked', blocked())

			expect(modal).not.toHaveBeenCalled()
			expect(wrapper.vm.isUpdating).toBe(false)
			wrapper.unmount()
		})

		it('lets another app\'s begin leave the ask alone', async () => {
			const { wrapper, modal, fire, ask } = await setup()
			await ask()

			fire('app:update-begin', { 'app:name': 'jellyfin' })
			fire('app:update-begin', { 'app:name': 'syncthing' })
			fire('app:update-blocked', blocked())

			expect(modal).toHaveBeenCalledTimes(1)
			wrapper.unmount()
		})
	})

	it('shows no "latest version" toast before a block', async () => {
		const { wrapper, toast, fire, ask } = await setup()
		await ask()
		toast.mockClear()

		fire('app:update-end', { 'app:name': 'syncthing', 'docker:image:updated': 'true' })
		fire('app:update-end', { 'app:name': 'syncthing' })

		expect(toast).not.toHaveBeenCalled()
		wrapper.unmount()
	})

	it('still shows the "latest version" toast when the update found nothing newer', async () => {
		const { wrapper, toast, modal, fire, ask } = await setup()
		await ask()
		toast.mockClear()

		fire('app:update-end', { 'app:name': 'syncthing', 'docker:image:updated': 'false' })

		expect(toast).toHaveBeenCalledTimes(1)
		expect(toast.mock.calls[0][0].type).toBe('is-success')
		expect(toast.mock.calls[0][0].message).toContain('is the latest version!')
		expect(modal).not.toHaveBeenCalled()
		wrapper.unmount()
	})
})

describe('what a finished recreate may claim', () => {
	const imported = { name: 'ab12cd34ef56', app_type: 'container', title: { en_us: 'plex' } }

	async function recreated(properties) {
		const open = vi.fn()
		const wrapper = await card(imported, { $buefy: { toast: { open } }, $EventBus: { $emit: () => {} } })
		wrapper.vm.isRecreating = true
		wrapper.vm.$options.sockets['app:update-end'].call(wrapper.vm, {
			Properties: { 'recreate:container:id': 'ab12cd34ef56', ...properties },
		})
		return { wrapper, open }
	}

	it('says the container runs the new image only when it was really replaced', async () => {
		const { wrapper, open } = await recreated({ 'app:updated': 'true', 'docker:image:updated': 'true' })

		expect(open).toHaveBeenCalledTimes(1)
		expect(open.mock.calls[0][0].message).toBe('plex now runs the image that was just pulled.')
		expect(open.mock.calls[0][0].type).toBe('is-success')
		wrapper.unmount()
	})

	it('says nothing newer exists only when the check said so', async () => {
		const { wrapper, open } = await recreated({ 'docker:image:updated': 'false' })

		expect(open).toHaveBeenCalledTimes(1)
		expect(open.mock.calls[0][0].message).toBe('plex already runs the newest image, so it was left as it is.')
		wrapper.unmount()
	})

	it('does not read a failed pull as proof that nothing newer exists', async () => {
		// the pull error is swallowed backend-side and the recreate is skipped, so the
		// event carries neither property: an unreachable registry arriving as green
		// "nothing newer" is how a host stops hearing about updates
		const { wrapper, open } = await recreated({})

		expect(open).toHaveBeenCalledTimes(1)
		expect(open.mock.calls[0][0].message).toBe('Could not check whether a newer image exists for plex. It keeps the image it has.')
		expect(open.mock.calls[0][0].type).toBe('is-warning')
		wrapper.unmount()
	})

	it('claims nothing when the image was pulled but the container was not replaced', async () => {
		// app:update-error carries the reason; a success toast beside it is the lie
		const { wrapper, open } = await recreated({ 'docker:image:updated': 'true' })

		expect(open).not.toHaveBeenCalled()
		expect(wrapper.vm.isRecreating).toBe(false)
		wrapper.unmount()
	})
})

describe('a stack CasaOS cannot load', () => {
	const reason = 'validating /opt/jarvis/docker-compose.yml: services.jarvis Additional property gpus is not allowed'
	const container = { name: 'ab12cd34ef56', app_type: 'container', title: { en_us: 'jarvis-jarvis-1' }, compose_project: 'jarvis' }

	it('says so on the card, with the reason on hover', async () => {
		const wrapper = await card({ ...container, compose_load_error: reason })
		const line = wrapper.findAll('p').find(p => p.text() === 'CasaOS cannot read its compose file.')
		expect(line).toBeTruthy()
		expect(line.attributes('title')).toBe(reason)
	})

	it('says nothing for a stack that loaded', async () => {
		const wrapper = await card(container)
		expect(wrapper.text()).not.toContain('CasaOS cannot read its compose file.')
	})
})

// The Statistics card carries the number of active resource alerts over its icon: a number, never a word from a service.
describe('the Statistics card count badge', () => {
	const stats = { name: 'Statistics', app_type: 'system', status: 'running', title: { en_us: 'Statistics' } }
	const badge = wrapper => wrapper.find('.stats-badge')
	afterEach(() => Object.assign(alertBadge.counts, { app_management: 0, virt_management: 0, core: 0 }))

	it('shows the total, hidden from assistive technology, and names it on the icon', async () => {
		Object.assign(alertBadge.counts, { app_management: 2, core: 1 })
		const wrapper = await card(stats)

		expect(badge(wrapper).text()).toBe('3')
		expect(badge(wrapper).attributes('aria-hidden')).toBe('true')
		expect(wrapper.find('img').attributes('alt')).toBe('Statistics, 3 active alerts')
		wrapper.unmount()
	})

	it('says "alert" for one', async () => {
		alertBadge.counts.core = 1
		const wrapper = await card(stats)

		expect(wrapper.find('img').attributes('alt')).toBe('Statistics, 1 active alert')
		wrapper.unmount()
	})

	it('shows 99+ above 99', async () => {
		Object.assign(alertBadge.counts, { app_management: 99, core: 1 })
		const wrapper = await card(stats)

		expect(badge(wrapper).text()).toBe('99+')
		wrapper.unmount()
	})

	it('shows 99 as it is', async () => {
		alertBadge.counts.app_management = 99
		const wrapper = await card(stats)

		expect(badge(wrapper).text()).toBe('99')
		wrapper.unmount()
	})

	it('is only for the system app, not for an app that is merely called Statistics', async () => {
		alertBadge.counts.core = 2
		const wrapper = await card({ ...stats, app_type: 'v1app' })

		expect(badge(wrapper).exists()).toBe(false)
		wrapper.unmount()
	})

	it('shows nothing at 0', async () => {
		const wrapper = await card(stats)

		expect(badge(wrapper).exists()).toBe(false)
		expect(wrapper.find('img').attributes('alt') || '').not.toContain('active alert')
		wrapper.unmount()
	})

	it('follows the count while the card is on screen', async () => {
		const wrapper = await card(stats)
		alertBadge.counts.core = 2
		await nextTick()

		expect(badge(wrapper).text()).toBe('2')
		wrapper.unmount()
	})

	it('is drawn on no other card', async () => {
		alertBadge.counts.core = 5
		const wrapper = await card({ name: 'Virtual Machines', app_type: 'system', title: { en_us: 'Virtual Machines' } })

		expect(badge(wrapper).exists()).toBe(false)
		wrapper.unmount()
	})
})

// The system apps carry a small gear chip in the card's top-right corner, where the others have their action button.
describe('the system app marker', () => {
	const marker = wrapper => wrapper.find('.system-marker')
	const system = { name: 'Files', app_type: 'system', status: 'running', title: { en_us: 'Files' } }

	it('marks the system apps, Statistics included, with an accessible name', async () => {
		for (const name of ['App Store', 'Files', 'Virtual Machines', 'Statistics']) {
			const wrapper = await card({ ...system, name })

			expect(marker(wrapper).exists()).toBe(true)
			expect(marker(wrapper).attributes('title')).toBe('System app')
			expect(marker(wrapper).attributes('aria-label')).toBe('System app')
			expect(marker(wrapper).find('.icon').attributes('aria-hidden')).toBe('true')
			wrapper.unmount()
		}
	})

	it('keeps the Statistics count badge beside it', async () => {
		alertBadge.counts.core = 2
		const wrapper = await card({ ...system, name: 'Statistics' })

		expect(marker(wrapper).exists()).toBe(true)
		expect(wrapper.find('.stats-badge').text()).toBe('2')
		alertBadge.counts.core = 0
		wrapper.unmount()
	})

	it.each(['v2app', 'container', 'LinkApp'])('is absent on a %s card', async (app_type) => {
		const wrapper = await card({ app_type })

		expect(marker(wrapper).exists()).toBe(false)
		wrapper.unmount()
	})
})

describe('the Fleet card', () => {
	it('opens the Fleet page from its card', () => {
		const vm = { $buefy: { modal: { open: vi.fn() } }, $store: { state: { appLaunchInIframe: true, appLaunchExceptions: [] } } }
		AppCard.methods.openSystemApps.call(vm, { name: FLEET_APP_NAME, app_type: 'system' })
		expect(openFleet).toHaveBeenCalledWith(vm.$buefy, vm.$store.state)
	})
})

describe('a module tile', () => {
	const tile = { name: 'module:router-admin', app_type: 'system', status: 'running', title: { en_us: 'Router' }, moduleLink: '/v1/router_admin/' }

	it('opens the module page in a new tab, with no opener, and never in the app window', async () => {
		const open = vi.spyOn(window, 'open').mockReturnValue(null)
		// the app window is opened through the bus (App.vue listens for OPEN_APP_IFRAME)
		const bus = { $emit: vi.fn(), $on: vi.fn(), $off: vi.fn() }
		const wrapper = await card(tile, { $EventBus: bus })
		const modal = vi.spyOn(wrapper.vm.$buefy.modal, 'open')

		await wrapper.find('img').trigger('click')

		expect(open).toHaveBeenCalledTimes(1)
		expect(open).toHaveBeenCalledWith('/v1/router_admin/', '_blank', 'noopener,noreferrer')
		expect(bus.$emit).not.toHaveBeenCalledWith(events.OPEN_APP_IFRAME, expect.anything())
		expect(modal).not.toHaveBeenCalled()
		expect(wrapper.text()).toContain('Router')
		open.mockRestore()
		wrapper.unmount()
	})

	it('opens nothing for a system card it does not know', () => {
		const open = vi.spyOn(window, 'open').mockReturnValue(null)
		AppCard.methods.openSystemApps.call({ $buefy: {}, $store: { state: {} } }, { name: 'module:other', app_type: 'system' })
		expect(open).not.toHaveBeenCalled()
		open.mockRestore()
	})
})

describe('logs', () => {
	const state = { appLaunchInIframe: true, appLaunchExceptions: [] }
	const labels = () => [...document.body.querySelectorAll('button')].map(b => b.textContent.trim())

	it('opens the Logs page from its card', () => {
		const vm = { $buefy: {}, $store: { state } }
		AppCard.methods.openSystemApps.call(vm, { name: LOGS_APP_NAME, app_type: 'system' })
		expect(openLogs).toHaveBeenCalledWith(vm.$buefy, state)
	})

	it('offers Logs in the menu of a compose app only where AppManagement keeps logs', async () => {
		hasLogs.mockResolvedValueOnce(true)
		let wrapper = await card({})
		await flushPromises()
		expect(labels()).toContain('Logs')
		wrapper.unmount()

		wrapper = await card({})
		await flushPromises()
		expect(labels()).not.toContain('Logs')
		wrapper.unmount()
	})

	it('opens a compose app on its project, and a v1 app on the name of its container', async () => {
		const vm = { $buefy: {}, $store: { state }, item: { name: 'immich' }, isV1App: false, closeMenu: () => {} }
		await AppCard.methods.showLogs.call(vm)
		expect(openLogs).toHaveBeenLastCalledWith(vm.$buefy, state, { app: 'immich' })

		const getDetail = vi.fn().mockResolvedValue({ data: { data: { name: 'jellyfin' } } })
		const v1 = { ...vm, item: { name: 'ab12cd34ef56' }, isV1App: true, $api: { container: { getDetail } } }
		await AppCard.methods.showLogs.call(v1)
		expect(getDetail).toHaveBeenCalledWith('ab12cd34ef56')
		expect(openLogs).toHaveBeenLastCalledWith(v1.$buefy, state, { app: 'jellyfin' })
	})
})

describe('the compact card (beta dashboard)', () => {
	function compactCard(compact, item = { name: 'Files', app_type: 'system', status: 'running', title: { en_us: 'Files' } }) {
		const homeShowFiles = vi.fn()
		const wrapper = mount(AppCard, {
			props: { item, compact },
			global: {
				plugins: [Buefy, i18n],
				provide: { homeShowFiles, openAppStore: () => {} },
				mocks: { $baseIp: 'localhost', $store: { getters: { canWrite: true, canReadModule: () => true } } },
			},
			attachTo: document.body,
		})
		return { wrapper, homeShowFiles }
	}

	it('opens the app from a click anywhere on the card', async () => {
		const { wrapper, homeShowFiles } = compactCard(true)

		await wrapper.find('.cards-content p').trigger('click')

		expect(homeShowFiles).toHaveBeenCalledTimes(1)
		expect(wrapper.attributes('role')).toBe('button')
	})

	it('opens the app once from a click on the icon, and from the keyboard', async () => {
		const { wrapper, homeShowFiles } = compactCard(true)

		await wrapper.find('img').trigger('click')
		expect(homeShowFiles).toHaveBeenCalledTimes(1)

		await wrapper.trigger('keydown.enter')
		expect(homeShowFiles).toHaveBeenCalledTimes(2)
	})

	it('leaves the menu button to itself', async () => {
		const { wrapper, homeShowFiles } = compactCard(true, { name: 'syncthing', app_type: 'LinkApp', hostname: 'http://x', status: 'running', title: { en_us: 'X' } })
		const open = vi.spyOn(window, 'open').mockImplementation(() => null)

		await wrapper.find('.action-btn .app-menu-trigger').trigger('click')

		expect(open).not.toHaveBeenCalled()
		expect(homeShowFiles).not.toHaveBeenCalled()
		open.mockRestore()
	})

	// CasaOS#320: a link has no state; the card said "Running" for any address
	it('says Link and the host under a link, never Running', async () => {
		const { wrapper } = compactCard(true, { name: 'Docs', app_type: 'LinkApp', hostname: '//nas.local:5000', status: 'running', title: { en_us: 'Docs' } })

		const note = wrapper.find('[data-link-note]')
		expect(note.text()).toBe('Link · nas.local:5000')
		expect(wrapper.text()).not.toContain('Running')
		expect(wrapper.find('.state-dot').exists()).toBe(false)
	})

	it('asks to edit a link whose address is not a web address', async () => {
		const { wrapper } = compactCard(true, { name: 'Bad', app_type: 'LinkApp', hostname: 'javascript:alert(1)', title: { en_us: 'Bad' } })

		expect(wrapper.find('[data-link-note]').text()).toBe('Invalid address, edit it')
	})

	it('opens a saved link completed, and opens nothing for a bad address', async () => {
		const open = vi.spyOn(window, 'open').mockImplementation(() => null)
		const good = compactCard(true, { name: 'Docs', app_type: 'LinkApp', hostname: '192.168.1.1:5000', title: { en_us: 'Docs' } })
		await good.wrapper.trigger('click')
		expect(open).toHaveBeenCalledWith('http://192.168.1.1:5000', '_blank', 'noreferrer')

		open.mockClear()
		const bad = compactCard(true, { name: 'Bad', app_type: 'LinkApp', hostname: 'javascript:alert(1)', title: { en_us: 'Bad' } })
		await bad.wrapper.trigger('click')
		expect(open).not.toHaveBeenCalled()
		open.mockRestore()
	})

	it('changes nothing on the classic card: only the icon opens the app', async () => {
		const { wrapper, homeShowFiles } = compactCard(false)

		await wrapper.find('.cards-content p').trigger('click')
		expect(homeShowFiles).not.toHaveBeenCalled()

		await wrapper.find('img').trigger('click')
		expect(homeShowFiles).toHaveBeenCalledTimes(1)
		expect(wrapper.attributes('role')).toBeUndefined()
	})
})

describe('the compact card favorites and subtitle (beta dashboard)', () => {
	const mounted = []
	// the menu is appended to the body: a card left mounted would leak its items into the next test
	afterEach(() => {
		mounted.splice(0).forEach(wrapper => wrapper.unmount())
	})

	function card(props) {
		const wrapper = mount(AppCard, {
			props: { item: { name: 'jellyfin', app_type: 'v2app', status: 'running', title: { en_us: 'Jellyfin' } }, ...props },
			global: {
				plugins: [Buefy, i18n],
				provide: { homeShowFiles: () => {}, openAppStore: () => {} },
				mocks: { $baseIp: 'localhost', $store: { getters: { canWrite: true, canReadModule: () => true } } },
			},
			attachTo: document.body,
		})
		mounted.push(wrapper)
		return wrapper
	}

	it('offers to pin the app from its menu, and says so once it is pinned', async () => {
		const wrapper = card({ compact: true })
		// the menu is appended to the body
		expect(document.body.textContent).toContain('Add to favorites')

		await wrapper.setProps({ favorite: true })
		expect(document.body.textContent).toContain('Remove from favorites')
	})

	it('asks the section to pin or unpin it', () => {
		const wrapper = card({ compact: true })

		wrapper.vm.toggleFavorite()

		expect(wrapper.emitted('toggleFavorite')).toEqual([[wrapper.vm.item]])
	})

	it('has no pin item on the classic card, and shows a subtitle only on the compact one', () => {
		expect(card({ compact: false }).text()).not.toContain('Your files')
		expect(document.body.textContent).not.toContain('Add to favorites')

		expect(card({ compact: true, subtitle: 'Your files' }).text()).toContain('Your files')
	})

	it('says the memory the app uses beside its state, on a running card only', async () => {
		const wrapper = card({ compact: true, memory: 1024 * 1024 * 640 })
		expect(wrapper.find('.app-state').text()).toContain('640 MB')

		await wrapper.setProps({ item: { name: 'jellyfin', app_type: 'v2app', status: 'exited', title: { en_us: 'Jellyfin' } } })
		expect(wrapper.find('.app-state').text()).not.toContain('MB')

		expect(card({ compact: true }).find('.app-state').text()).not.toContain('·')
	})

	it('says an update in a chip, and has no NEW marker, on the compact card only', async () => {
		const item = { name: 'jellyfin', app_type: 'v2app', status: 'running', update_available: true, title: { en_us: 'Jellyfin' } }
		const compact = card({ compact: true, item })
		await compact.setData({ newAppIds: ['jellyfin'] })

		expect(compact.find('.update-chip').text()).toBe('Available update')
		expect(compact.text()).not.toContain('NEW')
		// the corner tooltip of the classic card is not drawn a second time
		expect(compact.text()).not.toContain('Update available')

		const classic = card({ compact: false, item })
		await classic.setData({ newAppIds: ['jellyfin'] })
		expect(classic.find('.update-chip').exists()).toBe(false)
		expect(classic.text()).toContain('NEW')
	})
})

describe('the backup badge on the tile', () => {
	const couple = (over = {}) => ({ app: 'syncthing', destination: 'nas', state: 'ok', running: false, last_error: '', last_ok_at: new Date(Date.now() - 3600000).toISOString(), ...over })
	const badge = wrapper => wrapper.findComponent(BackupBadge)

	it('asks the service for the backup state of this box when it is created', async () => {
		const wrapper = await card({})
		expect(refresh).toHaveBeenCalledTimes(1)
		wrapper.unmount()
	})

	it('shows ok for an app whose scheduled backups are all fine', async () => {
		backupStatus.states = [couple()]
		backupStatus.ok = true
		const wrapper = await card({})
		expect(badge(wrapper).props('kind')).toBe('ok')
		expect(badge(wrapper).props('title')).toContain('to nas')
		wrapper.unmount()
	})

	it('shows a cross with the reason when the last backup failed', async () => {
		backupStatus.states = [couple({ state: 'failed', last_error: 'disk full' })]
		backupStatus.ok = true
		const wrapper = await card({})
		expect(badge(wrapper).props('kind')).toBe('failed')
		expect(badge(wrapper).props('title')).toContain('disk full')
		wrapper.unmount()
	})

	it('says an app is stopped for the backup of another, and no longer once it runs', async () => {
		backupStatus.stoppedFor = { syncthing: 'redis' }
		backupStatus.ok = true
		const wrapper = await card({ status: 'exited' })
		expect(wrapper.find('[data-stopped-for-backup]').text()).toBe('Stopped during the backup of redis')
		await wrapper.setProps({ item: { ...wrapper.props('item'), status: 'running' } })
		expect(wrapper.find('[data-stopped-for-backup]').exists()).toBe(false)
		wrapper.unmount()
	})

	it('shows grey attention for a late backup', async () => {
		backupStatus.states = [couple({ state: 'late' })]
		backupStatus.ok = true
		const wrapper = await card({})
		expect(badge(wrapper).props('kind')).toBe('attention')
		wrapper.unmount()
	})

	it('shows nothing for an app without an enabled schedule', async () => {
		backupStatus.states = [couple({ app: 'jellyfin', state: 'failed', last_error: 'x' })]
		backupStatus.ok = true
		const wrapper = await card({})
		expect(badge(wrapper).exists()).toBe(false)
		wrapper.unmount()
	})

	it('shows nothing while the service is not ok, whatever it last held', async () => {
		backupStatus.states = [couple()]
		backupStatus.ok = false
		const wrapper = await card({})
		expect(badge(wrapper).exists()).toBe(false)
		wrapper.unmount()
	})

	it('appears when the service answers after the card was drawn', async () => {
		const wrapper = await card({})
		expect(badge(wrapper).exists()).toBe(false)
		backupStatus.states = [couple()]
		backupStatus.ok = true
		await nextTick()
		expect(badge(wrapper).props('kind')).toBe('ok')
		wrapper.unmount()
	})

	it.each([[false], [true]])('sits by the title, outside the action menu, on the card (compact: %s)', async (compact) => {
		backupStatus.states = [couple()]
		backupStatus.ok = true
		const wrapper = mount(AppCard, {
			props: { compact, item: { name: 'syncthing', app_type: 'v2app', status: 'running', title: { en_us: 'Syncthing' } } },
			global: { plugins: [Buefy, i18n], provide: { homeShowFiles: () => {}, openAppStore: () => {} }, mocks: { $baseIp: 'localhost', $store: { getters: { canWrite: true, canReadModule: () => true } } } },
			attachTo: document.body,
		})
		await nextTick()
		expect(badge(wrapper).exists()).toBe(true)
		expect(badge(wrapper).element.closest('.action-btn')).toBeNull()
		expect(badge(wrapper).element.closest('.app-text')).not.toBeNull()
		// the menu trigger is still there
		expect(wrapper.find('.action-btn').exists()).toBe(true)
		wrapper.unmount()
	})
})

describe('public sharing on the card', () => {
	const shared = { supported: true, reason: '', name: 'b', apps: [{ name: 'jellyfin', shared: true, url: 'https://jellyfin.b.box.x' }] }
	const shareButton = () => [...document.querySelectorAll('button')].find(b => b.textContent.includes('Share on the Internet'))

	it('shows Public on a shared app', async () => {
		publicShare.status = shared
		publicShare.ok = true
		const wrapper = await card({ name: 'jellyfin' })
		expect(wrapper.find('.public-badge').attributes('title')).toBe('https://jellyfin.b.box.x')
		expect(wrapper.find('.public-badge').text()).toBe('Public')
		expect(shareButton()).toBeTruthy()
		wrapper.unmount()
	})

	it('shows no badge on an app that is not shared', async () => {
		publicShare.status = shared
		publicShare.ok = true
		const wrapper = await card({ name: 'nextcloud' })
		expect(wrapper.find('.public-badge').exists()).toBe(false)
		wrapper.unmount()
	})

	it('no share entry on an old core', async () => {
		const wrapper = await card({ name: 'jellyfin' })
		expect(wrapper.find('.public-badge').exists()).toBe(false)
		expect(shareButton()).toBeUndefined()
		wrapper.unmount()
	})
})

describe('app card vulnerability badge', () => {
	const found = (summary) => {
		vulnScan.ok = true
		vulnScan.apps = { syncthing: { critical: 2, high: 5, actionable: true, ...summary } }
	}

	it('marks an app with a critical vulnerability that an update fixes, in place of the update badge', async () => {
		found()
		const classic = await card({ update_available: true })
		expect(badges(classic)).toEqual(['2 critical'])
		// red, not the green of an update that is only on offer
		expect(classic.findAllComponents(cTooltip)[0].props('modal')).toBe('is-danger')
		classic.unmount()

		const compact = mount(AppCard, {
			props: { compact: true, item: { name: 'syncthing', app_type: 'v2app', status: 'running', title: { en_us: 'Syncthing' }, update_available: true } },
			global: { plugins: [Buefy, i18n], provide: { homeShowFiles: () => {}, openAppStore: () => {} }, mocks: { $baseIp: 'localhost', $store: { getters: { canWrite: true, canReadModule: () => true } } } },
			attachTo: document.body,
		})
		await nextTick()
		const chips = compact.findAll('.update-chip')
		expect(chips).toHaveLength(1)
		expect(chips[0].text()).toBe('2 critical · update')
		expect(chips[0].classes()).toContain('is-critical')
		compact.unmount()
	})

	// the module keeps the offers five minutes: after "is up to date" its summary still says actionable
	it('shows no "update" chip once the grid says no update is offered', async () => {
		found()
		const classic = await card({ update_available: false })
		expect(badges(classic)).toEqual([])
		classic.unmount()

		const compact = mount(AppCard, {
			props: { compact: true, item: { name: 'syncthing', app_type: 'v2app', status: 'running', title: { en_us: 'Syncthing' }, update_available: false } },
			global: { plugins: [Buefy, i18n], provide: { homeShowFiles: () => {}, openAppStore: () => {} }, mocks: { $baseIp: 'localhost', $store: { getters: { canWrite: true, canReadModule: () => true } } } },
			attachTo: document.body,
		})
		await nextTick()
		expect(compact.findAll('.update-chip')).toHaveLength(0)
		compact.unmount()
	})

	const compactCard = async () => {
		const wrapper = mount(AppCard, {
			props: { compact: true, item: { name: 'syncthing', app_type: 'v2app', status: 'running', title: { en_us: 'Syncthing' }, update_available: true } },
			global: { plugins: [Buefy, i18n], provide: { homeShowFiles: () => {}, openAppStore: () => {} }, mocks: { $baseIp: 'localhost', $store: { getters: { canWrite: true, canReadModule: () => true } } } },
			attachTo: document.body,
		})
		await nextTick()
		return wrapper
	}

	it('shows the exploited chip when the app has exploited vulnerabilities', async () => {
		found({ exploited: 3, epss_max: 0.9 })
		const compact = await compactCard()
		expect(compact.find('.update-chip').text()).toBe('3 exploited · update')
		compact.unmount()
		const classic = await card({ update_available: true })
		expect(badges(classic)).toEqual(['3 exploited'])
		classic.unmount()
	})

	it('never shows "0 critical" for an app actionable through an exploited high', async () => {
		found({ critical: 0, exploited: 1, actionable: true })
		const compact = await compactCard()
		expect(compact.find('.update-chip').text()).toBe('1 exploited · update (one)')
		expect(compact.text()).not.toContain('0 critical')
		compact.unmount()
		const classic = await card({ update_available: true })
		expect(badges(classic)).toEqual(['1 exploited'])
		classic.unmount()
	})

	it('keeps today\'s chip when exploited is missing', async () => {
		found()
		const compact = await compactCard()
		expect(compact.find('.update-chip').text()).toBe('2 critical · update')
		compact.unmount()
		found({ exploited: 0 })
		const classic = await card({ update_available: true })
		expect(badges(classic)).toEqual(['2 critical'])
		classic.unmount()
	})

	it('says nothing on the card when there is nothing to do about what was found', async () => {
		// high ones only, or critical ones no update fixes: they are in the Security window
		found({ actionable: false })
		const wrapper = await card({ update_available: true })
		expect(badges(wrapper)).toEqual(['Update available'])
		wrapper.unmount()
	})

	it('says nothing on a box without the module, or about an app that was not scanned', async () => {
		const without = await card({})
		expect(badges(without)).toEqual([])
		expect(document.body.textContent).not.toContain('Security')
		without.unmount()

		vulnScan.ok = true
		vulnScan.apps = { another: { critical: 2, high: 0, actionable: true } }
		const unscanned = await card({})
		expect(badges(unscanned)).toEqual([])
		unscanned.unmount()
	})

	it('reads the scans for the administrator only', async () => {
		const admin = await card({})
		expect(refreshVulnScan).toHaveBeenCalledTimes(1)
		admin.unmount()
		vi.mocked(refreshVulnScan).mockClear()

		found()
		const user = await card({}, { $store: { getters: { canWrite: false, canReadModule: () => true } } })
		expect(refreshVulnScan).not.toHaveBeenCalled()
		expect(badges(user)).toEqual([])
		user.unmount()
	})

	it('opens the Security window of a scanned app from its menu', async () => {
		found({ critical: 0, high: 5, actionable: false })
		const open = vi.fn()
		const wrapper = await card({})
		wrapper.vm.$buefy.modal.open = open
		expect(wrapper.vm.vuln).toMatchObject({ high: 5 })
		wrapper.vm.showSecurity()
		expect(open).toHaveBeenCalledTimes(1)
		expect(open.mock.calls[0][0]).toMatchObject({ component: SecurityModal, hasModalCard: true, customClass: 'security-modal', props: { app: 'syncthing' } })
		wrapper.unmount()
	})

	it('reads nothing of a system app or a container that carries an app\'s name', async () => {
		found()
		const system = await card({ app_type: 'system' })
		expect(system.vm.vuln).toBe(null)
		system.unmount()
		const container = await card({ app_type: 'container' })
		expect(container.vm.vuln).toBe(null)
		container.unmount()
	})
})

describe('the version an app runs (CasaOS#179)', () => {
	it('says it under the name on the classic card', async () => {
		const wrapper = await card({ version: '1.27.2' })
		expect(wrapper.find('[data-app-version]').text()).toBe('1.27.2')
		wrapper.unmount()
	})

	it('says it on its own line under Running on the compact card, whole on hover (CasaOS#179)', async () => {
		const wrapper = mount(AppCard, {
			props: { item: { name: 'syncthing', app_type: 'v2app', status: 'running', title: { en_us: 'Syncthing' }, version: '1.27.2' }, compact: true },
			global: {
				plugins: [Buefy, i18n],
				provide: { homeShowFiles: () => {}, openAppStore: () => {} },
				mocks: { $baseIp: 'localhost', $store: { getters: { canWrite: true, canReadModule: () => true } } },
			},
			attachTo: document.body,
		})
		// after the state and the memory, a desktop's narrow tile cut it off
		expect(wrapper.find('.app-state').text()).not.toContain('1.27.2')
		const version = wrapper.findAll('[data-app-version]')
		expect(version).toHaveLength(1)
		expect(version[0].text()).toBe('1.27.2')
		expect(version[0].classes()).toContain('app-version')
		expect(version[0].attributes('title')).toBe('Version: 1.27.2')
		wrapper.unmount()
	})

	it('says nothing when the backend sent none', async () => {
		const wrapper = await card({})
		expect(wrapper.find('[data-app-version]').exists()).toBe(false)
		wrapper.unmount()
	})

	it('links its release notes in the menu, in a new tab', async () => {
		const wrapper = await card({ release_notes: 'https://github.com/syncthing/syncthing/releases' })
		const link = document.querySelector('[data-release-notes]')
		expect(link.getAttribute('href')).toBe('https://github.com/syncthing/syncthing/releases')
		expect(link.getAttribute('target')).toBe('_blank')
		expect(link.getAttribute('rel')).toBe('noopener noreferrer')
		wrapper.unmount()
	})

	it('has no release notes entry without a link', async () => {
		const wrapper = await card({})
		expect(document.querySelector('[data-release-notes]')).toBeNull()
		wrapper.unmount()
	})
})

// CasaOS#171: the owner leaves an app out of the update checks from its menu
describe('app card update checks', () => {
	const owner = { $store: { getters: { canWrite: true, isAdmin: true, canReadModule: () => true } } }

	it('offers the owner to stop the checks, and says when they are off', async () => {
		let wrapper = await card({}, owner)
		expect(document.querySelector('[data-update-checks]').textContent.trim()).toBe('Do not check for updates')
		wrapper.unmount()

		wrapper = await card({ update_checks_off: true }, owner)
		expect(document.querySelector('[data-update-checks]').textContent.trim()).toBe('Check for updates again')
		wrapper.unmount()
	})

	it('is for the owner alone, and only for an app ReCasaOS runs', async () => {
		let wrapper = await card({})
		expect(document.querySelector('[data-update-checks]')).toBeNull()
		wrapper.unmount()

		wrapper = await card({ app_type: 'container' }, owner)
		expect(document.querySelector('[data-update-checks]')).toBeNull()
		wrapper.unmount()

		// built from a repository: its own deployments do not read the list
		wrapper = await card({ git: { repository: 'https://github.com/x/y' } }, owner)
		expect(document.querySelector('[data-update-checks]')).toBeNull()
		wrapper.unmount()
	})

	it('turns them off, then the card reads its state again', async () => {
		const put = vi.spyOn(updates, 'setUpdateChecks').mockResolvedValue({ data: { data: { off: true } } })
		const wrapper = await card({}, owner)
		document.querySelector('[data-update-checks]').click()
		await flushPromises()
		expect(put).toHaveBeenCalledWith('syncthing', true)
		expect(wrapper.emitted('updateState')).toHaveLength(1)
		put.mockRestore()
		wrapper.unmount()
	})

	it('says so when the box refuses', async () => {
		const put = vi.spyOn(updates, 'setUpdateChecks').mockRejectedValue(new Error('400'))
		const wrapper = await card({ update_checks_off: true }, owner)
		document.querySelector('[data-update-checks]').click()
		await flushPromises()
		expect(put).toHaveBeenCalledWith('syncthing', false)
		expect(wrapper.emitted('updateState')).toBeUndefined()
		expect(document.body.textContent).toContain('The update checks could not be changed')
		put.mockRestore()
		wrapper.unmount()
	})
})

// the copy of an app's data taken before an update: going back to it, dropping it, and
// updating without one
describe('app card copy before an update', () => {
	const owner = { $store: { getters: { canWrite: true, isAdmin: true, canReadModule: () => true } } }
	const copy = { taken_at: '2026-11-30T10:00:00Z', from: 'syncthing/syncthing:1.27', to: 'syncthing/syncthing:1.28', bytes: 3 * 1024 ** 3, not_covered: ['/media/films'] }
	const answer = data => Promise.resolve({ data: { data } })
	const entries = () => ['[data-go-back]', '[data-drop-copy]', '[data-without-copy]'].map(s => document.querySelector(s))

	afterEach(() => vi.restoreAllMocks())

	it('offers the owner the three entries, and none to anyone else or to a git app', async () => {
		let wrapper = await card({ before_update: true }, owner)
		expect(entries().every(Boolean)).toBe(true)
		expect(document.querySelector('[data-go-back]').textContent.trim()).toBe('Go back to the version before')
		expect(document.querySelector('[data-drop-copy]').textContent.trim()).toBe('Delete the copy before the update')
		expect(document.querySelector('[data-without-copy]').textContent.trim()).toBe('Update without a copy')
		wrapper.unmount()

		wrapper = await card({ before_update: true, update_without_copy: true }, owner)
		expect(document.querySelector('[data-without-copy]').textContent.trim()).toBe('Update with a copy again')
		wrapper.unmount()

		wrapper = await card({ before_update: true })
		expect(entries().some(Boolean)).toBe(false)
		wrapper.unmount()

		wrapper = await card({ before_update: true, git: { repository: 'https://github.com/x/y' } }, owner)
		expect(entries().some(Boolean)).toBe(false)
		wrapper.unmount()
	})

	it('names Podman on the tile, and leaves out the copy an update never makes there', async () => {
		let wrapper = await card({ engine: 'podman', update_without_copy: true }, owner)
		expect(wrapper.find('[data-engine]').text()).toBe('Podman')
		expect(document.querySelector('[data-without-copy]')).toBeNull()
		wrapper.unmount()

		wrapper = await card({}, owner)
		expect(wrapper.find('[data-engine]').exists()).toBe(false)
		wrapper.unmount()
	})

	it('has nothing to go back to nor to delete without a copy', async () => {
		const wrapper = await card({}, owner)
		const [back, drop, without] = entries()
		expect(back).toBeNull()
		expect(drop).toBeNull()
		expect(without).not.toBeNull()
		wrapper.unmount()
	})

	it('says the date, the version, what is lost and what is not put back, then goes back once confirmed', async () => {
		const get = vi.spyOn(updates, 'getBeforeUpdate').mockReturnValue(answer({ copy }))
		const restore = vi.spyOn(updates, 'restoreBeforeUpdate').mockResolvedValue({ status: 202 })
		const confirm = vi.fn()
		const wrapper = await card({ before_update: true }, { ...owner, $buefy: { dialog: { confirm }, toast: { open: vi.fn() } } })
		document.querySelector('[data-go-back]').click()
		await flushPromises()

		expect(get).toHaveBeenCalledWith('syncthing')
		const { message, type, onConfirm } = confirm.mock.calls[0][0]
		expect(type).toBe('is-danger')
		expect(message).toContain('syncthing/syncthing:1.27')
		expect(message).toContain(new Date(copy.taken_at).toLocaleString())
		expect(message).toContain('is lost')
		expect(message).toContain('Not put back: /media/films.')
		expect(restore).not.toHaveBeenCalled()

		await onConfirm()
		expect(restore).toHaveBeenCalledWith('syncthing')
		wrapper.unmount()
	})

	it('says nothing of what is not put back when everything is', async () => {
		vi.spyOn(updates, 'getBeforeUpdate').mockReturnValue(answer({ copy: { ...copy, not_covered: [] } }))
		const confirm = vi.fn()
		const wrapper = await card({ before_update: true }, { ...owner, $buefy: { dialog: { confirm } } })
		document.querySelector('[data-go-back]').click()
		await flushPromises()
		expect(confirm.mock.calls[0][0].message).not.toContain('Not put back')
		wrapper.unmount()
	})

	it('shows what the box answers when it cannot go back', async () => {
		vi.spyOn(updates, 'getBeforeUpdate').mockReturnValue(answer({ copy }))
		vi.spyOn(updates, 'restoreBeforeUpdate').mockRejectedValue({ response: { status: 409, data: { message: 'syncthing/syncthing:1.28 is also run by relay: stop or update it first' } } })
		const confirm = vi.fn()
		const toast = vi.fn()
		const wrapper = await card({ before_update: true }, { ...owner, $buefy: { dialog: { confirm }, toast: { open: toast } } })
		document.querySelector('[data-go-back]').click()
		await flushPromises()
		await confirm.mock.calls[0][0].onConfirm()
		expect(toast.mock.calls.at(-1)[0].message).toContain('is also run by relay: stop or update it first')
		expect(toast.mock.calls.at(-1)[0].type).toBe('is-danger')
		wrapper.unmount()
	})

	it('says the box did not answer when an error carries no message, and no copy only when the go-back finds none', async () => {
		const toast = vi.fn()
		const confirm = vi.fn()
		const last = () => toast.mock.calls.at(-1)[0].message
		vi.spyOn(updates, 'getBeforeUpdate').mockRejectedValueOnce({})
		const wrapper = await card({ before_update: true }, { ...owner, $buefy: { dialog: { confirm }, toast: { open: toast } } })
		document.querySelector('[data-drop-copy]').click()
		await flushPromises()
		expect(last()).toBe('The box did not answer: try again.')

		vi.spyOn(updates, 'getBeforeUpdate').mockReturnValue(answer({ copy }))
		document.querySelector('[data-go-back]').click()
		await flushPromises()
		vi.spyOn(updates, 'restoreBeforeUpdate').mockRejectedValueOnce({ response: { status: 404 } })
		await confirm.mock.calls.at(-1)[0].onConfirm()
		expect(last()).toBe('There is no copy from before the last update.')
		vi.spyOn(updates, 'restoreBeforeUpdate').mockRejectedValueOnce({ response: { status: 500 } })
		await confirm.mock.calls.at(-1)[0].onConfirm()
		expect(last()).toBe('The box did not answer: try again.')

		// the box answered with no copy at all: that is what it says
		vi.spyOn(updates, 'getBeforeUpdate').mockReturnValue(answer({}))
		document.querySelector('[data-go-back]').click()
		await flushPromises()
		expect(last()).toBe('There is no copy from before the last update.')
		wrapper.unmount()
	})

	it('deletes the copy once confirmed, its size in the question', async () => {
		vi.spyOn(updates, 'getBeforeUpdate').mockReturnValue(answer({ copy }))
		const drop = vi.spyOn(updates, 'dropBeforeUpdate').mockResolvedValue({})
		const confirm = vi.fn()
		const wrapper = await card({ before_update: true }, { ...owner, $buefy: { dialog: { confirm } } })
		document.querySelector('[data-drop-copy]').click()
		await flushPromises()

		expect(confirm.mock.calls[0][0].message).toContain('3 GB')
		expect(confirm.mock.calls[0][0].message).toContain('no longer be possible')
		expect(drop).not.toHaveBeenCalled()
		await confirm.mock.calls[0][0].onConfirm()
		expect(drop).toHaveBeenCalledWith('syncthing')
		expect(wrapper.emitted('updateState')).toHaveLength(1)
		wrapper.unmount()
	})

	it('turns the copy off for the app, then the card reads its state again', async () => {
		const put = vi.spyOn(updates, 'setUpdateWithoutCopy').mockResolvedValue({ data: { data: { on: true } } })
		const wrapper = await card({}, owner)
		document.querySelector('[data-without-copy]').click()
		await flushPromises()
		expect(put).toHaveBeenCalledWith('syncthing', true)
		expect(wrapper.emitted('updateState')).toHaveLength(1)
		wrapper.unmount()
	})

	describe('an update with no room for the copy', () => {
		async function setup(item = {}, room = { fits: false, bytes: 2 * 1024 ** 3 }) {
			const get = vi.spyOn(updates, 'getBeforeUpdate').mockReturnValue(answer({ room }))
			const confirm = vi.fn()
			const updateComposeApp = vi.fn(() => Promise.resolve({ status: 200, data: { message: 'In the process of asynchronous updating.' } }))
			const wrapper = await card(item, {
				...owner,
				$buefy: { dialog: { confirm }, toast: { open: vi.fn() } },
				$openAPI: { appManagement: { compose: { updateComposeApp } } },
				$messageBus: () => {},
			})
			wrapper.vm.checkAppVersion('syncthing')
			await flushPromises()
			return { wrapper, get, confirm, updateComposeApp }
		}

		it('asks first, and sends without_copy only after yes', async () => {
			const { wrapper, get, confirm, updateComposeApp } = await setup()
			expect(get).toHaveBeenCalledWith('syncthing', true)
			expect(updateComposeApp).not.toHaveBeenCalled()
			expect(confirm.mock.calls[0][0].message).toBe('No room for the copy before the update (2 GB needed). Update without a copy?')

			await confirm.mock.calls[0][0].onConfirm()
			await flushPromises()
			expect(updateComposeApp).toHaveBeenCalledWith('syncthing', undefined, { params: { without_copy: true } })
			wrapper.unmount()
		})

		it('says the disk is what is short, with what is free and what must stay free (CasaOS#307)', async () => {
			const { wrapper, confirm } = await setup({}, { fits: false, bytes: 54086123, disk: '/DATA', free: 36 * 1024 ** 3, keep: 100 * 1024 ** 3 })
			expect(confirm.mock.calls[0][0].message).toBe('Not enough room on /DATA for the copy before the update: it needs 51.58 MB, 36 GB is free and 100 GB must stay free. Update without a copy?')
			wrapper.unmount()
		})

		it('says a room that could not be measured, and still lets the owner go without a copy', async () => {
			const { wrapper, confirm, updateComposeApp } = await setup({}, { fits: false, bytes: 0, error: 'open /DATA/AppData/syncthing/x: permission denied' })
			const message = confirm.mock.calls[0][0].message
			expect(message).toBe('The room for the copy before the update could not be measured: open /DATA/AppData/syncthing/x: permission denied. Update without a copy?')
			expect(message).not.toContain('Not enough room')

			await confirm.mock.calls[0][0].onConfirm()
			await flushPromises()
			expect(updateComposeApp).toHaveBeenCalledWith('syncthing', undefined, { params: { without_copy: true } })
			wrapper.unmount()
		})

		it('updates nothing when the owner says no', async () => {
			const { wrapper, confirm, updateComposeApp } = await setup()
			confirm.mock.calls[0][0].onCancel()
			await flushPromises()
			expect(updateComposeApp).not.toHaveBeenCalled()
			expect(wrapper.vm.isCheckThenUpdate).toBe(false)
			wrapper.unmount()
		})

		it('updates at once when the copy fits', async () => {
			const { wrapper, confirm, updateComposeApp } = await setup({}, { fits: true, bytes: 10 })
			expect(confirm).not.toHaveBeenCalled()
			expect(updateComposeApp).toHaveBeenCalledWith('syncthing')
			wrapper.unmount()
		})

		it('does not measure a git app, which the box never copies', async () => {
			const { wrapper, get, updateComposeApp } = await setup({ git: { repository: 'https://github.com/x/y' } })
			expect(get).not.toHaveBeenCalled()
			expect(updateComposeApp).toHaveBeenCalledWith('syncthing')
			wrapper.unmount()
		})

		it('does not measure an app the owner updates without a copy', async () => {
			const { wrapper, get, confirm, updateComposeApp } = await setup({ update_without_copy: true })
			expect(get).not.toHaveBeenCalled()
			expect(confirm).not.toHaveBeenCalled()
			expect(updateComposeApp).toHaveBeenCalledWith('syncthing')
			wrapper.unmount()
		})
	})
})

describe('the way to the containers of an app, from its card', () => {
	const item = { name: 'jellyfin', app_type: 'v2app', status: 'running', title: { en_us: 'Jellyfin' } }
	function compactCard(canWrite = true, props = {}) {
		return mount(AppCard, {
			props: { compact: true, item, ...props },
			global: {
				plugins: [Buefy, i18n],
				provide: { homeShowFiles: () => {}, openAppStore: () => {} },
				mocks: { $baseIp: 'localhost', $messageBus: () => {}, $store: { getters: { canWrite, canReadModule: () => true } } },
			},
			attachTo: document.body,
		})
	}

	it('opens the settings on the Containers tab from the state line, and not the app', async () => {
		// the card's own click is what opens the app: taken before the card is made, so that the card calls the spy
		const opened = vi.spyOn(AppCard.methods, 'openApp').mockImplementation(() => {})
		const wrapper = compactCard()
		const link = wrapper.find('[data-state-link]')

		expect(link.text()).toBe('Running')
		expect(link.attributes('title')).toBe('See its containers')
		// read aloud, the state and where it leads
		expect(link.attributes('aria-label')).toBe('Running. See its containers')
		await link.trigger('click')
		expect(wrapper.emitted('configApp')).toEqual([[item, true, 'containers']])
		// the card heard the click, as an open menu elsewhere must, and did not open the app
		expect(opened).not.toHaveBeenCalled()
		// while a click beside it is the card's
		await wrapper.find('.app-text .title-row').trigger('click')
		expect(opened).toHaveBeenCalledTimes(1)
		opened.mockRestore()
		wrapper.unmount()
	})

	it('has a Containers entry in the menu of the card, under Setting, on both dashboards', async () => {
		for (const compact of [true, false]) {
			const wrapper = compactCard(true, { compact })
			await nextTick()
			const entries = [...document.body.querySelectorAll('.dropdown-item button, .dropdown-item a')].map(b => b.textContent.trim())
			expect(entries.indexOf('Containers')).toBe(entries.indexOf('Setting') + 1)
			document.body.querySelector('[data-containers]').click()
			expect(wrapper.emitted('configApp')).toEqual([[item, true, 'containers']])
			wrapper.unmount()
			document.body.innerHTML = ''
		}
	})

	it('offers no way to the containers of an app built from a repository that has none yet', async () => {
		const wrapper = compactCard(true, { item: { ...item, status: '', git: { new_commits: false, state: 'build_failed', deployed: false } } })
		await nextTick()

		expect(wrapper.find('[data-state-link]').exists()).toBe(false)
		expect(document.body.querySelector('[data-containers]')).toBeNull()
		wrapper.unmount()
	})

	it('says how many containers the app has past one, on hover of the link, and leaves the line as it was', async () => {
		// the tests read no language file: this sentence is given, or its figure would stay a name in braces
		i18n.global.mergeLocaleMessage('en_us', { 'See its {count} containers': 'See its {count} containers' })
		const several = compactCard(true, { containers: 5 })
		const reader = compactCard(false, { containers: 5 })
		const one = compactCard(true, { containers: 1 })

		expect(several.find('[data-state-link]').attributes('title')).toBe('See its 5 containers')
		expect(several.find('.app-state').text()).toBe('Running')
		expect(reader.find('.app-state').text()).toBe('Running')
		expect(one.find('[data-state-link]').attributes('title')).toBe('See its containers')
		for (const wrapper of [several, reader, one])
			wrapper.unmount()
	})

	it('keeps the plain way to the settings as it was', async () => {
		const wrapper = compactCard()
		wrapper.vm.configApp()
		expect(wrapper.emitted('configApp')).toEqual([[item, true]])
		wrapper.unmount()
	})

	it('leaves the state as plain words, and the menu without the entry, for an account that may not change the app', async () => {
		const wrapper = compactCard(false)
		await nextTick()

		expect(wrapper.find('[data-state-link]').exists()).toBe(false)
		expect(wrapper.find('.app-state').text()).toContain('Running')
		expect(document.body.querySelector('[data-containers]')).toBeNull()
		wrapper.unmount()
	})
})

describe('an app whose images are built on the box', () => {
	// no registry holds them, so `Check then update` never finds anything: its update is a rebuild
	function offersRebuild() {
		return [...document.body.querySelectorAll('button')]
			.find(b => b.textContent.includes('Rebuild images'))
	}

	it('is offered the rebuild', async () => {
		const wrapper = await card({ built: true })
		expect(offersRebuild()).toBeTruthy()
		wrapper.unmount()
	})

	it('is the only kind of app offered it', async () => {
		const pulled = await card({})
		expect(offersRebuild()).toBeFalsy()
		pulled.unmount()

		// a git app is deployed from its Repository tab
		const git = await card({ built: true, git: { state: 'deployed', new_commits: false, deployed: true } })
		expect(offersRebuild()).toBeFalsy()
		git.unmount()

		const reader = await card({ built: true }, { $store: { getters: { canWrite: false, canReadModule: () => true } } })
		expect(offersRebuild()).toBeFalsy()
		reader.unmount()
	})

	it('asks the box for it and waits', async () => {
		const rebuild = vi.spyOn(updates, 'rebuild').mockResolvedValue({})
		const wrapper = await card({ built: true })

		offersRebuild().click()
		await flushPromises()

		expect(rebuild).toHaveBeenCalledWith('syncthing')
		expect(wrapper.vm.isRebuildingImages).toBe(true)
		expect(wrapper.vm.isLoading).toBe(true)
		rebuild.mockRestore()
		wrapper.unmount()
	})

	it('shows why the box refused, and stops waiting', async () => {
		const rebuild = vi.spyOn(updates, 'rebuild').mockRejectedValue({ response: { data: { message: 'the sources of service `hermes` are not on this box' } } })
		const open = vi.fn()
		const wrapper = await card({ built: true }, { $buefy: { toast: { open } } })

		await wrapper.vm.rebuildImages()

		expect(wrapper.vm.isRebuildingImages).toBe(false)
		expect(open.mock.calls[0][0].type).toBe('is-danger')
		expect(open.mock.calls[0][0].message).toContain('are not on this box')
		rebuild.mockRestore()
		wrapper.unmount()
	})

	it.each(['app:update-end', 'app:update-error'])('stops waiting on %s', async (event) => {
		const wrapper = await card({ built: true }, { $buefy: { toast: { open: vi.fn() } } })
		wrapper.vm.isRebuildingImages = true

		wrapper.vm.$options.sockets[event].call(wrapper.vm, { Properties: { 'app:name': 'jellyfin' } })
		expect(wrapper.vm.isRebuildingImages).toBe(true)

		wrapper.vm.$options.sockets[event].call(wrapper.vm, { Properties: { 'app:name': 'syncthing', 'message': 'the Dockerfile does not build' } })
		expect(wrapper.vm.isRebuildingImages).toBe(false)
		wrapper.unmount()
	})
})
