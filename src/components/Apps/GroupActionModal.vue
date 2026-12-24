<template>
	<div class="modal-card group-action" data-group-action>
		<header class="modal-card-head has-tile">
			<span aria-hidden="true" class="_tile"><i :class="`mdi-${icon}`" class="mdi mdi-24px"></i></span>
			<div class="_text">
				<h3 class="title is-header">{{ $t(TITLES[action], { name: groupName }) }}</h3>
				<p class="is-size-7 _has-text-gray">
					{{ $t(run.finished ? 'Done.' : action === 'stop' ? 'One app after another, the last of the group first.' : 'One app after another, in the order of the group.') }}
				</p>
			</div>
		</header>

		<section class="modal-card-body">
			<!-- before: what will be asked, to confirm as a list and not a word -->
			<template v-if="!run.started">
				<b-message v-if="action !== 'start'" class="mb-3" size="is-small" type="is-warning">
					{{ $t('Other apps may depend on these: when a proxy or a database of this group stops, the apps that use it stop working too.') }}
					{{ $t('If this dashboard is reached through one of these apps (a reverse proxy, a VPN, a tunnel), this page loses the box while it is down.') }}
				</b-message>
				<b-message v-if="action === 'recreate'" class="mb-3" data-group-recreate size="is-small" type="is-warning">
					{{ $t('The containers of these apps are removed and created again from their Compose file. Volumes, folders and images are kept. What the containers wrote elsewhere is lost.') }}
				</b-message>
				<p v-if="!apps.length" class="is-size-7 _has-text-gray">{{ $t('No app of this group can be started or stopped.') }}</p>
				<section v-else class="settings-card has-anatomy">
					<ol class="_body _rows">
						<li v-for="app in apps" :key="app.name" class="_row">
							<span class="_name">{{ app.title }}</span>
						</li>
					</ol>
				</section>
				<p v-if="skipped.length" class="is-size-7 _has-text-gray mt-3" data-group-skipped>
					{{ $t('Left out, nothing to start or stop: {names}', { names: skipped.join(', ') }) }}
				</p>
			</template>

			<!-- after: one line per app, as it goes; it stays here once done -->
			<template v-else>
				<section class="settings-card has-anatomy">
					<ol aria-live="polite" class="_body _rows">
						<li v-for="line in run.lines" :key="line.name" :data-group-line="line.name" class="_row">
							<b-icon :class="STATE_CLASS[line.state]" :custom-class="line.state === 'working' ? 'mdi-spin' : ''" :icon="STATE_ICON[line.state]" size="is-small"></b-icon>
							<div class="_grow">
								<p class="_name">{{ line.title }}</p>
								<p v-if="line.reason" class="_hint">{{ line.reason }}</p>
							</div>
							<span :class="STATE_CHIP[line.state]" class="_chip">{{ $t(STATE_LABEL[line.state]) }}</span>
						</li>
					</ol>
				</section>
				<p v-if="!run.finished" class="is-size-7 _has-text-gray mt-3">
					{{ $t('This page asks each app in turn: leaving it stops the rest, the apps already done stay done.') }}
				</p>
			</template>
		</section>

		<footer class="modal-card-foot is-flex is-justify-content-flex-end">
			<b-button rounded @click="$emit('close')">{{ run.started ? $t('Close') : $t('Cancel') }}</b-button>
			<b-button v-if="!run.started && apps.length" data-group-confirm rounded type="is-primary" @click="$emit('confirm')">
				{{ apps.length === 1 ? $t(CONFIRM_ONE[action]) : $t(CONFIRM[action], { n: apps.length }) }}
			</b-button>
		</footer>
	</div>
</template>

<script>
const TITLES = { start: 'Start every app of {name}', stop: 'Stop every app of {name}', restart: 'Restart every app of {name}', recreate: 'Recreate every app of {name}' }
const CONFIRM = { start: 'Start {n} apps', stop: 'Stop {n} apps', restart: 'Restart {n} apps', recreate: 'Recreate {n} apps' }
const CONFIRM_ONE = { start: 'Start one app', stop: 'Stop one app', restart: 'Restart one app', recreate: 'Recreate one app' }
const ICONS = { start: 'play', stop: 'stop', restart: 'restart', recreate: 'restore' }
const STATE_LABEL = { queued: 'Waiting', working: 'In progress', done: 'Done', unchanged: 'Already so', failed: 'Failed' }
const STATE_ICON = { queued: 'clock-outline', working: 'loading', done: 'check', unchanged: 'check', failed: 'alert-circle-outline' }
const STATE_CLASS = { done: 'has-text-success-on-scheme', failed: 'has-text-danger-on-scheme', working: '_has-text-gray', queued: '_has-text-gray', unchanged: '_has-text-gray' }
const STATE_CHIP = { done: 'is-ok', failed: 'is-bad', working: 'is-info', queued: '', unchanged: '' }

// A group's start, stop or restart (CasaOS#327): the list to confirm, then the outcome of each app. The run is the
// dashboard's (`run`, filled as it goes): closing this window does not stop it, and opening it again shows where it is.
export default {
	name: 'group-action-modal',
	props: {
		groupName: { type: String, required: true },
		action: { type: String, required: true },
		// [{ name, title }] in the order they are asked
		apps: { type: Array, default: () => [] },
		// the titles of the apps left out
		skipped: { type: Array, default: () => [] },
		// { started, finished, lines: [{ name, title, state, reason }] }
		run: { type: Object, required: true },
	},
	emits: ['close', 'confirm'],
	data() {
		return { TITLES, CONFIRM, CONFIRM_ONE, STATE_LABEL, STATE_ICON, STATE_CLASS, STATE_CHIP }
	},
	computed: {
		icon() {
			return ICONS[this.action]
		},
	},
}
</script>

<style lang="scss" scoped>
._rows {
	gap: 0;
	margin: 0;
	padding-top: 0.25rem;
	padding-bottom: 0.25rem;
	list-style: none;
}
</style>
