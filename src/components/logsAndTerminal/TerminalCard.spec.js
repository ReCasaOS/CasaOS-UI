// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import TerminalCard from './TerminalCard.vue'
import { FULLSCREEN_KEY, LOGIN_PORT_KEY, LOGIN_USER_KEY } from './terminalLogin'

vi.mock('@xterm/xterm/css/xterm.css', () => ({}))
vi.mock('@xterm/xterm', () => ({ Terminal: class {} }))
vi.mock('@xterm/addon-fit', () => ({ FitAddon: class { fit() {} } }))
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
	for (const name of ['promptLogin', 'onLoginInput', 'submitLine', 'checkLogin', 'endSession', 'initTerm'])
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
	it('starts in the window and switches after the terminal is made', async () => {
		localStorage.setItem(FULLSCREEN_KEY, 'true')
		vi.useFakeTimers()
		const created = []
		const vm = {
			...TerminalCard.data.call({}),
			initWsUrl: '',
			createTerm: vi.fn(() => created.push(vm.fullscreen)),
			promptLogin: vi.fn(),
		}
		expect(vm.fullscreen).toBe(false)
		globalThis.document.body.innerHTML = '<div id="terminal"></div>'

		TerminalCard.mounted.call(vm)
		vi.advanceTimersByTime(400)

		expect(created).toEqual([false])
		expect(vm.fullscreen).toBe(true)
		vi.useRealTimers()
		localStorage.clear()
	})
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
