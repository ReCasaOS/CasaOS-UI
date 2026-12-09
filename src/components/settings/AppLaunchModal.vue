<template>
	<div class="modal-card app-launch-modal touch-targets">
		<header class="modal-card-head has-tile">
			<span class="_tile" aria-hidden="true"><b-icon icon="application-outline" /></span>
			<div class="_text">
				<h3 class="title is-header">
					{{ $t('App launching') }}
				</h3>
			</div>
		</header>

		<section class="modal-card-body">
			<section class="settings-card has-anatomy">
				<div class="_body pt-3">
					<b-field class="mb-0">
						<b-switch v-model="inIframe">
							{{ $t('Open apps inside CasaOS') }}
						</b-switch>
					</b-field>

					<p class="is-size-7 _has-text-gray">
						{{ $t('When this is off, every app opens in a new browser tab.') }}
					</p>

					<!-- CasaOS#276: every installed app to a tab at once, the built-in ones still inside -->
					<template v-if="inIframe">
						<b-field class="mb-0 mt-3">
							<b-switch v-model="installedInNewTab" data-installed-new-tab>
								{{ $t('Open installed apps in a new tab') }}
							</b-switch>
						</b-field>

						<p class="is-size-7 _has-text-gray">
							{{ $t('Built-in apps such as Files and the App Store still open inside CasaOS.') }}
						</p>
					</template>
				</div>
			</section>

			<section v-if="inIframe" class="settings-card has-anatomy">
				<div class="_head">
					<p class="_name _text">
						{{ $t('Always open these apps in a new tab:') }}
					</p>
					<span v-if="tickedCount" class="_chip is-info">{{ tickedCount === 1 ? $t('{count} ticked (one)', { count: 1 }) : $t('{count} ticked', { count: tickedCount }) }}</span>
				</div>

				<div class="_body">
					<!-- the dashboard's own apps first: they are always there -->
					<p class="_group">{{ $t('Built-in apps') }}</p>
					<div class="_apps">
						<div v-for="app in builtins" :key="app.id" class="app-launch-modal__row">
							<b-checkbox :model-value="isExcepted(app.id)" @update:model-value="toggleException(app.id)">
								{{ app.title }}
							</b-checkbox>
						</div>
					</div>

					<!-- with every installed app in a tab, ticking one of them would change nothing -->
					<template v-if="!installedInNewTab">
						<p class="_group">{{ $t('Installed apps') }}</p>

						<b-message v-if="loadError" size="is-small" type="is-warning">
							{{ loadError }}
						</b-message>

						<b-loading v-model="isLoading" :is-full-page="false" />

						<div v-if="!isLoading && !loadError && apps.length === 0" class="is-size-7 _has-text-gray">
							{{ $t('No other app is installed yet.') }}
						</div>

						<div class="_apps">
							<div v-for="app in apps" :key="app.id" class="app-launch-modal__row">
								<b-checkbox :model-value="isExcepted(app.id)" @update:model-value="toggleException(app.id)">
									{{ app.title }}
								</b-checkbox>
							</div>
						</div>
					</template>
				</div>
			</section>
		</section>

		<footer class="modal-card-foot is-flex is-justify-content-flex-end">
			<b-button :label="$t('Cancel')" rounded @click="$emit('close')" />
			<b-button :label="$t('Save')" :loading="saving" rounded type="is-primary" @click="save" />
		</footer>
	</div>
</template>

<script>
import { hasFleet } from '@/components/Fleet/entry'
import { hasLogs } from '@/components/Logs/entry'
import { hasVirtualMachines } from '@/components/VirtualMachines/entry'
import { APP_LAUNCH_SERVER_KEY, APP_STORE_LAUNCH_ID, FILES_LAUNCH_ID, FLEET_LAUNCH_ID, LOGS_LAUNCH_ID, STATS_LAUNCH_ID, toServerPreference, VMS_LAUNCH_ID } from '@/mixins/app/appLaunchPreference'

