<template>
	<section class="backup-history settings-card has-anatomy">
		<div class="_head">
			<span class="_tile is-plain" aria-hidden="true"><b-icon icon="history" /></span>
			<div class="_text">
				<p class="_name">{{ $t('History') }}</p>
				<p class="_hint">
					{{ $t('The last few hundred runs, newest first. Failures are kept too — a record that only showed successes would hide a box backing nothing up.') }}
				</p>
			</div>
			<b-button :loading="isLoading" rounded size="is-small" @click="load">{{ $t('Refresh') }}</b-button>
		</div>

		<div v-if="error" class="_body">
			<b-message class="mb-0" size="is-small" type="is-danger">{{ error }}</b-message>
		</div>

		<!-- Destination moves under the app, Copied and Stopped drop out on a phone: the Restore
			button is the last column, and off the screen the table is a list nobody can act on -->
		<b-table v-else :data="runs" :loading="isLoading" :mobile-cards="false" class="is-size-7">
			<b-table-column v-slot="{ row }" :label="$t('App')" field="app">
				<span class="has-text-weight-medium">{{ titleOf(row.app) }}</span>
				<span class="is-hidden-tablet is-block _has-text-gray">{{ row.destination }}</span>
				<span v-if="row.also_stopped?.length" class="is-block _has-text-gray _linked">{{ $t('Also stopped: {apps}', { apps: row.also_stopped.join(', ') }) }}</span>
				<!-- busy with something else, or answering DNS: their log may hold the errors the link is there to avoid -->
				<span v-if="row.not_stopped?.length" class="is-block _has-text-gray _linked">{{ $t('Not stopped by this copy: {apps}', { apps: row.not_stopped.join(', ') }) }}</span>
			</b-table-column>

			<b-table-column v-slot="{ row }" :label="$t('Destination')" cell-class="is-hidden-mobile" field="destination" header-class="is-hidden-mobile">
				{{ row.destination }}
			</b-table-column>

			<b-table-column v-slot="{ row }" :label="$t('When')" field="started_at">
				{{ new Date(row.started_at).toLocaleString() }}
			</b-table-column>

			<b-table-column v-slot="{ row }" :label="$t('Result')" field="error">
				<span v-if="row.restore" class="_chip is-info mr-1">{{ $t('Restore') }}</span>
				<!-- finished, and holds none of the app's data: not a plain success (CasaOS#284) -->
				<template v-if="!row.error && row.warning">
					<span class="_chip is-warn">{{ $t('Done, no data') }}</span>
					<span class="_error has-text-warning-on-scheme" :title="row.warning">{{ row.warning }}</span>
				</template>
				<span v-else-if="!row.error && !row.warning" class="_chip is-ok">{{ $t('Done') }}</span>
				<span v-else-if="wasStopped(row.error)" class="_chip is-warn">{{ $t('Stopped from the interface') }}</span>
				<template v-else>
					<span class="_chip is-bad">{{ $t('Failed') }}</span>
					<!-- under the chip rather than in a tooltip: a finger cannot hover -->
					<span class="_error has-text-danger" :title="row.error">{{ row.error }}</span>
				</template>
			</b-table-column>

			<b-table-column v-slot="{ row }" :label="$t('Copied')" cell-class="is-hidden-mobile" field="copied" header-class="is-hidden-mobile" numeric>
				{{ row.copied }}
			</b-table-column>

			<b-table-column v-slot="{ row }" :label="$t('Stopped')" cell-class="is-hidden-mobile" field="containers_stopped" header-class="is-hidden-mobile">
				<!-- a copy taken from a running app may not restore, which is worth
					knowing about a backup before trying to restore it -->
				<span v-if="row.containers_stopped">{{ $t('Yes') }}</span>
				<span v-else class="has-text-warning-on-scheme">{{ $t('No') }}</span>
			</b-table-column>

			<b-table-column v-slot="{ row }" label="" field="stamp">
				<!-- only a backup that finished can be put back: a restore is not a
					thing to restore from, and a failed run left nothing to restore -->
				<b-button v-if="!row.error && !row.restore && row.app !== filesApp" :loading="restoring === row.stamp" rounded
					size="is-small" @click="confirmRestore(row)">
					{{ $t('Restore') }}
				</b-button>
			</b-table-column>

			<template #empty>
				<p class="has-text-centered _has-text-gray is-size-7 py-4">
					{{ $t('No backup has run yet.') }}
				</p>
			</template>
		</b-table>
	</section>
