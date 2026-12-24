<template>
	<div>
		<div class="is-flex is-align-items-center mb-2">
			<p class="settings-intro is-flex-grow-1 mr-2">
				{{ $t('Backups that run on their own. A missed slot catches up at the next check rather than waiting for the next day.') }}
			</p>
			<b-button :loading="isLoading" rounded size="is-small" @click="load">{{ $t('Refresh') }}</b-button>
		</div>

		<b-message v-if="error" class="mb-2" size="is-small" type="is-danger">{{ error }}</b-message>

		<p v-if="!isLoading && !error && !schedules.length" class="_has-text-gray is-size-7 mb-3">
			{{ $t('Nothing is scheduled.') }}
		</p>

		<!-- The head says the whole schedule, so a folded one is a line; open, what
			to back up sits on the left and when on the right -->
		<section v-for="(schedule, index) in schedules" :key="index" :class="{ '_is-open': schedule._open }" class="schedule settings-card p-0">
			<div class="_head is-flex is-align-items-center">
				<span class="_clock mr-3"><b-icon icon="clock-outline" /></span>
				<div class="_text is-flex-grow-1 mr-2">
					<p v-if="schedule.name.trim()" class="has-text-weight-semibold _name-line">{{ schedule.name.trim() }}</p>
					<p :class="schedule.name.trim() ? '_has-text-gray is-size-7' : 'has-text-weight-semibold'">
						{{ whenText(schedule) }} <span :class="{ '_has-text-gray': !schedule.name.trim(), 'has-text-weight-normal': !schedule.name.trim() }">{{ $t('to') }}</span> {{ schedule.destination }}
					</p>
					<p class="_has-text-gray is-size-7">{{ whatText(schedule) }}</p>
				</div>
				<b-switch v-model="schedule.enabled" class="mr-1" size="is-small">{{ $t(schedule.enabled ? 'Enabled' : 'Disabled') }}</b-switch>
				<b-button :icon-left="schedule._open ? 'chevron-up' : 'chevron-down'" :title="$t(schedule._open ? 'Collapse' : 'Expand')"
					rounded size="is-small" type="is-text" @click="schedule._open = !schedule._open" />
				<b-button :title="$t('Remove')" icon-left="close-outline" icon-pack="casa" rounded size="is-small" type="is-text"
					@click="schedules.splice(index, 1)" />
			</div>

			<div v-if="schedule._open" class="_naming">
				<b-field :label="$t('Name (optional)')" label-position="on-border">
					<b-input v-model="schedule.name" :placeholder="$t('Jellyfin daily backup')" maxlength="60" size="is-small" />
				</b-field>
			</div>

			<div v-if="schedule._open" class="_body">
				<div class="_what">
					<p class="_label">{{ $t('What to back up') }}</p>

					<b-checkbox v-model="schedule.apps" :class="{ '_is-on': schedule.apps.includes(systemApp) }" :native-value="systemApp" class="_tile _box">
						<span class="_icon _initial"><b-icon icon="home-outline" size="is-small" /></span>
						<span class="_name">
							<span class="has-text-weight-semibold">{{ $t('This box') }}</span>
							<span class="_has-text-gray is-size-7 is-block">{{ $t('Users, shares and their accounts, schedules, destinations') }}</span>
						</span>
					</b-checkbox>

					<b-checkbox v-model="schedule.apps" :class="{ '_is-on': schedule.apps.includes(filesApp) }" :native-value="filesApp" class="_tile _box">
						<span class="_icon _initial"><b-icon icon="file-cog-outline" size="is-small" /></span>
						<span class="_name">
							<span class="has-text-weight-semibold">{{ $t('System files') }}</span>
							<span class="_has-text-gray is-size-7 is-block">{{ $t('The files and folders chosen in System files') }}</span>
						</span>
					</b-checkbox>

					<div class="is-flex is-align-items-center mt-3 mb-2">
						<span class="has-text-weight-semibold">{{ $t('Applications') }}</span>
						<span class="_has-text-gray ml-1">· {{ $t('{selected} of {total}', { selected: chosen(schedule).length, total: appsOf(schedule).length }) }}</span>
						<span class="is-flex-grow-1"></span>
						<b-button class="px-1" size="is-small" type="is-text" @click="pick(schedule, true)">{{ $t('All') }}</b-button>
						<b-button class="px-1" size="is-small" type="is-text" @click="pick(schedule, false)">{{ $t('None') }}</b-button>
					</div>

					<div class="_grid">
						<b-checkbox v-for="app in appsOf(schedule)" :key="app.name" v-model="schedule.apps"
							:class="{ '_is-on': schedule.apps.includes(app.name) }" :native-value="app.name" class="_tile">
							<img v-if="app.icon && !failedIcons[app.name]" :src="app.icon" alt="" class="_icon" @error="failedIcons[app.name] = true">
							<span v-else class="_icon _initial">{{ app.title.slice(0, 1).toUpperCase() }}</span>
							<span :title="app.title" class="_name">{{ app.title }}</span>
						</b-checkbox>
					</div>
				</div>

				<div class="_when">
					<p class="_label">{{ $t('When') }}</p>

					<b-field :label="$t('Destination')" label-position="on-border">
						<b-select v-model="schedule.destination" expanded size="is-small">
							<option v-for="name in destinations" :key="name" :value="name">{{ name }}</option>
						</b-select>
					</b-field>

					<b-field :label="$t('Frequency')">
						<b-radio-button v-model="schedule.every" expanded native-value="daily" size="is-small">{{ $t('Every day') }}</b-radio-button>
						<b-radio-button v-model="schedule.every" expanded native-value="weekly" size="is-small">{{ $t('Every week') }}</b-radio-button>
					</b-field>

					<b-field v-if="schedule.every === 'weekly'" :label="$t('Weekday')" label-position="on-border">
						<b-select v-model.number="schedule.weekday" expanded size="is-small">
							<option v-for="(day, number) in weekdays" :key="number" :value="number">{{ $t(day) }}</option>
						</b-select>
					</b-field>

					<div class="_pair">
						<b-field :label="$t('Time')" label-position="on-border">
							<b-input v-model="schedule.at" placeholder="03:00" size="is-small" type="time" />
						</b-field>
						<b-field :label="$t('Keep')" label-position="on-border">
							<b-select v-model.number="schedule.keep" expanded size="is-small">
								<option v-for="count in keepChoices(schedule)" :key="count" :value="count">
									{{ count ? $t('The last {count}', { count }) : $t('Keep all') }}
								</option>
							</b-select>
						</b-field>
					</div>

					<div>
						<b-switch v-model="schedule.hold_still" size="is-small">{{ $t('Stop the apps during the copy') }}</b-switch>
						<p class="_has-text-gray is-size-7 mt-1">{{ $t('A consistent copy; each app is unavailable for a few minutes.') }}</p>
						<b-button v-if="schedule.hold_still" class="mt-2" icon-left="link-variant" rounded size="is-small" @click="openLinks">{{ $t('Linked apps') }}</b-button>
					</div>

					<p class="_has-text-gray is-size-7 mt-auto">{{ runsText(schedule) }}</p>
				</div>
			</div>
		</section>

		<div class="is-flex is-align-items-center">
			<b-button :disabled="!destinations.length" class="mr-2" icon-left="plus" rounded size="is-small" @click="add">
				{{ $t('Add a schedule') }}
			</b-button>
			<p class="_has-text-gray is-size-7 is-flex-grow-1">
				{{ $t('Nothing here deletes a backup unless a number says to.') }}
			</p>
			<b-button :loading="busy" rounded size="is-small" type="is-primary" @click="save()">
				{{ $t('Save') }}
			</b-button>
		</div>
	</div>
