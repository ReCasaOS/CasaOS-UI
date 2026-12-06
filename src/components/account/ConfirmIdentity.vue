<template>
	<div class="confirm-identity">
		<template v-if="!useCode">
			<b-field v-if="hasPassword && !passkeyOnly" class="mb-2 has-text-light">
				<b-input :model-value="modelValue" :placeholder="$t('Password')" autocomplete="current-password" password-reveal type="password" @keyup.enter="$emit('submit')" @update:model-value="$emit('update:modelValue', $event)" />
			</b-field>
			<b-button v-if="canPasskey" :label="$t('Confirm with a passkey')" :loading="busy" class="mb-2" expanded rounded @click.stop="withPasskey" />
			<a v-if="!hasPassword && !passkeyOnly" class="is-size-7 _use-code" href="#" @click.prevent.stop="useCode = true">{{ $t('Use a recovery code') }}</a>
		</template>
		<template v-else>
			<b-field :message="error" :type="{ 'is-danger': error }" class="mb-2 has-text-light">
				<b-input v-model="code" :placeholder="$t('Recovery code')" autocomplete="off" @keyup.enter="withCode" />
			</b-field>
			<p class="is-size-7 _has-text-gray mb-2">
				{{ $t('The code is used up once confirmed.') }}
			</p>
			<b-button :label="$t('Confirm')" :loading="busy" expanded rounded type="is-dark" @click.stop="withCode" />
		</template>
		<p v-if="error && !useCode" class="has-text-danger is-size-7">
			{{ error }}
		</p>
	</div>
</template>

<script>
import { getPasskey, isCancel, passkeyUnavailable } from '@/service/passkey'

export default {
	name: 'ConfirmIdentity',
	props: {
		modelValue: { type: String, default: '' },
		// only the passkey button: no password field, no recovery code
		passkeyOnly: { type: Boolean, default: false },
	},
	emits: ['update:modelValue', 'submit', 'confirmed'],
	data() {
		return { passkeys: [], useCode: false, code: '', error: '', busy: false }
	},
	computed: {
		// an old saved user has no has_password: it has one
		hasPassword() {
			return this.$store.state.user?.has_password !== false
		},
		canPasskey() {
			const here = window.location.hostname.toLowerCase()
			return passkeyUnavailable() === null && this.passkeys.some(p => p.rp_id === here)
		},
	},
	async mounted() {
		if (!(this.$store.state.user?.passkey_count > 0)) {
			return
		}
		try {
			this.passkeys = (await this.$api.users.passkeys()).data.data || []
		} catch {
			// no passkey button; the password or the code still works
		}
	},
	methods: {
		async withPasskey() {
			if (this.busy) {
				return
			}
			this.busy = true
			this.error = ''
			try {
				const begin = await this.$api.users.confirmPasskeyBegin()
				const { ceremony, options } = begin.data.data
				const credential = await getPasskey(options)
				const res = await this.$api.users.confirmPasskeyFinish({ ceremony, credential })
				this.$emit('confirmed', res.data.data.confirmation)
			} catch (err) {
				// the person closed the browser's prompt: nothing to say
				if (!isCancel(err)) {
					this.fail(err)
				}
			}
			this.busy = false
		},
		async withCode() {
			if (this.busy || !this.code.trim()) {
				return
			}
			this.busy = true
			this.error = ''
			try {
				const res = await this.$api.users.confirmRecoveryCode({ recovery_code: this.code })
				this.$emit('confirmed', res.data.data.confirmation)
			} catch (err) {
				this.fail(err)
			}
			this.busy = false
		},
		fail(err) {
			this.error = err.response?.data?.message || err.message
		},
	},
}
</script>

<style lang="scss" scoped>
.confirm-identity {
	white-space: normal;
}
</style>