export default {
	name: 'AppLaunchModal',
	data() {
		return {
			inIframe: this.$store.state.appLaunchInIframe,
			exceptions: [...(this.$store.state.appLaunchExceptions || [])],
			installedInNewTab: this.$store.state.appLaunchInstalledNewTab === true,
			saving: false,
			apps: [],
			hasVMs: false,
			logsAvailable: false,
			isMaster: false,
			isLoading: true,
			loadError: '',
		}
	},
	computed: {
		// how many of the apps listed are ticked; an exception kept for an app that is gone is not counted
		tickedCount() {
			return [...this.builtins, ...(this.installedInNewTab ? [] : this.apps)].filter(app => this.isExcepted(app.id)).length
		},
		// the account's own: the dialog is also mounted without the store's getters (its specs), the owner's then
		canWrite() {
			return this.$store.getters.canWrite
		},
		// the cards this account has: the App Store and Files are the owner's, as the grid shows them
		builtins() {
			const builtins = [
				...(this.canWrite ? [{ id: APP_STORE_LAUNCH_ID, title: this.$t('App Store') }, { id: FILES_LAUNCH_ID, title: this.$t('Files') }] : []),
				{ id: STATS_LAUNCH_ID, title: this.$t('Statistics') },
			]
			if (this.logsAvailable) {
				builtins.push({ id: LOGS_LAUNCH_ID, title: this.$t('Logs') })
			}
			if (this.hasVMs) {
				builtins.push({ id: VMS_LAUNCH_ID, title: this.$t('Virtual Machines') })
			}
			if (this.isMaster) {
				builtins.push({ id: FLEET_LAUNCH_ID, title: this.$t('Fleet') })
			}
			return builtins
		},
	},
	async mounted() {
		// only the modules the account reads are asked about; the Fleet card is the owner's (its page goes through the relay)
		if (this.$store.getters.canReadModule('vm')) {
			hasVirtualMachines().then((available) => {
				this.hasVMs = available
			})
		}
		if (this.canWrite) {
			hasFleet().then((master) => {
				this.isMaster = master
			})
		}
		hasLogs().then((available) => {
			this.logsAvailable = available
		})

		try {
			const response = await this.$openAPI.appManagement.compose.myComposeAppList()
			const list = (response && response.data && response.data.data) || {}

			// The endpoint returns a map keyed by app id. Fall back to the key when
			// an entry carries no readable title, so nothing shows up nameless.
			this.apps = Object.keys(list)
				.map(id => ({ id, title: this.titleOf(list[id]) || id }))
				.sort((a, b) => a.title.localeCompare(b.title))
		} catch {
			// The setting itself still works without the list; only the per-app
			// exceptions need it.
			this.loadError = this.$t('The list of installed apps could not be loaded.')
		} finally {
			this.isLoading = false
		}
	},
	methods: {
		titleOf(entry) {
			const title = entry && entry.store_info && entry.store_info.title
			if (!title) {
				return ''
			}

			return title[this.$i18n.locale] || title.en_us || Object.values(title)[0] || ''
		},

		isExcepted(id) {
			return this.exceptions.includes(id)
		},

		toggleException(id) {
			this.exceptions = this.isExcepted(id)
				? this.exceptions.filter(entry => entry !== id)
				: [...this.exceptions, id]
		},

		// this browser first, then the account's copy on the box, so the choice follows the account to its other devices
		async save() {
			this.$store.commit('SET_APP_LAUNCH_IN_IFRAME', this.inIframe)
			this.$store.commit('SET_APP_LAUNCH_EXCEPTIONS', this.exceptions)
			this.$store.commit('SET_APP_LAUNCH_INSTALLED_NEW_TAB', this.installedInNewTab)
			this.saving = true
			let kept = false
			try {
				const res = await this.$api.users.setCustomStorage(APP_LAUNCH_SERVER_KEY, toServerPreference({
					inIframe: this.inIframe,
					exceptions: this.exceptions,
					installedInNewTab: this.installedInNewTab,
				}))
				kept = res && res.data && res.data.success === 200
			} catch {
				kept = false
			}
			this.saving = false
			if (!kept) {
				this.$buefy.toast.open({
					message: this.$t('Saved on this browser only: the box could not keep it for your account.'),
					type: 'is-warning',
					position: 'is-top',
					duration: 5000,
				})
			}
			this.$emit('close')
		},
	},
}
</script>

<style lang="scss" scoped>
.app-launch-modal {
  &__row {
    padding: 0.25rem 0;
  }

  .modal-card-body {
    position: relative;
    min-height: 8rem;
  }

  ._group {
    color: var(--casa-text-secondary);
    font-size: 0.75rem;
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  // as many columns as the window has room for
  ._apps {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(11rem, 1fr));
    gap: 0 1rem;
  }
}
</style>