</template>

<script>
import escape from 'lodash/escape'
import { ice_i18n } from '@/mixins/base/common-i18n'
import { renderSize } from '@/mixins/file_utils'
import BackupLinksModal from './BackupLinksModal.vue'
import { backupRunning, boxTitle, DUE_GRACE, durationText, FILES_APP, groupSchedules, longestRun, nextRun, sharedTargets, spreadGroups, SYSTEM_APP, whenOf } from './backupScheduleGroups.js'

const KEEP_CHOICES = [0, 3, 7, 14, 30, 90]

// the box's own backups, shown above the apps
const BOX_APPS = [SYSTEM_APP, FILES_APP]

export default {
	name: 'backup-schedules',
	data() {
		return {
			schedules: [],
			destinations: [],
			// the run log, newest first: what the last run of a schedule took and gave
			runs: [],
			// what runs on the apps now (GET /operations): a slot overdue while a backup runs waits behind it
			operations: [],
			// { name, title, icon } of the installed compose apps
			apps: [],
			// an icon URL that would not load shows the initial, not a broken image
			failedIcons: {},
			systemApp: SYSTEM_APP,
			filesApp: FILES_APP,
			isLoading: false,
			busy: false,
			error: '',
			weekdays: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
		}
	},
	mounted() {
		this.load()
	},
	methods: {
		async load() {
			this.isLoading = true
			this.error = ''
			try {
				const [schedules, destinations, grid, runs] = await Promise.all([
					this.$api.backup.getSchedules(),
					this.$api.backup.getDestinations(),
					this.$openAPI.appGrid.getAppGrid(),
					this.$api.backup.getRuns(),
				])

				const groups = groupSchedules(schedules.data.data || [])
				// one schedule opens by itself; several fold, their head says enough
				for (const group of groups) {
					group._open = groups.length === 1
				}
				this.schedules = groups
				this.destinations = destinations.data.data || []
				this.runs = runs.data.data || []
				// only compose apps: the others have no backup route
				this.apps = (grid.data.data || [])
					.filter(item => item.app_type === 'v2app')
					.map(item => ({ name: item.name, title: (item.title && ice_i18n(item.title)) || item.name, icon: item.icon || '' }))
					.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }))
			} catch (error) {
				this.error = this.$t('Schedules could not be loaded: {error}', { error: this.messageOf(error) })
			} finally {
				this.isLoading = false
			}
			// apart: an older box without /operations still shows its schedules
			try {
				// no envelope: the body is {operations, os_upgrade_open}
				this.operations = (await this.$api.backup.getOperations()).data.operations || []
			} catch {
				this.operations = []
			}
		},

		// The installed apps, then any app a schedule names that is not installed any
		// more: left out, it would be saved again without anybody seeing it.
		appsOf(schedule) {
			const known = this.apps.map(app => app.name)
			const gone = schedule.apps.filter(name => !BOX_APPS.includes(name) && !known.includes(name))

			return [...this.apps, ...gone.map(name => ({ name, title: name, icon: '' }))]
		},

		// the apps to stop along with another: one setting for the box, saved by its own window
		openLinks() {
			this.$buefy.modal.open({
				component: BackupLinksModal,
				hasModalCard: true,
				trapFocus: true,
				canCancel: ['escape'],
				scroll: 'keep',
				animation: 'zoom-in',
				props: { apps: this.apps, runs: this.runs },
			})
		},

		chosen(schedule) {
			return schedule.apps.filter(name => !BOX_APPS.includes(name))
		},

		pick(schedule, all) {
			const box = schedule.apps.filter(name => BOX_APPS.includes(name))
			schedule.apps = all ? [...box, ...this.appsOf(schedule).map(app => app.name)] : box
		},

		titleOf(name) {
			const app = this.apps.find(app => app.name === name)

			return boxTitle(name, this.$t) || (app ? app.title : name)
		},

		keepChoices(schedule) {
			return KEEP_CHOICES.includes(schedule.keep) ? KEEP_CHOICES : [...KEEP_CHOICES, schedule.keep].sort((a, b) => a - b)
		},

		// Next and last, the next by the server's own rule. The box's clock and the
		// browser's are taken as one: a schedule's time is the box's.
		runsText(schedule) {
			const next = nextRun(schedule)
			let when = this.$t('Disabled').toLowerCase()
			if (next) {
				// the server checks every minute: a slot not run yet goes off within one,
				// and a schedule that never ran has every slot not run yet
				if (!next.due) {
					when = this.whenOf(next.at)
				} else if (schedule.last_run && next.late >= DUE_GRACE && backupRunning(this.operations)) {
					const app = backupRunning(this.operations)
					when = this.$t('after the backup of {title}, running now', { title: app === SYSTEM_APP ? this.$t('this box') : this.titleOf(app) })
				} else if (schedule.last_run && next.late >= DUE_GRACE) {
					when = this.$t('Overdue since {when}', { when: this.whenOf(next.at) })
				} else if (schedule.last_run) {
					when = this.$t('within a minute, to catch up the missed slot ({when})', { when: this.whenOf(next.at) })
				} else {
					when = this.$t('the first one, within a minute of saving')
				}
			}
			const parts = [
				this.$t('Next: {when}', { when }),
				this.$t('Last: {when}', { when: schedule.last_run ? this.lastText(schedule) : this.$t('never yet') }),
			]

			return parts.join(' · ')
		},

		// The runs the last slot set off: one per app, sequential, so the batch
		// is as long as its longest run. shortcut: a run is in the
		// batch when it is scheduled, for these apps at this destination, and started
		// within six hours before the schedule's last run; a slot is a day apart at least.
		lastBatch(schedule) {
			if (!schedule.last_run) {
				return []
			}
			const last = new Date(schedule.last_run).getTime()

			return this.runs.filter((run) => {
				const started = new Date(run.started_at).getTime()

				return run.scheduled && !run.restore && run.destination === schedule.destination && schedule.apps.includes(run.app)
					&& started >= last - 6 * 3600000 && started <= last + 60000
			})
		},

		lastText(schedule) {
			const parts = [this.whenOf(new Date(schedule.last_run))]
			const batch = this.lastBatch(schedule)
			if (batch.length) {
				const longest = longestRun(batch)
				if (longest !== null) {
					parts.push(this.durationText(longest))
				}
				// what the copy read, added up over the apps; older boxes report nothing
				const bytes = batch.reduce((sum, run) => sum + (run.bytes || 0), 0)
				if (bytes) {
					parts.push(renderSize(bytes))
				}
				const failed = batch.filter(run => run.error).length
				parts.push(failed ? this.$t('{failed} of {total} failed', { failed, total: batch.length }) : this.$t('succeeded'))
			}

			return parts.join(', ')
		},

		durationText(ms) {
			return durationText(ms)
		},

		whenOf(date) {
			return whenOf(date, (...args) => this.$t(...args))
		},

		whenText(schedule) {
			if (schedule.every === 'weekly') {
				return this.$t('Every {weekday} at {at}', { weekday: this.$t(this.weekdays[schedule.weekday] || 'Sunday'), at: schedule.at })
			}

			return this.$t('Every day at {at}', { at: schedule.at })
		},

		whatText(schedule) {
			const titles = this.chosen(schedule).map(name => this.titleOf(name))
			let what = titles.length > 2 ? this.$t('{count} apps', { count: titles.length }) : titles.join(', ')
			if (schedule.apps.includes(SYSTEM_APP)) {
				what = what ? this.$t('This box and {what}', { what }) : this.$t('This box')
			}
			if (schedule.apps.includes(FILES_APP)) {
				what = what ? this.$t('System files and {what}', { what }) : this.$t('System files')
			}
			const parts = [
				what || this.$t('Nothing chosen yet'),
				schedule.keep ? this.$t('the last {count} are kept', { count: schedule.keep }) : this.$t('everything is kept'),
			]
			// this box alone stops no app
			if (schedule.hold_still && this.chosen(schedule).length) {
				parts.push(this.$t('apps stopped during the copy'))
			}

			return parts.join(' · ')
		},

		add() {
			this.schedules.push({
				name: '',
				apps: [],
				destination: this.destinations[0],
				every: 'daily',
				at: '03:00',
				weekday: 1,
				// Nothing is deleted unless somebody says a number.
				keep: 0,
				hold_still: true,
				enabled: true,
				_open: true,
			})
		},

		async save(confirmShared = false, confirmedTwice = false) {
			if (this.schedules.some(schedule => !schedule.apps.length)) {
				this.error = this.$t('Each schedule needs at least one app, or this box.')
				return
			}

			// Not refused: the server takes it, and a box may already hold one. Said
			// before saving, because two names look like two backups and are not.
			const shared = sharedTargets(this.schedules)
			if (shared.length && !confirmedTwice) {
				this.confirmTwice(shared, confirmShared)
				return
			}

			this.busy = true
			this.error = ''
			try {
				await this.$api.backup.saveSchedules(spreadGroups(this.schedules), confirmShared)
				this.$buefy.toast.open({ message: this.$t('Saved'), type: 'is-success' })
				await this.load()
			} catch (error) {
				if (error.response && error.response.status === 409) {
					this.confirmShared()
					return
				}
				// The server checks every schedule before saving any: a list saved
				// half-valid is a box where some backups silently never run.
				this.error = this.messageOf(error)
			} finally {
				this.busy = false
			}
		},

		confirmTwice(shared, confirmShared) {
			// A Refresh can replace the list while the question is open: the go-ahead is for the list it was asked about.
			const asked = JSON.stringify(this.schedules)
			const targets = shared.map(({ app, destination }) => `${app === SYSTEM_APP ? this.$t('This box') : this.titleOf(app)} \u2192 ${destination}`).join(', ')
			this.$buefy.dialog.confirm({
				message: escape(this.$t('More than one schedule backs up the same app to the same destination ({targets}). They share one history and one retention, so they are not two separate backups. Save anyway?', { targets })),
				confirmText: this.$t('Save anyway'),
				cancelText: this.$t('Cancel'),
				type: 'is-warning',
				hasIcon: true,
				onConfirm: () => this.save(confirmShared, JSON.stringify(this.schedules) === asked),
			})
		},

		confirmShared() {
			this.$buefy.dialog.confirm({
				message: escape(this.$t('The box this one was cloned from uses this destination. Two boxes writing there mix their backups, and one\'s retention deletes the other\'s. Add a destination in another folder, or go on.')),
				confirmText: this.$t('Continue'),
				cancelText: this.$t('Cancel'),
				type: 'is-warning',
				hasIcon: true,
				onConfirm: () => this.save(true, true),
			})
		},

		messageOf(error) {
			const data = error.response && error.response.data

			return (data && data.message) || error.message || String(error)
		},
	},
}
</script>

