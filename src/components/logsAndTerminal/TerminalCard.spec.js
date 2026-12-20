// @vitest-environment happy-dom
import copy from 'clipboard-copy'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isReactive, reactive } from 'vue'
import TerminalCard from './TerminalCard.vue'
import { forgetKey, FULLSCREEN_KEY, keepKey, keptKey, LOGIN_PORT_KEY, LOGIN_USER_KEY } from './terminalLogin'

vi.mock('clipboard-copy', () => ({ default: vi.fn(() => Promise.resolve()) }))
vi.mock('@xterm/xterm/css/xterm.css', () => ({}))
vi.mock('@xterm/xterm', () => ({ Terminal: class { loadAddon() {} open() {} focus() {} } }))
const { fit } = vi.hoisted(() => ({ fit: vi.fn() }))
vi.mock('@xterm/addon-fit', () => ({
	FitAddon: class {
		fit() {
			fit()
		}
	},
}))
vi.mock('@xterm/addon-attach', () => ({ AttachAddon: class { dispose() {} } }))

// xterm as far as the login sees it: what is typed comes through onData, what
// the page shows goes through write
function fakeTerminal() {
	const listeners = new Set()
	const term = {
		written: '',
		write: vi.fn((s) => { term.written += s }),
		reset: vi.fn(),
		loadAddon: vi.fn(),
		focus: vi.fn(),
		cols: 100,
		rows: 30,
		onData: vi.fn((fn) => {
			listeners.add(fn)
			return { dispose: () => listeners.delete(fn) }
		}),
		type: (s) => { for (const fn of [...listeners]) fn(s) },
		listening: () => listeners.size,
	}
	return term
}

const flush = () => new Promise(resolve => setTimeout(resolve, 0))

function card({ checkSshLogin = vi.fn(() => Promise.resolve({ data: { success: 200 } })), initWsUrl = '' } = {}) {
	const vm = {
		...TerminalCard.data.call({}),
		initWsUrl,
		term: fakeTerminal(),
		$t: s => s,
		$messageBus: vi.fn(),
		$api: { sys: { checkSshLogin } },
		$store: { state: { access_token: 'jwt' } },
		$wsProtocol: 'ws:',
		$baseURL: 'box',
		initSocket: vi.fn(),
	}
	for (const name of ['promptLogin', 'onLoginInput', 'submitLine', 'checkLogin', 'endSession', 'initTerm', 'onKeyFile', 'forgetKeptKey'])
		vm[name] = TerminalCard.methods[name].bind(vm)
	return vm
}

