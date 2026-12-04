<template>
	<div class="modal-card nvidia-toolkit-modal">
		<header class="modal-card-head has-tile">
			<span class="_tile" aria-hidden="true"><b-icon icon="chip" /></span>
			<div class="_text">
				<h3 ref="heading" class="title is-header" tabindex="-1">{{ $t('NVIDIA container toolkit') }}</h3>
			</div>
			<b-icon class="close-button" icon="close-outline" pack="casa" @click="$emit('close')" />
		</header>

		<section class="modal-card-body">
			<!-- the one place a screen reader hears of the job: always there, so a change in it is announced -->
			<div class="is-sr-only" role="status" aria-live="polite" aria-atomic="true">{{ announcement }}</div>

			<p v-if="refusalText" class="mb-2" data-nvidia-refusal>
				{{ refusalText }}
				<a v-if="refusal.code === 'tools'" :href="HELP_URL" rel="noopener noreferrer" target="_blank">{{ $t('Help') }}</a>
				<span v-if="refusalNamesText" class="is-block is-size-7 mt-1">{{ refusalNamesText }}</span>
			</p>
			<p v-if="startError" class="mb-2" data-nvidia-start-error>{{ $t(startError) }}</p>

			<template v-if="fresh && !refusalText && !startError">
				<p>{{ $t(INTRO) }}</p>
				<!-- an old result is history, not today's: one line, no failure text, no log -->
				<p v-if="last" class="is-size-7 mt-1" data-nvidia-last>{{ $t(last === 'succeeded' ? 'Last attempt: it worked.' : 'Last attempt: it failed.') }}</p>
			</template>

			<ol v-if="running && !unknown" class="nvidia-steps mt-3">
				<li v-for="(step, index) in STEPS" :key="step.phase" :aria-current="index === current ? 'step' : null" :class="stepClass(index)" :data-step="step.phase">
					<b-icon :custom-class="index === current ? 'mdi-spin' : ''" :icon="index < current ? 'check' : index === current ? 'loading' : 'circle-outline'" size="is-small" />
					{{ $t(step.label) }}
					<span class="is-sr-only">{{ $t(index < current ? '(done)' : index === current ? '(in progress)' : '(to do)') }}</span>
				</li>
			</ol>

			<p v-if="lost && running && !unknown" class="is-size-7 mt-2" data-nvidia-lost>{{ $t('Connection lost, retrying...') }}</p>
			<p v-if="unknown || unrecognised" class="is-size-7 mt-2" data-nvidia-unknown>{{ $t('Status unknown, reopen this window.') }}</p>

			<p v-if="status && status.state === 'succeeded'" class="mt-2" data-nvidia-done>{{ $t('Done. Restart the app to use the card.') }}</p>
			<p v-if="status && status.state === 'failed'" class="mt-2" data-nvidia-failure>
				{{ failureText }}
				<a v-if="status.error_code === 'configure'" :href="HELP_URL" rel="noopener noreferrer" target="_blank">{{ $t('Help') }}</a>
			</p>

			<div v-if="status && status.log && (running || status.state === 'failed')" class="mt-3">
				<pre ref="log" class="nvidia-log">{{ status.log }}</pre>
			</div>
			<p v-else-if="status && status.state === 'failed'" class="is-size-7 mt-2" data-nvidia-no-log>{{ $t('(no log)') }}</p>
		</section>

		<!-- nothing to press while a run goes on: no empty band -->
		<footer v-if="canInstall || !running || unknown" class="modal-card-foot">
			<b-button v-if="canInstall" :disabled="starting" data-nvidia-install type="is-primary" @click="start">
				{{ $t('Install') }}
			</b-button>
			<b-button v-if="!running || unknown" data-nvidia-close @click="$emit('close')">
				{{ $t('Close') }}
			</b-button>
		</footer>
	</div>
</template>

