// @vitest-environment happy-dom

import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { h } from 'vue'
import en from '@/assets/lang/en_US.json'
import fr from '@/assets/lang/fr_FR.json'
import NvidiaToolkitModal from './NvidiaToolkitModal.vue'

const withSlot = {
	render() {
		return h('div', this.$slots.default?.())
	},
}
const reply = data => ({ data: { success: 200, data } })
const idle = { state: 'idle', phase: '', outcome: '', error_code: '', log: '' }
const running = (phase, log = '') => ({ state: 'running', phase, outcome: '', error_code: '', log })
const succeeded = { state: 'succeeded', phase: '', outcome: 'success', error_code: '', log: 'done' }
const failed = (error_code, log = 'the log') => ({ state: 'failed', phase: '', outcome: '', error_code, log })
const refusal = (error_code, refusal_detail) => Object.assign(new Error('409'), { response: { status: 409, data: { data: { error_code, refusal_detail } } } })
const down = new Error('Network Error')

const REFUSALS = {
	no_driver: 'The NVIDIA driver does not answer on this box. Install or repair it first.',
	docker: 'Docker did not answer, or is too old to find the card by itself. Check that Docker runs, and update it if an update is offered.',
	tools: 'This box lacks a tool the installation needs: curl, gpg. Install it from the system\'s packages, then try again.',
	running: 'An installation is already running.',
	maintenance: 'Another update is running on this box. Try again when it is over.',
	apps: 'Some apps are busy right now, or ReCasaOS could not check. Try again in a few minutes.',
	nothing: 'The toolkit is already installed.',
	unsupported: 'The toolkit cannot be installed from here on this system.',
}
// the same sentences with the placeholder, as the language files hold them
const KEYS = {
	tools: 'This box lacks a tool the installation needs: {names}. Install it from the system\'s packages, then try again.',
}
const FAILURES = {
	guard: 'This box did not pass the checks made before the installation. Nothing was installed.',
	key: 'The key of NVIDIA\'s package source did not match the one expected. Nothing was installed.',
	repository: 'NVIDIA\'s package source could not be added. Check that this box can reach nvidia.github.io.',
	install: 'The toolkit could not be installed. The log below says why.',
	configure: 'Installed, but Docker does not see the card yet.',
	start: 'The installation could not be started on this box. The log below says why.',
	no_result: 'The installation stopped without saying how it ended. The log below may tell more.',
}
const INTRO = 'This adds NVIDIA\'s package source and installs its container toolkit. Docker is not restarted: your apps keep running.'
const STEPS = ['Checking the box', 'Adding NVIDIA\'s package source', 'Installing the toolkit', 'Waiting for Docker to see the card']

function translator(table) {
	return (key, params) => {
		const text = table[key] ?? key
		return params ? text.replace(/\{(\w+)\}/g, (_, name) => params[name]) : text
	}
}

let wrapper
afterEach(() => {
	wrapper?.unmount()
	vi.useRealTimers()
})

async function open(sys, table = {}) {
	wrapper = mount(NvidiaToolkitModal, {
		attachTo: document.body,
		global: {
			mocks: { $t: translator(table), $api: { sys: { getNvidiaToolkitStatus: vi.fn().mockResolvedValue(reply(idle)), startNvidiaToolkit: vi.fn().mockResolvedValue(reply(running('preparing'))), ...sys } } },
			stubs: { 'b-button': withSlot, 'b-icon': true },
		},
	})
	await flushPromises()
	return wrapper
}
function sequence(...replies) {
	const status = vi.fn()
	for (const next of replies) {
		status.mockImplementationOnce(next instanceof Error ? () => Promise.reject(next) : () => Promise.resolve(reply(next)))
	}
	return status
}
const install = () => wrapper.find('[data-nvidia-install]')
// a run this window started, and the status that ends it
async function runTo(final, table = {}) {
	vi.useFakeTimers()
	const w = await open({ getNvidiaToolkitStatus: sequence(idle, final), startNvidiaToolkit: vi.fn().mockResolvedValue(reply(running('preparing'))) }, table)
	await install().trigger('click')
	await flushPromises()
	await vi.advanceTimersByTimeAsync(2000)
	return w
}
const current = () => wrapper.findAll('[data-step]').filter(li => li.attributes('aria-current') === 'step').map(li => li.attributes('data-step'))
const announcer = () => wrapper.find('[role="status"]').text()

