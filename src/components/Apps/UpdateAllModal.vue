<template>
	<div class="modal-card update-all">
		<header class="modal-card-head has-tile">
			<!-- not a b-icon: the first one of the window is the state of the first app -->
			<span class="_tile" aria-hidden="true"><i class="mdi mdi-24px mdi-update"></i></span>
			<div class="_text">
				<h3 class="title is-header">{{ $t('App updates') }}</h3>
				<p v-if="!isPlanning && !run && plan.length" class="is-size-7 _has-text-gray">
					{{ $t('Each app is pulled and restarted with what is listed, one after another, on this box: closing this page does not stop it.') }}
				</p>
			</div>
			<span v-if="!isPlanning && !run && plan.length" class="_chip is-info">{{ plan.length === 1 ? $t('{count} app', { count: 1 }) : $t('{count} apps', { count: plan.length }) }}</span>
			<span v-else-if="!isPlanning && run && !run.finished_at" class="_chip is-info">{{ $t(summary.message, summary.params) }}</span>
		</header>

		<section class="modal-card-body">
			<b-message v-if="error" class="mb-2" size="is-small" type="is-danger">
				{{ error }}
				<p v-if="detail" class="is-size-7">{{ detail }}</p>
			</b-message>

			<p v-if="isPlanning" class="_has-text-gray is-size-7">
				<b-icon custom-class="mdi-spin" icon="loading" size="is-small"></b-icon>
				{{ $t('Loading…') }}
			</p>

			<!-- the run: what became of each app, as it goes -->
			<template v-else-if="run">
				<p v-if="run.finished_at" class="is-size-7 _has-text-gray mb-3">{{ $t(summary.message, summary.params) }}</p>
				<section class="settings-card has-anatomy">
					<div class="_body _rows">
						<div v-for="app in run.apps" :key="app.id" class="_row">
							<b-icon :class="stateClass(app.state)" :custom-class="app.state === 'updating' ? 'mdi-spin' : ''" :icon="stateIcon(app.state)" size="is-small"></b-icon>
							<div class="_grow">
								<p class="_name">{{ titleOf(app.id) }}</p>
								<p v-if="app.message" class="_hint">{{ app.message }}</p>
							</div>
							<span :class="{ updated: 'is-ok', failed: 'is-bad', blocked: 'is-warn', no_copy_room: 'is-warn', updating: 'is-info' }[app.state]" class="_chip">{{ $t(stateLabels[app.state] || app.state) }}</span>
						</div>
					</div>
				</section>
			</template>

			<!-- the plan: what an update would do, to confirm as a list and not a word -->
			<template v-else>
				<section v-if="!plan.length && !error" class="settings-card has-anatomy">
					<div class="_head">
						<span class="_tile is-ok" aria-hidden="true"><b-icon icon="check" /></span>
						<p class="_text _hint">
							{{ $t('Every app is current, as far as the catalogue and the registries say.') }}
						</p>
					</div>
				</section>
				<template v-else-if="plan.length">
					<section v-for="app in plan" :key="app.id" class="settings-card has-anatomy">
						<div class="_head">
							<b-checkbox v-model="selected" :native-value="app.id" class="mr-0" size="is-small"></b-checkbox>
							<img :src="iconOf(app)" alt="" class="app-icon" @error="failedIcons[app.id] = true">
							<div class="_text">
								<p class="_name">{{ app.title }}</p>
								<p v-for="service in app.services" :key="service.name" class="_hint service-line">
									{{ $t(describe(app, service).message, describe(app, service).params) }}
								</p>
								<!-- no room for the copy of its data before the update: skipped unless ticked -->
								<div v-if="app.copy_room === false" :data-no-room="app.id" class="_hint">
									<p>{{ noRoomWhy(app) }}</p>
									<b-checkbox v-model="withoutCopy" :native-value="app.id" size="is-small">{{ $t('update without a copy') }}</b-checkbox>
								</div>
							</div>
						</div>
					</section>
				</template>
			</template>
		</section>

		<footer class="modal-card-foot is-flex is-justify-content-flex-end">
			<b-button rounded @click="$emit('close')">{{ run || !plan.length ? $t('Close') : $t('Cancel') }}</b-button>
			<b-button v-if="!run && plan.length" :disabled="!ids.length || busy" :loading="busy" rounded type="is-primary" @click="start">
				{{ confirmLabel }}
			</b-button>
		</footer>
	</div>
</template>

<script>
import events from '@/events/events'
import { assetUrl } from '@/plugins/assetUrl'
import { copyRoomSentence, describeService, runSummary, STATE_LABELS } from './updateAll'