<script>
// What this window says, English = i18n key. Each sentence is one code of the core's answer, never the core's own words.
// Refusals, when the install does not start (409; 501 is `unsupported`); {names} is the core's `refusal_detail`.
const REFUSALS = {
	no_driver: 'The NVIDIA driver does not answer on this box. Install or repair it first.',
	docker: 'Docker did not answer, or is too old to find the card by itself. Check that Docker runs, and update it if an update is offered.',
	tools: 'This box lacks a tool the installation needs: {names}. Install it from the system\'s packages, then try again.',
	running: 'An installation is already running.',
	maintenance: 'Another update is running on this box. Try again when it is over.',
	// the Docker update window's own sentence: with no names AppManagement did not answer
	apps: 'Some apps are busy right now, or ReCasaOS could not check. Try again in a few minutes.',
	nothing: 'The toolkit is already installed.',
	unsupported: 'The toolkit cannot be installed from here on this system.',
}
// Failures, by the `error_code` of a failed job.
const FAILURES = {
	guard: 'This box did not pass the checks made before the installation. Nothing was installed.',
	key: 'The key of NVIDIA\'s package source did not match the one expected. Nothing was installed.',
	repository: 'NVIDIA\'s package source could not be added. Check that this box can reach nvidia.github.io.',
	install: 'The toolkit could not be installed. The log below says why.',
	configure: 'Installed, but Docker does not see the card yet.',
	start: 'The installation could not be started on this box. The log below says why.',
	no_result: 'The installation stopped without saying how it ended. The log below may tell more.',
}
const FALLBACKS = ['Could not start the installation.', 'The installation failed. The log below may say why.']
const INTRO = 'This adds NVIDIA\'s package source and installs its container toolkit. Docker is not restarted: your apps keep running.'
const STEPS = [
	{ phase: 'preparing', label: 'Checking the box' },
	{ phase: 'repository', label: 'Adding NVIDIA\'s package source' },
	{ phase: 'installing', label: 'Installing the toolkit' },
	{ phase: 'configuring', label: 'Waiting for Docker to see the card' },
]
const HELP_URL = 'https://github.com/ReCasaOS/CasaOS-Install/blob/main/docs/gpu.md'
const POLL_MS = 2000
// the status route has not answered for this long: it is called unknown, not "still running"
const LOST_MS = 10 * 60 * 1000

const pick = (table, code) => (Object.prototype.hasOwnProperty.call(table, code) ? table[code] : '')
const names = list => (Array.isArray(list) ? list.filter(n => typeof n === 'string' && n).slice(0, 20) : [])

