// @vitest-environment happy-dom

import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { h } from 'vue'
import en from '@/assets/lang/en_US.json'
import fr from '@/assets/lang/fr_FR.json'
import SystemPackageUpdateModal from './SystemPackageUpdateModal.vue'
import source from './SystemPackageUpdateModal.vue?raw'

const answer = data => () => Promise.resolve({ data: { success: 200, data } })
const pending = () => new Promise(() => {})
const idle = { supported: true, manager: 'apt', state: 'idle', reboot_required: false }
// Buttons and messages keep their words, which is what is checked.
const withSlot = {
	render() {
		return h('div', this.$slots.default?.())
	},
}

let wrapper
afterEach(() => {
	wrapper?.unmount()
	localStorage.clear()
})

async function open(sys, mocks = {}) {
	wrapper = mount(SystemPackageUpdateModal, {
		global: {
			mocks: { $t: (key, params) => (params ? key.replace(/\{(\w+)\}/g, (_, name) => params[name]) : key), $api: { sys: { getSystemPackageUpdateStatus: answer(idle), ...sys } }, ...mocks },
			stubs: { 'b-button': withSlot, 'b-message': withSlot, 'b-icon': true },
		},
	})
	await flushPromises()
	return wrapper
}

describe('system packages', () => {
	it('a failed check says so, with the core\'s words, and not that nothing is to update', async () => {
		const failure = Object.assign(new Error('Request failed with status code 500'), { response: { data: { message: 'E: Could not get lock /var/lib/apt/lists/lock' } } })
		const w = await open({ getSystemPackages: () => Promise.reject(failure) })

		expect(w.text()).toContain('Could not check for system package updates.')
		expect(w.text()).toContain('E: Could not get lock /var/lib/apt/lists/lock')
		expect(w.text()).not.toContain('No system package updates are available.')
		expect(w.text()).not.toContain('Request failed with status code 500')
	})

	it('an unsupported host gets the translated sentence, the core\'s reason below, and no footer', async () => {
		const w = await open({ getSystemPackages: answer({ supported: false, reason: 'apt-get was not found on this host.', updates: [], count: 0 }) })

		expect(w.text()).toContain('System package updates are not supported on this host.')
		expect(w.text()).toContain('apt-get was not found on this host.')
		expect(w.find('footer').exists()).toBe(false)
	})

	// recorded on AlmaLinux 9.9: GET /v1/sys/packages. Nothing else of sys is stubbed, so a call to Docker's routes would throw.
	it('an AlmaLinux box is told why, with no error, no Docker update and no button that calls the refused routes', async () => {
		const w = await open({ getSystemPackages: answer({ supported: false, reason: 'System package updates are supported on Debian-family Linux systems only.', updates: [], count: 0, reboot_required: false }) })

		expect(w.text()).toContain('System package updates are not supported on this host.')
		expect(w.text()).toContain('System package updates are supported on Debian-family Linux systems only.')
		expect(w.text()).not.toContain('Could not check')
		expect(w.text()).not.toContain('Docker')
		expect(w.text()).not.toContain('Update packages')
		expect(w.text()).not.toContain('Check for updates')
		expect(w.find('.docker-confirm-button').exists()).toBe(false)
		expect(w.find('footer').exists()).toBe(false)
	})

	it('shows no footer while the update runs', async () => {
		const w = await open({
			getSystemPackageUpdateStatus: answer({ ...idle, state: 'running', log: 'Reading package lists...' }),
			getSystemPackages: pending,
		})

		expect(w.find('footer').exists()).toBe(false)
		expect(w.find('pre').text()).toBe('Reading package lists...')
	})
})

describe('docker on a line of its own', () => {
	const docker = {
		installed: true,
		origin: 'docker-repository',
		version: '29.8.1',
		restarts_docker: true,
		updates: [{ name: 'docker-ce', current_version: '5:29.8.1-1', candidate_version: '5:29.8.2-1' }],
		manual_command: 'sudo apt-get update && sudo apt-get install --only-upgrade docker-ce docker-ce-cli containerd.io',
	}
	const check = extra => answer({
		supported: true,
		manager: 'apt',
		updates: [{ name: 'libc6', current_version: '2.35-1', candidate_version: '2.35-2' }],
		count: 1,
		...extra,
	})

	it('shows its version and where it came from, what it has, the warning and the command to type', async () => {
		const w = await open({ getSystemPackages: check({ docker }) })

		const line = w.find('.docker-line')
		expect(line.exists()).toBe(true)
		expect(line.text()).toContain('Docker')
		expect(line.text()).toContain('29.8.1')
		expect(line.text()).toContain('Installed from Docker\'s own repository.')
		expect(line.text()).toContain('Docker has updates. This update leaves it alone.')
		expect(line.text()).toContain('docker-ce')
		expect(line.text()).toContain('every container stops until it is back')
		expect(line.find('pre.docker-command').text()).toBe(docker.manual_command)
		expect(w.find('.package-list').text()).toContain('libc6')
	})

	it('says that no newer Docker is offered, with no command, when apt has nothing for a source it can see', async () => {
		for (const origin of ['docker-repository', 'distribution']) {
			const w = await open({ getSystemPackages: check({ docker: { ...docker, origin, updates: [] } }) })

			expect(w.find('.docker-line').text()).toContain('No newer Docker is offered by this machine\'s package sources.')
			expect(w.find('.docker-line').text()).not.toContain('up to date')
			expect(w.find('.docker-line pre').exists()).toBe(false)
			w.unmount()
		}
	})

	it('says a newer Docker exists when it is on hold, and gives the command', async () => {
		const held = { ...docker, updates: [], candidate: '29.8.2', held: true, version: '28.0.4', manual_command: 'sudo apt-get update && sudo apt-get install --only-upgrade --allow-change-held-packages docker-ce' }
		const w = await open({ getSystemPackages: check({ docker: held }) })

		const line = w.find('.docker-line').text()
		expect(line).toContain('A newer Docker, 29.8.2, exists in this machine\'s package sources, but the package is on hold, so no update offers it.')
		expect(line).not.toContain('No newer Docker is offered')
		expect(w.find('pre.docker-command').text()).toContain('--allow-change-held-packages')
	})

	it('says a newer Docker exists when apt keeps it back without a hold', async () => {
		const w = await open({ getSystemPackages: check({ docker: { ...docker, updates: [], candidate: '29.8.2', held: false, version: '28.0.4' } }) })

		const line = w.find('.docker-line').text()
		expect(line).toContain('A newer Docker, 29.8.2, exists in this machine\'s package sources, but apt does not offer it for an update (a hold, or a dependency).')
		expect(line).not.toContain('on hold')
	})

	it('does not say "up to date" of a snap, which apt cannot see, and gives the command', async () => {
		const w = await open({ getSystemPackages: check({ docker: { installed: true, origin: 'snap', updates: [], manual_command: 'sudo snap refresh docker' } }) })

		const line = w.find('.docker-line').text()
		expect(line).toContain('Installed as a snap.')
		expect(line).toContain('ReCasaOS cannot see updates of a snap. Update it with the command below.')
		expect(line).not.toContain('Docker is up to date.')
		expect(w.find('pre.docker-command').text()).toBe('sudo snap refresh docker')
	})

	it('does not say "up to date" of a Docker whose source it does not know, and shows no command', async () => {
		const w = await open({ getSystemPackages: check({ docker: { installed: true, origin: 'unknown', version: '24.0.5', updates: [], manual_command: '' } }) })

		const line = w.find('.docker-line').text()
		expect(line).toContain('Installed from a source ReCasaOS does not recognise.')
		expect(line).toContain('offer no update for it')
		expect(line).not.toContain('Docker is up to date.')
		expect(w.find('.docker-line pre').exists()).toBe(false)
	})

	it('says it has no command when it has updates for a source it does not know', async () => {
		const w = await open({ getSystemPackages: check({ docker: { ...docker, origin: 'unknown', manual_command: '' } }) })

		expect(w.find('.docker-line').text()).toContain('ReCasaOS does not know how Docker was installed here, so it shows no command.')
		expect(w.find('.docker-line pre').exists()).toBe(false)
	})

	it('warns that Docker restarts only when what is pending restarts it', async () => {
		const plugin = { ...docker, restarts_docker: false, updates: [{ name: 'docker-compose-plugin', current_version: '2.40.0', candidate_version: '2.40.1' }] }
		const w = await open({ getSystemPackages: check({ docker: plugin }) })

		expect(w.find('.docker-line').text()).toContain('Docker has updates.')
		expect(w.find('.docker-line').text()).not.toContain('every container stops until it is back')
	})

	it('copes with a Docker object whose updates are null', async () => {
		const w = await open({ getSystemPackages: check({ docker: { ...docker, updates: null } }) })

		expect(w.find('.docker-line').text()).toContain('No newer Docker is offered by this machine\'s package sources.')
	})

	it('has no Docker line when the host reports none', async () => {
		const w = await open({ getSystemPackages: check({}) })

		expect(w.find('.docker-line').exists()).toBe(false)
	})

	it('shows Docker even when nothing else is to update, next to the "no updates" sentence', async () => {
		const w = await open({ getSystemPackages: check({ updates: [], count: 0, docker }) })

		expect(w.text()).toContain('No other system package updates are available.')
		expect(w.find('.docker-line').text()).toContain('docker-ce')
		expect(w.text()).not.toContain('Update packages')
	})

	it('says plainly that nothing is available when Docker has nothing either', async () => {
		const w = await open({ getSystemPackages: check({ updates: [], count: 0, docker: { ...docker, updates: [] } }) })

		expect(w.text()).toContain('No system package updates are available.')
		expect(w.text()).not.toContain('No other')
	})

	it('asks for confirmation of the listed packages and says Docker is not part of it', async () => {
		const confirm = vi.fn()
		const w = await open({ getSystemPackages: check({ docker }) }, { $buefy: { dialog: { confirm } } })

		w.vm.confirmUpdate()

		expect(confirm).toHaveBeenCalledTimes(1)
		expect(confirm.mock.calls[0][0].message).toContain('Docker is not part of this update.')
		expect(confirm.mock.calls[0][0].message).not.toContain('all available')
	})

	it('does not say Docker is not part of the update when the core did not say so', async () => {
		// an older core lists Docker's packages with the rest and installs them: the sentence would be false
		const confirm = vi.fn()
		const w = await open({ getSystemPackages: check({}) }, { $buefy: { dialog: { confirm } } })

		w.vm.confirmUpdate()

		expect(confirm.mock.calls[0][0].message).not.toContain('Docker')
	})

	it('shows the core\'s reason once when the update is refused, and checks the list again', async () => {
		const reason = 'another update or package operation is running on this box: casaos-update is running'
		const refusal = Object.assign(new Error('Request failed with status code 409'), { response: { status: 409, data: { message: reason, data: { ...idle, error: reason } } } })
		const getSystemPackages = vi.fn(check({ docker }))
		const w = await open({ getSystemPackages, startSystemPackageUpdate: () => Promise.reject(refusal) })
		expect(getSystemPackages).toHaveBeenCalledTimes(1)

		await w.vm.startUpdate()
		await flushPromises()

		expect(w.text().split(reason).length - 1).toBe(1)
		expect(getSystemPackages).toHaveBeenCalledTimes(2)
	})
})

// ---- updating Docker from the dialog ---------------------------------------------------------

