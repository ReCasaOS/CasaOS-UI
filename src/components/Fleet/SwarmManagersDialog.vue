<template>
	<!-- none, or exactly two boxes, are managers beside the master: three managers keep the cluster when one is lost -->
	<div class="modal-card swarm-managers-dialog">
		<header class="modal-card-head">
			<h3 class="title is-header mb-0">{{ $t('Managers of the cluster') }}</h3>
		</header>

		<section class="modal-card-body">
			<p class="mb-3">{{ $t('The master is always a manager. Choose none, or exactly two more boxes: three managers keep the cluster running when one of them is lost.') }}</p>
			<b-message v-if="error" class="mb-3" size="is-small" type="is-danger">{{ error }}</b-message>
			<p v-if="!candidates.length" class="has-text-full-03">{{ $t('No box is ready to be a manager yet') }}</p>
			<div v-for="box in candidates" :key="box.id" class="mb-2">
				<b-checkbox v-model="chosen" :native-value="box.id">{{ box.name }}</b-checkbox>
			</div>
			<p v-if="!valid" class="help is-danger">{{ $t('Choose none, or exactly two') }}</p>
		</section>

		<footer class="modal-card-foot is-flex is-justify-content-flex-end">
			<b-button :label="$t('Cancel')" rounded @click="$emit('close')" />
			<b-button :disabled="!valid || !changed" :label="$t('Save')" :loading="busy" rounded type="is-primary" @click="confirm" />
		</footer>
	</div>
</template>

<script>
import { managersValid, refusalText } from './swarmData'

export default {
	name: 'SwarmManagersDialog',
	props: {
		// the boxes that can be one: ready nodes beside the master
		candidates: { type: Array, default: () => [] },
		// the ids that are managers now
		current: { type: Array, default: () => [] },
		save: { type: Function, required: true },
	},
	emits: ['close'],
	data() {
		return { chosen: [...this.current], error: '', busy: false }
	},
	computed: {
		valid() {
			return managersValid(this.chosen)
		},
		changed() {
			return this.chosen.length !== this.current.length || this.chosen.some(id => !this.current.includes(id))
		},
	},
	methods: {
		confirm() {
			this.$buefy.dialog.confirm({
				title: this.chosen.length ? this.$t('Make these boxes managers?') : this.$t('Make the master the only manager?'),
				message: this.chosen.length
					? this.$t('A manager can act on every box of the cluster, this one included, and keeps a copy of its state. Choose boxes you trust as much as the master.')
					: this.$t('The boxes that are managers become workers again.'),
				type: 'is-warning',
				hasIcon: true,
				confirmText: this.$t('Save'),
				cancelText: this.$t('Cancel'),
				focusOn: 'cancel',
				onConfirm: () => this.submit(),
			})
		},
		async submit() {
			this.busy = true
			this.error = ''
			try {
				await this.save(this.chosen)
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
