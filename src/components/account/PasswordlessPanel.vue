<template>
	<div class="passwordless-panel">
		<template v-if="step === 'codes'">
			<RecoveryCodesList :codes="codes" @done="$emit('done')" />
		</template>

		<template v-else-if="!hasPassword">
			<h4 class="has-text-weight-semibold mb-3">
				{{ $t('Set a password') }}
			</h4>
			<VeeField v-slot="{ errors, meta }" :model-value="password" name="newPassword" rules="required|min:5">
				<b-field :message="errors" :type="{ 'is-danger': errors[0], 'is-success': meta.valid }" class="mb-3 has-text-light">
					<b-input v-model="password" :placeholder="$t('New password')" autocomplete="new-password" password-reveal type="password" />
				</b-field>
			</VeeField>
			<VeeField v-slot="{ errors, meta }" :model-value="again" name="newPasswordAgain" rules="required|confirmed:@newPassword">
				<b-field :message="errors" :type="{ 'is-danger': errors[0], 'is-success': meta.valid }" class="mb-3">
					<b-input v-model="again" :placeholder="$t('Confirm the new password again')" autocomplete="new-password" password-reveal type="password" />
				</b-field>
			</VeeField>
			<ConfirmIdentity v-if="valid" @confirmed="token => setPassword(token)" />
			<p v-if="error" class="has-text-danger is-size-7 mt-2">
				{{ error }}
			</p>
		</template>

		<template v-else>
			<h4 class="has-text-weight-semibold mb-2">
				{{ $t('Sign in without a password') }}
			</h4>
			<p class="has-text-emphasis-04 has-text-gray-font mb-2">
				{{ $t('Your password is erased and two-factor authentication is turned off. From an IP address such as http://192.168.x.x, passkeys cannot work and only a recovery code signs this account in.') }}
			</p>
			<p class="has-text-emphasis-04 has-text-gray-font mb-2">
				{{ $t('Through remote access, the box opens by an IP address: only a recovery code signs this account in there. If you use it often, keep your password.') }}
			</p>
			<template v-if="domains.length">
				<p class="is-size-7 _has-text-gray">
					{{ $t('Your passkeys work at:') }}
				</p>
				<ul class="is-size-7 _has-text-gray mb-2">
					<li v-for="d in domains" :key="d">
						{{ d }}
					</li>
				</ul>
			</template>
			<p class="is-size-7 _has-text-gray mb-3">
				{{ $t('Keep at least two passkeys, on two devices.') }}
			</p>
			<p v-if="error" class="has-text-danger is-size-7 mb-3">
				{{ error }}
			</p>
			<ConfirmIdentity v-if="step === 'confirm'" passkey-only @confirmed="token => goPasswordless(token)" />
			<p v-else-if="unavailable" class="has-text-emphasis-04 has-text-gray-font _unavailable">
				{{ unavailable === 'unsupported' ? $t('This browser cannot use passkeys. Open ReCasaOS in a recent browser to add one.') : $t('Passkeys need an https:// address with a domain name. Open ReCasaOS at that address to add one.') }}
			</p>
			<p v-else-if="!here" class="has-text-emphasis-04 has-text-gray-font _no-passkey-here">
				{{ $t('Add a passkey for this address first.') }}
			</p>
			<b-button v-else :label="$t('Go passwordless')" expanded rounded type="is-dark" @click.stop="step = 'confirm'" />
		</template>
	</div>
</template>

<script>
import { Field as VeeField } from 'vee-validate'
import { passkeyUnavailable } from '@/service/passkey'
import { getRefreshToken } from '@/service/session'
import ConfirmIdentity from './ConfirmIdentity.vue'
import RecoveryCodesList from './RecoveryCodesList.vue'

export default {
	name: 'PasswordlessPanel',
	components: { VeeField, ConfirmIdentity, RecoveryCodesList },
	// token: the pair this session goes on with (the old one is dead); done: the person is finished here
	emits: ['token', 'done', 'busy', 'codes'],
	data() {
		return { step: 'intro', passkeys: [], password: '', again: '', codes: [], error: '', busy: false }
	},
	computed: {
		// an old saved user has no has_password: it has one
		hasPassword() {
			return this.$store.state.user?.has_password !== false
		},
		unavailable() {
			return passkeyUnavailable()
		},
		domains() {
			return [...new Set(this.passkeys.map(p => p.rp_id))]
		},
		here() {
			return this.passkeys.some(p => p.rp_id === window.location.hostname.toLowerCase())
		},
		// the rules of the password form: 5 characters, typed twice
		valid() {
			return this.password.length >= 5 && this.password === this.again
		},
	},
	async mounted() {
		if (!this.hasPassword) {
			return
		}
		try {
			this.passkeys = (await this.$api.users.passkeys()).data.data || []
		} catch (err) {
			this.error = err.response?.data?.message || err.message
		}
	},
	methods: {
		// the account window covers its Back button while a request runs: the panel must outlive it
		setBusy(on) {
			this.busy = on
			this.$emit('busy', on)
		},
		async goPasswordless(confirmation) {
			if (this.busy) {
				return
			}
			this.setBusy(true)
			this.error = ''
			const from = getRefreshToken()
			try {
				const res = await this.$api.users.goPasswordless({ confirmation })
				this.codes = res.data.data.recovery_codes
				this.step = 'codes'
				this.$emit('codes', true)
				// the old pair is dead: it goes up before anything else is asked of the box
				this.$emit('token', res.data.data.token, from)
			} catch (err) {
				this.step = 'intro'
				this.error = err.response?.data?.message || err.message
			}
			this.setBusy(false)
		},
		async setPassword(confirmation) {
			if (this.busy) {
				return
			}
			this.setBusy(true)
			this.error = ''
			const from = getRefreshToken()
			try {
				const res = await this.$api.users.changePassword({ confirmation, password: this.password })
				this.$emit('token', res?.data?.data?.token, from)
				this.$emit('done')
			} catch (err) {
				this.error = err.response?.data?.message || err.message
			}
			this.setBusy(false)
		},
	},
}
</script>