const planId = 'ab'.repeat(32)
const enginePackages = [
	{ name: 'docker-ce', current_version: '5:28.0.4-1~debian.11~bullseye', candidate_version: '5:29.8.0-1~debian.11~bullseye' },
	{ name: 'containerd.io', current_version: '1.7.27-1', candidate_version: '2.3.6-1' },
]
// packages that are not installed yet: Docker 29 needs nftables, Docker 28 did not
const nftables = { name: 'nftables', current_version: '', candidate_version: '1.0.6-2+deb11u2', new: true }
const libnftables = { name: 'libnftables1', current_version: '', candidate_version: '1.0.6-2+deb11u2', new: true }
const planRefusal = 'The update would go beyond Docker\'s own packages and the few new ones they need, or could not be planned, so ReCasaOS will not run it.'
const dockerIdle = { supported: true, state: 'idle', outcome: '', error: '', error_code: '', exit_code: null, started_at: '', completed_at: '', from: '', to: '', not_returned: [], rollback_command: '', log: '' }
const dockerRun = extra => ({ ...dockerIdle, ...extra })
const running = dockerRun({ state: 'running', from: '28.0.4', started_at: '2026-10-09T10:00:00Z' })
const succeeded = dockerRun({ state: 'succeeded', outcome: 'success', from: '28.0.4', to: '29.8.0', completed_at: '2026-10-09T10:02:00Z' })
const reply = data => ({ data: { success: 200, data } })
const container = (name, restartPolicy, extra = {}) => ({ name, image: 'img', restart_policy: restartPolicy, host_network: false, ports: [], ...extra })
const containersOf = list => answer({ running: true, containers: list })
const translate = (key, params) => (params ? key.replace(/\{(\w+)\}/g, (_, name) => params[name]) : key)
// a button that can be pressed and disabled, unlike the stub that only keeps its words
const press = { props: ['disabled', 'loading'], emits: ['click'], template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>' }

// what GET /v1/sys/packages says on the owner's box: Debian 11, docker-ce 28.0.4, candidate 29.8.0
function dockerPackages(update = {}, docker = {}) {
	return answer({
		supported: true,
		manager: 'apt',
		updates: [],
		count: 0,
		docker: {
			installed: true,
			origin: 'docker-repository',
			version: '28.0.4',
			restarts_docker: true,
			updates: enginePackages,
			manual_command: 'sudo apt-get update && sudo apt-get install --only-upgrade docker-ce',
			update: { available: true, refusal: '', refusal_detail: [], from: '28.0.4', to: '29.8.0', major_jump: true, plan_id: planId, packages: enginePackages, ...update },
			...docker,
		},
	})
}

async function openDocker(sys = {}, mocks = {}) {
	wrapper = mount(SystemPackageUpdateModal, {
		// in the document, so that the focus and the scroll offset mean something
		attachTo: document.body,
		global: {
			mocks: {
				$t: translate,
				$api: {
					sys: {
						getSystemPackageUpdateStatus: answer(idle),
						getDockerUpdateStatus: answer(dockerIdle),
						getSystemPackages: dockerPackages(),
						getDockerContainers: containersOf([]),
						...sys,
					},
				},
				...mocks,
			},
			stubs: { 'b-button': press, 'b-message': withSlot, 'b-tag': withSlot, 'b-icon': true },
		},
	})
	await flushPromises()
	return wrapper
}

async function openConfirmation(w) {
	await w.find('.docker-update-button').trigger('click')
	await flushPromises()
}

// the core's refusals: the reason in `message` and in `data.error`, the code in `data.error_code`
function refused(status, code, reason, more = {}) {
	return Object.assign(new Error(`Request failed with status code ${status}`), { response: { status, data: { message: reason, data: { ...dockerIdle, error: reason, error_code: code, ...more } } } })
}

describe('the button that updates Docker', () => {
	it('is offered when the core says Docker can be updated, before the command that stays as the fallback', async () => {
		const w = await openDocker()

		const line = w.find('.docker-line')
		expect(line.find('.docker-update-button').text()).toBe('Update Docker')
		expect(line.find('pre.docker-command').text()).toContain('--only-upgrade')
		expect(line.html().indexOf('docker-update-button')).toBeLessThan(line.html().indexOf('docker-command'))
	})

	// the owner's box: docker-ce is kept back by a dependency, so the system update never lists it
	it('does not say that apt does not offer a newer Docker right above the button that installs it', async () => {
		const w = await openDocker({ getSystemPackages: dockerPackages({}, { updates: [], candidate: '29.8.0', held: false }) })

		const line = w.find('.docker-line').text()
		expect(line).toContain('A newer Docker, 29.8.0, exists in this machine\'s package sources. The system update does not install it, but Update Docker below does.')
		expect(line).not.toContain('apt does not offer it')
		// and the button itself comes after it
		expect(line.lastIndexOf('Update Docker')).toBeGreaterThan(line.indexOf('Docker below'))
		expect(w.find('.docker-update-button').exists()).toBe(true)
	})

	it('keeps saying why when there is no button for the newer Docker it knows of', async () => {
		const w = await openDocker({ getSystemPackages: dockerPackages({ available: false, refusal: 'disk' }, { updates: [], candidate: '29.8.0', held: false }) })

		expect(w.find('.docker-line').text()).toContain('apt does not offer it for an update (a hold, or a dependency).')
		expect(w.find('.docker-line').text()).not.toContain('Update Docker below')
	})

	it('is not offered by a core that does not know the update, and says nothing about it', async () => {
		const w = await openDocker({ getSystemPackages: dockerPackages(undefined, { update: undefined }) })

		expect(w.find('.docker-update-button').exists()).toBe(false)
		expect(w.find('.docker-refusal').exists()).toBe(false)
		expect(w.find('pre.docker-command').exists()).toBe(true)
	})

	it.each([
		['unsupported', 'This machine cannot update Docker from here.'],
		['origin', 'ReCasaOS only updates a Docker installed from Docker\'s own repository, and this one was not.'],
		['held', 'The Docker packages are on hold, and a hold is deliberate: ReCasaOS does not override it. To update anyway, use the command below.'],
		['daemon', 'ReCasaOS cannot reach Docker right now, so it will not update it. Check that Docker is running.'],
		['swarm', 'This machine is part of a Docker swarm, which ReCasaOS does not update.'],
		['plan', planRefusal],
		['disk', 'There is less than 1 GiB of free disk space where the update needs it, so ReCasaOS will not start it. Free some space and check again.'],
		['dpkg', 'A previous package operation was left unfinished on this machine. Finish it first, then check again.'],
		['something-new', 'ReCasaOS did not update Docker.'],
	])('refused with the code "%s": no button, this sentence, and the command to type', async (refusal, sentence) => {
		const w = await openDocker({ getSystemPackages: dockerPackages({ available: false, refusal }) })

		expect(w.find('.docker-update-button').exists()).toBe(false)
		expect(w.find('.docker-refusal').text()).toBe(sentence)
		expect(w.find('pre.docker-command').exists()).toBe(true)
	})

	it('names the packages a refused plan would have touched, as text', async () => {
		const names = ['docker-ce-cli', '<b>evil</b>']
		const w = await openDocker({ getSystemPackages: dockerPackages({ available: false, refusal: 'plan', refusal_detail: names }) })

		expect(w.find('.docker-refusal').text()).toContain('Blocked by: docker-ce-cli, <b>evil</b>.')
		expect(w.find('.docker-refusal b').exists()).toBe(false)
	})

	// the core's detail of a refused plan is package names, or one of its fixed markers in
	// parentheses: both are shown as given, under a label that reads right after either
	it.each([
		[['libc6', 'docker.io'], 'Blocked by: libc6, docker.io.'],
		[['(more than 10 new packages)'], 'Blocked by: (more than 10 new packages).'],
		[['(invalid name)'], 'Blocked by: (invalid name).'],
		[['libc6', '(invalid name)'], 'Blocked by: libc6, (invalid name).'],
	])('a refused plan with the detail %j says %j', async (detail, line) => {
		const w = await openDocker({ getSystemPackages: dockerPackages({ available: false, refusal: 'plan', refusal_detail: detail }) })

		expect(w.find('.docker-refusal').text()).toBe(`${planRefusal} ${line}`)
	})

	it.each([[[]], [null], [undefined], [['']]])('a refused plan with the detail %j is the sentence alone, with no label and no empty list', async (detail) => {
		const w = await openDocker({ getSystemPackages: dockerPackages({ available: false, refusal: 'plan', refusal_detail: detail }) })

		expect(w.find('.docker-refusal').text()).toBe(planRefusal)
	})

	it('is not matched by the core\'s English words: only the code speaks', async () => {
		const w = await openDocker({ getSystemPackages: dockerPackages({ available: false, refusal: 'held', refusal_detail: ['Docker is on hold'] }) })

		expect(w.find('.docker-refusal').text()).toContain('a hold is deliberate')
		expect(w.find('.docker-refusal').text()).not.toContain('Packages concerned')
	})

	// the check simulates without the dpkg lock and passes on a journal that the first real apt call refuses
	describe('refused because a package operation was left unfinished', () => {
		const sentence = 'A previous package operation was left unfinished on this machine. Finish it first, then check again.'
		const repair = 'sudo dpkg --configure -a && sudo apt-get -f install'
		const manual = 'sudo apt-get update && sudo apt-get install --only-upgrade docker-ce'

		it('gives the sentence, then the command that finishes it, then the manual command', async () => {
			const w = await openDocker({ getSystemPackages: dockerPackages({ available: false, refusal: 'dpkg' }) })

			expect(w.find('.docker-update-button').exists()).toBe(false)
			expect(w.find('.docker-refusal').text()).toBe(sentence)
			const commands = w.findAll('.docker-line pre.docker-command')
			expect(commands.map(pre => pre.text())).toEqual([repair, manual])
			expect(commands[0].attributes('aria-label')).toBe('Command to finish a half-finished install')
			expect(w.find('.docker-line').text()).toContain('A half-finished install must be completed first. In a terminal on this machine:')
			const html = w.find('.docker-line').html()
			expect(html.indexOf('docker-refusal')).toBeLessThan(html.indexOf('dpkg --configure'))
			expect(html.indexOf('dpkg --configure')).toBeLessThan(html.indexOf('--only-upgrade'))
		})

		it('does the same when the start was refused for it, and says the sentence once', async () => {
			const getSystemPackages = vi.fn()
				.mockImplementationOnce(dockerPackages())
				.mockImplementation(dockerPackages({ available: false, refusal: 'dpkg' }))
			const w = await openDocker({ getSystemPackages, startDockerUpdate: () => Promise.reject(refused(409, 'dpkg', 'english reason')) })
			await openConfirmation(w)

			await w.find('.docker-confirm-button').trigger('click')
			await flushPromises()

			const visible = w.text().replace(w.find('.docker-announcer').text(), '')
			expect(visible.split(sentence).length - 1).toBe(1)
			expect(visible).not.toContain('english reason')
			expect(getSystemPackages).toHaveBeenCalledTimes(2)
			expect(w.find('.docker-line pre.docker-command').text()).toBe(repair)
			expect(w.find('.docker-update-button').exists()).toBe(false)
		})

		it.each(['held', 'origin', 'daemon', 'plan', 'something-new', ''])('shows no such command for "%s"', async (refusal) => {
			const w = await openDocker({ getSystemPackages: dockerPackages({ available: false, refusal }) })

			expect(w.find('.docker-line').html()).not.toContain('dpkg --configure')
		})

		it('shows none when the update can be started', async () => {
			const w = await openDocker()

			expect(w.find('.docker-update-button').exists()).toBe(true)
			expect(w.find('.docker-line').html()).not.toContain('dpkg --configure')
		})
	})
})

describe('the confirmation before Docker is updated', () => {
	it('is a view of this window, not a dialog, and it reads the containers when it opens', async () => {
		const confirm = vi.fn()
		const getDockerContainers = vi.fn(containersOf([container('web', 'always')]))
		const w = await openDocker({ getDockerContainers }, { $buefy: { dialog: { confirm } } })
		expect(getDockerContainers).not.toHaveBeenCalled()

		await openConfirmation(w)

		expect(confirm).not.toHaveBeenCalled()
		expect(getDockerContainers).toHaveBeenCalledTimes(1)
		const view = w.find('.docker-confirm')
		expect(view.text()).toContain('Docker 28.0.4 → 29.8.0')
		expect(view.text()).toContain('every container stops until it is back')
		expect(view.text()).toContain('docker-ce')
		expect(view.text()).toContain('5:28.0.4-1~debian.11~bullseye')
		expect(view.text()).toContain('5:29.8.0-1~debian.11~bullseye')
		expect(view.text()).toContain('containerd.io')
		expect(view.text()).toContain('web')
		expect(w.find('.docker-line').exists()).toBe(false)
		expect(w.findAll('footer button').map(button => button.text())).toEqual(['Cancel', 'Update Docker to 29.8.0'])
	})

	it('warns hard about a new major version, and only then', async () => {
		const major = await openDocker()
		await openConfirmation(major)
		expect(major.find('.docker-major').text()).toContain('This is a new major version of Docker, from 28.0.4 to 29.8.0.')
		expect(major.find('.docker-major').text()).toContain('Apps that talk to Docker directly may need an update of their own')
		expect(major.find('.docker-major').text()).toContain('not every setup has been tested')
		expect(major.find('.docker-major .docker-major-back').text()).toBe('Once updated, you cannot go back to the previous major version: in a test, the containers did not start after going back.')
		major.unmount()

		const minor = await openDocker({ getSystemPackages: dockerPackages({ from: '29.2.0', to: '29.8.0', major_jump: false }) })
		await openConfirmation(minor)
		expect(minor.find('.docker-confirm').text()).toContain('Docker 29.2.0 → 29.8.0')
		expect(minor.find('.docker-major').exists()).toBe(false)
		expect(minor.find('.docker-confirm').text()).not.toContain('new major version')
		expect(minor.find('.docker-confirm').text()).not.toContain('Going back')
		expect(minor.find('.docker-confirm').text()).toContain('every container stops until it is back')
	})

	it('shows a package that is not installed yet with no current version and a label, and says so under the table', async () => {
		const w = await openDocker({ getSystemPackages: dockerPackages({ packages: [...enginePackages, nftables, libnftables] }) })

		await openConfirmation(w)

		const rows = w.findAll('.docker-packages tbody tr')
		expect(rows.map(row => row.findAll('td').map(cell => cell.text()))).toEqual([
			['docker-ce', '5:28.0.4-1~debian.11~bullseye', '5:29.8.0-1~debian.11~bullseye'],
			['containerd.io', '1.7.27-1', '2.3.6-1'],
			['nftables', 'New package', '1.0.6-2+deb11u2'],
			['libnftables1', 'New package', '1.0.6-2+deb11u2'],
		])
		expect(rows.map(row => row.find('.docker-new-package').exists())).toEqual([false, false, true, true])
		const sentence = w.find('.docker-new-packages')
		expect(sentence.text()).toBe('This Docker version also needs these packages that are not installed yet: nftables, libnftables1.')
		expect(sentence.element.previousElementSibling.classList.contains('docker-packages')).toBe(true)
		expect(w.find('.docker-major').exists()).toBe(true)
	})

	it('says "a package", not "these packages", when one is new', async () => {
		const w = await openDocker({ getSystemPackages: dockerPackages({ packages: [...enginePackages, nftables] }) })

		await openConfirmation(w)

		expect(w.find('.docker-new-packages').text()).toBe('This Docker version also needs a package that is not installed yet: nftables.')
	})

	it('has no label and no sentence when every package is an upgrade, even one with no current version from an older core', async () => {
		const older = { name: 'docker-model-plugin', current_version: '', candidate_version: '1.0.0-1' }
		const w = await openDocker({ getSystemPackages: dockerPackages({ packages: [...enginePackages, older] }) })

		await openConfirmation(w)

		expect(w.find('.docker-new-packages').exists()).toBe(false)
		expect(w.find('.docker-new-package').exists()).toBe(false)
		expect(w.find('.docker-packages').text()).not.toContain('New package')
		expect(w.findAll('.docker-packages tbody tr').map(row => row.findAll('td')[1].text())).toEqual(['5:28.0.4-1~debian.11~bullseye', '1.7.27-1', '—'])
	})

	it('shows the name of a new package as text, never as markup', async () => {
		const evil = '<img src=x onerror=alert(1)>'
		const w = await openDocker({ getSystemPackages: dockerPackages({ packages: [...enginePackages, { ...nftables, name: evil }, libnftables] }) })

		await openConfirmation(w)

		expect(w.find('.docker-confirm img').exists()).toBe(false)
		expect(w.findAll('.docker-packages tbody tr')[2].find('td').text()).toBe(evil)
		expect(w.find('.docker-new-packages').text()).toContain(`${evil}, libnftables1.`)
		expect(w.find('.docker-new-packages img').exists()).toBe(false)
	})

	it('counts the containers that will not come back and puts them first, highlighted', async () => {
		const list = [container('web', 'always'), container('db', 'unless-stopped'), container('cron', 'no'), container('old', ''), container('job', 'on-failure')]
		const w = await openDocker({ getDockerContainers: containersOf(list) })

		await openConfirmation(w)

		expect(w.find('.docker-wont-return-count').text()).toBe('2 running containers will not start again by themselves.')
		const rows = w.findAll('.docker-containers tbody tr')
		// the ones that never come back, then the ones that may not, then the rest
		expect(rows.map(row => row.find('td').text())).toEqual(['cron', 'old', 'job', 'web', 'db'])
		expect(rows.map(row => row.classes('docker-wont-return'))).toEqual([true, true, false, false, false])
		expect(rows.map(row => row.classes('docker-may-not-return'))).toEqual([false, false, true, false, false])
		expect(rows[0].text()).toContain('Stays stopped')
		expect(rows[0].text()).toContain('no')
		expect(rows[3].text()).not.toContain('stopped')
	})

	// Docker starts such a container again after a restart of the daemon only if it had failed: one that
	// stops cleanly when Docker stops it (nginx, a shell with a trap) stays stopped
	it('says a container that restarts only on failure may stay stopped, and counts it apart', async () => {
		const one = await openDocker({ getDockerContainers: containersOf([container('web', 'always'), container('job', 'on-failure')]) })
		await openConfirmation(one)
		expect(one.find('.docker-wont-return-count').exists()).toBe(false)
		expect(one.find('.docker-may-not-return-count').text()).toBe('One running container restarts only when it fails, so it may stay stopped.')
		expect(one.findAll('.docker-may-not-return').map(row => row.find('td').text())).toEqual(['job'])
		expect(one.find('.docker-may-not-return').text()).toContain('on-failure')
		expect(one.find('.docker-may-not-return').text()).toContain('May stay stopped')
		expect(one.find('.docker-may-not-return').text()).not.toContain('Stays stopped')
		one.unmount()

		const many = await openDocker({ getDockerContainers: containersOf([container('a', 'on-failure'), container('b', 'on-failure'), container('c', 'no')]) })
		await openConfirmation(many)
		expect(many.find('.docker-may-not-return-count').text()).toBe('2 running containers restart only when they fail, so they may stay stopped.')
		expect(many.find('.docker-wont-return-count').text()).toBe('One running container will not start again by itself.')
		many.unmount()

		const none = await openDocker({ getDockerContainers: containersOf([container('web', 'always')]) })
		await openConfirmation(none)
		expect(none.find('.docker-may-not-return-count').exists()).toBe(false)
	})

	it('names the containers that talk to Docker directly in the warning about a new major version', async () => {
		const list = [container('web', 'always'), container('traefik', 'always', { docker_socket: true }), container('portainer', 'unless-stopped', { docker_socket: true })]
		const w = await openDocker({ getDockerContainers: containersOf(list) })

		await openConfirmation(w)

		expect(w.find('.docker-major .docker-socket').text()).toBe('These containers talk to Docker directly and may need their own update: traefik, portainer.')
		expect(w.find('.docker-major').text()).toContain('This is a new major version of Docker')
	})

	it('says nothing of them without a new major version, without any of them, or before the list is read', async () => {
		const list = [container('traefik', 'always', { docker_socket: true })]
		const minor = await openDocker({ getSystemPackages: dockerPackages({ from: '29.2.0', to: '29.8.0', major_jump: false }), getDockerContainers: containersOf(list) })
		await openConfirmation(minor)
		expect(minor.find('.docker-socket').exists()).toBe(false)
		minor.unmount()

		// an older core does not say, and only a true is believed
		const older = await openDocker({ getDockerContainers: containersOf([container('web', 'always'), container('odd', 'always', { docker_socket: 'true' }), container('no', 'always', { docker_socket: false })]) })
		await openConfirmation(older)
		expect(older.find('.docker-socket').exists()).toBe(false)
		expect(older.find('.docker-major').exists()).toBe(true)
		older.unmount()

		const loading = await openDocker({ getDockerContainers: pending })
		await openConfirmation(loading)
		expect(loading.find('.docker-socket').exists()).toBe(false)
		loading.unmount()

		const failed = await openDocker({ getDockerContainers: () => Promise.reject(new Error('Network Error')) })
		await openConfirmation(failed)
		expect(failed.find('.docker-socket').exists()).toBe(false)
	})

	it('shows the name of a container that talks to Docker as text, never as markup', async () => {
		const evil = '<img src=x onerror=alert(1)>'
		const w = await openDocker({ getDockerContainers: containersOf([container(evil, 'always', { docker_socket: true })]) })

		await openConfirmation(w)

		expect(w.find('.docker-major img').exists()).toBe(false)
		expect(w.find('.docker-socket').text()).toContain(evil)
	})

	describe('when what is updated does not restart Docker', () => {
		const compose = { name: 'docker-compose-plugin', current_version: '2.40.0-1', candidate_version: '2.40.1-1' }
		const plugin = { packages: [compose], from: '28.0.4', to: '28.0.4', major_jump: false }

		it('says so with no version arrow, no warning that every container stops, and no list of containers', async () => {
			const getDockerContainers = vi.fn(containersOf([container('cron', 'no')]))
			const w = await openDocker({ getSystemPackages: dockerPackages(plugin), getDockerContainers })

			await openConfirmation(w)

			const view = w.find('.docker-confirm')
			expect(view.text()).toContain('Docker 28.0.4')
			expect(view.text()).not.toContain('→ 28.0.4')
			expect(view.text()).not.toContain('Docker 28.0.4 →')
			expect(view.text()).not.toContain('every container stops')
			expect(view.find('.docker-containers').exists()).toBe(false)
			expect(view.text()).not.toContain('Running containers')
			expect(view.text()).not.toContain('will not start again')
			expect(view.text()).toContain('docker-compose-plugin')
			expect(getDockerContainers).not.toHaveBeenCalled()
			expect(w.findAll('footer button').map(button => button.text())).toEqual(['Cancel', 'Update Docker packages'])
			expect(w.find('.docker-confirm-button').attributes('disabled')).toBeUndefined()
		})

		it('starts it with the plan it showed', async () => {
			const startDockerUpdate = vi.fn(answer(dockerRun({ state: 'running' })))
			const w = await openDocker({ getSystemPackages: dockerPackages(plugin), startDockerUpdate, getDockerUpdateStatus: vi.fn().mockResolvedValueOnce(reply(dockerIdle)).mockResolvedValue(reply(running)) })
			await openConfirmation(w)

			await w.find('.docker-confirm-button').trigger('click')
			await flushPromises()

			expect(startDockerUpdate).toHaveBeenCalledWith({ plan_id: planId })
			// the version does not change: no arrow in the running line either
			expect(w.find('.docker-versions').exists()).toBe(false)
		})

		it.each([
			['containerd.io', { name: 'containerd.io', current_version: '1.7.27-1', candidate_version: '1.7.28-1' }],
			['docker-ce', { name: 'docker-ce', current_version: '5:29.8.0-1~debian.11~bullseye', candidate_version: '5:29.8.0-1~debian.12~bookworm' }],
		])('still warns, and lists the containers, when %s moves under the same version of Docker', async (_, engine) => {
			const getDockerContainers = vi.fn(containersOf([container('cron', 'no')]))
			const w = await openDocker({ getSystemPackages: dockerPackages({ ...plugin, from: '29.8.0', to: '29.8.0', packages: [compose, engine] }), getDockerContainers })

			await openConfirmation(w)

			const view = w.find('.docker-confirm')
			expect(view.text()).toContain('every container stops until it is back')
			expect(view.text()).toContain('Running containers')
			expect(view.text()).toContain('cron')
			expect(view.text()).not.toContain('→ 29.8.0')
			expect(getDockerContainers).toHaveBeenCalledTimes(1)
			expect(w.findAll('footer button').map(button => button.text())).toEqual(['Cancel', 'Update Docker packages'])
		})

		it.each([
			['the plan lists nothing', { ...plugin, packages: [] }],
			['the plan lists no packages at all', { ...plugin, packages: undefined }],
			['the version changes though only a plugin is listed', { ...plugin, to: '28.0.5' }],
		])('warns all the same when %s: it cannot tell that nothing stops', async (_, update) => {
			const getDockerContainers = vi.fn(containersOf([container('cron', 'no')]))
			const w = await openDocker({ getSystemPackages: dockerPackages(update), getDockerContainers })

			await openConfirmation(w)

			expect(w.find('.docker-confirm').text()).toContain('every container stops until it is back')
			expect(w.find('.docker-confirm').text()).toContain('cron')
			expect(getDockerContainers).toHaveBeenCalledTimes(1)
		})

		it('keeps the version in the button and the warning when the engine moves to a new version', async () => {
			const w = await openDocker({ getSystemPackages: dockerPackages({ packages: [...enginePackages, compose] }) })

			await openConfirmation(w)

			expect(w.find('.docker-confirm').text()).toContain('every container stops until it is back')
			expect(w.findAll('footer button')[1].text()).toBe('Update Docker to 29.8.0')
		})
	})

	it('says "one container", not "1 running containers"', async () => {
		const w = await openDocker({ getDockerContainers: containersOf([container('cron', 'no'), container('web', 'always')]) })

		await openConfirmation(w)

		expect(w.find('.docker-wont-return-count').text()).toBe('One running container will not start again by itself.')
	})

	it('has no count when every container comes back by itself', async () => {
		const w = await openDocker({ getDockerContainers: containersOf([container('web', 'always')]) })

		await openConfirmation(w)

		expect(w.find('.docker-wont-return-count').exists()).toBe(false)
		expect(w.find('.docker-wont-return').exists()).toBe(false)
	})

	it.each([
		['port 53', container('dns', 'always', { ports: [{ port: 53, protocol: 'udp', host_port: 53 }] })],
		['port 80', container('proxy', 'always', { ports: [{ port: 80, protocol: 'tcp', host_port: 80 }] })],
		['port 443', container('proxy', 'always', { ports: [{ port: 8443, protocol: 'tcp', host_port: 443 }] })],
		['the host network', container('proxy', 'always', { host_network: true })],
	])('warns that a container on %s may be the machine\'s DNS or web server', async (_, one) => {
		const w = await openDocker({ getDockerContainers: containersOf([container('other', 'always', { ports: [{ port: 3000, protocol: 'tcp', host_port: 3000 }] }), one]) })

		await openConfirmation(w)

		expect(w.find('.docker-exposed').text()).toBe(`Containers that publish port 53, 80 or 443, or use the host network: ${one.name}. That may be this machine's DNS or web server, and it will be down while Docker restarts.`)
	})

	it('does not warn of port 80 inside a container that is published elsewhere, or of no port', async () => {
		const w = await openDocker({ getDockerContainers: containersOf([container('app', 'always', { ports: [{ port: 80, protocol: 'tcp', host_port: 8080 }] }), container('worker', 'always', { ports: null })]) })

		await openConfirmation(w)

		expect(w.find('.docker-exposed').exists()).toBe(false)
	})

	it('shows a container name as text, never as markup', async () => {
		const evil = '<img src=x onerror=alert(1)>'
		const w = await openDocker({ getDockerContainers: containersOf([container(evil, 'no', { ports: [{ port: 80, protocol: 'tcp', host_port: 80 }] })]) })

		await openConfirmation(w)

		expect(w.find('.docker-confirm img').exists()).toBe(false)
		expect(w.find('.docker-containers td').text()).toBe(evil)
		expect(w.find('.docker-exposed').text()).toContain(evil)
		expect(w.find('.docker-exposed img').exists()).toBe(false)
	})

	it('waits for the list before the button works, then lets it through even when the list cannot be read', async () => {
		const w = await openDocker({ getDockerContainers: pending })
		await openConfirmation(w)
		expect(w.text()).toContain('Listing the running containers...')
		expect(w.find('.docker-confirm-button').attributes('disabled')).toBeDefined()
		w.unmount()

		for (const failing of [() => Promise.reject(new Error('Network Error')), answer({ running: false, containers: [] })]) {
			const again = await openDocker({ getDockerContainers: failing })
			await openConfirmation(again)
			expect(again.find('.docker-confirm').text()).toContain('The running containers could not be listed. You can still update.')
			expect(again.find('.docker-confirm-button').attributes('disabled')).toBeUndefined()
			again.unmount()
		}
	})

	it('says so when nothing is running', async () => {
		const w = await openDocker({ getDockerContainers: containersOf([]) })

		await openConfirmation(w)

		expect(w.find('.docker-confirm').text()).toContain('No container is running.')
	})

	it('ignores a list that comes back after the person left and came again', async () => {
		let late
		const first = new Promise((resolve) => {
			late = resolve
		})
		const getDockerContainers = vi.fn()
			.mockReturnValueOnce(first)
			.mockResolvedValue(reply({ running: true, containers: [container('db', 'always')] }))
		const w = await openDocker({ getDockerContainers })
		await openConfirmation(w)
		await w.findAll('footer button')[0].trigger('click')
		await openConfirmation(w)
		expect(w.find('.docker-containers').text()).toContain('db')

		late(reply({ running: true, containers: [container('old', 'always')] }))
		await flushPromises()

		expect(w.find('.docker-containers').text()).toContain('db')
		expect(w.find('.docker-containers').text()).not.toContain('old')
	})

	it('goes back to the Docker line on Cancel without asking the core anything', async () => {
		const startDockerUpdate = vi.fn()
		const w = await openDocker({ startDockerUpdate })
		await openConfirmation(w)

		await w.findAll('footer button')[0].trigger('click')

		expect(w.find('.docker-confirm').exists()).toBe(false)
		expect(w.find('.docker-update-button').exists()).toBe(true)
		expect(startDockerUpdate).not.toHaveBeenCalled()
	})

	it('shows the plan that was confirmed, and sends its plan_id, even if a check lands meanwhile', async () => {
		const startDockerUpdate = vi.fn(answer(dockerRun({ state: 'running' })))
		const w = await openDocker({ startDockerUpdate, getDockerUpdateStatus: vi.fn().mockResolvedValueOnce(reply(dockerIdle)).mockResolvedValue(reply(running)) })
		await openConfirmation(w)

		w.vm.info = { ...w.vm.info, docker: { ...w.vm.info.docker, update: { ...w.vm.info.docker.update, to: '30.0.0', plan_id: 'cd'.repeat(32) } } }
		await flushPromises()
		expect(w.find('.docker-confirm').text()).toContain('Docker 28.0.4 → 29.8.0')
		await w.find('.docker-confirm-button').trigger('click')
		await flushPromises()

		expect(startDockerUpdate).toHaveBeenCalledTimes(1)
		expect(startDockerUpdate).toHaveBeenCalledWith({ plan_id: planId })
	})
})

describe('starting the Docker update', () => {
	it('starts it, shows the run in a state of its own, and takes the footer and the other actions away', async () => {
		const startDockerUpdate = vi.fn(answer(dockerRun({ state: 'running' })))
		const w = await openDocker({ startDockerUpdate, getDockerUpdateStatus: vi.fn().mockResolvedValueOnce(reply(dockerIdle)).mockResolvedValue(reply(running)) })
		await openConfirmation(w)

		await w.find('.docker-confirm-button').trigger('click')
		await flushPromises()

		expect(startDockerUpdate).toHaveBeenCalledWith({ plan_id: planId })
		expect(w.find('.docker-confirm').exists()).toBe(false)
		expect(w.find('.docker-job').text()).toContain('Updating Docker... apps are restarting')
		expect(w.find('footer').exists()).toBe(false)
		expect(w.find('.docker-update-button').exists()).toBe(false)
		expect(w.find('.docker-line pre.docker-command').exists()).toBe(false)
		// the generic job's own state is untouched
		expect(w.vm.status.state).toBe('idle')
		expect(w.vm.isRunning).toBe(false)
	})

	it('says what to do when the plan changed, in its own words, and checks again for the new plan', async () => {
		const reason = 'the Docker update plan changed: reconfirm'
		const startDockerUpdate = vi.fn(() => Promise.reject(refused(409, 'changed', reason)))
		const newPlan = 'cd'.repeat(32)
		const getSystemPackages = vi.fn()
			.mockImplementationOnce(dockerPackages())
			.mockImplementation(dockerPackages({ to: '29.9.0', plan_id: newPlan }))
		const w = await openDocker({ startDockerUpdate, getSystemPackages })
		await openConfirmation(w)

		await w.find('.docker-confirm-button').trigger('click')
		await flushPromises()

		expect(w.find('.docker-confirm').exists()).toBe(false)
		expect(w.text()).toContain('The Docker update on offer has changed since this window was opened (a newer Docker, or a hold set or lifted). Look at it again and confirm again.')
		expect(w.text()).not.toContain('A newer Docker appeared')
		expect(w.text()).not.toContain(reason)
		expect(getSystemPackages).toHaveBeenCalledTimes(2)
		// the person confirms the new plan, not the old one
		await openConfirmation(w)
		expect(w.find('.docker-confirm').text()).toContain('Docker 28.0.4 → 29.9.0')
		startDockerUpdate.mockImplementation(answer(dockerRun({ state: 'running' })))
		await w.find('.docker-confirm-button').trigger('click')
		await flushPromises()
		expect(startDockerUpdate).toHaveBeenLastCalledWith({ plan_id: newPlan })
	})

	it.each([
		['nothing', 'Docker has nothing to update.'],
		['start', 'The update could not be started, so nothing was changed.'],
		['held', 'The Docker packages are on hold'],
		['plan', 'The update would go beyond Docker\'s own packages'],
	])('says why for "%s" in its own words, not in the core\'s English too, and checks again', async (code, sentence) => {
		const reason = `english reason for ${code}`
		const getSystemPackages = vi.fn(dockerPackages())
		const w = await openDocker({ getSystemPackages, startDockerUpdate: () => Promise.reject(refused(409, code, reason)) })
		await openConfirmation(w)

		await w.find('.docker-confirm-button').trigger('click')
		await flushPromises()

		expect(w.text()).toContain(sentence)
		expect(w.text()).not.toContain(reason)
		expect(getSystemPackages).toHaveBeenCalledTimes(2)
	})

	it('gives the core\'s words when it refuses with a code the window does not know, since they are all there is', async () => {
		const reason = 'something the window has no sentence for'
		const w = await openDocker({ startDockerUpdate: () => Promise.reject(refused(409, 'brand-new', reason)) })
		await openConfirmation(w)

		await w.find('.docker-confirm-button').trigger('click')
		await flushPromises()

		expect(w.text()).toContain('ReCasaOS did not update Docker.')
		expect(w.text().split(reason).length - 1).toBe(1)
	})

	// the same refusal is also what the new check says of the Docker line: the sentence is not said twice
	it('says a refusal once when the new check says the same of the Docker line', async () => {
		const getSystemPackages = vi.fn()
			.mockImplementationOnce(dockerPackages())
			.mockImplementation(dockerPackages({ available: false, refusal: 'held' }))
		const w = await openDocker({ getSystemPackages, startDockerUpdate: () => Promise.reject(refused(409, 'held', 'english reason')) })
		await openConfirmation(w)

		await w.find('.docker-confirm-button').trigger('click')
		await flushPromises()

		const visible = w.text().replace(w.find('.docker-announcer').text(), '')
		expect(visible.split('a hold is deliberate').length - 1).toBe(1)
		expect(w.find('.docker-update-button').exists()).toBe(false)
		expect(w.find('pre.docker-command').exists()).toBe(true)
	})

	it('says both when the new check refuses for another reason than the start did', async () => {
		const getSystemPackages = vi.fn()
			.mockImplementationOnce(dockerPackages())
			.mockImplementation(dockerPackages({ available: false, refusal: 'disk' }))
		const w = await openDocker({ getSystemPackages, startDockerUpdate: () => Promise.reject(refused(409, 'changed', 'english reason')) })
		await openConfirmation(w)

		await w.find('.docker-confirm-button').trigger('click')
		await flushPromises()

		expect(w.text()).toContain('The Docker update on offer has changed since this window was opened (a newer Docker, or a hold set or lifted).')
		expect(w.find('.docker-refusal').text()).toContain('less than 1 GiB of free disk space')
	})

	it.each([
		[['libc6'], 'Blocked by: libc6.'],
		[['(more than 10 new packages)'], 'Blocked by: (more than 10 new packages).'],
		[[], ''],
	])('shows the detail %j of a plan refused at the start as given, after the sentence', async (detail, line) => {
		const reason = 'english reason'
		const w = await openDocker({ startDockerUpdate: () => Promise.reject(refused(409, 'plan', reason, { refusal_detail: detail })) })
		await openConfirmation(w)

		await w.find('.docker-confirm-button').trigger('click')
		await flushPromises()

		const message = w.text()
		expect(message).toContain(line ? `${planRefusal} ${line}` : planRefusal)
		if (!line)
			expect(message).not.toContain('Blocked by')
		expect(message).not.toContain(reason)
	})

	// "maintenance" carries a fact the sentence does not (which unit is running): the core's words stay under it
	it.each([
		['maintenance', [], 1, 'Another update or package operation is running on this machine. Try again when it is done.'],
		['apps', ['nextcloud', 'immich'], 0, 'Some apps are busy right now, or ReCasaOS could not check. Try again in a few minutes. Busy apps: nextcloud, immich.'],
		['apps', [], 0, 'Some apps are busy right now, or ReCasaOS could not check. Try again in a few minutes.'],
	])('for "%s" says it is a matter of waiting, with no new check of the packages', async (code, detail, shown, sentence) => {
		const reason = 'english reason'
		const getSystemPackages = vi.fn(dockerPackages())
		const w = await openDocker({ getSystemPackages, startDockerUpdate: () => Promise.reject(refused(409, code, reason, { refusal_detail: detail })) })
		await openConfirmation(w)

		await w.find('.docker-confirm-button').trigger('click')
		await flushPromises()

		expect(w.text()).toContain(sentence)
		expect(w.text().split(reason).length - 1).toBe(shown)
		expect(getSystemPackages).toHaveBeenCalledTimes(1)
		// what is on screen is still true: the button is there for another go
		expect(w.find('.docker-update-button').exists()).toBe(true)
	})

	it('picks up the run it ran into when the core says one is already running', async () => {
		const getSystemPackages = vi.fn(dockerPackages())
		const getDockerUpdateStatus = vi.fn().mockResolvedValueOnce(reply(dockerIdle)).mockResolvedValue(reply(running))
		const w = await openDocker({ getSystemPackages, getDockerUpdateStatus, startDockerUpdate: () => Promise.reject(refused(409, 'running', 'a Docker update is running')) })
		await openConfirmation(w)

		await w.find('.docker-confirm-button').trigger('click')
		await flushPromises()

		expect(w.find('.docker-job').text()).toContain('Updating Docker... apps are restarting')
		expect(w.text()).not.toContain('An update is already running on this machine.')
		expect(w.find('footer').exists()).toBe(false)
		// apt is busy: no new check
		expect(getSystemPackages).toHaveBeenCalledTimes(1)
	})

	it('keeps a host that cannot do it as it is: the sentence, no new check', async () => {
		const getSystemPackages = vi.fn(dockerPackages())
		const w = await openDocker({ getSystemPackages, startDockerUpdate: () => Promise.reject(refused(501, 'unsupported', 'apt-get was not found on this host.')) })
		await openConfirmation(w)

		await w.find('.docker-confirm-button').trigger('click')
		await flushPromises()

		expect(w.text()).toContain('This machine cannot update Docker from here.')
		expect(w.text()).toContain('apt-get was not found on this host.')
		expect(getSystemPackages).toHaveBeenCalledTimes(1)
	})

	it('says it could not start when the core did not answer at all', async () => {
		const w = await openDocker({ startDockerUpdate: () => Promise.reject(new Error('Network Error')) })
		await openConfirmation(w)

		await w.find('.docker-confirm-button').trigger('click')
		await flushPromises()

		expect(w.text()).toContain('Could not start the Docker update.')
		expect(w.text()).not.toContain('Network Error')
		expect(w.find('.docker-confirm').exists()).toBe(false)
		expect(w.find('footer').exists()).toBe(true)
	})

	it('asks the core what became of the update before it says it did not start, when the answer was lost on the way', async () => {
		vi.useFakeTimers()
		try {
			const timeout = Object.assign(new Error('timeout of 60000ms exceeded'), { code: 'ECONNABORTED' })
			const getDockerUpdateStatus = vi.fn().mockResolvedValueOnce(reply(dockerIdle)).mockResolvedValue(reply(running))
			const w = await openDocker({ startDockerUpdate: () => Promise.reject(timeout), getDockerUpdateStatus })
			await openConfirmation(w)

			await w.find('.docker-confirm-button').trigger('click')
			await flushPromises()

			expect(w.text()).not.toContain('Could not start the Docker update.')
			expect(w.find('.docker-job').text()).toContain('Updating Docker... apps are restarting')
			expect(w.find('footer').exists()).toBe(false)
			expect(w.find('.docker-update-button').exists()).toBe(false)
			// and it goes on following it
			const reads = getDockerUpdateStatus.mock.calls.length
			await vi.advanceTimersByTimeAsync(2000)
			expect(getDockerUpdateStatus.mock.calls.length).toBeGreaterThan(reads)
		} finally {
			vi.useRealTimers()
		}
	})

	// the answer to the start was lost: until the core says, nobody knows whether the unit is running
	describe('while it asks whether a start whose answer was lost went through', () => {
		const lost = () => Promise.reject(Object.assign(new Error('timeout of 60000ms exceeded'), { code: 'ECONNABORTED' }))

		async function startAndHoldTheRead() {
			const held = {}
			const getDockerUpdateStatus = vi.fn().mockResolvedValueOnce(reply(dockerIdle)).mockImplementation(() => new Promise((resolve, reject) => {
				held.answer = resolve
				held.fail = reject
			}))
			const w = await openDocker({ startDockerUpdate: lost, getDockerUpdateStatus })
			await openConfirmation(w)
			await w.find('.docker-confirm-button').trigger('click')
			await flushPromises()
			return { w, held }
		}

		it('says it is checking, in the window and in the live region, and not that the apps are restarting', async () => {
			const { w } = await startAndHoldTheRead()

			expect(w.find('.docker-job').text()).toContain('Checking whether the update started...')
			expect(w.find('.docker-job').text()).not.toContain('apps are restarting')
			expect(w.find('.docker-job').text()).not.toContain('Connection lost')
			expect(w.find('[role="status"]').text()).toBe('Checking whether the update started...')
			expect(w.find('.docker-versions').exists()).toBe(false)
			expect(w.find('footer').exists()).toBe(false)
		})

		it('stops saying it when the core shows no run, and says it could not start', async () => {
			const { w, held } = await startAndHoldTheRead()

			held.answer(reply(dockerIdle))
			await flushPromises()

			expect(w.find('.docker-job').exists()).toBe(false)
			expect(w.text()).not.toContain('Checking whether')
			expect(w.find('[role="status"]').text()).toBe('Could not start the Docker update.')
		})

		it('says the run, as the core describes it, when the core shows one', async () => {
			const { w, held } = await startAndHoldTheRead()

			held.answer(reply({ ...running, phase: 'downloading' }))
			await flushPromises()

			expect(w.find('.docker-job').text()).toContain('Downloading Docker... your apps keep running.')
			expect(w.text()).not.toContain('Checking whether')
		})

		it('stops saying it when the core cannot be asked either', async () => {
			const { w, held } = await startAndHoldTheRead()

			held.fail(new Error('Network Error'))
			await flushPromises()

			expect(w.find('.docker-job').exists()).toBe(false)
			expect(w.text()).not.toContain('Checking whether')
		})
	})

	it('says it could not start when the core shows no run after a lost answer, or cannot be asked', async () => {
		for (const status of [answer(dockerIdle), answer(succeeded), () => Promise.reject(new Error('Network Error'))]) {
			const getDockerUpdateStatus = vi.fn().mockResolvedValueOnce(reply(dockerIdle)).mockImplementation(status)
			const w = await openDocker({ startDockerUpdate: () => Promise.reject(new Error('timeout of 60000ms exceeded')), getDockerUpdateStatus })
			await openConfirmation(w)

			await w.find('.docker-confirm-button').trigger('click')
			await flushPromises()

			expect(w.text()).toContain('Could not start the Docker update.')
			expect(w.find('.docker-update-button').exists()).toBe(true)
			expect(w.vm.dockerRunning).toBe(false)
			w.unmount()
		}
	})

	it('does not ask for the status after a refusal: the core answered', async () => {
		const getDockerUpdateStatus = vi.fn(answer(dockerIdle))
		const w = await openDocker({ startDockerUpdate: () => Promise.reject(refused(409, 'changed', 'a newer version appeared')), getDockerUpdateStatus })
		await openConfirmation(w)

		await w.find('.docker-confirm-button').trigger('click')
		await flushPromises()

		expect(getDockerUpdateStatus).toHaveBeenCalledTimes(1)
	})

	it('reads the status again on "Check for updates" when the first read failed, and shows the run it finds', async () => {
		vi.useFakeTimers()
		try {
			const getDockerUpdateStatus = vi.fn().mockRejectedValueOnce(new Error('Network Error')).mockResolvedValue(reply(running))
			const getSystemPackages = vi.fn(dockerPackages())
			const w = await openDocker({ getDockerUpdateStatus, getSystemPackages })
			expect(w.find('.docker-job').exists()).toBe(false)
			expect(getSystemPackages).toHaveBeenCalledTimes(1)

			await w.findAll('footer button')[0].trigger('click')
			await flushPromises()

			expect(w.find('.docker-job').text()).toContain('Updating Docker... apps are restarting')
			expect(w.find('footer').exists()).toBe(false)
			// apt is busy with it: no check behind it
			expect(getSystemPackages).toHaveBeenCalledTimes(1)
			const reads = getDockerUpdateStatus.mock.calls.length
			await vi.advanceTimersByTimeAsync(2000)
			expect(getDockerUpdateStatus.mock.calls.length).toBeGreaterThan(reads)
		} finally {
			vi.useRealTimers()
		}
	})

	it('checks as usual on "Check for updates" when the first read of the status worked, or the core has no such route', async () => {
		const missing = Object.assign(new Error('Request failed with status code 404'), { response: { status: 404 } })
		for (const [first, reads] of [[answer(dockerIdle), 1], [() => Promise.reject(missing), 2]]) {
			const getDockerUpdateStatus = vi.fn(first)
			const getSystemPackages = vi.fn(dockerPackages())
			const w = await openDocker({ getDockerUpdateStatus, getSystemPackages })

			await w.findAll('footer button')[0].trigger('click')
			await flushPromises()

			expect(getDockerUpdateStatus).toHaveBeenCalledTimes(reads)
			expect(getSystemPackages).toHaveBeenCalledTimes(2)
			w.unmount()
		}
	})
})

describe('following the Docker update', () => {
	// the first read is the one the window makes when it opens, the second the first poll
	const statuses = (...replies) => {
		const status = vi.fn()
		for (const next of replies) {
			status.mockImplementationOnce(next instanceof Error ? () => Promise.reject(next) : () => Promise.resolve(reply(next)))
		}
		return status
	}
	const down = new Error('Network Error')

	it('goes on after errors, says the connection is lost until it comes back, and stops at the end', async () => {
		vi.useFakeTimers()
		try {
			const getDockerUpdateStatus = statuses(running, running, down, down, running, succeeded)
			getDockerUpdateStatus.mockResolvedValue(reply(succeeded))
			const getSystemPackages = vi.fn(dockerPackages())
			const w = await openDocker({ getDockerUpdateStatus, getSystemPackages })
			expect(getDockerUpdateStatus).toHaveBeenCalledTimes(2)
			expect(w.text()).not.toContain('Connection lost, retrying...')

			await vi.advanceTimersByTimeAsync(2000)
			expect(w.text()).toContain('Connection lost, retrying...')
			expect(w.text()).toContain('Updating Docker... apps are restarting')
			await vi.advanceTimersByTimeAsync(2000)
			expect(w.text()).toContain('Connection lost, retrying...')
			await vi.advanceTimersByTimeAsync(2000)
			expect(w.text()).not.toContain('Connection lost, retrying...')
			expect(w.text()).toContain('Updating Docker... apps are restarting')
			expect(getSystemPackages).not.toHaveBeenCalled()

			await vi.advanceTimersByTimeAsync(2000)
			expect(w.text()).toContain('Docker was updated to 29.8.0.')
			expect(w.text()).not.toContain('Updating Docker... apps are restarting')
			// the packages are checked again by themselves, so the new version shows
			expect(getSystemPackages).toHaveBeenCalledTimes(1)
			expect(w.vm.info.docker).toBeTruthy()

			const reads = getDockerUpdateStatus.mock.calls.length
			await vi.advanceTimersByTimeAsync(30000)
			expect(getDockerUpdateStatus.mock.calls.length).toBe(reads)
			expect(vi.getTimerCount()).toBe(0)
		} finally {
			vi.useRealTimers()
		}
	})

	it('asks for the status one at a time: a request that does not answer is not stacked on', async () => {
		vi.useFakeTimers()
		try {
			const getDockerUpdateStatus = statuses(running)
			getDockerUpdateStatus.mockImplementation(() => new Promise(() => {}))
			const w = await openDocker({ getDockerUpdateStatus })
			expect(getDockerUpdateStatus).toHaveBeenCalledTimes(2)

			w.vm.startDockerPolling()
			w.vm.startDockerPolling()
			await vi.advanceTimersByTimeAsync(60000)

			expect(getDockerUpdateStatus).toHaveBeenCalledTimes(2)
		} finally {
			vi.useRealTimers()
		}
	})

	it('calls the status unknown after ten minutes without an answer, and stops asking', async () => {
		vi.useFakeTimers()
		try {
			const getDockerUpdateStatus = statuses(running, running)
			getDockerUpdateStatus.mockRejectedValue(down)
			const w = await openDocker({ getDockerUpdateStatus })

			await vi.advanceTimersByTimeAsync(9 * 60 * 1000)
			expect(w.text()).toContain('Connection lost, retrying...')
			expect(w.text()).not.toContain('Status unknown, reopen this window.')

			await vi.advanceTimersByTimeAsync(63 * 1000)
			expect(w.text()).toContain('Status unknown, reopen this window.')
			expect(w.text()).not.toContain('Connection lost, retrying...')
			const reads = getDockerUpdateStatus.mock.calls.length
			await vi.advanceTimersByTimeAsync(5 * 60 * 1000)
			expect(getDockerUpdateStatus.mock.calls.length).toBe(reads)
			expect(vi.getTimerCount()).toBe(0)
		} finally {
			vi.useRealTimers()
		}
	})

	it('starts the ten minutes again from the last answer, not from the first failure of the run', async () => {
		vi.useFakeTimers()
		try {
			const getDockerUpdateStatus = statuses(running, running, down)
			// it answers once after eight minutes of silence, then is silent again
			let silent = true
			getDockerUpdateStatus.mockImplementation(() => (silent ? Promise.reject(down) : Promise.resolve(reply(running))))
			const w = await openDocker({ getDockerUpdateStatus })
			await vi.advanceTimersByTimeAsync(8 * 60 * 1000)
			silent = false
			await vi.advanceTimersByTimeAsync(2000)
			expect(w.text()).not.toContain('Connection lost, retrying...')
			silent = true

			await vi.advanceTimersByTimeAsync(9 * 60 * 1000)

			expect(w.text()).not.toContain('Status unknown, reopen this window.')
			expect(w.text()).toContain('Connection lost, retrying...')
		} finally {
			vi.useRealTimers()
		}
	})

	it('stops its timer when the window closes, and ignores an answer that arrives after', async () => {
		vi.useFakeTimers()
		try {
			let late
			const getDockerUpdateStatus = statuses(running)
			getDockerUpdateStatus.mockImplementationOnce(() => Promise.resolve(reply(running)))
			getDockerUpdateStatus.mockImplementationOnce(() => new Promise((resolve) => {
				late = resolve
			}))
			const w = await openDocker({ getDockerUpdateStatus })
			await vi.advanceTimersByTimeAsync(2000)
			expect(getDockerUpdateStatus).toHaveBeenCalledTimes(3)

			w.unmount()
			late(reply(running))
			await vi.advanceTimersByTimeAsync(60000)

			expect(getDockerUpdateStatus).toHaveBeenCalledTimes(3)
			expect(vi.getTimerCount()).toBe(0)
		} finally {
			vi.useRealTimers()
		}
	})

	it('stops at once when the window closes between two polls', async () => {
		vi.useFakeTimers()
		try {
			const getDockerUpdateStatus = vi.fn(() => Promise.resolve(reply(running)))
			const w = await openDocker({ getDockerUpdateStatus })
			expect(vi.getTimerCount()).toBeGreaterThan(0)

			w.unmount()

			expect(vi.getTimerCount()).toBe(0)
		} finally {
			vi.useRealTimers()
		}
	})

	it('shows a run that is being finished, and goes on', async () => {
		vi.useFakeTimers()
		try {
			const getDockerUpdateStatus = vi.fn(() => Promise.resolve(reply(dockerRun({ state: 'finalizing' }))))
			const w = await openDocker({ getDockerUpdateStatus })

			expect(w.find('.docker-job').text()).toContain('Finishing the Docker update...')
			expect(w.find('footer').exists()).toBe(false)
			await vi.advanceTimersByTimeAsync(2000)
			expect(getDockerUpdateStatus).toHaveBeenCalledTimes(3)
		} finally {
			vi.useRealTimers()
		}
	})

	// the core fills `to` only once the new Docker answers, so a run that is going shows `from` alone
	it('shows what Docker goes from and to while it runs, from the plan that was confirmed', async () => {
		const w = await openDocker({ startDockerUpdate: answer(running), getDockerUpdateStatus: vi.fn().mockResolvedValueOnce(reply(dockerIdle)).mockResolvedValue(reply(running)) })
		await openConfirmation(w)

		await w.find('.docker-confirm-button').trigger('click')
		await flushPromises()

		expect(running.to).toBe('')
		expect(w.find('.docker-job .docker-versions').text()).toBe('28.0.4 → 29.8.0')
	})

	// the core says them from the start of a run now: what it says beats the plan that was frozen when the person confirmed
	it('shows what Docker goes from and to while it runs, from what the core says before what was confirmed', async () => {
		const w = await openDocker({ startDockerUpdate: answer(running), getDockerUpdateStatus: vi.fn().mockResolvedValueOnce(reply(dockerIdle)).mockResolvedValue(reply(dockerRun({ state: 'running', from: '28.0.5', to: '29.9.0', major_jump: true }))) })
		await openConfirmation(w)

		await w.find('.docker-confirm-button').trigger('click')
		await flushPromises()

		expect(w.find('.docker-job .docker-versions').text()).toBe('28.0.5 → 29.9.0')
	})

	it('forgets the plan when the run ends, so the next run found shows nothing of it', async () => {
		vi.useFakeTimers()
		try {
			const getDockerUpdateStatus = vi.fn().mockResolvedValueOnce(reply(dockerIdle)).mockResolvedValueOnce(reply(running)).mockResolvedValue(reply(dockerRun({ ...succeeded, to: '' })))
			const w = await openDocker({ startDockerUpdate: answer(running), getDockerUpdateStatus })
			await openConfirmation(w)
			await w.find('.docker-confirm-button').trigger('click')
			await flushPromises()
			await vi.advanceTimersByTimeAsync(2000)
			expect(w.vm.dockerStatus.state).toBe('succeeded')

			expect(w.vm.dockerRunPlan).toBeNull()
		} finally {
			vi.useRealTimers()
		}
	})

	it('shows no versions on a run it did not start, which only has its `from`, and none when both are the same', async () => {
		const reopened = await openDocker({ getDockerUpdateStatus: answer(running) })
		expect(reopened.find('.docker-job').text()).not.toContain('→')
		expect(reopened.find('.docker-versions').exists()).toBe(false)
		reopened.unmount()

		const same = await openDocker({ getDockerUpdateStatus: answer(dockerRun({ state: 'running', from: '28.0.4', to: '28.0.4' })) })
		expect(same.find('.docker-versions').exists()).toBe(false)
		same.unmount()

		// a core that does fill both
		const both = await openDocker({ getDockerUpdateStatus: answer(dockerRun({ state: 'running', from: '28.0.4', to: '29.8.0' })) })
		expect(both.find('.docker-versions').text()).toBe('28.0.4 → 29.8.0')
	})

	it.each([
		['preparing', 'Preparing the Docker update... your apps keep running.'],
		['downloading', 'Downloading Docker... your apps keep running.'],
		['installing', 'Installing Docker... apps restart briefly.'],
		['waiting_docker', 'Waiting for Docker to come back...'],
		['waiting_containers', 'Waiting for your apps to come back...'],
	])('says what the phase "%s" is', async (phase, sentence) => {
		const w = await openDocker({ getDockerUpdateStatus: answer({ ...running, phase }) })

		expect(w.find('.docker-job').text()).toContain(sentence)
		expect(w.find('.docker-job').text()).not.toContain('Updating Docker... apps are restarting')
		expect(w.find('[role="status"]').text()).toBe(sentence)
	})

	it.each([[undefined], [''], ['brand-new'], ['__proto__'], ['constructor'], [7], [null]])('keeps the general sentence for a run whose phase is %j', async (phase) => {
		const w = await openDocker({ getDockerUpdateStatus: answer({ ...running, phase }) })

		expect(w.find('.docker-job').text()).toContain('Updating Docker... apps are restarting')
	})

	it('follows the phases as the run goes on, and says it is finishing whatever the phase', async () => {
		vi.useFakeTimers()
		try {
			const getDockerUpdateStatus = vi.fn()
				.mockResolvedValueOnce(reply({ ...running, phase: 'downloading' }))
				.mockResolvedValueOnce(reply({ ...running, phase: 'downloading' }))
				.mockResolvedValueOnce(reply({ ...running, phase: 'installing' }))
				.mockResolvedValue(reply(dockerRun({ state: 'finalizing', phase: 'waiting_containers' })))
			const w = await openDocker({ getDockerUpdateStatus })
			expect(w.find('.docker-job').text()).toContain('Downloading Docker... your apps keep running.')

			await vi.advanceTimersByTimeAsync(2000)
			expect(w.find('.docker-job').text()).toContain('Installing Docker... apps restart briefly.')

			await vi.advanceTimersByTimeAsync(2000)
			expect(w.find('.docker-job').text()).toContain('Finishing the Docker update...')
			expect(w.find('.docker-job').text()).not.toContain('Waiting for your apps')
		} finally {
			vi.useRealTimers()
		}
	})

	it('does not show a phase once the run is over', async () => {
		const w = await openDocker({ getDockerUpdateStatus: answer({ ...succeeded, phase: 'waiting_containers' }) })

		expect(w.find('.docker-job').text()).not.toContain('Waiting for your apps')
		expect(w.find('.docker-job').text()).toContain('Docker was updated to 29.8.0.')
	})

	it('resumes a run that was going when the window was closed, without checking the packages behind it', async () => {
		const getSystemPackages = vi.fn(dockerPackages())
		const w = await openDocker({ getDockerUpdateStatus: vi.fn(answer(running)), getSystemPackages })

		expect(w.find('.docker-job').text()).toContain('Updating Docker... apps are restarting')
		expect(w.find('footer').exists()).toBe(false)
		expect(getSystemPackages).not.toHaveBeenCalled()
		expect(w.text()).not.toContain('No system package updates are available.')
	})

	it('shows the last result when the window opens after a run, and checks the packages as usual', async () => {
		const getSystemPackages = vi.fn(dockerPackages())
		const w = await openDocker({ getDockerUpdateStatus: answer(succeeded), getSystemPackages })

		expect(w.find('.docker-job').text()).toContain('Docker was updated to 29.8.0.')
		expect(getSystemPackages).toHaveBeenCalledTimes(1)
		expect(w.find('footer').exists()).toBe(true)
	})

	it('reads an older core that has no such route as nothing to show', async () => {
		const missing = Object.assign(new Error('Request failed with status code 404'), { response: { status: 404 } })
		const w = await openDocker({ getDockerUpdateStatus: () => Promise.reject(missing) })

		expect(w.find('.docker-job').exists()).toBe(false)
		expect(w.find('.docker-line').exists()).toBe(true)
	})
})

describe('what the Docker update ended with', () => {
	const ended = extra => openDocker({ getDockerUpdateStatus: answer({ ...succeeded, ...extra }) })

	it('lists the containers that did not come back, with their policy, and what to do about each kind', async () => {
		const w = await ended({ not_returned: [{ name: 'cron', restart_policy: 'no' }, { name: 'slow', restart_policy: 'always' }, { name: 'old', restart_policy: '' }] })

		const job = w.find('.docker-job')
		expect(job.text()).toContain('3 containers did not come back.')
		expect(job.findAll('.docker-not-returned tbody tr').map(row => row.findAll('td').map(cell => cell.text()))).toEqual([['cron', 'no'], ['slow', 'always'], ['old', 'no']])
		expect(job.text()).toContain('A container with no restart policy never starts again by itself: start it from the dashboard.')
		expect(job.text()).toContain('A container with a restart policy was not running yet when the update ended. Give it a moment, then check it from the dashboard.')
	})

	it('tells a container that restarts only on failure to be started by hand, not to be given a moment', async () => {
		const w = await ended({ not_returned: [{ name: 'job', restart_policy: 'on-failure' }] })

		const job = w.find('.docker-job')
		expect(job.text()).toContain('A container that restarts only when it fails may stay stopped: start it from the dashboard.')
		expect(job.text()).not.toContain('was not running yet')
		expect(job.text()).not.toContain('never starts again by itself')
	})

	it('says one container, and gives only the hint that fits it', async () => {
		const none = await ended({ not_returned: [{ name: 'cron', restart_policy: 'no' }] })
		expect(none.find('.docker-job').text()).toContain('One container did not come back.')
		expect(none.find('.docker-job').text()).toContain('never starts again by itself')
		expect(none.find('.docker-job').text()).not.toContain('was not running yet')
		none.unmount()

		const slow = await ended({ not_returned: [{ name: 'slow', restart_policy: 'unless-stopped' }] })
		expect(slow.find('.docker-job').text()).toContain('was not running yet')
		expect(slow.find('.docker-job').text()).not.toContain('never starts again by itself')
	})

	it('shows a name as text and does not show a list when all came back', async () => {
		const evil = '<img src=x onerror=1>'
		const w = await ended({ not_returned: [{ name: evil, restart_policy: 'no' }] })
		expect(w.find('.docker-not-returned td').text()).toBe(evil)
		expect(w.find('.docker-job img').exists()).toBe(false)
		w.unmount()

		const clean = await ended({ not_returned: [] })
		expect(clean.find('.docker-not-returned').exists()).toBe(false)
	})

	it('shows when it finished and no log of a clean run', async () => {
		const w = await ended({ log: 'Setting up docker-ce' })

		expect(w.find('.docker-job').text()).toContain('Finished')
		expect(w.find('.docker-job .package-log').exists()).toBe(false)
	})

	it('asks for a restart of Docker, with the command, when the old one is still running', async () => {
		const w = await ended({ outcome: 'restart_pending', log: 'policy-rc.d denied dockerd', not_returned: [] })

		const job = w.find('.docker-job')
		expect(job.text()).toContain('Docker is updated, but the old version is still running. Restart it to finish the update.')
		expect(job.text()).toContain('Restarting Docker stops every container until it is back.')
		expect(job.find('pre.docker-command').text()).toBe('sudo systemctl restart docker')
		expect(job.text()).not.toContain('Docker was updated to')
		expect(job.find('.package-log').text()).toBe('policy-rc.d denied dockerd')
	})

	it.each([
		['start', 'The update could not be started, so nothing was changed.', false],
		['guard', 'The last check before the update failed, so nothing was changed.', false],
		['plan', 'The update would have gone beyond Docker\'s own packages and the few new ones they need, so it was stopped before anything changed.', false],
		['download', 'The new packages could not be downloaded, so nothing was changed. Check the internet connection and the free disk space, then try again.', false],
		['install', 'The new packages could not be installed. Docker may be half updated: read the log below.', true],
		['daemon', 'The new packages were installed, but Docker did not start again, so every container is stopped. Read the log below.', true],
		['no_result', 'The update stopped without reporting a result. Read the log below and check Docker before trying again.', true],
	])('failed with "%s": this sentence, the log, and the way back only if something may have changed', async (code, sentence, wayBack) => {
		const command = 'sudo apt-get install --allow-downgrades docker-ce=5:28.0.4-1~debian.11~bullseye containerd.io=1.7.27-1'
		const w = await ended({ state: 'failed', outcome: 'failed', error: 'english words', error_code: code, exit_code: 1, rollback_command: command, log: 'E: something broke' })

		const job = w.find('.docker-job')
		expect(job.text()).toContain('The Docker update failed.')
		expect(job.text()).toContain(sentence)
		expect(job.text()).not.toContain('english words')
		expect(job.find('.package-log').text()).toBe('E: something broke')
		// the way back is the last command: a failure that may have stopped dpkg puts the repair before it
		const commands = job.findAll('pre.docker-command').map(pre => pre.text())
		expect(commands.includes(command)).toBe(wayBack)
		if (wayBack) {
			expect(commands.at(-1)).toBe(command)
			expect(job.text()).toContain('This has not been tested after a major version change.')
		} else {
			expect(job.text()).not.toContain('This has not been tested after a major version change.')
		}
	})

	// a power cut, a killed unit or an out-of-memory stop in the middle of dpkg: apt refuses everything until it is finished
	describe('a half-finished install', () => {
		const command = 'sudo apt-get install --allow-downgrades docker-ce=5:28.0.4-1~debian.11~bullseye containerd.io=1.7.27-1'
		const repair = 'sudo dpkg --configure -a && sudo apt-get -f install'
		const failed = (code, extra = {}) => ended({ state: 'failed', outcome: 'failed', error_code: code, exit_code: 1, rollback_command: command, log: 'E: dpkg was interrupted', ...extra })

		it.each(['install', 'no_result'])('after "%s": says to finish it first, with the commands, before the way back', async (code) => {
			const w = await failed(code)

			const job = w.find('.docker-job')
			const commands = job.findAll('pre.docker-command')
			expect(commands.map(pre => pre.text())).toEqual([repair, command])
			expect(job.text()).toContain('A half-finished install must be completed first. In a terminal on this machine:')
			expect(job.html().indexOf('sudo dpkg --configure -a')).toBeLessThan(job.html().indexOf('sudo apt-get install --allow-downgrades'))
			expect(job.html().indexOf('A half-finished install')).toBeLessThan(job.html().indexOf('To put the previous version back'))
			expect(commands[0].attributes('aria-label')).toBe('Command to finish a half-finished install')
		})

		it('after "install" with no way back to offer, still says to finish it', async () => {
			const w = await failed('install', { rollback_command: '' })

			expect(w.find('.docker-job pre.docker-command').text()).toBe(repair)
			expect(w.findAll('.docker-job pre.docker-command').length).toBe(1)
		})

		it.each(['start', 'guard', 'plan', 'download', 'daemon', 'brand-new', ''])('after "%s": says nothing of it', async (code) => {
			const w = await failed(code)

			expect(w.find('.docker-job').text()).not.toContain('A half-finished install')
			expect(w.find('.docker-job').html()).not.toContain('dpkg --configure')
		})

		it('after a success: says nothing of it', async () => {
			const w = await ended({ error_code: 'install' })

			expect(w.find('.docker-job').html()).not.toContain('dpkg --configure')
		})
	})

	// the way back that was tried after a major jump brought the engine back and not the containers: it is not offered
	describe('a major version that failed', () => {
		const command = 'sudo apt-get install --allow-downgrades docker-ce=5:28.0.4-1~debian.11~bullseye containerd.io=1.7.29'
		const repair = 'sudo dpkg --configure -a && sudo apt-get -f install'
		const failedMajor = (extra = {}) => ended({ state: 'failed', outcome: 'failed', error_code: 'daemon', exit_code: 1, from: '28.0.4', to: '29.8.0', major_jump: true, rollback_command: command, log: 'E: something broke', ...extra })
		const tail = 'In a test, the packages went back and Docker started, but the containers did not start again by themselves. Your images and volumes are in /var/lib/docker; check journalctl -u docker and your apps from the dashboard.'
		const wayBack = ['To put the previous version back', 'This has not been tested after a major version change.', 'If Docker works again since, you do not need this.']

		it('offers no way back, and says there is none, with the versions the core names', async () => {
			const w = await failedMajor()

			const job = w.find('.docker-job')
			expect(job.text()).toContain('The Docker update failed.')
			expect(job.find('pre.docker-command').exists()).toBe(false)
			expect(job.html()).not.toContain('--allow-downgrades')
			for (const words of wayBack)
				expect(job.text()).not.toContain(words)
			expect(job.find('.docker-no-way-back').text()).toBe(`The update to Docker 29.8.0 could not be completed. There is no way back to Docker 28.0.4 that has been shown to work. ${tail}`)
			expect(job.find('.package-log').text()).toBe('E: something broke')
		})

		it('says it without versions when the core names none, and does not hard-code a number', async () => {
			for (const names of [{ from: '', to: '' }, { from: '28.0.4', to: '' }, { from: '', to: '29.8.0' }]) {
				const w = await failedMajor(names)

				expect(w.find('.docker-no-way-back').text()).toBe(`The update to the new major version of Docker could not be completed. There is no way back to the previous major version that has been shown to work. ${tail}`)
				expect(w.find('.docker-job pre.docker-command').exists()).toBe(false)
				w.unmount()
			}
		})

		it.each(['install', 'no_result'])('after "%s": still says to finish what dpkg left, and still no way back', async (code) => {
			const w = await failedMajor({ error_code: code })

			const job = w.find('.docker-job')
			expect(job.findAll('pre.docker-command').map(pre => pre.text())).toEqual([repair])
			expect(job.html().indexOf('A half-finished install')).toBeLessThan(job.html().indexOf('docker-no-way-back'))
			expect(job.find('.docker-no-way-back').exists()).toBe(true)
			expect(job.html()).not.toContain('--allow-downgrades')
		})

		it.each(['start', 'guard', 'plan', 'download'])('after "%s", where nothing changed: there is nothing to go back from, so neither the way back nor the sentence', async (code) => {
			const w = await failedMajor({ error_code: code })

			expect(w.find('.docker-no-way-back').exists()).toBe(false)
			expect(w.find('.docker-job pre.docker-command').exists()).toBe(false)
		})

		it('has the sentence spoken, since the command it replaces was not', async () => {
			const w = await failedMajor()

			expect(w.find('[role="status"]').text()).toContain('The update to Docker 29.8.0 could not be completed. There is no way back to Docker 28.0.4 that has been shown to work.')
		})

		it.each([
			['a run of the same major version', { major_jump: false, from: '28.0.4', to: '28.1.0' }],
			['a core that does not say', { major_jump: undefined }],
			['a core that says it with a string', { major_jump: 'true' }],
			['a core that says it with a number', { major_jump: 1 }],
			['a core that says nothing useful', { major_jump: null }],
		])('keeps the way back for %s', async (_, extra) => {
			const w = await failedMajor(extra)

			const job = w.find('.docker-job')
			expect(job.find('.docker-no-way-back').exists()).toBe(false)
			expect(job.find('pre.docker-command').text()).toBe(command)
			expect(job.text()).toContain('To put the previous version back')
			expect(job.text()).toContain('This has not been tested after a major version change.')
		})

		it('does not change what a success or a restart to do looks like', async () => {
			const done = await ended({ major_jump: true })
			expect(done.find('.docker-job').text()).toContain('Docker was updated to 29.8.0.')
			expect(done.find('.docker-no-way-back').exists()).toBe(false)
			done.unmount()

			const pending = await ended({ major_jump: true, outcome: 'restart_pending' })
			expect(pending.find('.docker-job pre.docker-command').text()).toBe('sudo systemctl restart docker')
			expect(pending.find('.docker-no-way-back').exists()).toBe(false)
		})
	})

	it('gives the core\'s words when it fails with a code the window does not know', async () => {
		const w = await ended({ state: 'failed', outcome: 'failed', error: 'something new went wrong', error_code: 'brand-new' })

		expect(w.find('.docker-job').text()).toContain('The Docker update failed.')
		expect(w.find('.docker-job').text()).toContain('something new went wrong')
	})

	// the last result stays until the next run: it can be days old when the window opens, and the person may have acted since
	describe('a result that may be old', () => {
		it.each([
			['a restart pending', { outcome: 'restart_pending' }, 'Docker is updated, but the old version'],
			['a success', {}, 'Docker was updated to 29.8.0.'],
			['a failure', { state: 'failed', outcome: 'failed', error_code: 'daemon' }, 'The Docker update failed.'],
		])('shows when %s finished before saying what became of it', async (_, extra, sentence) => {
			const w = await ended(extra)

			const html = w.find('.docker-job').html()
			expect(html.indexOf('Finished')).toBeGreaterThan(html.indexOf('Docker update'))
			expect(html.indexOf('Finished')).toBeLessThan(html.indexOf(sentence))
			expect(w.findAll('.docker-job').length).toBe(1)
			expect(w.find('.docker-job').text().split('Finished').length - 1).toBe(1)
		})

		it('says no date for a run that never said when it finished', async () => {
			const w = await ended({ state: 'failed', outcome: 'failed', error_code: 'no_result', completed_at: '' })

			expect(w.find('.docker-job').text()).not.toContain('Finished')
		})

		it('tells whoever restarted Docker since that nothing is left to do', async () => {
			const pending = await ended({ outcome: 'restart_pending' })
			expect(pending.find('.docker-job').text()).toContain('If you have restarted Docker since, there is nothing left to do.')
			pending.unmount()

			const done = await ended({})
			expect(done.find('.docker-job').text()).not.toContain('If you have restarted Docker since')
		})

		it('tells whoever has Docker working again that the way back is not for them, where there is a way back', async () => {
			const command = 'sudo apt-get install --allow-downgrades docker-ce=5:28.0.4-1~debian.11~bullseye'
			const back = await ended({ state: 'failed', outcome: 'failed', error_code: 'daemon', rollback_command: command })
			expect(back.find('.docker-job').text()).toContain('If Docker works again since, you do not need this.')
			back.unmount()

			const none = await ended({ state: 'failed', outcome: 'failed', error_code: 'download', rollback_command: command })
			expect(none.find('.docker-job').text()).not.toContain('you do not need this')
			none.unmount()

			const without = await ended({ state: 'failed', outcome: 'failed', error_code: 'daemon', rollback_command: '' })
			expect(without.find('.docker-job').text()).not.toContain('you do not need this')
		})
	})

	// CasaOS#231: the result of 11 November came back at every opening, beside a Docker that had moved on
	it('stays dismissed at the next opening, until another run ends', async () => {
		const first = await ended({ state: 'failed', outcome: 'failed', error_code: 'download' })
		await first.find('.docker-job button').trigger('click')
		first.unmount()

		const again = await ended({ state: 'failed', outcome: 'failed', error_code: 'download' })
		expect(again.find('.docker-job').exists()).toBe(false)
		again.unmount()

		const later = await ended({ state: 'failed', outcome: 'failed', error_code: 'download', completed_at: '2026-10-10T08:00:00Z' })
		expect(later.find('.docker-job').text()).toContain('The Docker update failed.')
	})

	it('does not show an old success once a newer Docker is installed, and still shows a failure', async () => {
		const newer = dockerPackages({ available: false }, { version: '29.10.1', updates: [] })
		const success = await openDocker({ getDockerUpdateStatus: answer({ ...succeeded, to: '29.9.3' }), getSystemPackages: newer })
		expect(success.find('.docker-job').exists()).toBe(false)
		expect(success.find('.docker-line').text()).toContain('29.10.1')
		success.unmount()

		const failure = await openDocker({ getDockerUpdateStatus: answer({ ...succeeded, state: 'failed', outcome: 'failed', error_code: 'download', to: '29.9.3' }), getSystemPackages: newer })
		expect(failure.find('.docker-job').text()).toContain('The Docker update failed.')
	})

	it('keeps a success whose restart is still to do, whatever Docker says it is', async () => {
		const w = await openDocker({ getDockerUpdateStatus: answer({ ...succeeded, outcome: 'restart_pending', to: '29.9.3' }), getSystemPackages: dockerPackages({ available: false }, { version: '29.10.1', updates: [] }) })

		expect(w.find('.docker-job').exists()).toBe(true)
	})

	it('can be dismissed, and the Docker line is there again', async () => {
		const w = await ended({ state: 'failed', outcome: 'failed', error_code: 'download' })

		await w.find('.docker-job button').trigger('click')

		expect(w.find('.docker-job').exists()).toBe(false)
		expect(w.find('.docker-update-button').exists()).toBe(true)
	})
})

// the confirmation told the person that nothing stops: the run must not say that the apps restart
describe('a run that restarts nothing', () => {
	const compose = { name: 'docker-compose-plugin', current_version: '2.40.0-1', candidate_version: '2.40.1-1' }
	const plugin = { packages: [compose], from: '28.0.4', to: '28.0.4', major_jump: false }
	const quiet = 'Installing Docker packages... your apps keep running.'
	const done = dockerRun({ state: 'succeeded', outcome: 'success', from: '28.0.4', to: '28.0.4', completed_at: '2026-10-09T10:02:00Z' })

	// the person confirms the plan; the core then answers each poll with the next of these, the last one for good
	async function started(update, ...polls) {
		const getDockerUpdateStatus = vi.fn().mockResolvedValueOnce(reply(dockerIdle))
		for (const status of polls)
			getDockerUpdateStatus.mockResolvedValueOnce(reply(status))
		getDockerUpdateStatus.mockResolvedValue(reply(polls.at(-1)))
		const w = await openDocker({ getSystemPackages: dockerPackages(update), startDockerUpdate: answer(dockerRun({ state: 'running' })), getDockerUpdateStatus })
		await openConfirmation(w)
		await w.find('.docker-confirm-button').trigger('click')
		await flushPromises()
		return w
	}

	it.each(['installing', 'waiting_docker', 'waiting_containers', '', undefined])('says the phase "%s" as an install of packages, with no restart in it', async (phase) => {
		const w = await started(plugin, { ...running, phase })

		expect(w.find('.docker-job').text()).toContain(quiet)
		expect(w.find('.docker-job').text()).not.toContain('restart')
		expect(w.find('.docker-job').text()).not.toContain('Waiting for')
		expect(w.find('[role="status"]').text()).toBe(quiet)
	})

	it.each([
		['preparing', 'Preparing the Docker update... your apps keep running.'],
		['downloading', 'Downloading Docker... your apps keep running.'],
	])('keeps what it says of "%s", which was true already', async (phase, sentence) => {
		const w = await started(plugin, { ...running, phase })

		expect(w.find('.docker-job').text()).toContain(sentence)
	})

	it('says it at once when the run is found after a lost answer', async () => {
		const getDockerUpdateStatus = vi.fn().mockResolvedValueOnce(reply(dockerIdle)).mockResolvedValue(reply({ ...running, phase: 'installing' }))
		const w = await openDocker({ getSystemPackages: dockerPackages(plugin), startDockerUpdate: () => Promise.reject(new Error('Network Error')), getDockerUpdateStatus })
		await openConfirmation(w)

		await w.find('.docker-confirm-button').trigger('click')
		await flushPromises()

		expect(w.find('.docker-job').text()).toContain(quiet)
	})

	it('does not say that Docker was updated to a version it was at already', async () => {
		vi.useFakeTimers()
		try {
			const w = await started(plugin, running, done)
			await vi.advanceTimersByTimeAsync(2000)

			expect(w.find('.docker-job').text()).toContain('Docker packages were updated.')
			expect(w.find('.docker-job').text()).not.toContain('Docker was updated')
			expect(w.find('[role="status"]').text()).toBe('Docker packages were updated.')
		} finally {
			vi.useRealTimers()
		}
	})

	it('says nothing of the plan once the result is dismissed, so a run found later is not taken for it', async () => {
		vi.useFakeTimers()
		try {
			const w = await started(plugin, running, done)
			await vi.advanceTimersByTimeAsync(2000)
			await w.find('.docker-job button').trigger('click')

			expect(w.find('.docker-job').exists()).toBe(false)
			expect(w.vm.dockerStatus.plan_restarts).toBeNull()
		} finally {
			vi.useRealTimers()
		}
	})

	it.each([
		['an engine package moves to a new version', {}, '29.8.0'],
		['containerd.io moves under the same version', { from: '29.8.0', to: '29.8.0', packages: [compose, { name: 'containerd.io', current_version: '1.7.27-1', candidate_version: '1.7.28-1' }] }, '29.8.0'],
	])('keeps the words of a restart when %s', async (_, update, version) => {
		vi.useFakeTimers()
		try {
			const w = await started(update, { ...running, phase: 'installing' }, dockerRun({ ...succeeded, to: version }))
			expect(w.find('.docker-job').text()).toContain('Installing Docker... apps restart briefly.')

			await vi.advanceTimersByTimeAsync(2000)
			expect(w.find('.docker-job').text()).toContain(`Docker was updated to ${version}.`)
		} finally {
			vi.useRealTimers()
		}
	})
})

describe('moving from one view of the Docker update to the next', () => {
	const bodyOf = w => w.find('.modal-card-body').element
	const focused = w => document.activeElement === w.find('.docker-job .docker-title').element

	it('opens the confirmation at its top, with the focus on its heading, even when the window was scrolled to the button', async () => {
		const w = await openDocker()
		bodyOf(w).scrollTop = 118

		await openConfirmation(w)

		expect(bodyOf(w).scrollTop).toBe(0)
		expect(document.activeElement).toBe(w.find('.docker-confirm .docker-title').element)
		expect(w.find('.docker-confirm .docker-title').attributes('tabindex')).toBe('-1')
	})

	it('keeps the scroll offset on Cancel and gives the focus back to the button that opened the confirmation', async () => {
		const w = await openDocker()
		await openConfirmation(w)
		bodyOf(w).scrollTop = 118

		await w.findAll('footer button')[0].trigger('click')
		await flushPromises()

		expect(bodyOf(w).scrollTop).toBe(118)
		expect(document.activeElement).toBe(w.find('.docker-update-button').element)
	})

	it('puts the focus on the heading of the run when it starts', async () => {
		const w = await openDocker({ startDockerUpdate: answer(dockerRun({ state: 'running' })), getDockerUpdateStatus: vi.fn().mockResolvedValueOnce(reply(dockerIdle)).mockResolvedValue(reply(running)) })
		await openConfirmation(w)
		bodyOf(w).scrollTop = 40

		await w.find('.docker-confirm-button').trigger('click')
		await flushPromises()

		expect(focused(w)).toBe(true)
		expect(bodyOf(w).scrollTop).toBe(0)
		expect(w.find('.docker-job .docker-title').attributes('tabindex')).toBe('-1')
	})

	it('keeps the log out of every live region, so a growing log is not read again and again', async () => {
		const w = await openDocker({ getDockerUpdateStatus: answer({ ...running, log: 'Get:1 https://download.docker.com bullseye/stable docker-ce' }) })

		expect(w.find('.docker-job .package-log').text()).toContain('Get:1')
		expect(w.find('.docker-job').attributes('role')).toBeUndefined()
		expect(w.find('.package-log').element.closest('[role="status"], [role="alert"], [aria-live]')).toBeNull()
	})

	it('has one live region from the start, which says the run, its trouble and its end', async () => {
		vi.useFakeTimers()
		try {
			const getDockerUpdateStatus = vi.fn()
				.mockResolvedValueOnce(reply(dockerIdle))
				.mockResolvedValueOnce(reply(running))
				.mockRejectedValueOnce(new Error('Network Error'))
				.mockResolvedValue(reply(dockerRun({ ...succeeded, log: 'Setting up docker-ce' })))
			const startDockerUpdate = answer(dockerRun({ state: 'running' }))
			const w = await openDocker({ getDockerUpdateStatus, startDockerUpdate })
			const live = () => w.find('[role="status"]')
			expect(live().exists()).toBe(true)
			expect(live().text()).toBe('')

			await openConfirmation(w)
			await w.find('.docker-confirm-button').trigger('click')
			await flushPromises()
			expect(w.findAll('[role="status"]').length).toBe(1)
			expect(live().text()).toContain('Updating Docker... apps are restarting')

			await vi.advanceTimersByTimeAsync(2000)
			expect(live().text()).toContain('Connection lost, retrying...')

			await vi.advanceTimersByTimeAsync(2000)
			expect(live().text()).toBe('Docker was updated to 29.8.0.')
			expect(live().text()).not.toContain('Setting up docker-ce')
		} finally {
			vi.useRealTimers()
		}
	})

	it('says a failure in the live region, with what it means', async () => {
		const w = await openDocker({ getDockerUpdateStatus: answer(dockerRun({ ...succeeded, state: 'failed', outcome: 'failed', error_code: 'download' })) })

		expect(w.find('[role="status"]').text()).toContain('The Docker update failed.')
		expect(w.find('[role="status"]').text()).toContain('The new packages could not be downloaded')
	})

	// a run that this window saw end, as the person who started it did
	async function watchedToItsEnd(end) {
		const getDockerUpdateStatus = vi.fn().mockResolvedValueOnce(reply(dockerIdle)).mockResolvedValueOnce(reply(running)).mockResolvedValue(reply(end))
		const w = await openDocker({ getDockerUpdateStatus, startDockerUpdate: answer(dockerRun({ state: 'running' })) })
		await openConfirmation(w)
		await w.find('.docker-confirm-button').trigger('click')
		await flushPromises()
		await vi.advanceTimersByTimeAsync(2000)
		return w
	}

	describe('the containers that did not come back', () => {
		const one = [{ name: 'cron', restart_policy: 'no' }]
		const two = [...one, { name: 'db', restart_policy: 'always' }]

		it('are counted after the result, in the words of the page', async () => {
			vi.useFakeTimers()
			try {
				const w = await watchedToItsEnd(dockerRun({ ...succeeded, not_returned: two }))
				expect(w.find('[role="status"]').text()).toBe('Docker was updated to 29.8.0. 2 containers did not come back.')
				w.unmount()

				const single = await watchedToItsEnd(dockerRun({ ...succeeded, not_returned: one }))
				expect(single.find('[role="status"]').text()).toBe('Docker was updated to 29.8.0. One container did not come back.')
			} finally {
				vi.useRealTimers()
			}
		})

		it.each([
			['a restart that is pending', { outcome: 'restart_pending', not_returned: two }, '2 containers did not come back.'],
			['a failure', { state: 'failed', outcome: 'failed', error_code: 'daemon', not_returned: one }, 'One container did not come back.'],
		])('are counted after %s as well', async (_, extra, sentence) => {
			const w = await openDocker({ getDockerUpdateStatus: answer({ ...succeeded, ...extra }) })

			expect(w.find('[role="status"]').text().endsWith(sentence)).toBe(true)
		})

		it('are not mentioned when all of them came back, and their names are not read out', async () => {
			const none = await openDocker({ getDockerUpdateStatus: answer(succeeded) })
			expect(none.find('[role="status"]').text()).not.toContain('did not come back')
			none.unmount()

			const some = await openDocker({ getDockerUpdateStatus: answer({ ...succeeded, not_returned: two }) })
			expect(some.find('[role="status"]').text()).not.toContain('cron')
		})
	})

	describe('an error', () => {
		it('is said, since the message that shows it speaks for itself to nobody', async () => {
			const w = await openDocker({ startDockerUpdate: () => Promise.reject(new Error('Network Error')) })
			await openConfirmation(w)

			await w.find('.docker-confirm-button').trigger('click')
			await flushPromises()

			expect(w.find('[role="status"]').text()).toBe('Could not start the Docker update.')
		})

		it('is said when the check fails, and the core\'s words under it are not', async () => {
			const failure = Object.assign(new Error('Request failed with status code 500'), { response: { status: 500, data: { message: 'apt exploded' } } })
			const w = await openDocker({ getSystemPackages: () => Promise.reject(failure) })

			expect(w.find('[role="status"]').text()).toBe('Could not check for system package updates.')
		})

		it('is said after the line of a result that is on screen', async () => {
			const getSystemPackages = vi.fn().mockImplementationOnce(dockerPackages()).mockRejectedValue(new Error('Network Error'))
			const w = await openDocker({ getDockerUpdateStatus: answer(succeeded), getSystemPackages })
			await w.vm.checkPackages()
			await flushPromises()

			expect(w.find('[role="status"]').text().endsWith('Docker was updated to 29.8.0. Could not check for system package updates.')).toBe(true)
		})
	})

	describe('the age of a result', () => {
		const finished = new Date(succeeded.completed_at).toLocaleString()

		it('is said first when the result was there before the window was opened', async () => {
			const done = await openDocker({ getDockerUpdateStatus: answer(succeeded) })
			expect(done.find('[role="status"]').text()).toBe(`Finished ${finished}. Docker was updated to 29.8.0.`)
			done.unmount()

			const failed = await openDocker({ getDockerUpdateStatus: answer(dockerRun({ ...succeeded, state: 'failed', outcome: 'failed', error_code: 'download' })) })
			expect(failed.find('[role="status"]').text().startsWith(`Finished ${finished}. The Docker update failed. The new packages could not be downloaded`)).toBe(true)
			failed.unmount()

			const pending = await openDocker({ getDockerUpdateStatus: answer({ ...succeeded, outcome: 'restart_pending' }) })
			expect(pending.find('[role="status"]').text()).toBe(`Finished ${finished}. Docker is updated, but the old version is still running. Restart it to finish the update.`)
		})

		it('is not said of a run the window watched end, which has just finished', async () => {
			vi.useFakeTimers()
			try {
				const w = await watchedToItsEnd(succeeded)

				expect(w.find('[role="status"]').text()).toBe('Docker was updated to 29.8.0.')
			} finally {
				vi.useRealTimers()
			}
		})

		it('is not said when the run never said when it finished', async () => {
			const w = await openDocker({ getDockerUpdateStatus: answer({ ...succeeded, completed_at: '' }) })

			expect(w.find('[role="status"]').text()).toBe('Docker was updated to 29.8.0.')
		})

		it('is gone with the result when the person dismisses it', async () => {
			const w = await openDocker({ getDockerUpdateStatus: answer(succeeded) })
			await w.find('.docker-job button').trigger('click')

			expect(w.find('[role="status"]').text()).toBe('')
		})
	})
})

describe('a window that has been closed', () => {
	it('does not follow a run whose answer arrives after it closed, and checks nothing', async () => {
		vi.useFakeTimers()
		try {
			let started
			const startDockerUpdate = vi.fn(() => new Promise((resolve) => {
				started = resolve
			}))
			const getDockerUpdateStatus = vi.fn().mockResolvedValueOnce(reply(dockerIdle)).mockResolvedValue(reply(succeeded))
			const getSystemPackages = vi.fn(dockerPackages())
			const w = await openDocker({ startDockerUpdate, getDockerUpdateStatus, getSystemPackages })
			await openConfirmation(w)
			await w.find('.docker-confirm-button').trigger('click')
			const reads = getDockerUpdateStatus.mock.calls.length
			const checks = getSystemPackages.mock.calls.length

			w.unmount()
			started(reply(dockerRun({ state: 'running' })))
			await vi.advanceTimersByTimeAsync(30000)

			expect(getDockerUpdateStatus.mock.calls.length).toBe(reads)
			expect(getSystemPackages.mock.calls.length).toBe(checks)
			expect(vi.getTimerCount()).toBe(0)
		} finally {
			vi.useRealTimers()
		}
	})

	it('does not follow, or check, after the first read of the status answers late', async () => {
		vi.useFakeTimers()
		try {
			let answered
			const getDockerUpdateStatus = vi.fn(() => new Promise((resolve) => {
				answered = resolve
			}))
			const getSystemPackages = vi.fn(dockerPackages())
			const w = await openDocker({ getDockerUpdateStatus, getSystemPackages })
			expect(getDockerUpdateStatus).toHaveBeenCalledTimes(1)

			w.unmount()
			answered(reply(running))
			await vi.advanceTimersByTimeAsync(30000)

			expect(getDockerUpdateStatus).toHaveBeenCalledTimes(1)
			expect(getSystemPackages).not.toHaveBeenCalled()
			expect(vi.getTimerCount()).toBe(0)
		} finally {
			vi.useRealTimers()
		}
	})

	it('does not follow the other update either when its status answers late', async () => {
		vi.useFakeTimers()
		try {
			let answered
			const getSystemPackageUpdateStatus = vi.fn(() => new Promise((resolve) => {
				answered = resolve
			}))
			const getDockerUpdateStatus = vi.fn(answer(dockerIdle))
			const w = await openDocker({ getSystemPackageUpdateStatus, getDockerUpdateStatus })

			w.unmount()
			answered(reply({ ...idle, state: 'running' }))
			await vi.advanceTimersByTimeAsync(30000)

			expect(getSystemPackageUpdateStatus).toHaveBeenCalledTimes(1)
			expect(getDockerUpdateStatus).not.toHaveBeenCalled()
			expect(vi.getTimerCount()).toBe(0)
		} finally {
			vi.useRealTimers()
		}
	})

	it('does not check the packages when a refusal answers after it closed', async () => {
		let refuse
		const startDockerUpdate = vi.fn(() => new Promise((resolve, reject) => {
			refuse = reject
		}))
		const getSystemPackages = vi.fn(dockerPackages())
		const w = await openDocker({ startDockerUpdate, getSystemPackages })
		await openConfirmation(w)
		await w.find('.docker-confirm-button').trigger('click')

		w.unmount()
		refuse(refused(409, 'changed', 'a newer version appeared'))
		await flushPromises()

		expect(getSystemPackages).toHaveBeenCalledTimes(1)
	})
})

describe('the two updates do not run together', () => {
	it('takes the generic update away while Docker runs, and refuses it if it is asked anyway', async () => {
		const confirm = vi.fn()
		const startSystemPackageUpdate = vi.fn(answer({ ...idle, state: 'running' }))
		const w = await openDocker({ getDockerUpdateStatus: answer(running), startSystemPackageUpdate }, { $buefy: { dialog: { confirm } } })

		expect(w.text()).not.toContain('Update packages')
		w.vm.confirmUpdate()
		await w.vm.startUpdate()

		expect(confirm).not.toHaveBeenCalled()
		expect(startSystemPackageUpdate).not.toHaveBeenCalled()
	})

	it('disables the Docker button while the generic update runs, and refuses Docker if it is asked anyway', async () => {
		const startDockerUpdate = vi.fn()
		const w = await openDocker({
			startDockerUpdate,
			startSystemPackageUpdate: answer({ ...idle, state: 'running' }),
			getSystemPackageUpdateStatus: vi.fn().mockResolvedValueOnce(reply(idle)).mockResolvedValue(reply({ ...idle, state: 'running' })),
		})
		expect(w.find('.docker-update-button').attributes('disabled')).toBeUndefined()
		await openConfirmation(w)
		await w.findAll('footer button')[0].trigger('click')

		await w.vm.startUpdate()
		await flushPromises()

		expect(w.vm.isRunning).toBe(true)
		expect(w.find('.docker-update-button').attributes('disabled')).toBeDefined()
		w.vm.openDockerConfirm()
		expect(w.vm.dockerConfirming).toBe(false)
		w.vm.dockerPlan = { plan_id: planId }
		await w.vm.startDockerUpdate()
		expect(startDockerUpdate).not.toHaveBeenCalled()
	})
})

// the owner's own box: Docker's packages are on hold, and the update goes ahead on his word, the hold put back afterwards
describe('updating Docker while its packages are on hold', () => {
	const names = ['docker-ce', 'docker-ce-cli', 'containerd.io']
	const onHold = { held: true, held_packages: names }
	const lineSentence = 'The Docker packages are on hold (docker-ce, docker-ce-cli, containerd.io). The Update Docker button updates them anyway, once you confirm, and puts the hold back afterwards.'
	const notice = 'Docker\'s packages are on hold (docker-ce, docker-ce-cli, containerd.io). This update goes ahead anyway, as the terminal command with --allow-change-held-packages would. That command drops the hold on the packages it updates: ReCasaOS puts it back when the update has ended, and tells you whether it did.'
	const tick = 'I know the packages are on hold and I want to update anyway'
	const box = w => w.find('.docker-held-confirm input')
	const confirmButton = w => w.find('.docker-confirm-button')
	const keysOf = fn => Object.keys(fn.mock.calls[0][0])
	const goes = () => vi.fn(answer(dockerRun({ state: 'running' })))
	const polls = () => vi.fn().mockResolvedValueOnce(reply(dockerIdle)).mockResolvedValue(reply(running))

	async function opened(update = onHold) {
		const startDockerUpdate = goes()
		const w = await openDocker({ getSystemPackages: dockerPackages(update), startDockerUpdate, getDockerUpdateStatus: polls() })
		await openConfirmation(w)
		return { w, startDockerUpdate }
	}

	async function confirm(w) {
		await confirmButton(w).trigger('click')
		await flushPromises()
	}

	describe('on the Docker line', () => {
		it('says in plain words that the packages are on hold and that the button updates anyway, and keeps the button and the command', async () => {
			const w = await openDocker({ getSystemPackages: dockerPackages(onHold) })

			const line = w.find('.docker-line')
			expect(line.find('.docker-held').text()).toBe(lineSentence)
			expect(line.text()).not.toContain('a hold is deliberate')
			expect(line.find('.docker-refusal').exists()).toBe(false)
			expect(line.find('.docker-update-button').exists()).toBe(true)
			expect(line.find('pre.docker-command').exists()).toBe(true)
			const html = line.html()
			expect(html.indexOf('docker-held')).toBeLessThan(html.indexOf('docker-update-button'))
			expect(html.indexOf('docker-update-button')).toBeLessThan(html.indexOf('docker-command'))
		})

		it('says nothing of a hold when the core says none, as an older core does not', async () => {
			for (const extra of [{}, { held: false, held_packages: [] }]) {
				const w = await openDocker({ getSystemPackages: dockerPackages(extra) })

				expect(w.find('.docker-held').exists()).toBe(false)
				expect(w.find('.docker-update-button').exists()).toBe(true)
				w.unmount()
			}
		})

		it.each([['true'], [1], ['yes'], [null]])('does not take %j for a hold: only a true is believed', async (held) => {
			const w = await openDocker({ getSystemPackages: dockerPackages({ held, held_packages: names }) })

			expect(w.find('.docker-held').exists()).toBe(false)
		})

		it('says it only of an update that is offered: a refused one has the sentence of its refusal', async () => {
			const w = await openDocker({ getSystemPackages: dockerPackages({ ...onHold, available: false, refusal: 'disk' }) })

			expect(w.find('.docker-held').exists()).toBe(false)
			expect(w.find('.docker-update-button').exists()).toBe(false)
			expect(w.find('.docker-refusal').text()).toContain('less than 1 GiB')
		})

		it('keeps the old sentence, and no button, for a core that still refuses a hold', async () => {
			const w = await openDocker({ getSystemPackages: dockerPackages({ available: false, refusal: 'held' }) })

			expect(w.find('.docker-update-button').exists()).toBe(false)
			expect(w.find('.docker-refusal').text()).toContain('a hold is deliberate: ReCasaOS does not override it. To update anyway, use the command below.')
			expect(w.find('.docker-held').exists()).toBe(false)
		})

		it('shows a package name as text, never as markup', async () => {
			const w = await openDocker({ getSystemPackages: dockerPackages({ held: true, held_packages: ['<b>evil</b>'] }) })

			expect(w.find('.docker-held').text()).toContain('(<b>evil</b>)')
			expect(w.find('.docker-held b').exists()).toBe(false)
		})

		// the core ends the command with the apt-mark that puts the hold back: the page prints what it is given, and a name in it is text
		it('prints the manual command as the core gives it, the apt-mark that puts the hold back included', async () => {
			const command = 'sudo apt-get update && sudo apt-get install --only-upgrade --allow-change-held-packages docker-ce docker-ce-cli containerd.io && sudo apt-mark hold containerd.io docker-ce docker-ce-cli'
			const w = await openDocker({ getSystemPackages: dockerPackages(onHold, { manual_command: command }) })

			expect(w.find('.docker-line pre.docker-command').text()).toBe(command)
		})

		it('shows a name in the manual command as text, never as markup', async () => {
			const command = 'sudo apt-get install --allow-change-held-packages <img src=x onerror=1> && sudo apt-mark hold <b>x</b>'
			const w = await openDocker({ getSystemPackages: dockerPackages(onHold, { manual_command: command }) })

			const pre = w.find('.docker-line pre.docker-command')
			expect(pre.text()).toBe(command)
			expect(pre.find('img').exists()).toBe(false)
			expect(pre.find('b').exists()).toBe(false)
		})
	})

	describe('in the confirmation', () => {
		it('shows a notice and a box to tick before the tables, and the confirm button waits for the box', async () => {
			const { w } = await opened()

			const view = w.find('.docker-confirm')
			expect(view.find('.docker-held-notice').text()).toBe(notice)
			expect(view.find('.docker-held-confirm').text()).toBe(tick)
			// a real label around the box: its words are the box's name, and a click on them ticks it
			const label = box(w).element.closest('label')
			expect(label).not.toBeNull()
			expect(label.classList.contains('docker-held-confirm')).toBe(true)
			expect(box(w).element.checked).toBe(false)
			expect(confirmButton(w).attributes('disabled')).toBeDefined()
			// before the tables, so that a small window shows it without scrolling past the lists; the buttons are in the footer
			const html = w.html()
			expect(html.indexOf('docker-held-notice')).toBeLessThan(html.indexOf('docker-held-confirm'))
			expect(html.indexOf('docker-held-confirm')).toBeLessThan(html.indexOf('docker-packages'))
			expect(html.indexOf('docker-held-confirm')).toBeLessThan(html.indexOf('docker-subtitle'))
			expect(html.indexOf('docker-held-confirm')).toBeLessThan(html.indexOf('<footer'))

			await box(w).setValue(true)
			expect(confirmButton(w).attributes('disabled')).toBeUndefined()
			await box(w).setValue(false)
			expect(confirmButton(w).attributes('disabled')).toBeDefined()
		})

		it('sends allow_held with the plan once the box is ticked', async () => {
			const { w, startDockerUpdate } = await opened()

			await box(w).setValue(true)
			await confirm(w)

			expect(startDockerUpdate).toHaveBeenCalledTimes(1)
			expect(startDockerUpdate.mock.calls[0][0]).toStrictEqual({ plan_id: planId, allow_held: true })
		})

		it('does not start without the box, whatever asks for it', async () => {
			const { w, startDockerUpdate } = await opened()

			await w.vm.startDockerUpdate()
			await confirmButton(w).trigger('click')
			await flushPromises()

			expect(startDockerUpdate).not.toHaveBeenCalled()
			expect(w.find('.docker-confirm').exists()).toBe(true)
		})

		it('starts with the box empty again every time it opens', async () => {
			const { w, startDockerUpdate } = await opened()
			await box(w).setValue(true)
			await w.findAll('footer button')[0].trigger('click')

			await openConfirmation(w)

			expect(box(w).element.checked).toBe(false)
			expect(confirmButton(w).attributes('disabled')).toBeDefined()
			await w.vm.startDockerUpdate()
			expect(startDockerUpdate).not.toHaveBeenCalled()
		})

		// the box is emptied where the confirmation opens: these two ways out do not go through Cancel
		it.each([
			['a 409 that says the offer changed', () => Promise.reject(refused(409, 'changed', 'the plan changed: reconfirm')), 'cd'.repeat(32)],
			['an answer that never came', () => Promise.reject(new Error('Network Error')), planId],
		])('starts with the box empty again after %s', async (_, reject, next) => {
			const getSystemPackages = vi.fn().mockImplementationOnce(dockerPackages(onHold)).mockImplementation(dockerPackages({ ...onHold, plan_id: next }))
			const startDockerUpdate = vi.fn().mockImplementationOnce(reject).mockImplementation(goes())
			const w = await openDocker({ getSystemPackages, startDockerUpdate })
			await openConfirmation(w)
			await box(w).setValue(true)
			await confirm(w)
			expect(w.find('.docker-confirm').exists()).toBe(false)

			await openConfirmation(w)

			expect(box(w).element.checked).toBe(false)
			expect(confirmButton(w).attributes('disabled')).toBeDefined()
			await w.vm.startDockerUpdate()
			expect(startDockerUpdate).toHaveBeenCalledTimes(1)
			// it goes only once the person ticks it again, with the plan of the last check
			await box(w).setValue(true)
			await confirm(w)
			expect(startDockerUpdate).toHaveBeenCalledTimes(2)
			expect(startDockerUpdate.mock.calls[1][0]).toStrictEqual({ plan_id: next, allow_held: true })
		})

		it('asks for nothing, and sends no allow_held, when the hold was lifted after the box was ticked and the offer changed', async () => {
			const newPlan = 'cd'.repeat(32)
			const getSystemPackages = vi.fn().mockImplementationOnce(dockerPackages(onHold)).mockImplementation(dockerPackages({ plan_id: newPlan }))
			const startDockerUpdate = vi.fn().mockImplementationOnce(() => Promise.reject(refused(409, 'changed', 'the plan changed: reconfirm'))).mockImplementation(goes())
			const w = await openDocker({ getSystemPackages, startDockerUpdate })
			await openConfirmation(w)
			await box(w).setValue(true)
			await confirm(w)

			expect(w.text()).toContain('The Docker update on offer has changed since this window was opened (a newer Docker, or a hold set or lifted). Look at it again and confirm again.')
			expect(w.text()).not.toContain('A newer Docker appeared')
			await openConfirmation(w)
			expect(w.find('.docker-held-notice').exists()).toBe(false)
			expect(confirmButton(w).attributes('disabled')).toBeUndefined()
			await confirm(w)

			expect(startDockerUpdate.mock.calls[1][0]).toStrictEqual({ plan_id: newPlan })
		})

		it('has no notice and no box for a plan that is not on hold, and sends the plan alone', async () => {
			const { w, startDockerUpdate } = await opened({})

			expect(w.find('.docker-held-notice').exists()).toBe(false)
			expect(w.find('.docker-held-confirm').exists()).toBe(false)
			expect(confirmButton(w).attributes('disabled')).toBeUndefined()
			await confirm(w)

			expect(keysOf(startDockerUpdate)).toEqual(['plan_id'])
		})

		it('never sends allow_held for a plan that is not on hold, whatever the box says', async () => {
			const { w, startDockerUpdate } = await opened({})
			w.vm.dockerHeldConfirmed = true

			await confirm(w)

			expect(keysOf(startDockerUpdate)).toEqual(['plan_id'])
		})

		it.each([['true'], [1], [null]])('does not take %j for a hold of the plan', async (held) => {
			const { w, startDockerUpdate } = await opened({ held, held_packages: names })

			expect(w.find('.docker-held-notice').exists()).toBe(false)
			await confirm(w)

			expect(keysOf(startDockerUpdate)).toEqual(['plan_id'])
		})

		it('shows a package name as text, never as markup', async () => {
			const evil = '<img src=x onerror=1>'
			const { w } = await opened({ held: true, held_packages: [evil] })

			expect(w.find('.docker-held-notice').text()).toContain(`(${evil})`)
			expect(w.find('.docker-held-notice img').exists()).toBe(false)
		})

		it('says what it was shown even when a check lands meanwhile and finds a hold', async () => {
			const { w, startDockerUpdate } = await opened({})

			w.vm.info = { ...w.vm.info, docker: { ...w.vm.info.docker, update: { ...w.vm.info.docker.update, ...onHold } } }
			await flushPromises()

			expect(w.find('.docker-held-notice').exists()).toBe(false)
			await confirm(w)
			expect(keysOf(startDockerUpdate)).toEqual(['plan_id'])
		})

		it.each([
			['other names', { held: true, held_packages: ['containerd.io'] }],
			['no hold any more', { held: false, held_packages: [] }],
		])('keeps the names of the plan in its notice when a check lands meanwhile with %s', async (_, later) => {
			const { w, startDockerUpdate } = await opened()

			w.vm.info = { ...w.vm.info, docker: { ...w.vm.info.docker, update: { ...w.vm.info.docker.update, ...later } } }
			await flushPromises()

			expect(w.find('.docker-held-notice').text()).toBe(notice)
			await box(w).setValue(true)
			await confirm(w)
			expect(startDockerUpdate.mock.calls[0][0]).toStrictEqual({ plan_id: planId, allow_held: true })
		})

		it('sends the plan once when the confirm button is pressed twice', async () => {
			const startDockerUpdate = vi.fn(pending)
			const w = await openDocker({ getSystemPackages: dockerPackages(onHold), startDockerUpdate })
			await openConfirmation(w)
			await box(w).setValue(true)

			await confirmButton(w).trigger('click')
			await confirmButton(w).trigger('click')
			await flushPromises()

			expect(startDockerUpdate).toHaveBeenCalledTimes(1)
		})

		it('names only the usable names of the plan: no empty entry, nothing that is not a string, twenty at most, and a list that is not a list names nothing', async () => {
			const many = Array.from({ length: 25 }, (_, index) => `pkg-${index}`)
			for (const [list, shown] of [
				[['docker-ce', '', null, 42, { name: 'x' }, 'containerd.io'], '(docker-ce, containerd.io)'],
				['docker-ce', '()'],
				[many, `(${many.slice(0, 20).join(', ')})`],
			]) {
				const { w } = await opened({ held: true, held_packages: list })

				expect(w.find('.docker-held-notice').text()).toContain(shown)
				expect(box(w).exists()).toBe(true)
				w.unmount()
			}
		})

		describe('for a screen reader and a keyboard', () => {
			const why = 'Tick the box above to continue.'

			it('marks the box as required and describes it by the notice', async () => {
				const { w } = await opened()

				expect(box(w).attributes('aria-required')).toBe('true')
				const described = document.getElementById(box(w).attributes('aria-describedby'))
				expect(described).not.toBeNull()
				expect(described.textContent.trim()).toBe(notice)
				expect(w.find('.docker-held-notice').element.contains(described)).toBe(true)
			})

			it('says in the footer why the confirm button is disabled, only while the box is empty, and ties the sentence to the button', async () => {
				const { w } = await opened()

				const sentence = w.find('.docker-held-reason')
				const id = sentence.attributes('id')
				expect(sentence.text()).toBe(why)
				expect(w.find('footer').element.contains(sentence.element)).toBe(true)
				expect(id).toBeTruthy()
				expect(document.getElementById(id)).toBe(sentence.element)
				expect(confirmButton(w).attributes('aria-describedby')).toBe(id)

				await box(w).setValue(true)
				expect(w.find('.docker-held-reason').exists()).toBe(false)
				expect(confirmButton(w).attributes('aria-describedby')).toBeUndefined()

				await box(w).setValue(false)
				expect(w.find('.docker-held-reason').text()).toBe(why)
				expect(confirmButton(w).attributes('aria-describedby')).toBe(id)
			})

			it('has no such sentence for a plan that is not on hold', async () => {
				const { w } = await opened({})

				expect(w.find('.docker-held-reason').exists()).toBe(false)
				expect(confirmButton(w).attributes('aria-describedby')).toBeUndefined()
			})
		})
	})

	describe('when the hold appears after the plan was shown', () => {
		const reason = 'Docker\'s packages are on hold. Confirm that the update may go ahead anyway; the hold is put back afterwards.'
		const heldNow = 'The Docker packages were put on hold since this window last checked, so the update did not start. It can still go ahead if you confirm it: press Update Docker again.'
		const notStarted = 'The update did not start: Docker\'s packages are on hold.'
		const newPlan = 'cd'.repeat(32)

		it('checks again, says so in its own words, and offers the update on the hold, with its notice', async () => {
			const getSystemPackages = vi.fn().mockImplementationOnce(dockerPackages()).mockImplementation(dockerPackages({ ...onHold, plan_id: newPlan }))
			const startDockerUpdate = vi.fn()
				.mockImplementationOnce(() => Promise.reject(refused(409, 'held', reason, { refusal_detail: names })))
				.mockImplementation(goes())
			const w = await openDocker({ getSystemPackages, startDockerUpdate, getDockerUpdateStatus: polls() })
			await openConfirmation(w)

			await confirm(w)

			// it went without allow_held: nobody had shown the person a hold
			expect(keysOf(startDockerUpdate)).toEqual(['plan_id'])
			expect(getSystemPackages).toHaveBeenCalledTimes(2)
			expect(w.find('.docker-confirm').exists()).toBe(false)
			expect(w.text()).toContain(heldNow)
			expect(w.text()).not.toContain('a hold is deliberate')
			expect(w.text()).not.toContain(notStarted)
			expect(w.text()).not.toContain(reason)
			expect(w.find('.docker-held').text()).toBe(lineSentence)
			expect(w.find('.docker-update-button').exists()).toBe(true)
			// the live region says it as well
			expect(w.find('[role="status"]').text()).toBe(heldNow)

			// and the person who presses the button again is asked, with the plan of the new check
			await openConfirmation(w)
			expect(w.find('.docker-held-notice').text()).toBe(notice)
			expect(confirmButton(w).attributes('disabled')).toBeDefined()
			await box(w).setValue(true)
			await confirm(w)
			expect(startDockerUpdate).toHaveBeenCalledTimes(2)
			expect(startDockerUpdate.mock.calls[1][0]).toStrictEqual({ plan_id: newPlan, allow_held: true })
		})

		it('says nothing of it while the new check is under way', async () => {
			const getSystemPackages = vi.fn().mockImplementationOnce(dockerPackages()).mockImplementation(pending)
			const w = await openDocker({ getSystemPackages, startDockerUpdate: () => Promise.reject(refused(409, 'held', reason, { refusal_detail: names })) })
			await openConfirmation(w)

			await confirm(w)

			expect(w.text()).toContain('Checking for system package updates...')
			expect(w.text()).not.toContain(heldNow)
			expect(w.text()).not.toContain('a hold is deliberate')
			expect(w.find('.docker-job').exists()).toBe(false)
		})

		it('says what an older core says when the new check still refuses the hold, and not that the update can go ahead', async () => {
			const getSystemPackages = vi.fn().mockImplementationOnce(dockerPackages()).mockImplementation(dockerPackages({ available: false, refusal: 'held' }))
			const w = await openDocker({ getSystemPackages, startDockerUpdate: () => Promise.reject(refused(409, 'held', reason)) })
			await openConfirmation(w)

			await confirm(w)

			const visible = w.text().replace(w.find('.docker-announcer').text(), '')
			expect(visible.split('a hold is deliberate').length - 1).toBe(1)
			expect(visible).not.toContain(heldNow)
			expect(visible).not.toContain(notStarted)
			expect(w.find('.docker-update-button').exists()).toBe(false)
		})

		// A core that knows holds names the packages in its 409 and says `held` in its check: for it, a hold that is deliberate and never
		// overridden is false. The sentence is for a core that can confirm nothing.
		describe('the sentence of a hold that is deliberate', () => {
			const deliberate = 'a hold is deliberate'
			const failure = Object.assign(new Error('Request failed with status code 500'), { response: { data: { message: 'E: Could not get lock' } } })

			async function refusedThenChecked(recheck, more) {
				const getSystemPackages = vi.fn().mockImplementationOnce(dockerPackages()).mockImplementation(recheck)
				const w = await openDocker({ getSystemPackages, startDockerUpdate: () => Promise.reject(refused(409, 'held', reason, more)) })
				await openConfirmation(w)
				await confirm(w)
				return w
			}

			// The confirmation the person pressed a button in is gone, and the Docker line below is not in the live region: the refusal
			// of the new check is said at the top, like the code of any other 409, and the Docker line does not repeat it.
			const refusals = [
				['disk', [], 'There is less than 1 GiB of free disk space where the update needs it, so ReCasaOS will not start it. Free some space and check again.'],
				['apps', ['nextcloud', '', null, 'immich'], 'Some apps are busy right now, or ReCasaOS could not check. Try again in a few minutes. Busy apps: nextcloud, immich.'],
			]
			const afterAHold = [
				['the 409 names the packages and the new check says nothing of a hold', { refusal_detail: names }, {}],
				['the 409 names the packages and the new check says they are on hold', { refusal_detail: names }, onHold],
				['the 409 names the packages and the new check says they are not on hold', { refusal_detail: names }, { held: false, held_packages: [] }],
				['the 409 names nothing and the new check says the packages are on hold', {}, onHold],
			]
			const cases = afterAHold.flatMap(([about, more, held]) => refusals.map(([code, detail, sentence]) => {
				return [`${about}, and refuses for "${code}"`, more, { ...held, available: false, refusal: code, refusal_detail: detail }, code, sentence]
			}))

			it.each(cases)('says the refusal of the new check, once, at the top and in the live region, when %s', async (_, more, update, code, sentence) => {
				const w = await refusedThenChecked(dockerPackages(update), more)

				expect(w.vm.dockerRefusal).toMatchObject({ code, reason: '' })
				expect(w.find('[role="status"]').text()).toBe(sentence)
				const visible = w.text().replace(w.find('.docker-announcer').text(), '')
				expect(visible.split(sentence).length - 1).toBe(1)
				expect(w.find('.docker-refusal').exists()).toBe(false)
				expect(w.find('.docker-confirm').exists()).toBe(false)
				expect(w.text()).not.toContain(deliberate)
				expect(w.text()).not.toContain(heldNow)
				expect(w.text()).not.toContain(notStarted)
				expect(w.find('.docker-update-button').exists()).toBe(false)
			})

			// nobody else would say that the update did not start: the confirmation is gone, and the new check has nothing to say of the hold
			const saysOnlyThat = (w) => {
				const visible = w.text().replace(w.find('.docker-announcer').text(), '')
				expect(visible.split(notStarted).length - 1).toBe(1)
				expect(w.find('[role="status"]').text()).toContain(notStarted)
				expect(w.text()).not.toContain(deliberate)
				expect(w.text()).not.toContain(heldNow)
				expect(w.text()).not.toContain(reason)
			}

			it('says only that the update did not start when the 409 names the packages and the new check finds no hold and offers the update', async () => {
				const w = await refusedThenChecked(dockerPackages({ plan_id: newPlan }), { refusal_detail: names })

				saysOnlyThat(w)
				expect(w.find('.docker-update-button').exists()).toBe(true)
			})

			it('says that the update did not start, and that the check failed, when the 409 names the packages and the new check cannot be read', async () => {
				const w = await refusedThenChecked(() => Promise.reject(failure), { refusal_detail: names })

				saysOnlyThat(w)
				expect(w.text()).toContain('Could not check for system package updates.')
			})

			it('says that the update did not start when the 409 names nothing and the new check says the packages are on hold but gives no reason', async () => {
				const w = await refusedThenChecked(dockerPackages({ ...onHold, available: false, refusal: '' }), {})

				saysOnlyThat(w)
				expect(w.find('.docker-update-button').exists()).toBe(false)
			})

			it.each([
				[{}],
				[{ refusal_detail: [] }],
				[{ refusal_detail: ['', null, 42] }],
				[{ refusal_detail: 'docker-ce' }],
			])('keeps saying it, once, for a core that names nothing (%j) and whose new check cannot be read either', async (more) => {
				const w = await refusedThenChecked(() => Promise.reject(failure), more)

				const visible = w.text().replace(w.find('.docker-announcer').text(), '')
				expect(visible.split(deliberate).length - 1).toBe(1)
				expect(w.text()).not.toContain(notStarted)
				expect(w.text()).toContain('Could not check for system package updates.')
			})

			// the core cannot confirm a hold, so the sentence comes first, and what else the check refused is on the Docker line, in its own words
			it.each([
				[{}],
				[{ held: false, held_packages: [] }],
			])('says it first, and leaves the refusal of the check to the Docker line, for a core that names nothing and finds no hold (%j)', async (held) => {
				const w = await refusedThenChecked(dockerPackages({ ...held, available: false, refusal: 'disk' }), {})

				const visible = w.text().replace(w.find('.docker-announcer').text(), '')
				expect(visible.split(deliberate).length - 1).toBe(1)
				expect(w.vm.dockerRefusal.code).toBe('held')
				expect(w.find('.docker-refusal').text()).toContain('less than 1 GiB of free disk space')
			})
		})

		it('says nothing once the window is closed, when the new check answers after', async () => {
			let late
			const getSystemPackages = vi.fn().mockImplementationOnce(dockerPackages()).mockImplementation(() => new Promise((resolve) => {
				late = resolve
			}))
			const w = await openDocker({ getSystemPackages, startDockerUpdate: () => Promise.reject(refused(409, 'held', reason, { refusal_detail: names })) })
			await openConfirmation(w)
			await confirm(w)

			w.unmount()
			late(await dockerPackages(onHold)())
			await flushPromises()

			expect(w.vm.dockerRefusal).toBeNull()
		})
	})

	describe('what the result says of the hold', () => {
		const ended = extra => openDocker({ getDockerUpdateStatus: answer({ ...succeeded, ...extra }) })
		const kept = 'The hold on Docker\'s packages is in place again.'
		const unknown = 'The hold on Docker\'s packages could not be confirmed after the update: check with apt-mark showhold.'
		const results = [
			['a success', {}],
			['a restart still to do', { outcome: 'restart_pending' }],
			['a failure that may have changed things', { state: 'failed', outcome: 'failed', error_code: 'install', exit_code: 1 }],
			['a failure that changed nothing', { state: 'failed', outcome: 'failed', error_code: 'download', exit_code: 1 }],
		]

		it.each(results)('says the hold is in place again after %s, and nothing else of it', async (_, extra) => {
			const w = await ended({ ...extra, held: true, held_packages: names, holds_kept: true })

			expect(w.find('.docker-hold-result').text()).toBe(kept)
			expect(w.find('.docker-job').text()).not.toContain('could not be confirmed')
		})

		it.each(results)('says the hold could not be confirmed after %s, when the core could not see it', async (_, extra) => {
			const w = await ended({ ...extra, held: true, held_packages: names, holds_kept: false })

			expect(w.find('.docker-hold-result').text()).toBe(unknown)
			expect(w.find('.docker-job').text()).not.toContain('in place again')
		})

		it('says it was not confirmed when the core says a hold and not whether it was kept, or a string for a yes', async () => {
			for (const extra of [{ held: true }, { held: true, holds_kept: 'true' }, { held: true, holds_kept: 1 }]) {
				const w = await ended(extra)

				expect(w.find('.docker-hold-result').text()).toBe(unknown)
				w.unmount()
			}
		})

		it('says it is in place on the core\'s word that it was kept, even when it does not say that there was a hold', async () => {
			const w = await ended({ holds_kept: true })

			expect(w.find('.docker-hold-result').text()).toBe(kept)
		})

		it('says nothing of a hold for a run that had none, or from a core that does not know them', async () => {
			for (const extra of [{}, { held: false, held_packages: [], holds_kept: false }, { held: 'true' }, { held: 1, holds_kept: 'yes' }]) {
				const w = await ended(extra)

				expect(w.find('.docker-hold-result').exists()).toBe(false)
				expect(w.find('.docker-job').text()).not.toContain('hold')
				w.unmount()
			}
		})

		it('says it in the live region, and not while the run goes on', async () => {
			const w = await ended({ held: true, holds_kept: true })
			expect(w.find('[role="status"]').text()).toContain(kept)
			w.unmount()

			const going = await openDocker({ getDockerUpdateStatus: answer({ ...running, held: true, holds_kept: true }) })
			expect(going.find('.docker-hold-result').exists()).toBe(false)
			expect(going.find('[role="status"]').text()).not.toContain('hold')
		})

		// the core ends the way back with the apt-mark that puts the hold back: the page prints what it is given, and a name in it is text
		describe('the way back of a run that went ahead of the hold', () => {
			const command = 'sudo apt-get install --allow-downgrades --allow-change-held-packages containerd.io=1.7.27-1 docker-ce=5:28.0.4-1~debian.11~bullseye docker-ce-cli=5:28.0.4-1~debian.11~bullseye && sudo apt-mark hold containerd.io docker-ce docker-ce-cli'
			const failed = rollback => ended({ state: 'failed', outcome: 'failed', error_code: 'install', exit_code: 1, held: true, held_packages: names, holds_kept: true, rollback_command: rollback })
			const commandsOf = w => w.findAll('.docker-job pre.docker-command').map(pre => pre.text())

			it('prints it as the core gives it, the apt-mark that puts the hold back included', async () => {
				const w = await failed(command)

				expect(commandsOf(w).at(-1)).toBe(command)
				expect(w.find('.docker-hold-result').text()).toBe(kept)
			})

			it('shows a name in it as text, never as markup', async () => {
				const evil = 'sudo apt-get install <img src=x onerror=1> && sudo apt-mark hold <b>x</b>'
				const w = await failed(evil)

				expect(commandsOf(w).at(-1)).toBe(evil)
				expect(w.find('.docker-job pre.docker-command img').exists()).toBe(false)
				expect(w.find('.docker-job pre.docker-command b').exists()).toBe(false)
			})
		})
	})
})

describe('the Docker update\'s words', () => {
	it.each([
		'Update Docker',
		'Update Docker to {version}',
		'Docker update',
		'This is a new major version of Docker, from {from} to {to}. Apps that talk to Docker directly may need an update of their own, and not every setup has been tested with it.',
		'Running containers',
		'Listing the running containers...',
		'The running containers could not be listed. You can still update.',
		'No container is running.',
		'One running container will not start again by itself.',
		'{n} running containers will not start again by themselves.',
		'Containers that publish port 53, 80 or 443, or use the host network: {names}. That may be this machine\'s DNS or web server, and it will be down while Docker restarts.',
		'Stays stopped',
		'Finishing the Docker update...',
		'Updating Docker... apps are restarting',
		'Status unknown, reopen this window.',
		'Connection lost, retrying...',
		'Docker is updated, but the old version is still running. Restart it to finish the update.',
		'Restarting Docker stops every container until it is back.',
		'Command to restart Docker',
		'Docker was updated to {version}.',
		'Docker was updated.',
		'The Docker update failed.',
		'To put the previous version back, run this in a terminal on this machine.',
		'Command to put the previous Docker version back',
		'This has not been tested after a major version change.',
		'One container did not come back.',
		'{n} containers did not come back.',
		'A container with no restart policy never starts again by itself: start it from the dashboard.',
		'A container with a restart policy was not running yet when the update ended. Give it a moment, then check it from the dashboard.',
		'Finished {date}',
		'Dismiss',
		'Could not start the Docker update.',
		'New package',
		'This Docker version also needs a package that is not installed yet: {names}.',
		'This Docker version also needs these packages that are not installed yet: {names}.',
		'Blocked by: {names}.',
		'The update would go beyond Docker\'s own packages and the few new ones they need, or could not be planned, so ReCasaOS will not run it.',
		'The update would have gone beyond Docker\'s own packages and the few new ones they need, so it was stopped before anything changed.',
		'The update could not be started, so nothing was changed.',
		'Preparing the Docker update... your apps keep running.',
		'Downloading Docker... your apps keep running.',
		'Installing Docker... apps restart briefly.',
		'Waiting for Docker to come back...',
		'Waiting for your apps to come back...',
		'A half-finished install must be completed first. In a terminal on this machine:',
		'Command to finish a half-finished install',
		'These containers talk to Docker directly and may need their own update: {names}.',
		'Update Docker packages',
		'May stay stopped',
		'One running container restarts only when it fails, so it may stay stopped.',
		'{n} running containers restart only when they fail, so they may stay stopped.',
		'A container that restarts only when it fails may stay stopped: start it from the dashboard.',
		'A newer Docker, {version}, exists in this machine\'s package sources. The system update does not install it, but Update Docker below does.',
		'If you have restarted Docker since, there is nothing left to do.',
		'If Docker works again since, you do not need this.',
		'A previous package operation was left unfinished on this machine. Finish it first, then check again.',
		'Checking whether the update started...',
		'Installing Docker packages... your apps keep running.',
		'Docker packages were updated.',
		'The update to Docker {to} could not be completed. There is no way back to Docker {from} that has been shown to work.',
		'The update to the new major version of Docker could not be completed. There is no way back to the previous major version that has been shown to work.',
		'In a test, the packages went back and Docker started, but the containers did not start again by themselves. Your images and volumes are in /var/lib/docker; check journalctl -u docker and your apps from the dashboard.',
		'Once updated, you cannot go back to the previous major version: in a test, the containers did not start after going back.',
		'The Docker packages are on hold ({names}). The Update Docker button updates them anyway, once you confirm, and puts the hold back afterwards.',
		'Docker\'s packages are on hold ({names}). This update goes ahead anyway, as the terminal command with --allow-change-held-packages would. That command drops the hold on the packages it updates: ReCasaOS puts it back when the update has ended, and tells you whether it did.',
		'I know the packages are on hold and I want to update anyway',
		'The Docker packages were put on hold since this window last checked, so the update did not start. It can still go ahead if you confirm it: press Update Docker again.',
		'The hold on Docker\'s packages is in place again.',
		'The hold on Docker\'s packages could not be confirmed after the update: check with apt-mark showhold.',
		'The Docker update on offer has changed since this window was opened (a newer Docker, or a hold set or lifted). Look at it again and confirm again.',
		'The update did not start: Docker\'s packages are on hold.',
		'Tick the box above to continue.',
	])('says "%s" in English and French', (key) => {
		expect(en[key]).toBe(key)
		expect(fr[key]).toBeTruthy()
		expect(fr[key]).not.toBe(key)
		// French sets a space before : ; ? ! (\s covers the no-break spaces too)
		expect(fr[key]).not.toMatch(/\S[:;?!]/)
		for (const param of key.match(/\{\w+\}/g) || [])
			expect(fr[key]).toContain(param)
	})

	// the update goes ahead of the hold, as the terminal command does, and ReCasaOS puts it back: no sentence may say that it never left
	it('promises no hold that stays, in either language', () => {
		const said = Object.keys(en).filter(key => /\bhold\b/i.test(key))

		expect(said.length).toBeGreaterThanOrEqual(6)
		for (const key of said) {
			expect(key).not.toMatch(/leaves the hold alone|the hold stays|does not release|still in place/i)
			expect(fr[key]).not.toMatch(/laisse le blocage|reste en place|ne le lève pas|toujours en place/i)
		}
	})

	// the name of a command is not translated: the person types it
	it('keeps the names of the commands in both languages', () => {
		const unconfirmed = 'The hold on Docker\'s packages could not be confirmed after the update: check with apt-mark showhold.'
		const notice = 'Docker\'s packages are on hold ({names}). This update goes ahead anyway, as the terminal command with --allow-change-held-packages would. That command drops the hold on the packages it updates: ReCasaOS puts it back when the update has ended, and tells you whether it did.'

		for (const [key, command] of [[unconfirmed, 'apt-mark showhold'], [notice, '--allow-change-held-packages']]) {
			expect(en[key]).toContain(command)
			expect(fr[key]).toContain(command)
		}
	})

	// a French that says the hold is left alone, or that nobody puts it back, would be the old promise again in other words
	it('says in French that the update drops the hold, that ReCasaOS puts it back, and that the offer may have changed for a hold', () => {
		const line = 'The Docker packages are on hold ({names}). The Update Docker button updates them anyway, once you confirm, and puts the hold back afterwards.'
		const notice = 'Docker\'s packages are on hold ({names}). This update goes ahead anyway, as the terminal command with --allow-change-held-packages would. That command drops the hold on the packages it updates: ReCasaOS puts it back when the update has ended, and tells you whether it did.'

		expect(fr[line]).toContain('puis remet le blocage en place')
		expect(fr[notice]).toContain('Cette commande lève le blocage des paquets qu\'elle met à jour')
		expect(fr[notice]).toContain('ReCasaOS le remet en place quand la mise à jour est terminée, et vous dit s\'il l\'a fait')
		expect(fr['The hold on Docker\'s packages is in place again.']).toContain('de nouveau en place')
		// the box and the notice are above the footer that carries this sentence (see "shows a notice and a box to tick before the tables")
		expect(fr['Tick the box above to continue.']).toContain('ci-dessus')
		expect(fr['Tick the box above to continue.']).not.toContain('ci-dessous')
		// the box says that the person updates anyway, and that is the point of it
		expect(fr['I know the packages are on hold and I want to update anyway']).toContain('quand même')
		// the accent is part of the verb the person reads, and the command after it is typed as it is
		expect(fr['The hold on Docker\'s packages could not be confirmed after the update: check with apt-mark showhold.']).toContain('vérifiez avec apt-mark showhold.')
		expect(fr['The Docker update on offer has changed since this window was opened (a newer Docker, or a hold set or lifted). Look at it again and confirm again.']).toContain('un blocage posé ou levé')
	})

	// "toutes les configurations n'ont pas été testées" can be read as "none was tested"
	it('says in French that not every setup was tested, which is not that none was', () => {
		const key = 'This is a new major version of Docker, from {from} to {to}. Apps that talk to Docker directly may need an update of their own, and not every setup has been tested with it.'

		expect(fr[key]).toContain('n\'ont pas toutes été testées')
		expect(fr[key]).not.toContain('toutes les configurations')
		expect(fr['Listing the running containers...']).toBe('Récupération de la liste des conteneurs...')
	})

	// the refusals and the failures are looked up by code: a sentence added to a table without its
	// translation would show in English only, and nothing else would notice
	it('has both languages for every sentence of the refusal and failure tables, and every direct $t of the file', () => {
		const tables = source.slice(source.indexOf('const DOCKER_REFUSALS'), source.indexOf('// a failure that stops before'))
		const sentences = [...tables.matchAll(/^\t\w+: '((?:[^'\\]|\\.)*)',\r?$/gm)].map(match => match[1])
		const direct = [...source.matchAll(/\$t\(\s*'((?:[^'\\]|\\.)*)'/g)].map(match => match[1])
		expect(sentences.length).toBeGreaterThanOrEqual(20)
		for (const raw of [...sentences, ...direct]) {
			const key = raw.replace(/\\'/g, '\'')
			expect(en[key], key).toBeTruthy()
			expect(fr[key], key).toBeTruthy()
			// a word that is the same in both languages ("Docker") has nothing to translate
			if (/\s/.test(key))
				expect(fr[key], key).not.toBe(key)
			for (const param of key.match(/\{\w+\}/g) || [])
				expect(fr[key], key).toContain(param)
		}
	})
})