describe('the Terminal\'s console login', () => {
	beforeEach(() => localStorage.clear())

	it('prompts as a console, offering the last user', () => {
		localStorage.setItem(LOGIN_USER_KEY, 'vince')
		const vm = card()
		vm.promptLogin()
		expect(vm.term.written).toBe('\r\nrecasaos login (vince): ')
	})

	it('never writes the password to the terminal, and sends it once', async () => {
		const vm = card()
		vm.promptLogin()
		vm.term.type('root\r')
		expect(vm.term.written).toContain('root')
		expect(vm.term.written).toContain('Password or private key: ')

		vm.term.type('s3cret-Pass\r')
		await flush()

		expect(vm.term.written).not.toContain('s3cret')
		expect(vm.$api.sys.checkSshLogin).toHaveBeenCalledWith(expect.objectContaining({ username: 'root', password: 's3cret-Pass', port: '22' }))
		expect(vm.sshPassword).toBe('')
		expect(vm.initSocket).toHaveBeenCalled()
		expect(vm.wsUrl).toContain('token=jwt')
		expect(localStorage.getItem(LOGIN_USER_KEY)).toBe('root')
	})

	it('takes user:port, and the port is kept for next time', async () => {
		const vm = card()
		vm.promptLogin()
		vm.term.type('vince:2222\rpw\r')
		await flush()
		expect(vm.$api.sys.checkSshLogin).toHaveBeenCalledWith(expect.objectContaining({ username: 'vince', password: 'pw', port: '2222' }))
		expect(localStorage.getItem(LOGIN_PORT_KEY)).toBe('2222')
	})

	// a paste of "user⏎password⏎", with \r\n or \n as the line ends
	it.each(['root\rpw\r', 'root\r\npw\r\n', 'root\npw\n'])('takes both lines of a paste: %j', async (paste) => {
		const vm = card()
		vm.promptLogin()
		vm.term.type(paste)
		await flush()
		expect(vm.$api.sys.checkSshLogin).toHaveBeenCalledWith(expect.objectContaining({ username: 'root', password: 'pw', port: '22' }))
		expect(vm.term.written).not.toContain('pw')
	})

	it('erases with backspace, on screen for the user and silently for the password', async () => {
		const vm = card()
		vm.promptLogin()
		vm.term.type('roox\u007Ft\r')
		expect(vm.term.written).toContain('\b \b')
		vm.term.type('pas\u007Fss\r')
		await flush()
		expect(vm.$api.sys.checkSshLogin).toHaveBeenCalledWith(expect.objectContaining({ username: 'root', password: 'pass' }))
		expect(vm.term.written.split('\b \b')).toHaveLength(2)
	})

	it('starts over on Ctrl+C', () => {
		const vm = card()
		vm.promptLogin()
		vm.term.type('roo\u0003')
		expect(vm.term.written).toMatch(/\^C\r\nrecasaos login: $/)
		expect(vm.step).toBe('user')
		expect(vm.line).toBe('')
		expect(vm.term.listening()).toBe(1)
	})

	it('prompts again on a refused login, and forgets the password', async () => {
		const vm = card({ checkSshLogin: vi.fn(() => Promise.reject(Object.assign(new Error('x'), { response: { data: { data: 'auth failed' } } }))) })
		vm.promptLogin()
		vm.term.type('root\rwrong\r')
		await flush()
		expect(vm.term.written).toContain('Login incorrect (auth failed)')
		expect(vm.term.written.endsWith('recasaos login: ')).toBe(true)
		expect(vm.sshPassword).toBe('')
		expect(vm.initSocket).not.toHaveBeenCalled()
		expect(localStorage.getItem(LOGIN_USER_KEY)).toBeNull()
		expect(vm.term.listening()).toBe(1)
	})

	it('brings the prompt back on logout, on a terminal reset first', () => {
		const vm = card()
		vm.isVaild = true
		vm.socket = { close: vi.fn() }
		vm.endSession()
		expect(vm.socket).toBeNull()
		expect(vm.isVaild).toBe(false)
		expect(vm.term.reset).toHaveBeenCalled()
		expect(vm.term.reset.mock.invocationCallOrder[0]).toBeLessThan(vm.term.write.mock.invocationCallOrder.at(-1))
		expect(vm.term.written.endsWith('recasaos login: ')).toBe(true)
	})

	// an app's terminal (initWsUrl) is a session of its own: no login prompt, ever
	it('never shows the prompt for an app\'s terminal', () => {
		const vm = card({ initWsUrl: 'ws://box/v1/container/x/terminal' })
		vm.isVaild = true
		vm.socket = { close: vi.fn() }
		vm.endSession()
		expect(vm.term.written).toBe('')
		expect(vm.term.reset).not.toHaveBeenCalled()
	})
})

describe('the Terminal closing', () => {
	it('does not bring the login back on the disposed terminal', () => {
		const cameBack = () => {
			throw new Error('the login came back')
		}
		const socket = { close: vi.fn(), onclose: cameBack }
		const term = { dispose: vi.fn() }
		const inputHandler = { dispose: vi.fn() }
		const vm = { isVaild: true, socket, term, inputHandler, startTimer: 0, onWindowResize: () => {} }

		TerminalCard.beforeUnmount.call(vm)

		expect(socket.onclose).toBeNull()
		expect(vm.isVaild).toBe(false)
		expect(socket.close).toHaveBeenCalled()
		expect(inputHandler.dispose).toHaveBeenCalled()
		expect(term.dispose).toHaveBeenCalled()
	})
})

