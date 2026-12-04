<template>
	<div class="backup-running">
		<section v-for="backup in running.backups" :key="backup.id" class="live-backup settings-card has-anatomy">
			<div class="_head">
				<span class="_tile" aria-hidden="true"><b-icon icon="sync" /></span>
				<div class="_text">
					<b class="_name">{{ nameOf(backup) }} → {{ backup.destination }}</b>
					<p class="_hint">{{ originText(backup.origin) }} · {{ $t('started {when}', { when: whenOf(new Date(backup.started_at)) }) }}</p>
				</div>
				<span class="_percent">{{ figures(backup).percent !== null ? `${figures(backup).percent} %` : $t('Taking stock') }}</span>
				<b-button class="live-stop" size="is-small" type="is-danger" outlined rounded @click="stop(backup)">
					{{ $t('Stop') }}
				</b-button>
			</div>
			<div class="_body">
				<progress v-if="figures(backup).percent !== null" class="progress is-small is-primary" :value="figures(backup).percent" max="100"></progress>
				<progress v-else class="progress is-small is-primary" max="100"></progress>

				<p class="_parts">
					<span v-for="part in parts(backup)" :key="part" class="_chip">{{ part }}</span>
				</p>
				<p class="is-size-7 _has-text-gray">
					<template v-if="!isSync(backup) && backup.operations">{{ $t('folder {n} of {total}', { n: backup.operation, total: backup.operations }) }} · </template><span class="_mono">{{ backup.source }}</span>
				</p>
				<p v-if="backup.stats && backup.stats.current" class="is-size-7 _has-text-gray _mono live-current">{{ backup.stats.current }}</p>
			</div>
		</section>

		<template v-for="pass in livePasses" :key="pass.started_at">
			<div v-if="waiting(pass).length || finished(pass).length" class="_pass">
				<section v-if="waiting(pass).length" class="pass-next settings-card has-anatomy">
					<div class="_head">
						<h4 class="_name _text">{{ $t('Next in this pass') }}</h4>
						<span class="_chip">{{ waiting(pass).length }}</span>
					</div>
					<div class="_body">
						<ul class="_rows">
							<li v-for="item in waiting(pass)" :key="`${item.app}@${item.destination}`" class="_row is-size-7">
								<span :class="{ 'is-warn': item.state === 'held' }" class="_dot" aria-hidden="true"></span>
								<span class="_grow">{{ titleOf(item.app) }}</span>
								<span class="_has-text-gray">{{ item.state === 'held' ? $t('held by a system upgrade') : $t('Waiting') }}</span>
							</li>
						</ul>
					</div>
				</section>
				<section v-if="finished(pass).length" class="pass-done settings-card has-anatomy">
					<div class="_head">
						<h4 class="_name _text">{{ $t('Done in this pass') }}</h4>
						<span class="_chip">{{ finished(pass).length }}</span>
					</div>
					<div class="_body">
						<ul class="_rows">
							<li v-for="item in finished(pass)" :key="`${item.app}@${item.destination}`" class="_row is-size-7">
								<span :class="{ 'is-ok': item.state === 'done', 'is-warn': item.state === 'stopped', 'is-bad': item.state === 'failed' }" class="_dot" aria-hidden="true"></span>
								<span class="_grow">{{ titleOf(item.app) }}</span>
								<span class="_has-text-gray" :title="item.error || ''">{{ itemResult(item) }}</span>
							</li>
						</ul>
					</div>
				</section>
			</div>
		</template>

		<p v-if="!running.backups.length && !livePasses.length" class="_has-text-gray">{{ $t('Nothing is running any more.') }}</p>
	</div>
</template>

<script>
import escape from 'lodash/escape'
import { liveFigures, liveTitle } from '@/components/backup/liveBackup.js'
import { ice_i18n } from '@/mixins/base/common-i18n'
import { renderSize } from '@/mixins/file_utils'
import { durationText, whenOf } from './backupScheduleGroups.js'

const ORIGINS = { scheduled: 'scheduled', forced: 'run now', on_demand: 'on demand' }