// ---- the update button when the last run is old --------------------------------------------------------

describe('the system update button and the last run', () => {
	const updates = answer({
		supported: true,
		manager: 'apt',
		updates: [{ name: 'libc6', current_version: '2.35-1', candidate_version: '2.35-2' }],
		count: 1,
	})
	const oldRun = { ...idle, state: 'succeeded', log: 'CASAOS_PACKAGE_UPDATE_QUEUED 2026-09-14T08:57:43Z', completed_at: '2026-09-14T08:58:10Z' }

	it('is offered when the window opens on a run that finished a while ago, and says when it finished', async () => {
		const w = await open({ getSystemPackageUpdateStatus: answer(oldRun), getSystemPackages: updates })

		expect(w.text()).toContain('Update packages')
		expect(w.text()).toContain('System package update completed.')
		expect(w.text()).toMatch(/Finished .*2026/)
	})

	it('is offered after an old failed run too', async () => {
		const w = await open({ getSystemPackageUpdateStatus: answer({ ...oldRun, state: 'failed', error: 'E: boom' }), getSystemPackages: updates })

		expect(w.text()).toContain('Update packages')
		expect(w.text()).toMatch(/Finished .*2026/)
	})

	it('says nothing of a date when the core gave none', async () => {
		const w = await open({ getSystemPackageUpdateStatus: answer({ ...oldRun, completed_at: undefined }), getSystemPackages: updates })

		expect(w.text()).toContain('Update packages')
		expect(w.text()).not.toContain('Finished')
	})

	it('is not offered once this window has seen a run end, since the list is older than the run, and comes back with the next check', async () => {
		const getSystemPackageUpdateStatus = vi.fn()
			.mockResolvedValueOnce({ data: { success: 200, data: idle } })
			.mockResolvedValue({ data: { success: 200, data: { ...oldRun, completed_at: '2026-10-12T08:58:10Z' } } })
		const w = await open({ getSystemPackageUpdateStatus, getSystemPackages: updates, startSystemPackageUpdate: answer({ ...idle, state: 'running' }) })
		expect(w.text()).toContain('Update packages')

		await w.vm.startUpdate()
		await flushPromises()

		expect(w.vm.status.state).toBe('succeeded')
		expect(w.text()).toContain('System package update completed.')
		expect(w.text()).not.toContain('Update packages')
		expect(w.text()).not.toContain('Finished')

		await w.vm.checkPackages()
		await flushPromises()
		expect(w.vm.status.state).toBe('idle')
		expect(w.text()).toContain('Update packages')
	})

	it('is not offered when the run that was going on at the opening ends under the eyes of the window', async () => {
		const getSystemPackageUpdateStatus = vi.fn()
			.mockResolvedValueOnce({ data: { success: 200, data: { ...idle, state: 'running' } } })
			.mockResolvedValue({ data: { success: 200, data: oldRun } })
		const w = await open({ getSystemPackageUpdateStatus, getSystemPackages: updates })

		expect(w.vm.status.state).toBe('succeeded')
		expect(w.vm.runWatched).toBe(true)
		expect(w.text()).not.toContain('Update packages')
		expect(w.text()).not.toContain('Finished')
	})
})

describe('closing the window on a phone (CasaOS#420)', () => {
	it('has a close button the keyboard reaches, with its name', async () => {
		const w = await open({})
		const close = w.find('button.close-button')
		expect(close.attributes('aria-label')).toBe('Close')
		await close.trigger('click')
		expect(w.emitted('close')).toHaveLength(1)
	})
})