// vue-fullscreen acts on a change of `fullscreen`, not on its first value: the
// card starts in the window and goes full screen once the terminal exists
describe('the Terminal opening full screen', () => {
	afterEach(() => {
		vi.useRealTimers()
		localStorage.clear()
	})

	it('starts in the window and switches after the terminal is made', async () => {
		localStorage.setItem(FULLSCREEN_KEY, 'true')
		vi.useFakeTimers()
		const created = []
		const vm = {
			...TerminalCard.data.call({}),
			initWsUrl: '',
			createTerm: vi.fn(() => created.push(vm.fullscreen)),
			promptLogin: vi.fn(),
			$nextTick: () => Promise.resolve(),
		}
		expect(vm.fullscreen).toBe(false)
		globalThis.document.body.innerHTML = '<div id="terminal"></div>'

		TerminalCard.mounted.call(vm)
		vi.advanceTimersByTime(400)

		expect(created).toEqual([false])
		expect(vm.fullscreen).toBe(true)
	})
	// #299: an AppManagement of before the fix keeps the size an app's shell starts with
	function opening(initWsUrl) {
		localStorage.setItem(FULLSCREEN_KEY, 'true')
		vi.useFakeTimers()
		const order = []
		const vm = {
			...TerminalCard.data.call({}),
			initWsUrl,
			createTerm: vi.fn(),
			initSocket: vi.fn(() => order.push('connect')),
			promptLogin: vi.fn(),
			$nextTick: () => Promise.resolve(),
		}
		fit.mockReset()
		fit.mockImplementation(() => order.push(`fit, full screen ${vm.fullscreen}`))
		globalThis.document.body.innerHTML = '<div id="terminal"></div>'
		TerminalCard.mounted.call(vm)
		return { vm, order }
	}

	it('fits the full screen before an app\'s shell starts', async () => {
		const { order } = opening('ws://box/v1/container/x/terminal?token=jwt')
		await vi.advanceTimersByTimeAsync(400)
		expect(order).toEqual(['fit, full screen true', 'connect'])
	})

	it('starts no shell when closed while the full screen is laid out', async () => {
		const { vm, order } = opening('ws://box/v1/container/x/terminal?token=jwt')
		vi.advanceTimersByTime(400)
		vm.closed = true
		await Promise.resolve()
		await Promise.resolve()
		expect(order).toEqual([])
	})
})

describe('the Terminal\'s size', () => {
	// #299: the shell starts at the size on screen, not at the box's default
	it.each([
		['an app', 'ws://box/v1/container/x/terminal?token=jwt', 'ws://box/v1/container/x/terminal?token=jwt&cols=92&rows=37'],
		['the box', 'ws://box/v1/sys/wsssh?username=ubuntu&port=22&token=jwt', 'ws://box/v1/sys/wsssh?username=ubuntu&port=22&token=jwt&cols=92&rows=37'],
		['an address with no query', 'ws://box/x', 'ws://box/x?cols=92&rows=37'],
	])('puts the size on screen in the address of %s', (_, wsUrl, opened) => {
		expect(opening(wsUrl, 936)).toEqual([opened])
	})

	// an app's panel opened on its Logs or Files tab: xterm measures a hidden element as 12 columns
	it('leaves the size to the box when the terminal is not on screen', () => {
		expect(opening('ws://box/v1/container/x/terminal?token=jwt', 0)).toEqual(['ws://box/v1/container/x/terminal?token=jwt'])
	})

	function opening(wsUrl, offsetWidth) {
		const urls = []
		vi.stubGlobal('WebSocket', class {
			constructor(url) {
				urls.push(url)
			}
		})
		try {
			const vm = card()
			Object.assign(vm.term, { cols: 92, rows: 37, element: { offsetWidth } })
			vm.wsUrl = wsUrl
			for (const name of ['socketOnClose', 'socketOnOpen', 'socketOnError'])
				vm[name] = TerminalCard.methods[name].bind(vm)
			TerminalCard.methods.initSocket.call(vm)
			return urls
		} finally {
			vi.unstubAllGlobals()
		}
	}
})

