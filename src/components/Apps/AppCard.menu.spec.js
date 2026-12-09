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
			'Add to favorites', 'Back up', 'Check then update', 'Containers', 'Delete the copy before the update', 'Do not check for updates',
			'Go back to the version before', 'Logs', 'Open', 'Release notes', 'Security', 'Setting', 'Share on the Internet', 'Tips',
			'Uninstall', 'Update without a copy',
		])
		expect(hasPower()).toBe(true)
		wrapper.unmount()
	})

	it('leaves the owner\'s update choices to the owner', async () => {
		const wrapper = await card({ before_update: true }, WRITER)
		expect(entries()).toEqual(['Back up', 'Check then update', 'Containers', 'Logs', 'Open', 'Setting', 'Tips', 'Uninstall'])
		wrapper.unmount()
	})

	it('lets who may write start a stopped app', async () => {
		const wrapper = await card({ status: 'exited' }, WRITER)
		expect(entries()).toEqual(['Back up', 'Check then update', 'Containers', 'Logs', 'Setting', 'Tips', 'Uninstall', 'launch-and-open'])
		expect(hasPower()).toBe(true)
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
		expect(entries()).toEqual(['Back up', 'Check then update', 'Containers', 'Logs', 'Open', 'Setting', 'Tips', 'Uninstall'])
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
		expect(entries()).toEqual(['Delete', 'Setting', 'launch-and-open'])
		expect(hasPower()).toBe(false)
		wrapper.unmount()
	})
})
