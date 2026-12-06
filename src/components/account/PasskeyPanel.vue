<template>
	<div class="passkey-panel">
		<template v-if="step === 'password'">
			<p class="has-text-emphasis-04 has-text-gray-font mb-3">
				{{ target ? (hasPassword ? $t('Confirm your password to delete this passkey. This signs out your other sessions. One already open keeps working for up to 3 hours.') : $t('Confirm to delete this passkey. This signs out your other sessions. One already open keeps working for up to 3 hours.')) : (hasPassword ? $t('Confirm your password to add a passkey.') : $t('Confirm to add a passkey.')) }}
			</p>
			<ConfirmIdentity v-model="password" @confirmed="token => act({ confirmation: token })" @submit="confirm" />
			<p v-if="error" class="has-text-danger is-size-7 mb-3">
				{{ error }}
			</p>
			<div class="is-flex">
				<b-button :label="$t('Cancel')" class="mr-2" rounded @click.stop="backToList" />
				<b-button v-if="hasPassword" :label="target ? $t('Delete') : $t('Continue')" :loading="busy" :type="target ? 'is-danger' : 'is-dark'" expanded rounded @click.stop="confirm" />
			</div>
		</template>

		<template v-else-if="step === 'name'">
			<p class="has-text-emphasis-04 has-text-gray-font mb-3">
				{{ $t('Name this passkey so you can tell it from the others.') }}
			</p>
			<b-field :message="error" :type="{ 'is-danger': error }" class="mb-3 has-text-light">
				<b-input v-model="name" :placeholder="$t('Name')" autofocus maxlength="64" @keyup.enter="finish" />
			</b-field>
			<div class="is-flex">
				<b-button :label="$t('Cancel')" class="mr-2" rounded @click.stop="backToList" />
				<b-button :label="$t('Save')" :loading="busy" expanded rounded type="is-dark" @click.stop="finish" />
			</div>
		</template>

		<template v-else>
			<p v-if="unavailable" class="has-text-emphasis-04 has-text-gray-font mb-3 _unavailable">
				{{ unavailable === 'unsupported' ? $t('This browser cannot use passkeys. Open ReCasaOS in a recent browser to add one.') : $t('Passkeys need an https:// address with a domain name. Open ReCasaOS at that address to add one.') }}
			</p>
			<p v-else class="is-size-7 _has-text-gray mb-3 _scope">
				{{ $t('A passkey signs in through {origin} only.', { origin }) }}
			</p>
			<p v-if="error" class="has-text-danger mb-3">
				{{ error }}
			</p>
			<p v-if="!passkeys.length" class="_has-text-gray mb-3">
				{{ $t('No passkeys') }}
			</p>
			<div v-for="p in passkeys" :key="p.id" class="_row account-item passkey-item mb-2">
				<span class="_tile is-plain _small" aria-hidden="true"><b-icon icon="key-outline" size="is-small" /></span>
				<div class="_grow">
					<template v-if="renaming === p.id">
						<b-input v-model="newName" maxlength="64" size="is-small" @keyup.enter="rename(p)" />
					</template>
					<template v-else>
						<p class="has-text-weight-medium">{{ p.name }}</p>
						<p class="is-size-7 _has-text-gray">{{ $t('Created {date}', { date: day(p.created_at) }) }} · {{ p.last_used_at ? $t('Passkey last used {date}', { date: day(p.last_used_at) }) : $t('Passkey never used') }}</p>
						<p v-if="p.rp_id !== domain" class="is-size-7 _has-text-gray">{{ $t('Works on {domain}', { domain: p.rp_id }) }}</p>
					</template>
				</div>
				<template v-if="renaming === p.id">
					<b-button :label="$t('Save')" :loading="busy" class="mr-1" rounded size="is-small" @click.stop="rename(p)" />
					<b-button :label="$t('Cancel')" rounded size="is-small" @click.stop="renaming = null" />
				</template>
				<template v-else>
					<b-button :label="$t('Rename')" class="mr-1" rounded size="is-small" @click.stop="startRename(p)" />
					<b-button v-if="!lastOfPasswordless" :label="$t('Delete')" rounded size="is-small" type="is-danger is-light" @click.stop="askDelete(p)" />
				</template>
			</div>
			<p v-if="lastOfPasswordless" class="is-size-7 _has-text-gray mb-3 _last-passkey">
				{{ $t('Set a password first: this is the last passkey of an account without a password.') }}
			</p>
			<b-button v-if="!unavailable" :label="$t('Add a passkey')" :loading="busy" expanded rounded type="is-dark" @click.stop="startAdd" />
		</template>
	</div>
</template>

<script>
import { createPasskey, isBrowserError, isCancel, passkeyUnavailable } from '@/service/passkey'
import ConfirmIdentity from './ConfirmIdentity.vue'