describe('nvidia toolkit window, before starting', () => {
	it('says what is going to be done, with an Install button, and nothing else', async () => {
		const getNvidiaToolkitStatus = vi.fn().mockResolvedValue(reply(idle))
		const w = await open({ getNvidiaToolkitStatus })
		expect(getNvidiaToolkitStatus).toHaveBeenCalledTimes(1)
		expect(w.text()).toContain('This adds NVIDIA\'s package source and installs its container toolkit. Docker is not restarted: your apps keep running.')
		expect(install().exists()).toBe(true)
		expect(w.find('ol').exists()).toBe(false)
		expect(w.find('pre').exists()).toBe(false)
	})

	it('still offers the button when the first read fails', async () => {
		const w = await open({ getNvidiaToolkitStatus: vi.fn().mockRejectedValue(down) })
		expect(install().exists()).toBe(true)
		expect(w.text()).toContain('This adds NVIDIA\'s package source')
	})

	it('picks up a run already in progress: no button, the right step, and it goes on asking', async () => {
		vi.useFakeTimers()
		const getNvidiaToolkitStatus = sequence(running('installing'), running('installing'), succeeded)
		const w = await open({ getNvidiaToolkitStatus })
		expect(install().exists()).toBe(false)
		expect(w.text()).not.toContain('This adds NVIDIA\'s package source')
		expect(current()).toEqual(['installing'])
		await vi.advanceTimersByTimeAsync(2000)
		expect(getNvidiaToolkitStatus).toHaveBeenCalledTimes(2)
		await vi.advanceTimersByTimeAsync(2000)
		expect(w.text()).toContain('Done. Restart the app to use the card.')
	})
})