// Every app at once, planned first. The menu item is the first click; this list,
// image by image, is the second: a person confirms what will change, not a word.
// The run is the box's own, so closing this dialog changes nothing; reopened, it
// finds the run where it is.
export default {
	name: 'update-all-modal',
	props: {
		// the apps to tick, by name (a group of the dashboard, CasaOS#327); null: every app
		only: { type: Array, default: null },
	},
	emits: ['close'],
	data() {
		return {
			plan: [],
			selected: [],
			// the apps with no room for the copy before their update that go without one
			withoutCopy: [],
			run: null,
			isPlanning: false,
			busy: false,
			error: '',
			detail: '',
			timer: null,
			defaultIcon: assetUrl('/img/app/default.svg'),
			// the apps whose icon did not load (a catalogue address that moved, a blocked host)
			failedIcons: {},
			stateLabels: STATE_LABELS,
		}
	},
	computed: {
		summary() {
			return runSummary(this.run)
		},
		// the ticked apps, less those with no room for their copy that are not let go without one
		ids() {
			return this.selected.filter(id => this.withoutCopy.includes(id) || this.plan.find(app => app.id === id)?.copy_room !== false)
		},
		confirmLabel() {
			return this.ids.length === 1
				? this.$t('Update one app')
				: this.$t('Update {n} apps', { n: this.ids.length })
		},
	},
	mounted() {
		this.load()
	},
	beforeUnmount() {
		clearTimeout(this.timer)
	},
	methods: {
		// The icon the app's compose file names, or the one the app grid shows when there is none
		// or the address does not answer: a broken-image mark says nothing about the app.
		iconOf(app) {
			return app.icon && !this.failedIcons[app.id] ? app.icon : this.defaultIcon
		},

		// A run in progress is shown as it is; otherwise the plan, from the last image check.
		async load() {
			try {
				const res = await this.$api.updates.run()
				const run = res.data.data
				if (run && !run.finished_at) {
					this.run = run
					this.poll()
					return
				}
			} catch {
				// none since the service started, which is the usual case
			}

			this.isPlanning = true
			try {
				const res = await this.$api.updates.plan()
				this.plan = (res.data.data && res.data.data.apps) || []
				this.selected = this.plan.map(app => app.id).filter(id => !this.only || this.only.includes(id))
			} catch (error) {
				this.fail('Could not load what an update would do.', error)
			} finally {
				this.isPlanning = false
			}
		},

		async start() {
			this.busy = true
			try {
				const ids = this.ids
				const res = await this.$api.updates.start(ids, this.withoutCopy.filter(id => ids.includes(id)))
				this.run = res.data.data
				this.poll()
			} catch (error) {
				this.fail('The update could not be started.', error)
			} finally {
				this.busy = false
			}
		},

		poll() {
			clearTimeout(this.timer)
			this.timer = setTimeout(async () => {
				try {
					const res = await this.$api.updates.run()
					this.run = res.data.data
				} catch (error) {
					this.fail('The progress of the update could not be loaded.', error)
				}
				if (this.run && this.run.finished_at) {
					this.$EventBus.$emit(events.RELOAD_APP_LIST)
					return
				}
				this.poll()
			}, 2000)
		},

		describe(app, service) {
			return describeService(app, service)
		},

		noRoomWhy(app) {
			const { message, params } = copyRoomSentence(app.room, app.copy_bytes)
			return this.$t(message, params)
		},

		titleOf(id) {
			const known = this.plan.find(app => app.id === id)

			return known ? known.title : id
		},

		stateIcon(state) {
			return { queued: 'clock-outline', updating: 'loading', updated: 'check', current: 'check', failed: 'alert-circle-outline', blocked: 'shield-alert-outline', no_copy_room: 'harddisk' }[state] || 'help-circle-outline'
		},

		stateClass(state) {
			return { updated: 'has-text-success-on-scheme', current: '_has-text-gray', failed: 'has-text-danger-on-scheme', blocked: 'has-text-warning-on-scheme', no_copy_room: 'has-text-warning-on-scheme' }[state] || '_has-text-gray'
		},

		// A translated sentence says what failed; what the box answered goes under it.
		fail(message, error) {
			this.error = this.$t(message)
			this.detail = this.messageOf(error)
		},

		messageOf(error) {
			const data = error && error.response && error.response.data

			return (data && data.message) || (error && error.message) || String(error)
		},
	},
}
</script>

<style lang="scss" scoped>
.app-icon {
	width: 2rem;
	height: 2rem;
	border-radius: 0.5rem;
	flex: none;
}

.service-line {
	word-break: break-all;
}

// the apps of a run: one line each, the card's rule between them
._rows {
	gap: 0;
	padding-top: 0.25rem;
	padding-bottom: 0.25rem;
}
</style>
