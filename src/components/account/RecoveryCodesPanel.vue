<template>
	<div class="recovery-codes-panel">
		<RecoveryCodesList v-if="codes" :codes="codes" @done="$emit('done')" />
		<template v-else>
			<ConfirmIdentity v-model="password" @confirmed="token => regenerate({ confirmation: token })" @submit="regenerate({ password })" />
			<p v-if="error" class="has-text-danger is-size-7 mb-3">
				{{ error }}
			</p>
			<b-button v-if="hasPassword" :label="$t('Continue')" :loading="busy" expanded rounded type="is-dark" @click.stop="regenerate({ password })" />
		</template>
	</div>
</template>

<script>
import ConfirmIdentity from './ConfirmIdentity.vue'
import RecoveryCodesList from './RecoveryCodesList.vue'

export default {
	name: 'RecoveryCodesPanel',
	components: { ConfirmIdentity, RecoveryCodesList },
	emits: ['done'],
	data() {
		return { password: '', codes: null, error: '', busy: false }
	},
	computed: {
		// an old saved user has no has_password: it has one
		hasPassword() {
			return this.$store.state.user?.has_password !== false
		},
	},
	methods: {
		async regenerate(proof) {
			// Enter is not stopped by :loading, only clicks are
			if (this.busy || !(proof.password || proof.confirmation)) {
				return
			}
			this.busy = true
			this.error = ''
			try {
				const res = await this.$api.users.newRecoveryCodes(proof)
				this.codes = res.data.data.recovery_codes
				this.password = ''
			} catch (err) {
				this.error = err.response?.data?.message || err.message
			}
			this.busy = false
		},
	},
}
</script>

<style lang="scss" scoped>
.recovery-codes-panel {
	white-space: normal;
}
</style>
