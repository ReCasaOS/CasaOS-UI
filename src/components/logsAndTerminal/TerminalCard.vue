<template>
	<fullscreen v-model:fullscreen="fullscreen" :class="{ 'mt-4': !fullscreen }" :page-only="true" :teleport="true"
		class="fullScreen fdark-bg pl-2 pt-2 pb-2" @change="onWindowResize">
		<a class="fullscreen-button" @click="toggleFullScreen">
			<b-icon :icon="buttonIcon"></b-icon>
		</a>
		<!-- #262: a key file instead of a pasted key; the key of the last login, kept for this tab -->
		<div v-if="showKeyBar" class="key-bar is-flex is-align-items-center mb-2">
			<template v-if="kept">
				<span class="key-bar-text"><b-icon class="mr-1" icon="key-outline" size="is-small"></b-icon>{{ $t('Key kept until this tab is closed') }}<template v-if="kept.name"> · {{ kept.name }}</template></span>
				<button class="button is-small is-dark" type="button" @click="forgetKeptKey">{{ $t('Use another key') }}</button>
			</template>
			<template v-else>
				<button class="button is-small is-dark" type="button" @click="$refs.keyFile.click()">
					<b-icon icon="key-outline" size="is-small"></b-icon>
					<span>{{ $t('Choose a key file') }}</span>
				</button>
				<span v-if="keyName" class="key-bar-text">{{ keyName }}</span>
			</template>
			<input ref="keyFile" class="is-hidden" type="file" @change="onKeyFile">
		</div>
		<!-- CasaOS#373: a finger selects nothing in xterm, and has no keys to paste with -->
		<div class="touch-bar">
			<button class="button is-small is-dark" type="button" @click="openCopy">
				<b-icon icon="content-copy" size="is-small"></b-icon>
				<span>{{ $t('Copy') }}</span>
			</button>
			<button class="button is-small is-dark" type="button" @click="openPaste">
				<b-icon icon="content-paste" size="is-small"></b-icon>
				<span>{{ $t('Paste') }}</span>
			</button>
		</div>
		<!-- As a console, and as ZimaOS: the terminal at once, its login inside -->
		<div id="terminal" :class="{ 'with-bar': showKeyBar }">
			<div id="xterm" :class="[fullscreen ? 'fullheight' : 'sheight']" class="xterm"></div>
		</div>

		<!-- real text fields: the phone's own selection and paste work in them, over plain HTTP too -->
		<!-- v-if: a b-modal opened again while it still closes stays hidden, and its button dead -->
		<b-modal v-if="copyDialog" v-model="copyDialog" :can-cancel="['outside']" custom-class="terminal-text-modal" has-modal-card>
			<div class="modal-card">
				<header class="modal-card-head b-line">
					<h3 class="title is-5 has-text-black">{{ $t('Copy') }}</h3>
				</header>
				<section class="modal-card-body">
					<!-- opens on the last lines -->
					<textarea :aria-label="$t('Terminal')" class="textarea terminal-text" readonly rows="12" :value="copyText"
						@vue:mounted="({ el }) => { el.scrollTop = el.scrollHeight }"></textarea>
					<p v-if="copyFailed" class="mt-2 is-size-7 has-text-danger" role="alert">{{ $t('Copy failed: select the text and copy it by hand') }}</p>
				</section>
				<footer class="modal-card-foot is-flex is-justify-content-flex-end">
					<b-button class="mr-2" rounded @click="copyDialog = false">{{ $t('Close') }}</b-button>
					<b-button :disabled="!copyText" rounded type="is-primary" @click="copyAll">{{ $t('Copy all') }}</b-button>
				</footer>
			</div>
		</b-modal>
		<b-modal v-if="pasteDialog" v-model="pasteDialog" :can-cancel="['outside']" custom-class="terminal-text-modal" has-modal-card>
			<div class="modal-card">
				<header class="modal-card-head b-line">
					<h3 class="title is-5 has-text-black">{{ $t('Paste') }}</h3>
				</header>
				<section class="modal-card-body">
					<textarea v-model="pasteText" :aria-label="$t('Paste')" autocapitalize="off" autocomplete="off" autocorrect="off"
						class="textarea terminal-text" :class="{ 'is-secret': pasteIsSecret }" rows="5" spellcheck="false"></textarea>
					<p v-if="isVaild && pasteLines > 1" class="mt-2 is-size-7" role="status">{{ $t('{n} lines: each one may run as a command as soon as it is sent.', { n: pasteLines }) }}</p>
					<p v-if="pasteFailed" class="mt-2 is-size-7 has-text-danger" role="alert">{{ $t('The terminal is not connected: nothing was sent.') }}</p>
				</section>
				<footer class="modal-card-foot is-flex is-justify-content-flex-end">
					<b-button class="mr-2" rounded @click="pasteDialog = false">{{ $t('Cancel') }}</b-button>
					<b-button :disabled="!pasteText" rounded type="is-primary" @click="sendPaste">{{ $t('Paste') }}</b-button>
				</footer>
			</div>
		</b-modal>
	</fullscreen>
