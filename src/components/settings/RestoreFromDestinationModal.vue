<template>
	<div class="modal-card restore-from-destination touch-targets">
		<header class="modal-card-head has-tile">
			<span class="_tile" aria-hidden="true"><b-icon icon="backup-restore" /></span>
			<div class="_text">
				<h3 class="title is-header">{{ $t('Restore from {name}', { name: destination }) }}</h3>
				<p class="is-size-7 _has-text-gray">
					{{ $t('What this destination holds. An app this box does not run is installed first, from the compose file its backup kept.') }}
				</p>
			</div>
		</header>

		<section class="modal-card-body">
			<b-message v-if="error" class="mb-3" size="is-small" type="is-danger">{{ error }}</b-message>

			<b-loading v-model="isLoading" :is-full-page="false" />

			<p v-if="!isLoading && !error && !held.length" class="_has-text-gray is-size-7">
				{{ $t('This destination holds no backup.') }}
			</p>

			<section v-for="entry in held" :key="entry.app" class="held settings-card has-anatomy">
				<div class="_head">
					<!-- a backup holds no icon of its app: its initial stands for it -->
					<span class="_tile is-plain" aria-hidden="true">
						<b-icon v-if="entry.app === 'casaos-system'" icon="home-outline" />
						<b-icon v-else-if="entry.app === filesApp" icon="file-cog-outline" />
						<b v-else>{{ entry.app.charAt(0).toUpperCase() }}</b>
					</span>
					<div class="_text">
						<p class="_name">{{ titleOf(entry.app) }}</p>
						<p class="_hint">
							{{ entry.stamps.length === 1 ? $t('{count} backup', { count: 1 }) : $t('{count} backups', { count: entry.stamps.length }) }}<template v-if="!entry.installed"> · {{ $t('installed first, then restored') }}</template>
						</p>
					</div>
					<!-- said before the button: a restore of an app that is not here
						installs it, which is a bigger thing than putting files back -->
					<span v-if="entry.installed" class="_chip">{{ $t('Installed here') }}</span>
					<span v-else class="_chip is-warn">{{ $t('Not installed here') }}</span>
				</div>
				<div class="_body">
					<div class="_line">
						<b-select v-model="chosen[entry.app]" class="_grow" expanded size="is-small">
							<option v-for="stamp in entry.stamps" :key="stamp" :value="stamp">{{ when(stamp) }}</option>
						</b-select>
						<!-- the chosen files go back path by path, never all at once over the box -->
						<b-button v-if="entry.app !== filesApp" :loading="restoring === entry.app" rounded size="is-small" type="is-danger"
							@click="confirmRestore(entry)">
							{{ $t('Restore') }}
						</b-button>
						<!-- only an app that is here: putting some files back needs somewhere to put them -->
						<b-button v-if="entry.installed && entry.app !== 'casaos-system' && entry.app !== filesApp" rounded size="is-small" @click="chooseFiles(entry)">
							{{ $t('Choose files…') }}
						</b-button>
						<b-button :aria-label="$t('Delete')" :loading="deleting === entry.app" :title="$t('Delete')"
							icon-left="trash-outline" icon-pack="casa" rounded size="is-small" @click="confirmDelete(entry)" />
					</div>
				</div>
			</section>
		</section>

		<footer class="modal-card-foot is-flex is-justify-content-flex-end">
			<!-- a fresh install after a dead box: the settings, then every app -->
			<b-button v-if="held.some(entry => entry.app === 'casaos-system')" class="mr-auto" rounded type="is-primary" @click="rebuild()">
				{{ $t('Rebuild this box') }}
			</b-button>
			<!-- the same backup taken by a box that stays itself, beside the one it came from -->
			<b-button v-if="held.some(entry => entry.app === 'casaos-system')" rounded @click="rebuild('clone')">
				{{ $t('Clone to this box') }}
			</b-button>
			<b-button rounded @click="$emit('close')">{{ $t('Close') }}</b-button>
		</footer>
	</div>
</template>

<script>
import escape from 'lodash/escape'
import { boxTitle, FILES_APP } from './backupScheduleGroups.js'
import RebuildModal from './RebuildModal.vue'
import RestoreFilesModal from './RestoreFilesModal.vue'

