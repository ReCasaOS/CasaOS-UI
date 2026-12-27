<template>
	<!-- the free labels of a node (what a service later places by); the labels ReCasaOS sets are shown, not editable -->
	<div class="modal-card swarm-labels-dialog">
		<header class="modal-card-head">
			<h3 class="title is-header mb-0">{{ $t('Labels of {name}', { name }) }}</h3>
		</header>

		<section class="modal-card-body">
			<b-message v-if="error" class="mb-3" size="is-small" type="is-danger">{{ error }}</b-message>

			<div v-for="(row, i) in rows" :key="row.id" class="swarm-label-row">
				<b-field :message="problem?.index === i && problem.field === 'key' ? $t(problem.text) : ''" :type="problem?.index === i && problem.field === 'key' ? 'is-danger' : ''">
					<b-input v-model="row.key" :aria-label="$t('Label name')" :placeholder="$t('Name')" maxlength="64" />
				</b-field>
				<b-field :message="problem?.index === i && problem.field === 'value' ? $t(problem.text) : ''" :type="problem?.index === i && problem.field === 'value' ? 'is-danger' : ''">
					<b-input v-model="row.value" :aria-label="$t('Label value')" :placeholder="$t('Value')" />
				</b-field>
				<button :aria-label="$t('Remove')" class="fleet-icon-button" type="button" @click="rows.splice(i, 1)">
					<b-icon icon="close-outline" pack="casa" />
				</button>
			</div>
			<p v-if="problem?.field === 'count'" class="help is-danger">{{ $t(problem.text) }}</p>
			<b-button class="mb-3" rounded size="is-small" @click="add">{{ $t('Add a label') }}</b-button>

			<template v-if="systemRows.length">
				<p class="has-text-full-03 is-size-7 mb-1">{{ $t('Set by ReCasaOS') }}</p>
				<dl class="swarm-system">
					<template v-for="[key, value] in systemRows" :key="key">
						<dt>{{ key }}</dt>
						<dd>{{ value }}</dd>
					</template>
				</dl>
			</template>
		</section>

		<footer class="modal-card-foot is-flex is-justify-content-flex-end">
			<b-button :label="$t('Cancel')" rounded @click="$emit('close')" />
			<b-button :label="$t('Save')" :loading="busy" rounded type="is-primary" @click="submit" />
		</footer>
	</div>
</template>

<script>
import { checkLabels, refusalText } from './swarmData'

let next = 0

export default {
	name: 'SwarmLabelsDialog',
	props: {
		name: { type: String, default: '' },
		// the node's labels as the master read them
		labels: { type: Object, default: () => ({}) },
		system: { type: Object, default: () => ({}) },
		// (labels) => Promise: the call, which the card owns
		save: { type: Function, required: true },
	},
	emits: ['close'],
	data() {
		return {
			rows: Object.entries(this.labels).map(([key, value]) => ({ id: next++, key, value })),
			problem: null,
			error: '',
			busy: false,
		}
	},
	computed: {
		systemRows() {
			return Object.entries(this.system)
		},
	},
	methods: {
		add() {
			this.rows.push({ id: next++, key: '', value: '' })
		},
		async submit() {
			const checked = checkLabels(this.rows)
			this.problem = checked.problem || null
			if (checked.problem) {
				return
			}
			this.busy = true
			this.error = ''
			try {
				await this.save(checked.labels)
				this.$emit('close')
			} catch (e) {
				this.error = refusalText(e, this.$t)
			} finally {
				this.busy = false
			}
		},
	},
}
</script>

<style lang="scss" scoped>
.swarm-label-row {
	display: grid;
	grid-template-columns: 1fr 1fr auto;
	gap: 0.5rem;
	align-items: start;
	margin-bottom: 0.5rem;
}

.swarm-system {
	display: grid;
	grid-template-columns: max-content 1fr;
	gap: 0.25rem 1rem;
	margin: 0;
	font-size: 0.8125rem;

	dd {
		margin: 0;
		overflow-wrap: anywhere;
	}
}
</style>