<style lang="scss" scoped>
.schedule {
  overflow: hidden;

  &._is-open {
    border-color: var(--casa-accent);

    ._clock {
      color: var(--casa-accent);
      background: rgb(var(--casa-accent-rgb) / 0.14);
    }
  }

  ._head {
    min-height: 3.5rem;
    padding: 0.625rem 0.75rem 0.625rem 1rem;
  }

  ._clock {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 2.5rem;
    height: 2.5rem;
    flex-shrink: 0;
    border-radius: 12px;
    background: var(--casa-hover-tint);
    color: var(--casa-text-secondary);
  }

  ._text {
    min-width: 0;
  }

  ._name-line {
    overflow-wrap: anywhere;
  }

  ._naming {
    padding: 0.75rem 1rem 0.25rem;
    border-top: 1px solid var(--casa-divider-soft);
  }

  ._body {
    display: grid;
    grid-template-columns: 3fr 2fr;
    border-top: 1px solid var(--casa-divider-soft);
  }

  ._what {
    padding: 1rem;
    border-right: 1px solid var(--casa-divider-soft);
  }

  ._when {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    padding: 1rem;
  }

  ._label {
    margin-bottom: 0.75rem;
    font-size: 0.75rem;
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--casa-text-hint);
  }

  ._grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.5rem;
  }

  // a checkbox drawn as a tile: the whole tile is the target
  ._tile.b-checkbox {
    display: flex;
    align-items: center;
    min-width: 0;
    // the global checkbox rule fixes a height: a two-line label spilled over the tile
    height: auto;
    min-height: 2.75rem;
    margin: 0;
    padding: 0.375rem 0.625rem;
    border: 1px solid var(--casa-divider-soft);
    border-radius: 10px;
    background: var(--casa-hover-tint);

    &._is-on {
      border-color: var(--casa-accent);
      background: rgb(var(--casa-accent-rgb) / 0.12);
    }

    :deep(.control-label) {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      flex: 1;
      min-width: 0;
      padding-left: 0.5rem;
    }
  }

  ._icon {
    width: 1.75rem;
    height: 1.75rem;
    flex-shrink: 0;
    border-radius: 8px;
    object-fit: cover;
  }

  ._initial {
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 0.75rem;
    font-weight: 700;
    background: var(--casa-surface-sunken);
  }

  ._name {
    min-width: 0;
    overflow: hidden;
    font-size: 0.8125rem;
    font-weight: 500;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  ._box ._name {
    white-space: normal;
  }

  ._pair {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.75rem;
  }

  @media screen and (max-width: 768px) {
    // the summary keeps its width; the switch and the buttons go to a line of their own
    ._head {
      flex-wrap: wrap;
      row-gap: 0.5rem;
    }

    ._text {
      flex: 1 1 12rem;
    }

    ._head .switch {
      margin-left: auto;
    }

    ._body {
      grid-template-columns: 1fr;
    }

    ._what {
      border-right: 0;
      border-bottom: 1px solid var(--casa-divider-soft);
    }

    ._grid {
      grid-template-columns: 1fr 1fr;
    }
  }
}
</style>
