<template>
	<div class="modal-card registries-modal touch-targets">
		<header class="modal-card-head">
			<h3 class="title is-header">
				{{ $t('Private registries') }}
			</h3>
		</header>

		<section class="modal-card-body">
			<p class="settings-intro mb-3">
				{{ $t('The registries this box signs in to, to pull the images of apps that are not public. The box tries the login before it keeps it. The next pull uses it.') }}
			</p>

			<b-message v-if="error" class="mb-3" data-registries-error size="is-small" type="is-danger">
				{{ error }}
			</b-message>

			<template v-if="loaded">
				<p v-if="!rows.length && !editing" class="is-size-7 mb-3" data-registries-none>
					{{ $t('No private registry yet.') }}
				</p>
				<!-- a registry and a user name are text someone typed: text only, never markup -->
				<div v-for="row in rows" :key="row.server" :data-registry="row.server" class="settings-card is-flex is-flex-wrap-wrap is-align-items-center is-gap-1">
					<div class="registry-text is-flex-grow-1">
						<div class="has-text-weight-semibold registry-name" data-registry-name>
							{{ row.name }}
						</div>
						<div class="is-size-7 _has-text-gray" data-registry-user>
							{{ row.username }}
						</div>
					</div>
					<b-button :aria-label="$t('Delete {name}', { name: row.name })" :disabled="busy" data-registry-delete rounded size="is-small" type="is-danger" @click="remove(row)">
						{{ $t('Delete') }}
					</b-button>
				</div>

				<form v-if="editing" class="settings-card" data-registries-form @submit.prevent="save">
					<b-field :label="$t('Registry')" :message="serverMessage" :type="tried && !serverOk ? 'is-danger' : ''">
						<b-input v-model="editing.server" :disabled="busy" autocomplete="off" data-registries-server placeholder="ghcr.io" spellcheck="false" />
					</b-field>
					<b-field :label="$t('User name')" :message="tried && !userOk ? $t('Give the user name.') : ''" :type="tried && !userOk ? 'is-danger' : ''">
						<b-input v-model="editing.username" :disabled="busy" autocomplete="off" data-registries-user spellcheck="false" />
					</b-field>
					<b-field :label="$t('Password or token')" :message="tried && !passwordOk ? $t('Give the password or the token.') : ''" :type="tried && !passwordOk ? 'is-danger' : ''">
						<b-input v-model="editing.password" :disabled="busy" autocomplete="new-password" data-registries-password password-reveal spellcheck="false" type="password" />
					</b-field>
					<div class="is-flex is-flex-wrap-wrap is-gap-1">
						<b-button :disabled="busy" :label="$t('Sign in')" :loading="busy" data-registries-save native-type="submit" rounded type="is-primary" />
						<b-button :disabled="busy" :label="$t('Cancel')" data-registries-cancel rounded @click="editing = null" />
					</div>
				</form>
				<b-button v-else :disabled="busy" class="mt-3" data-registries-add rounded type="is-primary" @click="add">
					{{ $t('Add a registry') }}
				</b-button>
			</template>
			<b-loading :is-full-page="false" :model-value="!loaded && !error" />
		</section>

		<footer class="modal-card-foot is-flex is-justify-content-flex-end">
			<b-button :label="$t('Close')" rounded @click="$emit('close')" />
		</footer>
	</div>
</template>

<script>
import escape from 'lodash/escape'
import { HUB, deleteRegistry, listRegistries, saveRegistry } from '@/service/registries'

export default {
	name: 'RegistriesModal',
	emits: ['close'],
	data() {
		// editing: null, or { server, username, password } while the form is open
		return { loaded: false, list: [], editing: null, tried: false, busy: false, error: '' }
	},
	computed: {
		// Docker Hub is filed under an address nobody types
		rows() {
			return this.list.map(registry => ({ ...registry, name: registry.server === HUB ? 'Docker Hub' : registry.server }))
		},
		// empty is Docker Hub; else a host, with its port when it has one, and nothing a person would not type for one
		serverOk() {
			return /^(?:https?:\/\/)?[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?(?::\d{1,5})?\/?$/i.test(this.editing.server.trim()) || this.editing.server.trim() === ''
		},
		serverMessage() {
			return this.tried && !this.serverOk
				? this.$t('The name of the registry, with its port when it has one: ghcr.io, registry.example.org:5000')
				: this.$t('Leave empty for Docker Hub.')
		},
		userOk() {
			return this.editing.username.trim() !== ''
		},
		passwordOk() {
			return this.editing.password !== ''
		},
	},
	mounted() {
		this.load()
	},
	methods: {
		async load() {
			try {
				this.list = await listRegistries()
				this.loaded = true
			} catch (error) {
				this.error = this.$t('The registries could not be loaded: {error}', { error: error.message })
			}
		},
		add() {
			this.tried = false
			this.error = ''
			this.editing = { server: '', username: '', password: '' }
		},
		save() {
			this.tried = true
			if (!this.serverOk || !this.userOk || !this.passwordOk)
				return
			const login = { server: this.editing.server.trim(), username: this.editing.username.trim(), password: this.editing.password }
			this.apply(async () => {
				await saveRegistry(login)
				// the password leaves the page with the form
				this.editing = null
			}, true)
		},
		remove(row) {
			this.$buefy.dialog.confirm({
				// shown as HTML: a sentence of ours, and the name escaped
				message: this.$t('Forget the login of {name}? The apps that pull from it will not be updated any more.', { name: escape(row.name) }),
				type: 'is-danger',
				confirmText: this.$t('Delete'),
				cancelText: this.$t('Cancel'),
				onConfirm: () => this.apply(() => deleteRegistry(row.server), false),
			})
		},
		// `login`: the change is a sign-in, and a failure is the registry's refusal; the box says why, in its own words
		async apply(change, login) {
			this.busy = true
			this.error = ''
			try {
				await change()
			} catch (error) {
				this.error = login
					? this.$t('Not signed in: {error}', { error: error.message })
					: this.$t('The change could not be saved: {error}', { error: error.message })
				this.busy = false
				return
			}
			this.busy = false
			await this.load()
		},
	},
}
</script>

<style lang="scss" scoped>
.registry-text {
	min-width: 0;
}

// a registry's name is long and has no space: it wraps inside its card
.registry-name {
	overflow-wrap: anywhere;
}
</style>