describe('starting the NVIDIA toolkit installation', () => {
	it('posts once, shows the first step, and follows the job to its end', async () => {
		vi.useFakeTimers()
		const startNvidiaToolkit = vi.fn().mockResolvedValue(reply(running('preparing')))
		const getNvidiaToolkitStatus = sequence(idle, running('repository', 'adding'), running('installing'), running('configuring'), succeeded)
		const w = await open({ startNvidiaToolkit, getNvidiaToolkitStatus })
		await install().trigger('click')
		await flushPromises()
		expect(startNvidiaToolkit).toHaveBeenCalledTimes(1)
		expect(install().exists()).toBe(false)
		expect(STEPS.every(label => w.text().includes(label))).toBe(true)
		expect(current()).toEqual(['preparing'])
		expect(announcer()).toBe('Checking the box')

		await vi.advanceTimersByTimeAsync(2000)
		expect(current()).toEqual(['repository'])
		expect(w.findAll('[data-step]').map(li => li.classes('is-done'))).toEqual([true, false, false, false])
		expect(w.find('pre').text()).toBe('adding')
		await vi.advanceTimersByTimeAsync(2000)
		expect(current()).toEqual(['installing'])
		await vi.advanceTimersByTimeAsync(2000)
		expect(current()).toEqual(['configuring'])
		expect(announcer()).toBe('Waiting for Docker to see the card')
		await vi.advanceTimersByTimeAsync(2000)
		expect(w.text()).toContain('Done. Restart the app to use the card.')
		expect(announcer()).toBe('Done. Restart the app to use the card.')
		expect(w.find('ol').exists()).toBe(false)

		const reads = getNvidiaToolkitStatus.mock.calls.length
		await vi.advanceTimersByTimeAsync(60000)
		expect(getNvidiaToolkitStatus.mock.calls.length).toBe(reads)
		expect(w.text()).not.toContain('Restart Docker')
	})

	it.each(Object.keys(REFUSALS))('says why when the core refuses with %s, in both languages', async (code) => {
		// `unsupported` comes as a 501 with no code, the others as a 409 with theirs
		const error = code === 'unsupported' ? Object.assign(new Error('501'), { response: { status: 501, data: {} } }) : refusal(code, code === 'tools' || code === 'apps' ? ['curl', 'gpg'] : undefined)
		const refuse = () => ({ startNvidiaToolkit: vi.fn().mockRejectedValue(error) })
		const english = REFUSALS[code]
		for (const table of [en, fr]) {
			await wrapper?.unmount()
			const w = await open(refuse(), table)
			await install().trigger('click')
			await flushPromises()
			const key = KEYS[code] ?? english
			expect(table[key]).toBeTruthy()
			if (table === fr) {
				expect(fr[key]).not.toBe(key)
			}
			const sentence = translator(table)(key, { names: 'curl, gpg' })
			expect(w.find('[data-nvidia-refusal]').text()).toContain(sentence)
			// the sentence of its own code, never the fallback
			expect(w.find('[data-nvidia-refusal]').text()).not.toContain(table['Could not start the installation.'])
			expect(w.find('[data-nvidia-refusal] a').exists()).toBe(code === 'tools')
			// a refusal is not a run: the button stays, nothing is followed
			expect(w.find('ol').exists()).toBe(false)
			expect(install().exists()).toBe(true)
		}
	})

	it('names the busy apps after the sentence', async () => {
		const w = await open({ startNvidiaToolkit: vi.fn().mockRejectedValue(refusal('apps', ['jellyfin', 'plex'])) }, fr)
		await install().trigger('click')
		await flushPromises()
		expect(w.find('[data-nvidia-refusal]').text()).toContain(fr[REFUSALS.apps])
		expect(w.find('[data-nvidia-refusal]').text()).toContain('jellyfin, plex')
	})

	it('says ReCasaOS could not check when the busy apps come with no names', async () => {
		const w = await open({ startNvidiaToolkit: vi.fn().mockRejectedValue(refusal('apps', [])) })
		await install().trigger('click')
		await flushPromises()
		expect(w.find('[data-nvidia-refusal]').text()).toBe(REFUSALS.apps)
	})

	it('answers 501 as unsupported', async () => {
		const error = Object.assign(new Error('501'), { response: { status: 501, data: { message: 'x' } } })
		const w = await open({ startNvidiaToolkit: vi.fn().mockRejectedValue(error) })
		await install().trigger('click')
		await flushPromises()
		expect(w.find('[data-nvidia-refusal]').text()).toContain(REFUSALS.unsupported)
	})

	it('follows the job it ran into when the core says one is running', async () => {
		vi.useFakeTimers()
		const w = await open({
			startNvidiaToolkit: vi.fn().mockRejectedValue(refusal('running')),
			getNvidiaToolkitStatus: sequence(idle, running('installing')),
		})
		await install().trigger('click')
		await flushPromises()
		expect(current()).toEqual(['installing'])
		expect(w.find('[data-nvidia-refusal]').exists()).toBe(false)
	})

	it('checks before saying it did not start when the answer is lost', async () => {
		vi.useFakeTimers()
		const w = await open({
			startNvidiaToolkit: vi.fn().mockRejectedValue(down),
			getNvidiaToolkitStatus: sequence(idle, running('preparing')),
		})
		await install().trigger('click')
		await flushPromises()
		expect(current()).toEqual(['preparing'])
		expect(w.find('[data-nvidia-start-error]').exists()).toBe(false)
	})

	it('says it could not start when nothing runs after a lost answer', async () => {
		const w = await open({ startNvidiaToolkit: vi.fn().mockRejectedValue(down) })
		await install().trigger('click')
		await flushPromises()
		expect(w.find('[data-nvidia-start-error]').text()).toBe('Could not start the installation.')
	})
})