// #262: a key-only box (a cloud VM whose user has no password) logs in with a private key
// pasted at the password prompt; the key is kept for this connection only
const KEY = '-----BEGIN OPENSSH PRIVATE KEY-----\rb3BlbnNzaC1rZXktdjEAAAAA\rQUFBQUFB\r-----END OPENSSH PRIVATE KEY-----\r'

describe('the Terminal\'s login with a private key', () => {
	beforeEach(() => localStorage.clear())

	it('takes a key pasted at the password prompt, and shows none of it', async () => {
		const vm = card()
		vm.promptLogin()
		vm.term.type('ubuntu\r')
		vm.term.type(KEY)
		await flush()
		const sent = vm.$api.sys.checkSshLogin.mock.calls[0][0]
		expect(sent).toEqual({ username: 'ubuntu', port: '22', private_key: '-----BEGIN OPENSSH PRIVATE KEY-----\nb3BlbnNzaC1rZXktdjEAAAAA\nQUFBQUFB\n-----END OPENSSH PRIVATE KEY-----\n', passphrase: '' })
		expect(vm.term.written).not.toContain('b3Blbn')
		expect(vm.term.written).not.toContain('BEGIN')
		// one line end for the whole key, not a blank line per line of it
		expect(vm.term.written.endsWith('Password or private key: \r\n')).toBe(true)
		expect(vm.initSocket).toHaveBeenCalled()
	})

	it('puts no secret in the socket address, and sends it first on the socket', async () => {
		const vm = card()
		vm.promptLogin()
		vm.term.type('ubuntu:2222\r')
		vm.term.type(KEY)
		await flush()
		expect(vm.wsUrl).toBe('ws://box/v1/sys/wsssh?username=ubuntu&port=2222&token=jwt')
		const socket = { send: vi.fn() }
		vm.socket = socket
		vm.initTerm()
		expect(JSON.parse(socket.send.mock.calls[0][0])).toEqual({ type: 'login', private_key: expect.stringContaining('b3Blbn'), passphrase: '' })
		expect(JSON.parse(socket.send.mock.calls[1][0]).type).toBe('resize')
		expect(vm.pendingLogin).toBeNull()
	})

	it('sends a password on the socket too, never in the address', async () => {
		const vm = card()
		vm.promptLogin()
		vm.term.type('root\rs3cret\r')
		await flush()
		expect(vm.wsUrl).not.toContain('s3cret')
		expect(vm.wsUrl).not.toContain('password')
		const socket = { send: vi.fn() }
		vm.socket = socket
		vm.initTerm()
		expect(JSON.parse(socket.send.mock.calls[0][0])).toEqual({ type: 'login', password: 's3cret' })
	})

	it('asks for the passphrase when the key needs one, then logs in with both', async () => {
		const checkSshLogin = vi.fn()
			.mockRejectedValueOnce(Object.assign(new Error('x'), { response: { data: { data: { reason: 'passphrase_needed', message: 'This key is protected by a passphrase.' } } } }))
			.mockResolvedValueOnce({ data: { success: 200 } })
		const vm = card({ checkSshLogin })
		vm.promptLogin()
		vm.term.type('ubuntu\r')
		vm.term.type(KEY)
		await flush()
		expect(vm.term.written.endsWith('Passphrase: ')).toBe(true)
		vm.term.type('my pass\r')
		await flush()
		expect(checkSshLogin.mock.calls[1][0]).toEqual(expect.objectContaining({ private_key: expect.stringContaining('b3Blbn'), passphrase: 'my pass' }))
		expect(vm.term.written).not.toContain('my pass')
		expect(vm.initSocket).toHaveBeenCalled()
		// sent with the socket's first message, kept nowhere else
		expect(vm.sshKey).toBe('')
		expect(vm.sshPassphrase).toBe('')
		expect(vm.pendingLogin.passphrase).toBe('my pass')
	})

	it('says why a key is refused, and forgets the key', async () => {
		const vm = card({ checkSshLogin: vi.fn(() => Promise.reject(Object.assign(new Error('x'), { response: { data: { data: { reason: 'refused', message: 'The box refused this user with this key.' } } } }))) })
		vm.promptLogin()
		vm.term.type('ubuntu\r')
		vm.term.type(KEY)
		await flush()
		expect(vm.term.written).toContain('Login incorrect (The box refused this user with this key.)')
		expect(vm.term.written.endsWith('recasaos login: ')).toBe(true)
		expect(vm.sshKey).toBe('')
		expect(vm.pendingLogin).toBeNull()
	})

	it('forgets a half-pasted key on Ctrl+C', () => {
		const vm = card()
		vm.promptLogin()
		vm.term.type('ubuntu\r-----BEGIN OPENSSH PRIVATE KEY-----\rb3Bl')
		vm.term.type('\u0003')
		expect(vm.sshKey).toBe('')
		expect(vm.line).toBe('')
		expect(vm.step).toBe('user')
	})

	it('keeps no secret in the browser\'s storage', async () => {
		const vm = card()
		vm.promptLogin()
		vm.term.type('ubuntu\r')
		vm.term.type(KEY)
		await flush()
		expect(JSON.stringify({ ...localStorage })).not.toContain('b3Blbn')
	})
})

