// @vitest-environment happy-dom

import { flushPromises, shallowMount } from '@vue/test-utils'
import Buefy from 'buefy'
import { describe, expect, it, vi } from 'vitest'
import { listEngines } from '@/service/engines'
import AppPanel from './AppPanel.vue'
import ComposeConfig from './ComposeConfig.vue'
import ComposeEditor from './ComposeEditor.vue'
import EnvEditor from './EnvEditor.vue'
import GitRepoTab from './GitRepoTab.vue'

vi.mock('@/service/engines', () => ({ listEngines: vi.fn().mockResolvedValue([]) }))

// lottie-web paints into a canvas the moment it is imported and happy-dom has no
// 2d context, so the import itself throws.
vi.mock('lottie-web-vue', () => ({ default: { name: 'lottie-animation', template: '<div/>' } }))

const COMPOSE = 'name: jarvis\nservices:\n  web:\n    image: nginx\n'

// The settings panel of an installed app, as AppSection opens it. Every other
// request it makes on its way up never settles: they are not what is under test.
async function panel(answer, props = {}, stubs = {}, getters = { isAdmin: false, canWrite: true, canReadModule: () => true }) {
	const pending = () => new Promise(() => {})
	const get = answer instanceof Error ? vi.fn().mockRejectedValue(answer) : vi.fn().mockResolvedValue({ data: { data: answer } })
	const wrapper = shallowMount(AppPanel, {
		props: {
			id: 'jarvis',
			state: 'update',
			isCasa: true,
			runningStatus: 'running',
			configData: { memory: { total: 4 * 1024 * 1024 * 1024 }, networks: [] },
			settingComposeData: COMPOSE,
			...props,
		},
		global: {
			stubs,
			plugins: [Buefy],
			// the install progress is rendered through it, and nothing here installs
			directives: { 'dompurify-html': {} },
			mocks: {
				$t: key => key,
				$messageBus: () => {},
				$store: { state: { isMobile: false }, getters },
				$api: { gitApps: { get }, sys: { hardwareInfo: pending }, container: { getComposeEnv: () => Promise.resolve({ data: 'A=1\n' }) } },
				$openAPI: { appManagement: { appStore: { composeAppStoreInfoList: pending } } },
			},
		},
	})
	await flushPromises()
	return { wrapper, get }
}

// v-show, read off the element: isVisible() needs a wrapper attached to a document
function shown(component) {
	return component.element.style.display !== 'none'
}

function gitApp(fields = {}) {
	return { app: 'jarvis', origin: 'created', remote: 'https://example.com/jarvis.git', branch: 'main', env_tracked: false, history: [], ...fields }
}