</template>

<script>
import { AttachAddon } from '@xterm/addon-attach'
import { FitAddon } from '@xterm/addon-fit'
import { Terminal } from '@xterm/xterm'
import copy from 'clipboard-copy'
import qs from 'qs'
import { markRaw } from 'vue'
import { DEMO, sayNotInDemo } from '@/demo.js'
import { endsKey, forgetKey, keepKey, keptKey, KEY_FILE_MAX_BYTES, keyForgettings, LOGIN_PORT_KEY, LOGIN_USER_KEY, opensFullScreen, parseLogin, startsKey } from './terminalLogin'
import { pastedLines, terminalText } from './terminalText'
import '@xterm/xterm/css/xterm.css'

const fitAddon = new FitAddon()
// the name the login prompt gives the machine, as a console's
const CONSOLE_NAME = 'recasaos'
export default {
	name: 'terminal-card',
	props: {
		id: String,
		label: String,
		initWsUrl: String,
	},
	data() {
		return {
			// set once the terminal exists, when the Settings switch says so:
			// vue-fullscreen acts on a change of this, not on its first value
			fullscreen: false,
			term: '',
			rows: 40,
			cols: 100,
			state: true,
			isVaild: false,
			wsUrl: '',
			// the login typed at the prompt: step user, then password, or a
			// private key pasted there (step key), then its passphrase if it has one
			step: 'user',
			line: '',
			sshUser: '',
			sshPassword: '',
			sshKey: '',
			sshPassphrase: '',
			// the name of a chosen key file, shown until the login
			keyName: '',
			// the user the prompt offers
			lastUser: '',
			// the key kept for this tab (terminalLogin.js), as the bar shows it
			kept: keptKey(),
			// the secret the socket sends first, never in its address
			pendingLogin: null,
			sshPort: 22,
			inputHandler: null,
			copyDialog: false,
			copyText: '',
			copyFailed: false,
			pasteDialog: false,
			pasteText: '',
			pasteFailed: false,
		}
	},
	computed: {
		buttonSzie() {
			return this.$store.state.device == 'mobile' ? 'is-small' : ''
		},
		// the key bar: on the system terminal, at the login or while a key is kept
		showKeyBar() {
			return !this.initWsUrl && (Boolean(this.kept) || !this.isVaild)
		},
		// a password, a key or its passphrase is asked for: not shown, as the prompt does not
		pasteIsSecret() {
			return !this.isVaild && this.step !== 'user'
		},
		pasteLines() {
			return pastedLines(this.pasteText)
		},
		buttonIcon() {
			return this.fullscreen ? 'fullscreen-exit' : 'fullscreen'
		},
	},
	// the bar comes and goes: full screen, the terminal fits what is left
	watch: {
		showKeyBar() {
			this.onWindowResize()
		},
		// nothing pasted is kept, a password least of all
		pasteDialog(open) {
			if (!open) {
				this.pasteText = ''
			}
		},
	},
	mounted() {
		this.rows = document.getElementById('terminal').offsetHeight / 16 - 6
		this.cols = document.getElementById('terminal').offsetWidth / 14

		// once the dialog has opened: a terminal made while it still animates
		// measures nothing, and draws nothing of what is written to it
		this.startTimer = setTimeout(async () => {
			this.createTerm()
			if (opensFullScreen()) {
				this.fullscreen = true
				// the shell starts at the full screen's size (#299): it is laid out on the next render
				await this.$nextTick()
				if (this.closed) {
					return
				}
				fitAddon.fit()
			}
			if (this.initWsUrl) {
				this.isVaild = true
				this.wsUrl = this.initWsUrl
				this.initSocket()
			} else {
				this.promptLogin()
			}
		}, 350)
	},
	beforeUnmount() {
		clearTimeout(this.startTimer)
		this.closed = true
		// the close that follows must not bring the login back on a terminal that is gone
		this.isVaild = false
		this.pendingLogin = null
		this.inputHandler?.dispose()
		this.inputHandler = null
		if (this.socket) {
			this.socket.onclose = null
			this.socket.close()
		}
		if (this.term != '')
			this.term.dispose()
		window.removeEventListener('resize', this.onWindowResize)
	},

	methods: {
		// The prompt a console shows; the last user is offered, Enter takes it.
		promptLogin() {
			const last = localStorage.getItem(LOGIN_USER_KEY) || ''
			this.step = 'user'
			this.line = ''
			this.lastUser = last
			this.sshKey = ''
			this.sshPassphrase = ''
			this.keyName = ''
			this.kept = keptKey()
			this.pendingLogin = null
			// a text meant for the shell that ended would be typed here, in clear, as the user
			this.pasteDialog = false
			// a console's prompt is not translated
			this.term.write(`\r\n${CONSOLE_NAME} login${last ? ` (${last})` : ''}: `)
			this.inputHandler?.dispose()
			this.inputHandler = this.term.onData(data => this.onLoginInput(data, last))
		},
		// Typing at the login prompt: the user is echoed, the password is not.
		// A paste may hold both lines ("user⏎password⏎"): each Enter ends one.
		onLoginInput(data, last) {
			let previous = ''
			for (const ch of data) {
				const lf = ch === '\n'
				if (lf && previous === '\r') {
					previous = ch
					continue
				}
				previous = ch
				if (ch === '\r' || lf) {
					// a pasted key's lines end on the prompt's own line, not one blank line each
					const inKey = this.step === 'key' || (this.step === 'password' && startsKey(this.line))
					if (!inKey) {
						this.term.write('\r\n')
					}
					this.submitLine(last)
					if (inKey && !this.inputHandler) { // the END line: the key is sent
						this.term.write('\r\n')
					}
					// the password was sent: what follows is not the login's
					if (!this.inputHandler) {
						return
					}
					continue
				}
				if (ch === '\u0003') { // Ctrl+C starts over
					this.term.write('^C')
					this.promptLogin()
					return
				}
				if (ch === '\u007F' || ch === '\b') {
					if (this.line) {
						this.line = this.line.slice(0, -1)
						if (this.step === 'user') {
							this.term.write('\b \b')
						}
					}
					continue
				}
				if (ch >= ' ') {
					this.line += ch
					if (this.step === 'user') {
						this.term.write(ch)
					}
				}
			}
		},
		submitLine(last) {
			if (this.step === 'user') {
				const { user, port } = parseLogin(this.line || last, localStorage.getItem(LOGIN_PORT_KEY))
				if (!user) {
					this.promptLogin()
					return
				}
				this.sshUser = user
				this.sshPort = port
				this.line = ''
				// a key file chosen at this prompt, or the key kept for this user and port: no more questions
				const kept = keptKey()
				if (!this.sshKey && kept?.user === user && kept.port === port) {
					this.sshKey = kept.privateKey
					this.sshPassphrase = kept.passphrase
					this.keyName = kept.name
				}
				if (this.sshKey) {
					this.inputHandler?.dispose()
					this.inputHandler = null
					this.checkLogin()
					return
				}
				this.step = 'password'
				this.term.write(`${this.$t('Password or private key')}: `)
				return
			}
			if (this.step === 'password' && startsKey(this.line)) {
				this.step = 'key'
			}
			if (this.step === 'key') {
				// a pasted key comes line by line, up to its END line
				this.sshKey += `${this.line}\n`
				const ended = endsKey(this.line)
				this.line = ''
				if (!ended) {
					return
				}
			} else if (this.step === 'passphrase') {
				this.sshPassphrase = this.line
			} else {
				this.sshPassword = this.line
			}
			this.line = ''
			this.inputHandler?.dispose()
			this.inputHandler = null
			this.checkLogin()
		},
		async checkLogin() {
			this.$messageBus('terminallogs_connect')
			const where = { username: String(this.sshUser), port: String(this.sshPort) }
			const secret = this.sshKey
				? { private_key: this.sshKey, passphrase: this.sshPassphrase }
				: { password: String(this.sshPassword) }
			// a Logout or "Use another key" while the box answers: the key is not kept again
			const forgettings = keyForgettings()
			try {
				await this.$api.sys.checkSshLogin({ ...where, ...secret })
				if (this.sshKey && keyForgettings() === forgettings) {
					keepKey({ user: this.sshUser, port: this.sshPort, privateKey: this.sshKey, passphrase: this.sshPassphrase, name: this.keyName })
					this.kept = keptKey()
				}
				localStorage.setItem(LOGIN_USER_KEY, this.sshUser)
				localStorage.setItem(LOGIN_PORT_KEY, String(this.sshPort))
				this.isVaild = true
				this.pendingLogin = { type: 'login', ...secret }
				this.sshKey = ''
				this.sshPassphrase = ''
				this.wsUrl = `${this.$wsProtocol}//${this.$baseURL}/v1/sys/wsssh?${qs.stringify({ ...where, token: this.$store.state.access_token })}`
				this.initSocket()
			} catch (error) {
				const data = error.response?.data?.data
				if (data?.reason === 'passphrase_needed' && this.sshKey) {
					this.step = 'passphrase'
					this.line = ''
					this.term.write(`${this.$t('Passphrase')}: `)
					this.inputHandler = this.term.onData(input => this.onLoginInput(input, ''))
					return
				}
				// a refused login with the kept key: it is forgotten
				if (this.sshKey && keptKey()?.privateKey === this.sshKey) {
					forgetKey()
				}
				this.sshKey = ''
				this.sshPassphrase = ''
				// a core of before #262 answers a sentence, not a reason and a message
				const why = data?.message || data || error.message
				this.term.write(`\r\n${this.$t('Login incorrect')}${why ? ` (${why})` : ''}\r\n`)
				this.promptLogin()
			} finally {
				this.sshPassword = ''
			}
		},
		// A key file chosen with the bar's button: read here, as text, and sent as a pasted key is.
		async onKeyFile(event) {
			const file = event.target.files?.[0]
			// choosing the same file again is a change too
			event.target.value = ''
			// none while a login is on its way or a session is open
			if (!file || this.isVaild || !this.inputHandler) {
				return
			}
			// a file that is no key is sent all the same: the box says what it is not
			// an empty file is still a key chosen: the box refuses it, never a password login
			this.sshKey = (await file.slice(0, KEY_FILE_MAX_BYTES).text()) || '\n'
			this.sshPassphrase = ''
			this.keyName = file.name
			this.term.focus()
			if (this.step === 'user') {
				// the user the prompt offers, or the one typed; otherwise the key waits for it
				if (this.line || this.lastUser) {
					this.term.write('\r\n')
					this.submitLine(this.lastUser)
				}
				return
			}
			this.step = 'password'
			this.line = ''
			this.inputHandler?.dispose()
			this.inputHandler = null
			this.term.write('\r\n')
			this.checkLogin()
		},
		// "Use another key": the next login asks for the key again
		forgetKeptKey() {
			forgetKey()
			this.kept = null
			this.term.focus()
		},
		openCopy() {
			this.copyText = this.term ? terminalText(this.term) : ''
			this.copyFailed = false
			this.copyDialog = true
		},
		async copyAll() {
			try {
				await copy(this.copyText)
			} catch {
				this.copyFailed = true
				return
			}
			this.copyDialog = false
			this.$buefy.toast.open({ message: this.$t('Copied to clipboard'), type: 'is-success' })
		},
		openPaste() {
			this.pasteFailed = false
			this.pasteDialog = true
		},
		// as a paste from the keyboard: the login prompt reads it, then the shell
		sendPaste() {
			// nobody reads while a login is on its way, or once an app's shell has ended: the text stays
			this.pasteFailed = !this.inputHandler && !(this.attach && this.socket?.readyState === WebSocket.OPEN)
			if (this.pasteFailed) {
				return
			}
			const text = this.pasteText
			this.pasteDialog = false
			this.term.paste(text)
			this.term.focus()
		},
		toggleFullScreen() {
			this.fullscreen = !this.fullscreen
		},
		createTerm() {
			const term = new Terminal({
				fontSize: 13,
				cursorStyle: 'underline',
				cursorBlink: true,
				theme: { background: '#1E1E1E' },
				rows: Number.parseInt(this.rows),
				cols: Number.parseInt(this.cols),
				fontFamily: 'Consolas, Monaco, monospace',
			})
			term.loadAddon(fitAddon)
			term.open(document.getElementById('xterm'))
			fitAddon.fit()
			term.focus()
			// raw: xterm finds its addons by identity, and through a proxy cannot dispose one
			this.term = markRaw(term)
			window.addEventListener('resize', this.onWindowResize)
		},
		// the session: the terminal talks to the socket from now on
		initTerm() {
			if (this.pendingLogin) {
				this.socket.send(JSON.stringify(this.pendingLogin))
				this.pendingLogin = null
			}
			this.attach = new AttachAddon(this.socket)
			this.term.loadAddon(this.attach)
			this.term.focus()
			this.socket.send(JSON.stringify({
				type: 'resize',
				cols: this.term.cols,
				rows: this.term.rows,
			}))
		},
		initSocket() {
			// the public demo has no shell to open
			if (DEMO) {
				sayNotInDemo()
				return
			}
			// The shell starts at the size on screen. An AppManagement of before #299 applies
			// no resize to an app's shell: there, this first size is the only one it gets.
			// Behind the Logs or Files tab the terminal measures nothing true (12 columns): the box's default then.
			const size = this.term.element?.offsetWidth ? `${this.wsUrl.includes('?') ? '&' : '?'}cols=${this.term.cols}&rows=${this.term.rows}` : ''
			this.socket = new WebSocket(`${this.wsUrl}${size}`)
			this.socketOnClose()
			this.socketOnOpen()
			this.socketOnError()

			this.socket.onmessage = (event) => {
				if (event.data == '\r\n\u001B[?2004l\rlogout\r\n') {
					this.endSession()
				}
			}
		},
		socketOnOpen() {
			this.socket.onopen = () => {
				this.initTerm()
			}
		},
		socketOnClose() {
			this.socket.onclose = () => {
				if (this.isVaild && !this.initWsUrl) {
					this.endSession()
				}
			}
		},
		// the session ended: a console shows its login again
		endSession() {
			this.attach?.dispose()
			this.attach = null
			this.socket?.close()
			this.socket = null
			this.isVaild = false
			this.pendingLogin = null
			if (!this.initWsUrl) {
				// whatever the session left on (bracketed paste, the alternate screen of
				// vim) would garble the prompt or a pasted password
				this.term.reset()
				this.promptLogin()
			}
		},
		socketOnError() {
			this.socket.onerror = () => {
				console.log('socket failure')
			}
		},
		onWindowResize() {
			if (!this.term) {
				return false
			}
			this.$nextTick(() => {
				try {
					fitAddon.fit()
					// the login prompt has no session to tell yet
					if (!this.isVaild || !this.socket) {
						return
					}
					this.socket.send(JSON.stringify({
						type: 'resize',
						cols: this.term.cols,
						rows: this.term.rows,
					}))
				} catch (e) {
					console.log('e', e.message)
				}
			})
		},
		getTop(e) {
			let offset = e.offsetTop
			if (e.offsetParent != null)
				offset += this.getTop(e.offsetParent)
			return offset
		},
		active(state) {
			this.state = state
			if (state) {
				this.onWindowResize()
			}
		},
	},
}
</script>