export default {
	name: 'backup-running',
	props: {
		// GET /backup/running, read by the dialog that holds this tab
		running: { type: Object, required: true },
	},
	emits: ['refresh'],
	data() {
		return { titles: {}, directions: null }
	},
	computed: {
		// a pass that ended says nothing of what comes next
		livePasses() {
			return (this.running.passes || []).filter(pass => !pass.finished_at)
		},
	},
	async mounted() {
		// best effort too: without the directions every sync gets the warning
		try {
			const tasks = await this.$api.sync.getTasks()
			this.directions = Object.fromEntries((tasks.data.data || []).map(task => [task.name, task.direction]))
		} catch {
			// the warning, then
		}
		// best effort: without the titles the apps go by their names
		try {
			const grid = await this.$openAPI.appGrid.getAppGrid()
			for (const item of grid.data.data || []) {
				this.titles[item.name] = (item.title && ice_i18n(item.title)) || item.name
			}
		} catch {
			// names, then
		}
	},
	methods: {
		titleOf(app) {
			return liveTitle(app, name => this.titles[name] || name, this.$t)
		},
		// a sync goes by its task's name; an older back end sends no kind, which is a backup
		isSync(backup) {
			return backup.kind === 'sync'
		},
		nameOf(backup) {
			return this.isSync(backup) ? this.$t('Sync: {name}', { name: backup.app }) : this.titleOf(backup.app)
		},
		figures(backup) {
			return liveFigures(backup)
		},
		parts(backup) {
			const f = liveFigures(backup)
			const parts = [f.totalBytes ? this.$t('{done} of {total}', { done: renderSize(f.bytes), total: renderSize(f.totalBytes) }) : renderSize(f.bytes)]
			parts.push(f.totalFiles ? this.$t('{count} files of {total}', { count: f.files, total: f.totalFiles }) : this.$t('{count} files', { count: f.files }))
			if (f.speed) {
				parts.push(`${renderSize(f.speed)}/s`)
			}
			if (f.eta !== null) {
				parts.push(this.$t('about {duration} left', { duration: durationText(f.eta * 1000) }))
			}

			return parts
		},
		originText(origin) {
			return this.$t(ORIGINS[origin] || 'on demand')
		},
		whenOf(date) {
			return whenOf(date, this.$t)
		},
		waiting(pass) {
			return pass.items.filter(item => item.state === 'waiting' || item.state === 'held')
		},
		finished(pass) {
			return pass.items.filter(item => ['done', 'failed', 'stopped'].includes(item.state))
		},
		itemResult(item) {
			if (item.state === 'stopped') {
				return this.$t('stopped')
			}
			if (item.state === 'failed') {
				return this.$t('Failed')
			}
			const parts = ['✓']
			if (item.started_at && item.finished_at) {
				parts.push(durationText(new Date(item.finished_at) - new Date(item.started_at)))
			}
			if (item.bytes) {
				parts.push(renderSize(item.bytes))
			}

			return parts.join(' · ').replace('✓ · ', '✓ ')
		},
		stop(backup) {
			const sync = this.isSync(backup)
			const title = sync ? backup.app : this.titleOf(backup.app)
			let message = sync
				? this.$t('Stop the sync of {title}? What is already copied stays where it is.', { title })
				: this.$t('Stop the backup of {title}? What is already copied stays at the destination, incomplete.', { title })
			// only a two-way task can bring deleted files back; direction unknown: say it
			if (sync && (!this.directions || this.directions[backup.app] === undefined || this.directions[backup.app] === 'both')) {
				message += ` ${this.$t('Files deleted since the last pass may come back when it resumes.')}`
			}
			this.$buefy.dialog.confirm({
				message: escape(message),
				confirmText: this.$t('Stop'),
				cancelText: this.$t('Cancel'),
				type: 'is-danger',
				onConfirm: async () => {
					try {
						await this.$api.backup.stopRunning(backup.id)
						this.$buefy.toast.open({ message: this.$t('Stop requested'), type: 'is-success' })
					} catch (error) {
						const reason = (error.response && error.response.data && error.response.data.message) || error.message
						this.$buefy.toast.open({ message: escape(reason), type: 'is-danger' })
					}
					this.$emit('refresh')
				},
			})
		},
	},
}
</script>

<style lang="scss" scoped>
.backup-running {
	._percent {
		font-size: 1.375rem;
		font-weight: 700;
		color: var(--casa-text-strong);
	}

	.progress {
		margin: 0;
	}

	._parts {
		display: flex;
		flex-wrap: wrap;
		gap: 0.375rem;
	}

	// what waits and what is done, side by side when the window is wide enough
	._pass {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr));
		gap: 0.75rem;
		margin-bottom: 0.75rem;

		.settings-card {
			margin-bottom: 0;
		}
	}
}
</style>