export default {
	name: 'PasskeyPanel',
	components: { ConfirmIdentity },
	emits: ['change', 'token'],
	data() {
		return {
			step: 'list',
			passkeys: [],
			// the passkey being deleted; null when the password is asked to add one
			target: null,
			password: '',
			name: '',
			renaming: null,
			newName: '',
			ceremony: '',
			credential: null,
			error: '',
			busy: false,
		}
	},
	computed: {
		// an old saved user has no has_password: it has one
		hasPassword() {
			return this.$store.state.user?.has_password !== false
		},
		// its delete is refused (10024) once the confirmation is spent: on an IP page, a recovery code
		lastOfPasswordless() {
			return !this.hasPassword && this.passkeys.length === 1
		},
		unavailable() {
			return passkeyUnavailable()
		},
		domain() {
			return window.location.hostname
		},
		origin() {
			return window.location.origin
		},
	},
	mounted() {
		this.load()
	},
	methods: {
		async load() {
			try {
				const res = await this.$api.users.passkeys()
				this.passkeys = res.data.data || []
				this.$emit('change', this.passkeys.length)
			} catch (err) {
				this.fail(err)
			}
		},
		day(time) {
			const d = new Date(time)
			return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(this.$i18n.locale.replace('_', '-'))
		},
		focusInput() {
			this.$nextTick(() => this.$el.querySelector('input')?.focus())
		},
		backToList() {
			this.step = 'list'
			this.target = null
			this.password = ''
			this.error = ''
			this.ceremony = ''
			this.credential = null
		},
		startAdd() {
			this.target = null
			this.error = ''
			this.step = 'password'
			this.focusInput()
		},
		askDelete(p) {
			this.target = p
			this.error = ''
			this.step = 'password'
			this.focusInput()
		},
		confirm() {
			return this.act({ password: this.password })
		},
		act(proof) {
			return this.target ? this.remove(proof) : this.add(proof)
		},
		// password, then the browser's own prompt, then a name; the box hears of it at the end
		async add(proof) {
			// Enter is not stopped by :loading, only clicks are
			if (this.busy || !(proof.password || proof.confirmation)) {
				return
			}
			this.busy = true
			try {
				const begin = await this.$api.users.passkeyRegisterBegin(proof)
				this.ceremony = begin.data.data.ceremony
				this.credential = await createPasskey(begin.data.data.options)
				this.name = `${this.$t('Passkey')} ${this.day(Date.now())}`
				this.password = ''
				this.error = ''
				this.step = 'name'
				this.focusInput()
			} catch (err) {
				// the person closed the browser's prompt: back to the list, nothing to say
				if (isCancel(err)) {
					this.backToList()
				} else if (isBrowserError(err) && err.refused) {
					// the browser would not ask at all, most often over the box's self-signed certificate
					this.backToList()
					this.error = this.$t('Your browser refused passkeys on this page. If the address shows a certificate warning, open ReCasaOS at an address with a trusted certificate.')
				} else {
					this.fail(err)
				}
			}
			this.busy = false
		},
		async finish() {
			if (this.busy || !this.name.trim()) {
				return
			}
			this.busy = true
			try {
				const res = await this.$api.users.passkeyRegisterFinish({ ceremony: this.ceremony, name: this.name.trim(), credential: this.credential })
				this.passkeys = [...this.passkeys, res.data.data]
				this.$emit('change', this.passkeys.length)
				this.credential = null
				this.backToList()
			} catch (err) {
				this.fail(err)
			}
			this.busy = false
		},
		startRename(p) {
			this.renaming = p.id
			this.newName = p.name
			this.error = ''
			this.focusInput()
		},
		async rename(p) {
			if (this.busy || !this.newName.trim()) {
				return
			}
			this.busy = true
			try {
				await this.$api.users.renamePasskey(p.id, { name: this.newName.trim() })
				p.name = this.newName.trim()
				this.renaming = null
				this.error = ''
			} catch (err) {
				this.fail(err)
			}
			this.busy = false
		},
		async remove(proof) {
			if (this.busy || !(proof.password || proof.confirmation)) {
				return
			}
			this.busy = true
			try {
				const res = await this.$api.users.deletePasskey(this.target.id, proof)
				this.passkeys = this.passkeys.filter(p => p.id !== this.target.id)
				this.$emit('change', this.passkeys.length)
				// deleting a way in ends the other sessions; this one goes on with the new pair
				const token = res?.data?.data?.token
				if (token) {
					this.$emit('token', token)
				}
				this.backToList()
			} catch (err) {
				// 10020: it was gone already
				const code = this.fail(err)
				if (code === 10020) {
					this.passkeys = this.passkeys.filter(p => p.id !== this.target.id)
					this.$emit('change', this.passkeys.length)
					this.backToList()
					this.error = ''
				} else if (code === 10024) {
					this.backToList()
					this.error = this.$t('Set a password first: this is the last passkey of an account without a password.')
				}
			}
			this.busy = false
		},
		fail(err) {
			this.error = err.response?.data?.message || err.message
			return err.response?.data?.success
		},
	},
}
</script>

<style lang="scss" scoped>
// The account panel sits in the top bar's dropdown, whose items are nowrap.
.passkey-panel {
	white-space: normal;
}

.passkey-item {
	display: flex;
	align-items: center;
	gap: 0.5rem;
}
</style>
