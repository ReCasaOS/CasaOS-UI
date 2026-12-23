<template>
	<div class="recovery-codes-panel">
		<RecoveryCodesList v-if="codes" :codes="codes" @done="$emit('done')" />
		<template v-else>
			<p class="has-text-emphasis-04 has-text-gray-font mb-3">
				{{ hasPassword ? $t('8 new recovery codes replace the old ones, which stop working.') : $t('8 new recovery codes replace the old ones, which stop working. This signs out your other sessions. One already open keeps working for up to 3 hours.') }}
			</p>
			<ConfirmIdentity v-model="password" @confirmed="token => regenerate({ confirmation: token })" @submit="regenerate({ password })" />
			<p v-if="error" class="has-text-danger is-size-7 mb-3">
				{{ error }}
			</p>
			<b-button v-if="hasPassword" :label="$t('Continue')" :loading="busy" expanded rounded type="is-dark" @click.stop="regenerate({ password })" />
		</template>
	</div>
</template>

<script>
import { getRefreshToken } from '@/service/session'
import ConfirmIdentity from './ConfirmIdentity.vue'
import RecoveryCodesList from './RecoveryCodesList.vue'

export default {
	name: 'RecoveryCodesPanel',
	components: { ConfirmIdentity, RecoveryCodesList },
	// codes: the new codes are on screen, and Back would lose them; token: the pair this session goes on with
	emits: ['done', 'busy', 'codes', 'token'],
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
		// the account window covers its Back button while a request runs: the panel must outlive it
		setBusy(on) {
			this.busy = on
			this.$emit('busy', on)
		},
		async regenerate(proof) {
			// Enter is not stopped by :loading, only clicks are
			if (this.busy || !(proof.password || proof.confirmation)) {
				return
			}
			this.setBusy(true)
			this.error = ''
			const from = getRefreshToken()
			try {
				const res = await this.$api.users.newRecoveryCodes(proof)
				this.codes = res.data.data.recovery_codes
				this.$emit('codes', true)
				// without a password the codes were the password: the other sessions ended, this one too, and goes on with this pair
				if (res.data.data.token) {
					this.$emit('token', res.data.data.token, from)
				}
				this.password = ''
			} catch (err) {
				this.error = err.response?.data?.message || err.message
			}
			this.setBusy(false)
		},
	},
}
</script>