describe('appPanel of a git app', () => {
	it('asks once whether the app is a git app, and adds no tab when it is not', async () => {
		const { wrapper, get } = await panel(Object.assign(new Error('404'), { response: { status: 404 } }))
		expect(get).toHaveBeenCalledWith('jarvis')
		expect(wrapper.vm.gitApp).toBeNull()
		expect(wrapper.find('.git-notice').exists()).toBe(false)
		expect(shown(wrapper.findComponent(ComposeConfig))).toBe(true)
		wrapper.unmount()
	})

	it('points Settings and Compose of a git app to its repository', async () => {
		const { wrapper } = await panel(gitApp())
		expect(wrapper.find('.git-notice').exists()).toBe(true)
		// kept mounted and hidden: it names the service the terminal opens on
		expect(wrapper.findComponent(ComposeConfig).exists()).toBe(true)
		expect(shown(wrapper.findComponent(ComposeConfig))).toBe(false)

		await wrapper.setData({ editorTab: 'compose' })
		expect(wrapper.find('.git-notice').exists()).toBe(true)
		expect(wrapper.findComponent(ComposeEditor).exists()).toBe(false)

		await wrapper.setData({ editorTab: 'repository' })
		expect(wrapper.findComponent(GitRepoTab).props('gitApp').app).toBe('jarvis')
		wrapper.unmount()
	})

	it('takes the app the Repository tab hands back', async () => {
		const { wrapper } = await panel(gitApp({ origin: 'adoptable' }))
		await wrapper.setData({ editorTab: 'repository' })
		wrapper.findComponent(GitRepoTab).vm.$emit('change', gitApp({ origin: 'adopted', env_tracked: true }))
		await flushPromises()
		expect(wrapper.findComponent(GitRepoTab).props('gitApp').origin).toBe('adopted')
		expect(wrapper.vm.envTracked).toBe(true)
		wrapper.unmount()
	})

	it('keeps .env editable unless the repository tracks it', async () => {
		const editable = await panel(gitApp())
		await editable.wrapper.setData({ editorTab: 'env', envLoaded: true })
		expect(editable.wrapper.find('.git-notice').exists()).toBe(false)
		expect(editable.wrapper.findComponent(EnvEditor).props('readonly')).toBe(false)
		editable.wrapper.unmount()

		const tracked = await panel(gitApp({ env_tracked: true }))
		await tracked.wrapper.setData({ editorTab: 'env', envLoaded: true })
		expect(tracked.wrapper.find('.git-notice').exists()).toBe(true)
		expect(tracked.wrapper.findComponent(EnvEditor).props('readonly')).toBe(true)
		tracked.wrapper.unmount()
	})

	it('points an adoptable app to its repository too', async () => {
		const { wrapper } = await panel(gitApp({ origin: 'adoptable', env_tracked: true }))
		expect(wrapper.find('.git-notice').exists()).toBe(true)
		expect(shown(wrapper.findComponent(ComposeConfig))).toBe(false)

		await wrapper.setData({ editorTab: 'env', envLoaded: true })
		expect(wrapper.find('.git-notice').exists()).toBe(true)
		expect(wrapper.findComponent(EnvEditor).props('readonly')).toBe(true)
		wrapper.unmount()
	})

	it('is the Repository tab alone for a git app with no container', async () => {
		const { wrapper, get } = await panel(gitApp({ state: 'build_failed' }), { settingComposeData: '', runningStatus: '', repositoryOnly: true })
		expect(get).toHaveBeenCalledWith('jarvis')
		expect(wrapper.find('.compose-mode-switch').exists()).toBe(false)
		expect(wrapper.find('.git-notice').exists()).toBe(false)
		expect(wrapper.findComponent(ComposeConfig).exists()).toBe(false)
		expect(wrapper.findComponent(GitRepoTab).exists()).toBe(true)
		expect(wrapper.vm.panelTitle).toBe('jarvis')
		expect(wrapper.vm.showExportButton).toBe(false)
		wrapper.unmount()
	})
})

describe('appPanel and the installs on the message bus', () => {
	// Every panel open, in any tab, hears every install: the sockets plugin binds
	// the handlers of each instance.
	const begin = (wrapper, name) => AppPanel.sockets['app:install-begin'].call(wrapper.vm, { Properties: { 'app:name': name } })

	it('follows only the install it asked for, and only once', async () => {
		const { wrapper } = await panel(Object.assign(new Error('404'), { response: { status: 404 } }))
		const compose = { installComposeApp: vi.fn().mockRejectedValue({ response: { status: 500, data: 'down' } }) }
		wrapper.vm.$openAPI.appManagement.compose = compose

		begin(wrapper, 'syncthing')
		expect(wrapper.vm.currentInstallAppName).toBeNull()

		// a refused request starts no install of its own
		await wrapper.vm.installComposeApp(COMPOSE)
		begin(wrapper, 'syncthing')
		expect(wrapper.vm.currentInstallAppName).toBeNull()

		compose.installComposeApp = vi.fn().mockResolvedValue({ status: 200 })
		await wrapper.vm.installComposeApp(COMPOSE)
		begin(wrapper, 'jarvis')
		begin(wrapper, 'syncthing')
		expect(wrapper.vm.currentInstallAppName).toBe('jarvis')
		expect(wrapper.vm.currentSlide).toBe(2)
		wrapper.unmount()
	})

	// ReCasaOS/CasaOS#91: the refusal's whole body went in as the message, "[object Object]".
	it('says why the install was refused, and opens the form on the ports', async () => {
		const { wrapper } = await panel(Object.assign(new Error('404'), { response: { status: 404 } }))
		const ports = { ports_in_use: { tcp: ['3001'], udp: [] } }
		wrapper.vm.$openAPI.appManagement.compose = {
			installComposeApp: vi.fn().mockRejectedValue({ response: { status: 400, data: { message: 'there are ports in use', data: ports } } }),
		}
		const toast = vi.spyOn(wrapper.vm.$buefy.toast, 'open').mockImplementation(() => {})

		await wrapper.vm.installComposeApp(COMPOSE)

		expect(toast).toHaveBeenCalledWith(expect.objectContaining({ message: 'there are ports in use' }))
		expect(wrapper.vm.errInfo).toEqual(ports)
		expect(wrapper.vm.currentSlide).toBe(1)
		wrapper.unmount()
	})
})

