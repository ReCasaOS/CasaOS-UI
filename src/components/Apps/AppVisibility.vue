<template>
	<section v-if="isAdmin" class="modal-card-body app-visibility">
		<b-message v-if="error" class="mb-3" size="is-small" type="is-danger">
			{{ error }}
			<b-button v-if="!loaded" class="retry-visibility ml-2" rounded size="is-small" @click="load">
				{{ $t('Try again') }}
			</b-button>
		</b-message>

		<!-- for every account, the admin included; saved at once, apart from the ticks below -->
		<section v-if="loaded && dashboardKnown" class="settings-card has-anatomy">
			<div class="_head">
				<span class="_tile is-plain" aria-hidden="true"><b-icon icon="eye-off-outline" /></span>
				<div class="_text">
					<b-switch v-model="onDashboardHidden" :disabled="savingDashboard" class="hide-from-dashboard" size="is-small" @update:model-value="saveDashboard">
						{{ $t('Hide from the dashboard') }}
					</b-switch>
					<p class="_hint mt-1">
						{{ $t('For every account, yours included. The app keeps running; find it again under the app list.') }}
					</p>
				</div>
			</div>
		</section>

		<section v-if="loaded && !users.length" class="settings-card has-anatomy">
			<div class="_head">
				<p class="no-user-account _text _hint">
					{{ $t('Create an account to hide this app from it.') }}
				</p>
			</div>
		</section>
		<section v-else-if="loaded" class="settings-card has-anatomy">
			<div class="_head">
				<div class="_text">
					<p class="_name">{{ $t('Accounts') }}</p>
					<p v-if="!hidden.length" class="visible-to-all _hint">
						{{ $t('The app is visible to every account.') }}
					</p>
				</div>
				<span v-if="hiddenCount" class="_chip">{{ hiddenCount === 1 ? $t('Hidden for {count} account', { count: 1 }) : $t('Hidden for {count} accounts', { count: hiddenCount }) }}</span>
			</div>
			<div class="_body _accounts">
				<div v-for="u in users" :key="u.id" class="_row">
					<span class="_tile is-plain _small" aria-hidden="true">{{ u.username.charAt(0).toUpperCase() }}</span>
					<b-checkbox v-model="hidden" :native-value="u.id">
						{{ $t('Hidden for {name}', { name: u.username }) }}
					</b-checkbox>
				</div>
			</div>
		</section>
		<!-- with no user account left, ids the server still holds can be cleared -->
		<div v-if="loaded && (users.length || hidden.length)" class="is-flex is-justify-content-flex-end">
			<b-button class="save-visibility" :loading="saving" rounded type="is-primary" @click="save">
				{{ $t('Save') }}
			</b-button>
		</div>
	</section>
</template>

<script>
import { listAccounts } from '@/service/accounts'
import { getDashboardHidden, getVisibility, setDashboardHidden, setVisibility } from '@/service/visibility'
import events from '@/events/events'

const sameIds = (a, b) => a.length === b.length && a.every(id => b.includes(id))

export default {
	name: 'AppVisibility',
	props: { appId: { type: String, required: true } },
	emits: ['state'],
	data() {
		// `saved`: the ids the server holds, to tell an unsaved tick from a saved one
		return { users: [], hidden: [], saved: [], loaded: false, saving: false, error: '', onDashboardHidden: false, dashboardKnown: false, savingDashboard: false }
	},
	computed: {
		isAdmin() {
			return this.$store.getters.isAdmin && this.$store.state.roleConfirmed !== false
		},
		isDirty() {
			return this.loaded && !sameIds(this.hidden, this.saved)
		},
		// the ids of accounts that no longer exist are not counted: they have no line here
		hiddenCount() {
			return this.users.filter(u => this.hidden.includes(u.id)).length
		},
	},
	watch: {
		isDirty: {
			handler(isDirty) {
				this.$emit('state', { canApply: false, isApplying: false, isDirty })
			},
			immediate: true,
		},
		isAdmin(is) {
			if (is && !this.loaded) {
				this.load()
			}
		},
	},
	mounted() {
		// the tab is the admin's only; the server refuses anyone else anyway
		if (this.isAdmin) {
			return this.load()
		}
	},
	methods: {
		async load() {
			this.error = ''
			try {
				const [accounts, visibility, dashboard] = await Promise.all([listAccounts(), getVisibility(this.appId),
					// an older app service has no such route: the accounts' ticks still load, without the switch
					getDashboardHidden(this.appId).catch(() => null)])
				this.dashboardKnown = dashboard !== null
				this.onDashboardHidden = dashboard?.data.data?.hidden === true
				this.users = (accounts.data.data || []).filter(a => a.role === 'user')
				this.saved = visibility.data.data?.hidden_for || []
				this.hidden = [...this.saved]
				this.loaded = true
			} catch {
				this.error = this.$t('The visibility could not be read')
			}
		},
		async saveDashboard(hidden) {
			this.savingDashboard = true
			this.error = ''
			try {
				this.onDashboardHidden = (await setDashboardHidden(this.appId, hidden)).data.data?.hidden === true
				// the tile leaves, or comes back, without a page reload
				this.$EventBus.$emit(events.RELOAD_APP_LIST)
			} catch {
				this.onDashboardHidden = !hidden
				this.error = this.$t('The visibility could not be saved')
			} finally {
				this.savingDashboard = false
			}
		},
		async save() {
			if (this.saving) {
				return
			}
			this.saving = true
			this.error = ''
			const asked = [...this.hidden]
			const sent = asked.filter(id => this.users.some(u => u.id === id)).sort((a, b) => a - b)
			try {
				const answer = (await setVisibility(this.appId, sent)).data.data?.hidden_for || []
				this.saved = answer
				// ticks changed while the save was on its way stay as they are
				if (sameIds(this.hidden, asked)) {
					this.hidden = [...answer]
				}
			} catch {
				this.error = this.$t('The visibility could not be saved')
			} finally {
				this.saving = false
			}
		},
	},
}
</script>

<style lang="scss" scoped>
// one account per line, the card's rule between them
._accounts {
	gap: 0;
	padding-top: 0;
	padding-bottom: 0.25rem;
}

// an account's initial: a tile smaller than a card's
._accounts ._tile._small {
	width: 2rem;
	height: 2rem;
	border-radius: 0.625rem;
	font-size: 0.8125rem;
	font-weight: 600;
}
</style>
