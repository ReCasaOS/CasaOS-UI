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
			<b-loading :is-full-page="false" :model-value="loading" />
		</section>

		<footer class="modal-card-foot is-flex is-justify-content-flex-end">
			<b-button :label="$t('Close')" rounded @click="$emit('close')" />
		</footer>
	</div>
</template>

<script>
import { listEngines } from '@/service/engines'

const NAMES = { docker: 'Docker', podman: 'Podman' }

// What an engine lacks, and why. One this dashboard does not know is left out.
const LIMITS = {
	build_cache: 'Empty the build cache: Podman does not offer it to other programs.',
	gpu: 'Give a graphics card to an app: Podman ignores the request.',
	move_data: 'Move its data to another disk: only Docker\'s folders can be moved.',
	restart_on_boot: 'Start apps again after a reboot: before version 6.2, Podman leaves most of them stopped.',
}

export default {
	name: 'ContainerEnginesModal',
	emits: ['close'],
	data() {
		return { NAMES, engines: [], loading: true, error: '' }
	},
	computed: {
		onlySeen() {
			return this.engines.some(engine => engine.kind === 'podman' && !engine.default)
		},
	},
	async mounted() {
		try {
			this.engines = await listEngines()
		} catch (error) {
			this.error = this.$t('The engines could not be read: {error}', { error: error?.response?.data?.message || error?.message || '' })
		} finally {
			this.loading = false
		}
	},
	methods: {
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
</style>