// #262 lot 2: a key chosen from a file, PuTTY's .ppk files, and the key kept while the dashboard tab is open
const PPK = 'PuTTY-User-Key-File-3: ssh-ed25519\nEncryption: none\nComment: test\nPublic-Lines: 1\nAAAAC3NzaC1lZDI1NTE5\nPrivate-Lines: 1\nAAAAIQCs0ZXN0\nPrivate-MAC: 0123abcd\n'
const refused = (reason, message) => Promise.reject(Object.assign(new Error('x'), { response: { data: { data: { reason, message } } } }))
const chosen = (text, name = 'id.ppk') => ({ target: { files: [new File([text], name)], value: 'C:\\fakepath\\id.ppk' } })

describe('the Terminal\'s key file, and the key kept for the tab', () => {
	beforeEach(() => {
		localStorage.clear()
		forgetKey()
	})

	it('logs in with a chosen key file, as the user the prompt offers', async () => {
		localStorage.setItem(LOGIN_USER_KEY, 'ubuntu')
		const vm = card()
		vm.promptLogin()
		const event = chosen(PPK)
		await vm.onKeyFile(event)
		await flush()
		expect(vm.$api.sys.checkSshLogin).toHaveBeenCalledWith({ username: 'ubuntu', port: '22', private_key: PPK, passphrase: '' })
		expect(event.target.value).toBe('')
		expect(vm.term.written).not.toContain('PuTTY')
		expect(vm.initSocket).toHaveBeenCalled()
	})

	it('keeps a chosen key until the user name is typed', async () => {
		const vm = card()
		vm.promptLogin()
		await vm.onKeyFile(chosen(PPK))
		await flush()
		expect(vm.$api.sys.checkSshLogin).not.toHaveBeenCalled()
		vm.term.type('ubuntu:2222\r')
		await flush()
		expect(vm.$api.sys.checkSshLogin).toHaveBeenCalledWith(expect.objectContaining({ username: 'ubuntu', port: '2222', private_key: PPK }))
		expect(vm.term.written).not.toContain('Password or private key')
	})

	it('takes a chosen file at the password prompt too', async () => {
		const vm = card()
		vm.promptLogin()
		vm.term.type('ubuntu\rhalf typ')
		await vm.onKeyFile(chosen(PPK))
		await flush()
		expect(vm.$api.sys.checkSshLogin).toHaveBeenCalledWith({ username: 'ubuntu', port: '22', private_key: PPK, passphrase: '' })
	})

	it('takes a pasted .ppk, up to its Private-MAC line, and shows none of it', async () => {
		const vm = card()
		vm.promptLogin()
		vm.term.type('ubuntu\r')
		vm.term.type(PPK.replaceAll('\n', '\r'))
		await flush()
		expect(vm.$api.sys.checkSshLogin.mock.calls[0][0].private_key).toBe(PPK)
		expect(vm.term.written).not.toContain('PuTTY')
		expect(vm.term.written.endsWith('Password or private key: \r\n')).toBe(true)
	})

	it('asks for the passphrase of an encrypted key file', async () => {
		const checkSshLogin = vi.fn()
			.mockImplementationOnce(() => refused('passphrase_needed', 'This key is protected by a passphrase.'))
			.mockResolvedValueOnce({ data: { success: 200 } })
		localStorage.setItem(LOGIN_USER_KEY, 'ubuntu')
		const vm = card({ checkSshLogin })
		vm.promptLogin()
		await vm.onKeyFile(chosen(PPK))
		await flush()
		expect(vm.term.written.endsWith('Passphrase: ')).toBe(true)
		vm.term.type('correct horse\r')
		await flush()
		expect(checkSshLogin.mock.calls[1][0]).toEqual({ username: 'ubuntu', port: '22', private_key: PPK, passphrase: 'correct horse' })
		expect(vm.term.written).not.toContain('correct horse')
	})

	it('keeps the key for the tab: the terminal opened again logs in with Enter, asking nothing', async () => {
		localStorage.setItem(LOGIN_USER_KEY, 'ubuntu')
		const checkSshLogin = vi.fn()
			.mockImplementationOnce(() => refused('passphrase_needed', ''))
			.mockResolvedValue({ data: { success: 200 } })
		const first = card({ checkSshLogin })
		first.promptLogin()
		await first.onKeyFile(chosen(PPK))
		await flush()
		first.term.type('correct horse\r')
		await flush()
		expect(keptKey()).toEqual({ user: 'ubuntu', port: 22, privateKey: PPK, passphrase: 'correct horse', name: 'id.ppk' })
		expect(first.kept.name).toBe('id.ppk')

		const again = card({ checkSshLogin })
		again.promptLogin()
		expect(again.kept.name).toBe('id.ppk')
		again.term.type('\r')
		await flush()
		expect(checkSshLogin).toHaveBeenLastCalledWith({ username: 'ubuntu', port: '22', private_key: PPK, passphrase: 'correct horse' })
		expect(again.term.written).not.toContain('Password or private key')
		expect(again.term.written).not.toContain('Passphrase')
		expect(again.initSocket).toHaveBeenCalled()
	})

	it('keeps a pasted key too', async () => {
		const vm = card()
		vm.promptLogin()
		vm.term.type('ubuntu\r')
		vm.term.type(KEY)
		await flush()
		expect(keptKey()).toEqual(expect.objectContaining({ user: 'ubuntu', port: 22, privateKey: expect.stringContaining('b3Blbn'), name: '' }))
	})

	it('uses the kept key only for its user and port', async () => {
		keepKey({ user: 'ubuntu', port: 22, privateKey: PPK, passphrase: '', name: 'id.ppk' })
		const vm = card()
		vm.promptLogin()
		vm.term.type('root\r')
		expect(vm.term.written.endsWith('Password or private key: ')).toBe(true)
		vm.term.type('\u0003')
		vm.term.type('ubuntu:2222\r')
		expect(vm.term.written.endsWith('Password or private key: ')).toBe(true)
		expect(vm.$api.sys.checkSshLogin).not.toHaveBeenCalled()
	})

	it('forgets the kept key on "Use another key"', () => {
		keepKey({ user: 'ubuntu', port: 22, privateKey: PPK, passphrase: '', name: 'id.ppk' })
		const vm = card()
		vm.promptLogin()
		vm.forgetKeptKey()
		expect(keptKey()).toBeNull()
		expect(vm.kept).toBeNull()
		vm.term.type('ubuntu\r')
		expect(vm.term.written.endsWith('Password or private key: ')).toBe(true)
	})

	it('forgets the kept key when a login with it is refused', async () => {
		keepKey({ user: 'ubuntu', port: 22, privateKey: PPK, passphrase: '', name: 'id.ppk' })
		const vm = card({ checkSshLogin: vi.fn(() => refused('refused', 'The box refused this user with this key.')) })
		vm.promptLogin()
		vm.term.type('ubuntu\r')
		await flush()
		expect(vm.term.written).toContain('Login incorrect (The box refused this user with this key.)')
		expect(keptKey()).toBeNull()
		expect(vm.kept).toBeNull()
	})

	it('keeps the kept key when another key is refused', async () => {
		keepKey({ user: 'ubuntu', port: 22, privateKey: PPK, passphrase: '', name: 'id.ppk' })
		const vm = card({ checkSshLogin: vi.fn(() => refused('refused', 'no')) })
		vm.promptLogin()
		vm.term.type('root\r')
		vm.term.type(KEY)
		await flush()
		expect(keptKey().name).toBe('id.ppk')
	})

	it('sends a file that is not a key to the box, which says so; nothing is kept', async () => {
		localStorage.setItem(LOGIN_USER_KEY, 'ubuntu')
		const vm = card({ checkSshLogin: vi.fn(() => refused('key_unreadable', 'This is not a private key in OpenSSH, PEM or PuTTY (.ppk) format, or its type is not supported.')) })
		vm.promptLogin()
		await vm.onKeyFile(chosen('hello', 'notes.txt'))
		await flush()
		expect(vm.term.written).toContain('Login incorrect (This is not a private key in OpenSSH, PEM or PuTTY (.ppk) format')
		expect(keptKey()).toBeNull()
		expect(vm.term.written.endsWith('recasaos login (ubuntu): ')).toBe(true)
	})

	it('sends an empty key file as a key, never as a password', async () => {
		localStorage.setItem(LOGIN_USER_KEY, 'ubuntu')
		const vm = card({ checkSshLogin: vi.fn(() => refused('key_unreadable', 'This is not a private key')) })
		vm.promptLogin()
		await vm.onKeyFile(chosen('', 'empty.ppk'))
		await flush()
		const sent = vm.$api.sys.checkSshLogin.mock.calls[0][0]
		expect(sent.private_key).toBeTruthy()
		expect(sent).not.toHaveProperty('password')
	})

	it('does not keep the key again when it was forgotten while the box answered', async () => {
		let answer
		const checkSshLogin = vi.fn(() => new Promise((resolve) => {
			answer = resolve
		}))
		localStorage.setItem(LOGIN_USER_KEY, 'ubuntu')
		const vm = card({ checkSshLogin })
		vm.promptLogin()
		await vm.onKeyFile(chosen(PPK))
		forgetKey() // Logout or "Use another key", the login still on its way
		answer({ data: { success: 200 } })
		await flush()
		expect(keptKey()).toBeNull()
	})

	it('reads no more of a big file than the box takes', async () => {
		localStorage.setItem(LOGIN_USER_KEY, 'ubuntu')
		const vm = card()
		vm.promptLogin()
		await vm.onKeyFile(chosen('x'.repeat(200_000), 'big.iso'))
		await flush()
		expect(vm.$api.sys.checkSshLogin.mock.calls[0][0].private_key).toHaveLength(64 << 10)
	})

	it('keeps the key nowhere in the browser: storage, cookies, IndexedDB, the socket address', async () => {
		const setItem = vi.spyOn(Storage.prototype, 'setItem')
		const idb = globalThis.indexedDB
		globalThis.indexedDB = { open: vi.fn() }
		try {
			localStorage.setItem(LOGIN_USER_KEY, 'ubuntu')
			const vm = card()
			vm.promptLogin()
			await vm.onKeyFile(chosen(PPK))
			await flush()
			const again = card()
			again.promptLogin()
			again.term.type('\r')
			await flush()
			for (const call of setItem.mock.calls)
				expect(call.join(' ')).not.toContain('AAAAIQ')
			expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain('AAAAIQ')
			expect(document.cookie).not.toContain('AAAAIQ')
			expect(globalThis.indexedDB.open).not.toHaveBeenCalled()
			expect(again.wsUrl).toBe('ws://box/v1/sys/wsssh?username=ubuntu&port=22&token=jwt')
		} finally {
			globalThis.indexedDB = idb
			setItem.mockRestore()
		}
	})
})

