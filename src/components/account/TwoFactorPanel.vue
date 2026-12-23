<template>
	<div class="two-factor">
		<!-- where the setup stands: three steps, none to turn it off -->
		<ol v-if="stepIndex >= 0" class="_steps mb-3">
			<li v-for="(label, index) in stepLabels" :key="label" :aria-current="index === stepIndex ? 'step' : null" :class="{ 'is-current': index === stepIndex, 'is-done': index < stepIndex }" class="is-size-7">
				<span class="_mark" aria-hidden="true">{{ index < stepIndex ? '✓' : index + 1 }}</span>
				<span>{{ $t(label) }}</span>
			</li>
		</ol>
		<template v-if="step === 'password'">
			<p class="has-text-emphasis-04 has-text-gray-font mb-3">
				{{ $t('Confirm your password to start setting up two-factor authentication.') }}
			</p>
			<ConfirmIdentity v-model="password" @confirmed="token => setup({ confirmation: token })" @submit="setup()" />
			<p v-if="error" class="has-text-danger is-size-7 mb-3">
				{{ error }}
			</p>
			<b-button :label="$t('Continue')" :loading="busy" expanded rounded type="is-dark" @click.stop="setup()" />
		</template>

		<template v-else-if="step === 'qr'">
			<p class="has-text-emphasis-04 has-text-gray-font mb-3">
				{{ $t('Scan this QR code with your authenticator app, then enter the 6-digit code it shows.') }}
			</p>
			<!-- the code and, beside it, the key for who cannot scan; one under the other when there is no room -->
			<div class="_scan mb-3">
				<img :src="qr" :alt="$t('QR code for your authenticator app')" class="qr" width="192" height="192">
				<div class="_key">
					<p class="has-text-emphasis-04 has-text-gray-font mb-1">
						{{ $t("Can't scan? Enter this key instead") }}
					</p>
					<pre class="secret mb-2">{{ secret }}</pre>
					<b-button :label="$t('Copy')" rounded size="is-small" @click="copyText(secret)" />
				</div>
			</div>
			<b-field :message="error" :type="{ 'is-danger': error }" class="mb-3 has-text-light">
				<b-input v-model="code" :has-counter="false" :placeholder="$t('Authentication code')" autocomplete="one-time-code" autofocus inputmode="numeric" maxlength="6" @keyup.enter="enable" />
			</b-field>
			<b-button :label="$t('Enable')" :loading="busy" expanded rounded type="is-dark" @click.stop="enable" />
		</template>

		<template v-else-if="step === 'codes'">
			<p class="has-text-emphasis-04 has-text-gray-font mb-3">
				{{ $t('Two-factor authentication is on. Save these recovery codes somewhere safe: each one signs you in once if you lose your authenticator app, and they will not be shown again.') }}
			</p>
			<pre class="secret mb-3">{{ recoveryCodes.join('\n') }}</pre>
			<div class="is-flex">
				<b-button :label="$t('Copy')" class="mr-2" rounded @click="copyText(recoveryCodes.join('\n'))" />
				<b-button :label="$t('I have saved these codes')" expanded rounded type="is-dark" @click.stop="$emit('done')" />
			</div>
		</template>

		<template v-else>
			<p class="has-text-emphasis-04 has-text-gray-font mb-3">
				{{ $t('Two-factor authentication is on. Confirm your password to turn it off; your recovery codes will stop working.') }}
			</p>
			<b-field v-if="useCode" :message="error" :type="{ 'is-danger': error }" class="mb-2 has-text-light">
				<b-input v-model="code" :has-counter="false" :placeholder="$t('Authentication code')" autocomplete="one-time-code" autofocus inputmode="numeric" maxlength="6" @keyup.enter="disable()" />
			</b-field>
			<template v-else>
				<ConfirmIdentity v-model="password" @confirmed="token => disable({ confirmation: token })" @submit="disable()" />
				<p v-if="error" class="has-text-danger is-size-7 mb-2">
					{{ error }}
				</p>
			</template>
			<a class="is-size-7" @click="toggleFactor">{{ useCode ? $t('Use your password instead') : $t('Use a code from your app instead') }}</a>
			<b-button :label="$t('Disable')" :loading="busy" class="mt-3" expanded rounded type="is-danger" @click.stop="disable()" />
		</template>
	</div>
</template>

<script>
import copy from 'clipboard-copy'
import { getRefreshToken } from '@/service/session'
import ConfirmIdentity from './ConfirmIdentity.vue'