export default {
	name: 'NvidiaToolkitModal',
	emits: ['close'],
	data() {
		return {
			INTRO,
			STEPS,
			HELP_URL,
			status: null,
			// 'succeeded' or 'failed' for a final state found on opening
			last: '',
			refusal: null,
			startError: '',
			starting: false,
			lost: false,
			unknown: false,
			active: false,
			busy: false,
			// the window is closed: whatever answers now is not followed
			gone: false,
			timer: null,
			lostSince: 0,
		}
	},
	computed: {
		// nothing has run, or the box is idle: what is going to be done is said
		fresh() {
			return !this.status || this.status.state === 'idle'
		},
		running() {
			return ['running', 'finalizing'].includes(this.status?.state)
		},
		// a state of a newer core: nothing is said of it but that it is unknown
		unrecognised() {
			return !!this.status && !['idle', 'running', 'finalizing', 'succeeded', 'failed'].includes(this.status.state)
		},
		canInstall() {
			return !this.running && this.status?.state !== 'succeeded' && !this.unknown && !this.unrecognised
		},
		// `finalizing` is the unit having ended while its result is read: the last step
		current() {
			if (this.status?.state === 'finalizing') {
				return STEPS.length - 1
			}
			// -1 for a phase of a newer core: no step is called current
			return STEPS.findIndex(s => s.phase === this.status?.phase)
		},
		refusalText() {
			if (!this.refusal) {
				return ''
			}
			// no names, no dangling "needs: ."
			if (this.refusal.code === 'tools' && !this.refusal.names.length) {
				return this.$t('This box lacks a tool the installation needs. Install gnupg and curl from the system\'s packages, then try again.')
			}
			const text = pick(REFUSALS, this.refusal.code) || FALLBACKS[0]
			return this.$t(text, { names: this.refusal.names.join(', ') })
		},
		refusalNamesText() {
			return this.refusal?.code === 'apps' && this.refusal.names.length ? this.$t('Busy apps: {names}.', { names: this.refusal.names.join(', ') }) : ''
		},
		failureText() {
			return this.$t(pick(FAILURES, this.status?.error_code) || FALLBACKS[1])
		},
		announcement() {
			if (this.unknown || this.unrecognised) {
				return this.$t('Status unknown, reopen this window.')
			}
			if (this.lost && this.running) {
				return this.$t('Connection lost, retrying...')
			}
			if (this.running) {
				return STEPS[this.current] ? this.$t(STEPS[this.current].label) : ''
			}
			if (this.refusalText || this.startError) {
				return this.refusalText || this.$t(this.startError)
			}
			if (this.status?.state === 'succeeded') {
				return this.$t('Done. Restart the app to use the card.')
			}
			return this.status?.state === 'failed' ? this.failureText : ''
		},
	},
	async mounted() {
		// a run already in progress (started here before, or by someone else) is followed, not offered again
		const status = await this.read()
		if (this.gone || !status || this.active) {
			return
		}
		if (['succeeded', 'failed'].includes(status.state)) {
			this.last = status.state
		} else {
			this.follow(status)
		}
	},
	updated() {
		// the log grows at its end
		const log = this.$refs.log
		if (log) {
			log.scrollTop = log.scrollHeight
		}
	},
	beforeUnmount() {
		this.gone = true
		this.stop()
	},
	methods: {
		stepClass(index) {
			return { 'is-done': index < this.current, 'is-current': index === this.current }
		},
		async read() {
			try {
				return (await this.$api.sys.getNvidiaToolkitStatus()).data.data || null
			} catch {
				return null
			}
		},
		// show a status, and go on asking while it is running
		follow(status) {
			if (this.gone) {
				return
			}
			this.status = status
			if (this.running) {
				this.active = true
				this.lostSince = 0
				this.schedule()
			}
		},
		async start() {
			if (this.starting || this.running) {
				return
			}
			this.starting = true
			this.refusal = null
			this.startError = ''
			this.last = ''
			// a retry forgets the result of the run before it
			this.status = null
			try {
				const response = await this.$api.sys.startNvidiaToolkit()
				if (this.gone) {
					return
				}
				this.follow({ state: 'running', ...response.data?.data })
			} catch (error) {
				if (this.gone) {
					return
				}
				const data = error?.response?.data?.data
				const http = error?.response?.status
				const code = typeof data?.error_code === 'string' && data.error_code ? data.error_code : http === 501 ? 'unsupported' : ''
				if (code || http === 409) {
					this.refusal = { code, names: names(data?.refusal_detail) }
					if (code === 'running') {
						// the job it ran into says more than the refusal
						const status = await this.read()
						if (this.gone) {
							return
						}
						if (status && ['running', 'finalizing'].includes(status.state)) {
							this.refusal = null
							this.follow(status)
						}
					}
				} else {
					// A lost answer is not a refusal: the core may have started the job. Ask before saying it did not.
					const status = await this.read()
					if (this.gone) {
						return
					}
					if (status && ['running', 'finalizing'].includes(status.state)) {
						this.follow(status)
					} else {
						this.startError = 'Could not start the installation.'
					}
				}
			} finally {
				this.starting = false
			}
			// the Install button is gone: the focus goes to the heading, not to the page
			if (this.running && !this.gone) {
				await this.$nextTick()
				this.$refs.heading?.focus()
			}
		},
		// A setTimeout chain, not an interval: one request at a time, and it goes on after an error.
		// Only a final state, the window closing, or ten minutes without an answer end it.
		schedule() {
			clearTimeout(this.timer)
			this.timer = setTimeout(() => this.poll(), POLL_MS)
		},
		stop() {
			this.active = false
			clearTimeout(this.timer)
			this.timer = null
		},
		async poll() {
			if (this.busy) {
				return
			}
			this.busy = true
			const status = await this.read()
			this.busy = false
			if (!this.active) {
				return
			}
			if (status) {
				this.status = status
				this.lost = false
				this.lostSince = 0
				if (this.running) {
					this.schedule()
				} else {
					this.stop()
				}
				return
			}
			const now = Date.now()
			this.lostSince ||= now
			this.lost = true
			if (now - this.lostSince >= LOST_MS) {
				this.unknown = true
				this.lost = false
				this.stop()
				return
			}
			this.schedule()
		},
	},
}
</script>

<style lang="scss" scoped>
// the heading takes the focus by script when Install goes away: no ring for that
h3:focus {
	outline: none;
}

.nvidia-steps {
	list-style: none;
	margin: 0;

	li {
		opacity: 0.6;

		&.is-done,
		&.is-current {
			opacity: 1;
		}

		&.is-current {
			font-weight: 600;
		}
	}
}

.nvidia-log {
	max-height: 14rem;
	overflow: auto;
	white-space: pre-wrap;
	font-size: 0.75rem;
}
</style>