// CasaOS#373: a finger selects nothing in xterm
describe('copy and paste on a touch screen', () => {
	function touchCard() {
		const vm = {
			...TerminalCard.data.call({}),
			term: { paste: vi.fn(), focus: vi.fn() },
			// the login prompt listens
			inputHandler: { dispose() {} },
			$t: s => s,
			$buefy: { toast: { open: vi.fn() } },
		}
		for (const name of ['sendPaste', 'copyAll'])
			vm[name] = TerminalCard.methods[name].bind(vm)
		return vm
	}

	it('hands the text to the terminal as a paste, and closes', () => {
		const vm = touchCard()
		vm.pasteDialog = true
		vm.pasteText = 'ls\npwd'
		vm.sendPaste()
		expect(vm.term.paste).toHaveBeenCalledExactlyOnceWith('ls\npwd')
		expect(vm.term.focus).toHaveBeenCalled()
		expect(vm.pasteDialog).toBe(false)
	})

	it.each([
		['the login is on its way', { inputHandler: null }, false],
		['the session is open', { inputHandler: null, attach: {}, socket: { readyState: WebSocket.OPEN } }, true],
		['an app\'s shell has ended', { inputHandler: null, attach: {}, socket: { readyState: WebSocket.CLOSED } }, false],
	])('when %s, the text is sent or kept, never lost', (_, state, sent) => {
		const vm = Object.assign(touchCard(), state, { pasteDialog: true, pasteText: 'ls' })
		vm.sendPaste()
		expect(vm.term.paste).toHaveBeenCalledTimes(sent ? 1 : 0)
		expect(vm.pasteDialog).toBe(!sent)
		expect(vm.pasteFailed).toBe(!sent)
	})

	it('closes when the login comes back: a text meant for the shell would be typed as the user', () => {
		const vm = card()
		vm.pasteDialog = true
		vm.promptLogin()
		expect(vm.pasteDialog).toBe(false)
	})

	// xterm finds the addon to dispose by identity: through a Vue proxy it threw, and the login never came back
	it('keeps the terminal out of Vue\'s reactivity', () => {
		const vm = reactive({ term: '', onWindowResize() {} })
		TerminalCard.methods.createTerm.call(vm)
		window.removeEventListener('resize', vm.onWindowResize)
		expect(vm.term).not.toBe('')
		expect(isReactive(vm.term)).toBe(false)
	})

	it('keeps nothing of the text once the window closes, however it closes', () => {
		const vm = { pasteText: 'secret' }
		TerminalCard.watch.pasteDialog.call(vm, false)
		expect(vm.pasteText).toBe('')
	})

	it('hides what is pasted at the password, and only there', () => {
		const secret = TerminalCard.computed.pasteIsSecret
		expect(secret.call({ isVaild: false, step: 'user' })).toBe(false)
		for (const step of ['password', 'key', 'passphrase'])
			expect(secret.call({ isVaild: false, step })).toBe(true)
		// the step stays at the last one once the session is open
		expect(secret.call({ isVaild: true, step: 'password' })).toBe(false)
	})

	it('copies the whole text and closes', async () => {
		const vm = touchCard()
		vm.copyDialog = true
		vm.copyText = 'a\nb'
		await vm.copyAll()
		expect(copy).toHaveBeenCalledWith('a\nb')
		expect(vm.copyDialog).toBe(false)
		expect(vm.$buefy.toast.open).toHaveBeenCalledWith(expect.objectContaining({ type: 'is-success' }))
	})

	it('says to select by hand when the browser refuses, and stays open', async () => {
		copy.mockRejectedValueOnce(new Error('no'))
		const vm = touchCard()
		vm.copyDialog = true
		await vm.copyAll()
		expect(vm.copyDialog).toBe(true)
		expect(vm.copyFailed).toBe(true)
		expect(vm.$buefy.toast.open).not.toHaveBeenCalled()
	})
})
