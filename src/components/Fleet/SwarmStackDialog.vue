<template>
	<!-- a stack from a pasted Compose file, as `docker stack deploy` reads it; what it refused, or what it left out -->
	<div class="modal-card swarm-stack-dialog">
		<header class="modal-card-head">
			<h3 class="title is-header mb-0">{{ $t('Deploy a stack') }}</h3>
		</header>

		<section class="modal-card-body">
			<template v-if="!result">
				<p class="mb-3 is-size-7 has-text-full-03">{{ $t('A stack of that name is updated: a service taken out of the file stays until you remove it. Folders of a box cannot be mounted: use named volumes.') }}</p>
				<b-message v-if="error" class="mb-3" role="alert" size="is-small" type="is-danger">{{ error }}</b-message>
				<div v-if="refused.length" class="mb-3" role="alert">
					<p class="has-text-danger mb-1">{{ $t('The file asks for what a service of the cluster cannot do:') }}</p>
					<table class="table is-narrow is-fullwidth swarm-stack-table">
						<thead><tr><th>{{ $t('Key') }}</th><th>{{ $t('Service') }}</th><th>{{ $t('Why') }}</th></tr></thead>
						<tbody>
							<tr v-for="(row, i) in refused" :key="i"><td><code>{{ row.key }}</code></td><td>{{ row.service || '—' }}</td><td>{{ row.why }}</td></tr>
						</tbody>
					</table>
				</div>
				<b-field :label="$t('Name')" :message="problem?.field === 'name' ? $t(problem.text) : ''" :type="problem?.field === 'name' ? 'is-danger' : ''">
					<b-input v-model="name" maxlength="63" placeholder="shop" />
				</b-field>
				<b-field :label="$t('Stack file')" :message="problem?.field === 'file' ? $t(problem.text) : ''" :type="problem?.field === 'file' ? 'is-danger' : ''">
					<b-input v-model="file" class="swarm-stack-file" placeholder="services:" rows="12" spellcheck="false" type="textarea" />
				</b-field>
			</template>

			<template v-else>
				<p class="mb-3 has-text-success" role="status">{{ $t('The stack {name} is deployed: {services}', { name: result.name, services: (result.services || []).join(', ') }) }}</p>
				<template v-if="result.ignored?.length">
					<p class="mb-1">{{ $t('Left out, as Swarm does:') }}</p>
					<table class="table is-narrow is-fullwidth swarm-stack-table mb-3">
						<thead><tr><th>{{ $t('Key') }}</th><th>{{ $t('Service') }}</th><th>{{ $t('Why') }}</th></tr></thead>
						<tbody>
							<tr v-for="(row, i) in result.ignored" :key="i"><td><code>{{ row.key }}</code></td><td>{{ row.service || '—' }}</td><td>{{ row.why }}</td></tr>
						</tbody>
					</table>
				</template>
				<template v-if="result.variables?.length">
					<p class="mb-1 has-text-warning">{{ $t('The file reads these variables, and none is given: each is empty, or the default the file sets.') }}</p>
					<p><code v-for="v in result.variables" :key="v" class="mr-2">{{ v }}</code></p>
				</template>
			</template>
		</section>

		<footer class="modal-card-foot is-flex is-justify-content-flex-end">
			<template v-if="!result">
				<b-button :label="$t('Cancel')" rounded @click="$emit('close')" />
				<b-button :label="$t('Deploy')" :loading="busy" rounded type="is-primary" @click="submit" />
			</template>
			<b-button v-else :label="$t('Close')" rounded type="is-primary" @click="$emit('close')" />
		</footer>
	</div>
</template>

<script>
import { serviceRefusal, stackProblem } from './swarmServiceData'

export default {
	name: 'SwarmStackDialog',
	props: {
		// (name, file) => Promise of { name, services, ignored, variables }: the call, which the section owns
		deploy: { type: Function, required: true },
	},
	emits: ['close'],
	data() {
		return { name: '', file: '', problem: null, error: '', refused: [], result: null, busy: false }
	},
	methods: {
		async submit() {
			// Buefy's loading does not disable the button: a second Enter would send twice
			if (this.busy) {
				return
			}
			this.problem = stackProblem(this.name, this.file)
			if (this.problem) {
				return
			}
			this.busy = true
			this.error = ''
			this.refused = []
			try {
				this.result = (await this.deploy(this.name.trim(), this.file)) || { name: this.name.trim() }
			} catch (e) {
				const refused = e?.response?.data?.data?.refused
				if (e?.response?.status === 400 && Array.isArray(refused) && refused.length) {
					this.refused = refused
				} else {
					this.error = serviceRefusal(e, this.$t)
				}
			} finally {
				this.busy = false
			}
		},
	},
}
</script>

<style lang="scss" scoped>
.swarm-stack-file :deep(textarea) {
	min-height: 14rem;
	font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
	font-size: 0.8125rem;
}

.swarm-stack-table {
	background: transparent;
	font-size: 0.8125rem;

	td {
		overflow-wrap: anywhere;
	}
}
</style>