export default {
	name: 'TwoFactorPanel',
	components: { ConfirmIdentity },
	emits: ['change', 'done', 'token'],
	data() {
		return {
			step: this.$store.state.user.totp_enabled ? 'disable' : 'password',
			password: '',
			code: '',
			useCode: false,
			secret: '',
			qr: '',
			recoveryCodes: [],
			error: '',
			busy: false,
		}
	},
	mounted() {
		this.focusInput()
	},
	computed: {
		// the three steps of the setup, as text keys; turning it off has no steps
		stepLabels() {
			return ['Password', 'QR code', 'Recovery codes']
		},
		stepIndex() {
			return ['password', 'qr', 'codes'].indexOf(this.step)
		},
	},
	methods: {
		// A field swapped in after a click never gets the browser's autofocus.
		focusInput() {
			this.$nextTick(() => {
				const input = this.$el.querySelector('input')
				if (input)
					input.focus()
			})
		},
		toggleFactor() {
			this.useCode = !this.useCode
			this.code = ''
			this.password = ''
			this.error = ''
			this.focusInput()
		},
		async setup(proof = { password: this.password }) {
			if (!(proof.password || proof.confirmation)) {
				return
			}
			this.busy = true
			try {
				const res = await this.$api.users.setup2FA(proof)
				// Lazy: the QR encoder is only needed on this screen.
				const { toDataURL } = await import('qrcode')
				this.qr = await toDataURL(res.data.data.otpauth_url, { margin: 4, width: 192 })
				this.secret = res.data.data.secret
				this.password = ''
				this.error = ''
				this.step = 'qr'
				this.focusInput()
			} catch (err) {
				this.fail(err)
			}
			this.busy = false
		},
		async enable() {
			if (!this.code) {
				return
			}
			this.busy = true
			const from = getRefreshToken()
			try {
				const res = await this.$api.users.enable2FA({ code: this.code })
				this.recoveryCodes = res.data.data.recovery_codes
				this.handOn(res, from)
				this.error = ''
				this.$emit('change', true)
				this.step = 'codes'
			} catch (err) {
				// 10017: the pending secret is gone (a password login in between), start again.
				if (this.fail(err) === 10017) {
					this.step = 'password'
					this.focusInput()
				}
			}
			this.code = ''
			this.busy = false
		},
		async disable(proof = this.useCode ? { code: this.code } : { password: this.password }) {
			if (!(proof.code || proof.password || proof.confirmation)) {
				return
			}
			this.busy = true
			const from = getRefreshToken()
			try {
				const res = await this.$api.users.disable2FA(proof)
				this.handOn(res, from)
				this.$emit('change', false)
				this.$emit('done')
			} catch (err) {
				// 10017: it was not on any more.
				if (this.fail(err) === 10017) {
					this.$emit('change', false)
					this.$emit('done')
				}
			}
			this.busy = false
		},
		// Turning the second factor on or off ends the other sessions, and this one goes on
		// with the tokens of the answer. An older user service answers with none.
		handOn(res, from) {
			const token = res?.data?.data?.token
			if (token) {
				this.$emit('token', token, from)
			}
		},
		fail(err) {
			this.error = err.response?.data?.message || err.message
			return err.response?.data?.success
		},
		copyText(value) {
			copy(value)
			this.$buefy.toast.open({
				message: this.$t('Copied to clipboard'),
				type: 'is-success',
			})
		},
	},
}
</script>

<style lang="scss" scoped>
._steps {
	display: flex;
	flex-wrap: wrap;
	gap: 0.375rem 0.875rem;
	margin: 0;
	list-style: none;
	color: var(--casa-text-secondary);

	li {
		display: flex;
		align-items: center;
		gap: 0.375rem;
	}

	._mark {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 1.375rem;
		height: 1.375rem;
		border-radius: 50%;
		background: var(--casa-hover-tint);
		font-weight: 600;
	}

	.is-current {
		color: var(--casa-text-strong);
		font-weight: 600;

		._mark {
			background: var(--casa-accent);
			color: var(--casa-on-accent);
		}
	}

	.is-done ._mark {
		background: rgba($success, 0.16);
		color: $success;
	}
}

._scan {
	display: flex;
	flex-wrap: wrap;
	align-items: flex-start;
	justify-content: center;
	gap: 0.75rem;
}

._key {
	flex: 1 1 8rem;
	min-width: 0;
}

// Bulma caps any image inside a .navbar-item at 1.75rem, and the account panel
// is rendered in the top bar's dropdown: that squashed the QR to a 192x28 band.
// max-height: none lets width="192" and Bulma's height: auto keep it 1:1 square;
// max-width: 100% still shrinks it, squarely, on a narrow window.
.qr {
	max-height: none;
	image-rendering: pixelated;
}

.secret {
	user-select: all;
	white-space: pre-wrap;
	word-break: break-all;
}
</style>
