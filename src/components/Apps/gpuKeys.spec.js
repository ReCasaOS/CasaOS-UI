import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// The sentences of the GPU switch and of the window that installs the NVIDIA toolkit: a file that lacks one would show the bare English key.
const KEYS = [
	'Use the GPU',
	'{name} — in use',
	'{name} — restart the app to use it',
	'No GPU on this box',
	'{name} — its driver is not loaded. The app runs without the GPU.',
	'NVIDIA — not supported yet',
	'NVIDIA — its driver does not answer.',
	'NVIDIA — the container toolkit is missing.',
	'NVIDIA — Docker is not set up for it yet.',
	'Help',
	// the window that installs the container toolkit
	'Install',
	'NVIDIA container toolkit',
	'This adds NVIDIA\'s package source and installs its container toolkit. Docker is not restarted: your apps keep running.',
	'Checking the box',
	'Adding NVIDIA\'s package source',
	'Installing the toolkit',
	'Waiting for Docker to see the card',
	'Done. Restart the app to use the card.',
	'Could not start the installation.',
	'The installation failed. The log below may say why.',
	'Busy apps: {names}.',
	'The NVIDIA driver does not answer on this box. Install or repair it first.',
	'Docker did not answer, or is too old to find the card by itself. Check that Docker runs, and update it if an update is offered.',
	'This box lacks a tool the installation needs: {names}. Install it from the system\'s packages, then try again.',
	'An installation is already running.',
	'Another update is running on this box. Try again when it is over.',
	'Some apps are busy right now, or ReCasaOS could not check. Try again in a few minutes.',
	'The toolkit is already installed.',
	'The toolkit cannot be installed from here on this system.',
	'This box did not pass the checks made before the installation. Nothing was installed.',
	'The key of NVIDIA\'s package source did not match the one expected. Nothing was installed.',
	'NVIDIA\'s package source could not be added. Check that this box can reach nvidia.github.io.',
	'The toolkit could not be installed. The log below says why.',
	'Installed, but Docker does not see the card yet.',
	'The installation could not be started on this box. The log below says why.',
	'The installation stopped without saying how it ended. The log below may tell more.',
	'Last attempt: it worked.',
	'Last attempt: it failed.',
	'This box lacks a tool the installation needs. Install gnupg and curl from the system\'s packages, then try again.',
	'(no log)',
	'(done)',
	'(in progress)',
	'(to do)',
	'Close',
	'Connection lost, retrying...',
	'Status unknown, reopen this window.',
]
const folder = join(import.meta.dirname, '../../assets/lang')
const files = readdirSync(folder).filter(f => f.endsWith('.json'))
const read = f => JSON.parse(readFileSync(join(folder, f), 'utf8'))

describe('the language keys of the GPU switch', () => {
	it.each(files)('are all in %s', (file) => {
		const lang = read(file)
		expect(KEYS.filter(k => typeof lang[k] !== 'string' || lang[k] === '')).toEqual([])
	})

	it('are French in fr_FR', () => {
		const fr = read('fr_FR.json')
		expect(KEYS.filter(k => fr[k] === k)).toEqual([])
	})
})