<style lang="scss" scoped>
#terminal {
	width: 100%;
	height: 100%;
	min-height: 35rem;
	font-size: 0.75rem;

	// full screen: the bar above takes its share of the height
	&.with-bar {
		height: calc(100% - 2.25rem);
	}
}

.touch-bar {
	display: none;
	gap: 0.5rem;
	// clear of the full screen button, at the top right
	// a padding, not a margin, below: a tap on the bare full screen wrapper leaves full screen
	padding: 0 2.5rem 0.5rem 0;

	.button {
		min-height: 2.75rem;
	}
}

// a mouse selects and pastes in the terminal itself
@media (pointer: coarse) {
	.touch-bar {
		display: flex;
	}

	// the last line stays on screen: the bar takes its share of the height
	.xterm.sheight {
		height: calc(35rem - 3.25rem);
	}

	#terminal {
		height: calc(100% - 3.25rem);
		min-height: calc(35rem - 3.25rem);

		&.with-bar {
			height: calc(100% - 5.5rem);
		}
	}
}

.key-bar {
	min-height: 1.75rem;
	// clear of the full screen button, at the top right
	padding-right: 2.5rem;
	color: #c8c8c8;
	font-size: 0.8125rem;
	flex-wrap: wrap;
	gap: 0.375rem 0.75rem;
}

.key-bar-text {
	overflow-wrap: anywhere;

	.icon {
		vertical-align: middle;
	}
}

.xterm {
	width: 100%;

	&.fullheight {
		height: 100%;
	}

	&.sheight {
		height: 35rem;
	}
}
</style>

<style lang="scss">
// above the full screen button, whose layer is 100
.terminal-text-modal {
	z-index: 101;

	// named as deep as the rule that makes every field of a dialog one 14 px line
	.modal-card .modal-card-body .textarea.terminal-text {
		height: auto;
		// a phone on its side: the buttons below stay on screen
		max-height: calc(100dvh - 12rem);
		min-height: 0;
		// under 16 px, iOS zooms the page in on the field
		font-size: 1rem;
		font-family: Consolas, Monaco, monospace;

		&.is-secret {
			-webkit-text-security: disc;
		}
	}
}
</style>