describe('following the NVIDIA toolkit installation', () => {
	it('asks one thing at a time, even when the box is slow', async () => {
		vi.useFakeTimers()
		let release
		const getNvidiaToolkitStatus = vi.fn()
			.mockResolvedValueOnce(reply(running('preparing')))
			.mockImplementationOnce(() => new Promise((resolve) => {
				release = resolve
			}))
			.mockResolvedValue(reply(running('preparing')))
		await open({ getNvidiaToolkitStatus })
		await vi.advanceTimersByTimeAsync(2000)
		expect(getNvidiaToolkitStatus).toHaveBeenCalledTimes(2)
		await vi.advanceTimersByTimeAsync(20000)
		expect(getNvidiaToolkitStatus).toHaveBeenCalledTimes(2)
		release(reply(running('repository')))
		await vi.advanceTimersByTimeAsync(0)
		expect(current()).toEqual(['repository'])
		await vi.advanceTimersByTimeAsync(2000)
		expect(getNvidiaToolkitStatus).toHaveBeenCalledTimes(3)
	})

	it('says the connection is lost, retries, and says no more when it is back', async () => {
		vi.useFakeTimers()
		const getNvidiaToolkitStatus = sequence(running('installing'), down, down, running('configuring'), succeeded)
		const w = await open({ getNvidiaToolkitStatus })
		expect(w.text()).not.toContain('Connection lost, retrying...')
		await vi.advanceTimersByTimeAsync(2000)
		expect(w.text()).toContain('Connection lost, retrying...')
		expect(announcer()).toBe('Connection lost, retrying...')
		expect(current()).toEqual(['installing'])
		await vi.advanceTimersByTimeAsync(2000)
		expect(w.text()).toContain('Connection lost, retrying...')
		await vi.advanceTimersByTimeAsync(2000)
		expect(w.text()).not.toContain('Connection lost, retrying...')
		expect(current()).toEqual(['configuring'])
	})

	it('gives up after ten minutes without an answer, and stops asking', async () => {
		vi.useFakeTimers()
		const getNvidiaToolkitStatus = vi.fn().mockResolvedValueOnce(reply(running('installing'))).mockRejectedValue(down)
		const w = await open({ getNvidiaToolkitStatus })
		await vi.advanceTimersByTimeAsync(9 * 60 * 1000)
		expect(w.text()).not.toContain('Status unknown, reopen this window.')
		await vi.advanceTimersByTimeAsync(62 * 1000)
		expect(w.text()).toContain('Status unknown, reopen this window.')
		expect(announcer()).toBe('Status unknown, reopen this window.')
		const reads = getNvidiaToolkitStatus.mock.calls.length
		await vi.advanceTimersByTimeAsync(60000)
		expect(getNvidiaToolkitStatus.mock.calls.length).toBe(reads)
	})

	it('stops asking when the window goes away', async () => {
		vi.useFakeTimers()
		const getNvidiaToolkitStatus = vi.fn().mockResolvedValue(reply(running('installing')))
		await open({ getNvidiaToolkitStatus })
		await vi.advanceTimersByTimeAsync(2000)
		const reads = getNvidiaToolkitStatus.mock.calls.length
		wrapper.unmount()
		await vi.advanceTimersByTimeAsync(30000)
		expect(getNvidiaToolkitStatus.mock.calls.length).toBe(reads)
	})

	it('stops asking at a failure', async () => {
		vi.useFakeTimers()
		const getNvidiaToolkitStatus = sequence(running('installing'), failed('install'))
		getNvidiaToolkitStatus.mockResolvedValue(reply(failed('install')))
		await open({ getNvidiaToolkitStatus })
		await vi.advanceTimersByTimeAsync(2000)
		const reads = getNvidiaToolkitStatus.mock.calls.length
		await vi.advanceTimersByTimeAsync(30000)
		expect(getNvidiaToolkitStatus.mock.calls.length).toBe(reads)
	})

	it.each(Object.keys(FAILURES))('says what failed for %s, in both languages, with the log', async (code) => {
		for (const table of [en, fr]) {
			await wrapper?.unmount()
			const w = await runTo(failed(code, 'E: the log'), table)
			expect(table[FAILURES[code]]).toBeTruthy()
			if (table === fr) {
				expect(fr[FAILURES[code]]).not.toBe(FAILURES[code])
			}
			expect(w.find('[data-nvidia-failure]').text()).toContain(table[FAILURES[code]])
			expect(w.find('pre').text()).toBe('E: the log')
			expect(w.find('ol').exists()).toBe(false)
			const link = w.find('[data-nvidia-failure] a')
			// only the failure that may be a card Docker has not found yet points at the help page
			expect(link.exists()).toBe(code === 'configure')
			if (code === 'configure') {
				expect(link.text()).toBe(table.Help)
				expect(link.attributes('href')).toBe('https://github.com/ReCasaOS/CasaOS-Install/blob/main/docs/gpu.md')
			}
			expect(w.text()).not.toMatch(/restart docker/i)
		}
	})

	it('has a sentence for a code it does not know, and never the raw code', async () => {
		const w = await runTo(failed('mystery'))
		expect(w.find('[data-nvidia-failure]').text()).toBe('The installation failed. The log below may say why.')
	})

	it('does not start asking again when the window went away while the first read was pending', async () => {
		vi.useFakeTimers()
		let release
		const getNvidiaToolkitStatus = vi.fn(() => new Promise((resolve) => {
			release = resolve
		}))
		await open({ getNvidiaToolkitStatus })
		wrapper.unmount()
		release(reply(running('installing')))
		await vi.advanceTimersByTimeAsync(30000)
		expect(getNvidiaToolkitStatus).toHaveBeenCalledTimes(1)
	})

	it('does not start asking when the window went away while the POST was pending', async () => {
		vi.useFakeTimers()
		let release
		const startNvidiaToolkit = vi.fn(() => new Promise((resolve) => {
			release = resolve
		}))
		const getNvidiaToolkitStatus = vi.fn().mockResolvedValue(reply(idle))
		await open({ startNvidiaToolkit, getNvidiaToolkitStatus })
		await install().trigger('click')
		wrapper.unmount()
		release(reply(running('preparing')))
		await vi.advanceTimersByTimeAsync(30000)
		expect(getNvidiaToolkitStatus).toHaveBeenCalledTimes(1)
	})

	it('does not start asking when the window went away while the check after a lost POST was pending', async () => {
		vi.useFakeTimers()
		let release
		const getNvidiaToolkitStatus = vi.fn().mockResolvedValueOnce(reply(idle)).mockImplementationOnce(() => new Promise((resolve) => {
			release = resolve
		}))
		await open({ startNvidiaToolkit: vi.fn().mockRejectedValue(down), getNvidiaToolkitStatus })
		await install().trigger('click')
		await flushPromises()
		wrapper.unmount()
		release(reply(running('preparing')))
		await vi.advanceTimersByTimeAsync(30000)
		expect(getNvidiaToolkitStatus).toHaveBeenCalledTimes(2)
	})

	it.each([['succeeded', succeeded, 'Last attempt: it worked.'], ['failed', failed('install', 'E: old log'), 'Last attempt: it failed.']])('reads a %s run found on opening as history: the intro, the button, one line, no result', async (_, old, line) => {
		for (const table of [en, fr]) {
			await wrapper?.unmount()
			const w = await open({ getNvidiaToolkitStatus: vi.fn().mockResolvedValue(reply(old)) }, table)
			expect(w.text()).toContain(table[INTRO])
			expect(install().exists()).toBe(true)
			expect(w.text()).toContain(table[line])
			if (table === fr) {
				expect(fr[line]).not.toBe(line)
			}
			expect(w.find('[data-nvidia-done]').exists()).toBe(false)
			expect(w.find('[data-nvidia-failure]').exists()).toBe(false)
			expect(w.find('pre').exists()).toBe(false)
			expect(w.text()).not.toContain('E: old log')
		}
	})

	it('shows the result of a run it followed, and no history line with it', async () => {
		const w = await runTo(succeeded)
		expect(w.text()).toContain('Done. Restart the app to use the card.')
		expect(w.text()).not.toContain('Last attempt')
		expect(install().exists()).toBe(false)
	})

	it('forgets the result of the last run when it is tried again, and says what refuses the retry', async () => {
		vi.useFakeTimers()
		const startNvidiaToolkit = vi.fn().mockResolvedValueOnce(reply(running('preparing'))).mockRejectedValueOnce(refusal('maintenance'))
		const w = await open({ getNvidiaToolkitStatus: sequence(idle, failed('install', 'E: first run')), startNvidiaToolkit })
		await install().trigger('click')
		await flushPromises()
		await vi.advanceTimersByTimeAsync(2000)
		expect(w.find('[data-nvidia-failure]').exists()).toBe(true)

		await install().trigger('click')
		await flushPromises()
		expect(w.find('[data-nvidia-failure]').exists()).toBe(false)
		expect(w.find('pre').exists()).toBe(false)
		expect(w.find('[data-nvidia-refusal]').text()).toContain(REFUSALS.maintenance)
		expect(announcer()).toBe(REFUSALS.maintenance)
	})

	it('says no more of a lost connection once it gave up, shows no spinning steps, and offers Close', async () => {
		vi.useFakeTimers()
		const getNvidiaToolkitStatus = vi.fn().mockResolvedValueOnce(reply(running('installing'))).mockRejectedValue(down)
		const w = await open({ getNvidiaToolkitStatus })
		expect(w.find('[data-nvidia-close]').exists()).toBe(false)
		await vi.advanceTimersByTimeAsync(10 * 60 * 1000 + 4000)
		expect(w.text()).toContain('Status unknown, reopen this window.')
		expect(w.text()).not.toContain('Connection lost, retrying...')
		expect(w.find('ol').exists()).toBe(false)
		expect(w.find('[data-nvidia-close]').exists()).toBe(true)
		expect(install().exists()).toBe(false)
	})

	it('shows no current step for a phase it does not know', async () => {
		vi.useFakeTimers()
		const w = await open({ getNvidiaToolkitStatus: vi.fn().mockResolvedValue(reply(running('tuning'))) })
		expect(w.findAll('[data-step]')).toHaveLength(4)
		expect(current()).toEqual([])
	})

	it('puts the last step current while the job is finalizing', async () => {
		vi.useFakeTimers()
		await open({ getNvidiaToolkitStatus: vi.fn().mockResolvedValue(reply({ ...running(''), state: 'finalizing' })) })
		expect(current()).toEqual(['configuring'])
		expect(install().exists()).toBe(false)
	})

	it('does not leave the body empty for a state it does not know, and offers no install', async () => {
		const w = await open({ getNvidiaToolkitStatus: vi.fn().mockResolvedValue(reply({ ...idle, state: 'paused' })) })
		expect(w.text()).toContain('Status unknown, reopen this window.')
		expect(install().exists()).toBe(false)
		expect(w.find('[data-nvidia-close]').exists()).toBe(true)
	})

	it('has a sentence for a tool-less refusal without the names, and one for a refusal without a code', async () => {
		let w = await open({ startNvidiaToolkit: vi.fn().mockRejectedValue(refusal('tools', [])) })
		await install().trigger('click')
		await flushPromises()
		expect(w.find('[data-nvidia-refusal]').text()).toContain('This box lacks a tool the installation needs. Install gnupg and curl from the system\'s packages, then try again.')
		expect(w.find('[data-nvidia-refusal]').text()).not.toContain(':')
		expect(w.find('[data-nvidia-refusal] a').attributes('href')).toBe('https://github.com/ReCasaOS/CasaOS-Install/blob/main/docs/gpu.md')
		await wrapper.unmount()
		w = await open({ startNvidiaToolkit: vi.fn().mockRejectedValue(Object.assign(new Error('409'), { response: { status: 409, data: {} } })) })
		await install().trigger('click')
		await flushPromises()
		expect(w.find('[data-nvidia-refusal]').text()).toBe('Could not start the installation.')
	})

	it('reads the code of an error that is not a 409 too', async () => {
		const error = Object.assign(new Error('500'), { response: { status: 500, data: { data: { error_code: 'nothing' } } } })
		const w = await open({ startNvidiaToolkit: vi.fn().mockRejectedValue(error) })
		await install().trigger('click')
		await flushPromises()
		expect(w.find('[data-nvidia-refusal]').text()).toBe(REFUSALS.nothing)
	})

	it('does not point at a log that is empty', async () => {
		const w = await runTo(failed('install', ''))
		expect(w.find('pre').exists()).toBe(false)
		expect(w.find('[data-nvidia-no-log]').text()).toBe('(no log)')
	})

	it('scrolls the log to its end as it grows', async () => {
		vi.useFakeTimers()
		const height = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(500)
		const w = await open({ getNvidiaToolkitStatus: sequence(running('installing', 'one'), running('installing', 'one\ntwo')) })
		await vi.advanceTimersByTimeAsync(2000)
		expect(w.find('pre').text()).toBe('one\ntwo')
		expect(w.find('pre').element.scrollTop).toBe(500)
		height.mockRestore()
	})

	it('says in words which steps are done, in progress and to do', async () => {
		await open({ getNvidiaToolkitStatus: vi.fn().mockResolvedValue(reply(running('installing'))) })
		const marks = wrapper.findAll('[data-step]').map(li => li.find('.is-sr-only').text())
		expect(marks).toEqual(['(done)', '(done)', '(in progress)', '(to do)'])
	})

	it('moves the focus to the heading when the Install button goes away', async () => {
		vi.useFakeTimers()
		await open({ getNvidiaToolkitStatus: sequence(idle, running('preparing')), startNvidiaToolkit: vi.fn().mockResolvedValue(reply(running('preparing'))) })
		install().element.focus()
		await install().trigger('click')
		await flushPromises()
		expect(document.activeElement).toBe(wrapper.find('h3').element)
	})

	it('speaks the French wording asked for', () => {
		expect(fr['Waiting for Docker to see the card']).toBe('Docker cherche la carte')
		expect(fr[REFUSALS.unsupported]).toBe('La boîte à outils ne peut pas être installée d\'ici sur ce système.')
	})
})