export default {
	name: 'restore-from-destination-modal',
	props: {
		destination: { type: String, required: true },
	},
	emits: ['close'],
	data() {
		return { held: [], chosen: {}, isLoading: false, error: '', restoring: '', deleting: '', filesApp: FILES_APP }
	},
	mounted() {
		this.load()
	},
	methods: {
		async load() {
			this.isLoading = true
			this.error = ''
			try {
				const res = await this.$api.backup.getDestinationRuns(this.destination)
				this.held = res.data.data || []
				// newest first is how the server lists them, so the first is the default
				for (const entry of this.held)
					this.chosen[entry.app] = entry.stamps[0]
			} catch (error) {
				const data = error.response && error.response.data
				this.error = this.$t('The backups on {name} could not be listed: {error}', { name: this.destination, error: (data && data.message) || error.message })
			} finally {
				this.isLoading = false
			}
		},

		titleOf(app) {
			return boxTitle(app, this.$t) || app
		},

		// A stamp is RFC 3339 with the colons swapped for dashes so it can be a
		// folder name; put back, it is a date the browser can render locally.
		when(stamp) {
			const iso = stamp.replace(/^(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})Z$/, '$1T$2:$3:$4Z')
			const date = new Date(iso)

			return Number.isNaN(date.getTime()) ? stamp : date.toLocaleString()
		},

		confirmRestore(entry) {
			const stamp = this.chosen[entry.app]
			let message = entry.installed
				? this.$t('The app will be stopped and its data replaced by the backup taken on {when}. Files added since then are removed. This cannot be undone.', { when: this.when(stamp) })
				: this.$t('{app} is not installed here. It will be installed from the compose file the backup kept, then its data put back from the backup taken on {when}.', { app: entry.app, when: this.when(stamp) })
			if (entry.app === 'casaos-system')
				message = this.$t('Accounts, shares, fleet and settings go back to what they were on {when}. You may have to sign in again.', { when: this.when(stamp) })
			this.$buefy.dialog.confirm({
				title: this.$t('Restore {app} from this backup?', { app: entry.app }),
				message: escape(message),
				confirmText: this.$t('Restore'),
				cancelText: this.$t('Cancel'),
				type: 'is-danger',
				hasIcon: true,
				onConfirm: () => this.restore(entry, stamp),
			})
		},

		rebuild(mode) {
			this.$buefy.modal.open({
				component: RebuildModal,
				hasModalCard: true,
				trapFocus: true,
				canCancel: ['escape'],
				scroll: 'keep',
				animation: 'zoom-in',
				customClass: 'backup-modal',
				props: mode ? { destination: this.destination, mode } : { destination: this.destination },
			})
		},

		chooseFiles(entry) {
			this.$buefy.modal.open({
				component: RestoreFilesModal,
				hasModalCard: true,
				trapFocus: true,
				canCancel: ['escape'],
				scroll: 'keep',
				animation: 'zoom-in',
				customClass: 'backup-modal',
				props: { destination: this.destination, app: entry.app, stamp: this.chosen[entry.app] },
			})
		},

		// A backup gone is gone: nothing here can be walked back either.
		confirmDelete(entry) {
			const stamp = this.chosen[entry.app]
			this.$buefy.dialog.confirm({
				title: this.$t('Delete this backup of {app}?', { app: this.titleOf(entry.app) }),
				message: escape(this.$t('The backup taken on {when} is removed from {name}. This cannot be undone.', { when: this.when(stamp), name: this.destination })),
				confirmText: this.$t('Delete'),
				cancelText: this.$t('Cancel'),
				type: 'is-danger',
				hasIcon: true,
				onConfirm: () => this.remove(entry, stamp),
			})
		},

		async remove(entry, stamp) {
			this.deleting = entry.app
			try {
				await this.$api.backup.deleteRun(this.destination, entry.app, stamp)
				await this.load()
			} catch (error) {
				const data = error.response && error.response.data
				this.$buefy.toast.open({ message: escape((data && data.message) || error.message), type: 'is-danger', duration: 6000 })
			} finally {
				this.deleting = ''
			}
		},

		async restore(entry, stamp) {
			this.restoring = entry.app
			try {
				await this.$api.backup.restore(this.destination, entry.app, stamp)
				this.$buefy.toast.open({
					message: this.$t('Restore started. Its outcome will appear in the History tab.'),
					type: 'is-success',
					duration: 5000,
				})
			} catch (error) {
				const data = error.response && error.response.data
				this.$buefy.toast.open({ message: escape((data && data.message) || error.message), type: 'is-danger', duration: 6000 })
			} finally {
				this.restoring = ''
			}
		},
	},
}
</script>

<style lang="scss" scoped>
.restore-from-destination {
	.modal-card-body {
		min-height: 12rem;
	}

	._line {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
	}
}
</style>