describe('the engine of an install', () => {
	const docker = { kind: 'docker', running: true, default: true }
	const podman = { kind: 'podman', running: true, default: false }
	const owner = { isAdmin: true, canWrite: true, canReadModule: () => true }
	const open = async (engines) => {
		listEngines.mockResolvedValueOnce(engines)
		const { wrapper } = await panel(Object.assign(new Error('404'), { response: { status: 404 } }), { state: 'install', settingComposeData: '' }, {}, owner)
		const install = vi.fn().mockResolvedValue({ status: 200 })
		wrapper.vm.$openAPI.appManagement.compose = { installComposeApp: install }
		return { wrapper, install }
	}

	it('is not asked on a box with Docker alone', async () => {
		const { wrapper, install } = await open([docker])
		expect(wrapper.find('[data-engine-choice]').exists()).toBe(false)
		await wrapper.vm.installComposeApp(COMPOSE)
		expect(install).toHaveBeenCalledWith(COMPOSE, false, true, undefined, undefined)
		wrapper.unmount()
	})

	it('goes with both ways to install once Podman is chosen', async () => {
		const { wrapper, install } = await open([docker, podman])
		expect(wrapper.find('[data-engine-choice]').exists()).toBe(true)
		await wrapper.setData({ engine: 'podman' })
		await wrapper.vm.installComposeApp(COMPOSE)
		await wrapper.vm.installAsWritten(COMPOSE)
		expect(install.mock.calls.map(call => call[4])).toEqual([{ params: { engine: 'podman' } }, { params: { engine: 'podman' } }])
		wrapper.unmount()
	})
})

describe('closing the panel with a draft open', () => {
	async function dirtyPanel() {
		const { wrapper } = await panel({})
		const confirm = vi.spyOn(wrapper.vm.$buefy.dialog, 'confirm').mockImplementation(() => {})
		return { wrapper, confirm }
	}

	it('closes at once with nothing to lose', async () => {
		const { wrapper, confirm } = await dirtyPanel()
		wrapper.vm.requestClose()

		expect(confirm).not.toHaveBeenCalled()
		expect(wrapper.emitted('close')).toHaveLength(1)
		wrapper.unmount()
	})

	it('asks first, closes only on Discard', async () => {
		const { wrapper, confirm } = await dirtyPanel()
		wrapper.vm.onEditorState({ canApply: true, isApplying: false, isDirty: true })
		wrapper.vm.requestClose()

		expect(confirm).toHaveBeenCalledTimes(1)
		expect(wrapper.emitted('close')).toBeUndefined()
		confirm.mock.calls[0][0].onConfirm()
		expect(wrapper.emitted('close')).toHaveLength(1)
		wrapper.unmount()
	})
})

describe('appPanel opened on a tab', () => {
	const none = () => Object.assign(new Error('404'), { response: { status: 404 } })
	// the Settings form says, when it is made, the name of the app and the service its terminal opens on
	const Form = {
		name: 'ComposeConfig',
		emits: ['updateMainName', 'updateDockerComposeServiceName', 'updateDockerComposeCommands'],
		created() {
			this.$emit('updateMainName', 'jarvis')
			this.$emit('updateDockerComposeServiceName', 'web')
		},
		template: '<div data-form></div>',
	}

	it('opens on Containers when the card asks for it, with the name and the service that only the Settings form says', async () => {
		const { wrapper } = await panel(none(), { initialTab: 'containers' }, { ComposeConfig: Form })

		expect(wrapper.vm.editorTab).toBe('containers')
		expect(wrapper.vm.currentInstallId).toBe('jarvis')
		expect(wrapper.vm.dockerComposeServiceName).toBe('web')
		expect(wrapper.vm.panelTitle).toBe('jarvis')
		// the form itself is gone with its tab
		expect(wrapper.find('[data-form]').exists()).toBe(false)
		wrapper.unmount()
	})

	it('opens on Settings without a tab or with another one, and on Repository alone for an app without a container', async () => {
		const plain = await panel(none())
		expect(plain.wrapper.vm.editorTab).toBe('settings')
		plain.wrapper.unmount()

		const other = await panel(none(), { initialTab: 'compose' })
		expect(other.wrapper.vm.editorTab).toBe('settings')
		other.wrapper.unmount()

		const repository = await panel(gitApp(), { initialTab: 'containers', repositoryOnly: true })
		expect(repository.wrapper.vm.editorTab).toBe('repository')
		repository.wrapper.unmount()
	})
})
