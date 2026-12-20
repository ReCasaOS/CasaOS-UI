<template>
	<div class="modal-card touch-targets">
		<header class="modal-card-head">
			<h3 class="title is-header">
				{{ $t('Container engines') }}
			</h3>
		</header>

		<section class="modal-card-body">
			<p class="settings-intro mb-3">
				{{ $t('The software that runs the containers of this box.') }}
				<template v-if="onlySeen">
					{{ $t('Podman is only shown here for now: apps are installed on Docker.') }}
				</template>
			</p>

			<b-message v-if="error" class="mb-3" data-engines-error size="is-small" type="is-danger">
				{{ error }}
			</b-message>

			<div v-for="engine in engines" :key="engine.kind" :data-engine="engine.kind" class="settings-card">
				<div class="has-text-weight-semibold">
					{{ NAMES[engine.kind] || engine.kind }} {{ engine.version }}
				</div>
				<div class="is-size-7 _has-text-gray">
					{{ engine.running ? $t('Running') : $t('Not answering') }}
					<template v-if="engine.default">
						· {{ $t('Runs the apps') }}
					</template>
					<template v-if="engine.api_version">
						· API {{ engine.api_version }}
					</template>
				</div>
				<div v-if="limitsOf(engine).length" class="is-size-7 mt-2" data-engine-limits>
					<p>{{ $t('What ReCasaOS cannot do with it:') }}</p>
					<ul class="engine-limits">
						<li v-for="limit in limitsOf(engine)" :key="limit">
							{{ $t(limit) }}
						</li>
					</ul>
				</div>
			</div>

			<div v-if="podman && (offered || running || failed)" class="settings-card" data-podman>
				<p class="is-size-7">{{ $t('Adds Podman beside Docker (experimental). Docker restarts once: the apps stop for a moment, then run on Docker as before.') }}</p>
				<p v-if="running" class="mt-2" data-podman-running role="status">
					<b-icon custom-class="mdi-spin" icon="loading" size="is-small" />
					{{ $t('Adding Podman...') }}
				</p>
				<p v-if="failed" class="mt-2 has-text-danger" data-podman-failure role="alert">
					{{ failed }}
				</p>
				<pre v-if="podman.log && (running || podman.state === 'failed')" class="podman-log mt-2">{{ podman.log }}</pre>
				<b-button v-if="offered && !running" :loading="starting" class="mt-3" data-podman-add rounded size="is-small" type="is-primary" @click="add">
					{{ $t('Add Podman') }}
				</b-button>
			</div>
			<b-loading :is-full-page="false" :model-value="loading" />
		</section>

		<footer class="modal-card-foot is-flex is-justify-content-flex-end">
			<b-button :label="$t('Close')" rounded @click="$emit('close')" />
		</footer>
	</div>
</template>

<script>
import { addPodman, listEngines, podmanStatus } from '@/service/engines'

const NAMES = { docker: 'Docker', podman: 'Podman' }

// What an engine lacks, and why. One this dashboard does not know is left out.
const LIMITS = {
	build_cache: 'Empty the build cache: Podman does not offer it to other programs.',
	gpu: 'Give a graphics card to an app: Podman ignores the request.',
	move_data: 'Move its data to another disk: only Docker\'s folders can be moved.',
	restart_on_boot: 'Start apps again after a reboot: before version 6.2, Podman leaves most of them stopped.',
}

// Why the job did not start. Any other failure is said by its log.
const REFUSALS = {
	maintenance: 'Another update is running on this box. Try again when it is over.',
	apps: 'Some apps are busy right now, or ReCasaOS could not check. Try again in a few minutes.',
}
const POLL_MS = 2000

export default {
	name: 'ContainerEnginesModal',
	emits: ['close'],
	data() {
		return { NAMES, engines: [], loading: true, error: '', podman: null, starting: false, refusal: '', timer: null, gone: false }
	},
	computed: {
		onlySeen() {
			return this.engines.some(engine => engine.kind === 'podman' && !engine.default)
		},
		offered() {
			return !!this.podman?.supported && !this.podman.added
		},
		running() {
			return this.podman?.state === 'running'
		},
		failed() {
			if (this.refusal) {
				return this.$t(this.refusal)
			}
			return this.podman?.state === 'failed' ? this.$t('Podman was not added.') : ''
		},
	},
	async mounted() {
		// a core without the job does not answer: nothing is offered
		podmanStatus().then(this.follow, () => {})
		await this.read()
		this.loading = false
	},
	beforeUnmount() {
		this.gone = true
		clearTimeout(this.timer)
	},
	methods: {
		async read() {
			try {
				this.engines = await listEngines()
				this.error = ''
			} catch (error) {
				this.error = this.$t('The engines could not be read: {error}', { error: error?.response?.data?.message || error?.message || '' })
			}
		},
		follow(status) {
			const ended = this.running && status?.state !== 'running'
			this.podman = status
			if (ended) {
				this.read()
			} else if (this.running && !this.gone) {
				this.timer = setTimeout(this.poll, POLL_MS)
			}
		},
		async poll() {
			// an answer that is lost says nothing of the job: it is asked again
			this.follow(await podmanStatus().catch(() => this.podman))
		},
		async add() {
			this.starting = true
			this.refusal = ''
			try {
				this.follow(await addPodman())
			} catch (error) {
				// the job may have started although its answer was lost
				const status = await podmanStatus().catch(() => this.podman)
				if (status?.state !== 'running') {
					this.refusal = REFUSALS[error?.response?.data?.data?.error_code] || 'Podman was not added.'
				}
				this.follow(status)
			} finally {
				this.starting = false
			}
		},
		limitsOf(engine) {
			return (engine.lacks || []).map(code => LIMITS[code]).filter(Boolean)
		},
	},
}
</script>

<style lang="scss" scoped>
.engine-limits {
	list-style: disc;
	padding-left: 1.25rem;
}

.podman-log {
	max-height: 14rem;
	overflow: auto;
	white-space: pre-wrap;
	font-size: 0.75rem;
}
</style>