</template>

<script>
import escape from 'lodash/escape'
import { wasStopped } from '@/components/backup/liveBackup.js'
import { boxTitle, FILES_APP } from './backupScheduleGroups.js'

export default {
	name: 'backup-history',
	data() {
		return { runs: [], isLoading: false, error: '', restoring: '', filesApp: FILES_APP }
	},
	mounted() {
		this.load()
	},
	methods: {
		wasStopped,
		titleOf(app) {
			return boxTitle(app, this.$t) || app
		},
		// Said in full before anything is touched: the app goes down for the copy,
		// what it has now is replaced, and files added since the backup go with
		// it. Nothing here can be walked back.
		confirmRestore(row) {
			this.$buefy.dialog.confirm({
				title: this.$t('Restore {app} from this backup?', { app: row.app }),
				message: escape(this.$t('The app will be stopped and its data replaced by the backup taken on {when}. Files added since then are removed. This cannot be undone.', {
					when: new Date(row.started_at).toLocaleString(),
				})),
				confirmText: this.$t('Restore'),
				cancelText: this.$t('Cancel'),
				type: 'is-danger',
				hasIcon: true,
				onConfirm: () => this.restore(row),
			})
		},

		async restore(row) {
			this.restoring = row.stamp
			try {
				await this.$api.backup.restore(row.destination, row.app, row.stamp)
				this.$buefy.toast.open({
					message: this.$t('Restore started. Its outcome will appear in this list.'),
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

		async load() {
			this.isLoading = true
			this.error = ''
			try {
				const res = await this.$api.backup.getRuns()
				this.runs = res.data.data || []
			} catch (error) {
				const data = error.response && error.response.data
				this.error = this.$t('History could not be loaded: {error}', { error: (data && data.message) || error.message })
			} finally {
				this.isLoading = false
			}
		},
	},
}
</script>

<style lang="scss" scoped>
.backup-history {
	// the table is the card's body: no ground of its own, edges on the card's padding
	:deep(.table) {
		background: transparent;

		th {
			border-width: 0 0 1px;
			color: var(--casa-text-secondary);
			font-size: 0.75rem;
			font-weight: 600;
		}

		td {
			border-color: var(--casa-divider-soft);
			vertical-align: middle;
		}

		tr:last-child td {
			border-bottom-width: 0;
		}

	}

	@media screen and (min-width: 769px) {
		:deep(.table) th:first-child,
		:deep(.table) td:first-child {
			padding-left: 1rem;
		}

		:deep(.table) th:last-child,
		:deep(.table) td:last-child {
			padding-right: 1rem;
		}
	}

	._linked {
		max-width: 18rem;
		overflow-wrap: anywhere;
	}

	._error {
		display: -webkit-box;
		max-width: 22rem;
		margin-top: 0.25rem;
		overflow: hidden;
		overflow-wrap: anywhere;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 3;
	}

	// four columns have to fit a phone, and the Restore button is the last: the default cell padding,
	// a result on one line or a long error would take it off the screen
	@media screen and (max-width: 768px) {
		:deep(.table td),
		:deep(.table th) {
			padding: 0.5em 0.35em;
		}

		:deep(.table) ._chip {
			height: auto;
			min-height: 1.375rem;
			padding-block: 0.125rem;
			white-space: normal;
		}

		._error {
			max-width: 6rem;
		}
	}
}
</style>
