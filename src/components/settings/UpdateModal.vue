<template>
	<div class="modal-card update-modal touch-targets">
		<!-- Modal-Card Header Start -->
		<header class="modal-card-head has-tile">
			<span class="_tile" aria-hidden="true"><b-icon :custom-class="isUpdating ? 'mdi-spin' : ''" :icon="isUpdating ? 'loading' : 'arrow-up-circle-outline'" /></span>
			<div class="_text">
				<h3 class="title is-header">{{ $t('ReCasaOS update') }}</h3>
				<p v-if="currentVersion && !logOnly" class="is-size-7 _has-text-gray">{{ $t('Current version') }} v{{ currentVersion }}</p>
			</div>
			<span v-if="isUpdating" class="_chip is-info">{{ $t('In progress') }}</span>
			<span v-else-if="newVersion && !logOnly" class="_chip is-info">{{ newVersion }}</span>
			<span v-else-if="logFailed" class="_chip is-bad">{{ $t('Failed') }}</span>
			<button :aria-label="$t('Close')" class="close-button" type="button" @click="$emit('close')">
				<b-icon icon="close-outline" pack="casa" />
			</button>
		</header>
		<!-- Modal-Card Header End -->
		<!-- Modal-Card Body Start -->
		<section class="modal-card-body ">
			<!-- the download servers, checked when the window opens (CasaOS#317): told, never in the way of the update, and kept above the log once it runs -->
			<p v-if="!logOnly && netChecking" class="net-check is-size-7 _has-text-gray mb-3">{{ $t('Checking the download servers…') }}</p>
			<p v-else-if="!logOnly && netCheck" class="net-check is-size-7 mb-3" :class="netLine.class" role="status">
				{{ netLine.text }}<template v-if="netCheck.reason"> ({{ netCheck.reason }})</template>
				<a v-if="netCheck.status !== 'ok' && !isUpdating" class="ml-1" href="#" @click.prevent="checkNetwork">{{ $t('Check again') }}</a>
			</p>
			<p v-else-if="!logOnly && netFailed" class="net-check is-size-7 _has-text-gray mb-3" role="status">
				{{ $t('The download servers could not be checked.') }}
				<a v-if="!isUpdating" class="ml-1" href="#" @click.prevent="checkNetwork">{{ $t('Check again') }}</a>
			</p>
			<section class="settings-card has-anatomy">
				<div v-if="!isUpdating && !logOnly" class="_head">
					<p class="_name _text">{{ $t('What changes') }}</p>
				</div>
				<!-- a box that skipped releases reads each one's notes (#243): a tab per release, newest first -->
				<b-tabs v-if="!isUpdating && !logOnly && notes.tabs.length > 1" v-model="noteTab" :animated="false" class="release-tabs" size="is-small">
					<b-tab-item v-for="tab in notes.tabs" :key="tab.label" :label="tab.label" />
				</b-tabs>
				<div ref="log" class="fixed-height">
					<div v-if="!isUpdating && !logOnly" v-dompurify-html="markdownToHtml" class="update-info-container  is-size-14px"></div>
					<pre v-else class="update-log is-size-14px">{{ updateLogText }}</pre>
				</div>
				<div v-if="!isUpdating && !logOnly && notes.older" v-dompurify-html="notes.older" class="release-older is-size-7 _has-text-gray mt-2"></div>
			</section>
		</section>
		<!-- Modal-Card Body End -->
		<!-- Modal-Card Footer Start -->
		<footer class="modal-card-foot is-justify-content-flex-end">
			<!-- read-only, on the log: one neutral way out -->
			<b-button v-if="logOnly" :label="$t('Close')" rounded @click="$emit('close')" />
			<template v-else>
				<!-- the update is neither held back for it nor started by it -->
				<b-button v-if="backupTo && !isUpdating" class="mr-auto" :label="$t('Back up this box now')" rounded @click="backupBox" />
				<b-button :label="netCheck && netCheck.status !== 'ok' ? $t('Update anyway') : $t('Upgrade Now')" :loading="isUpdating" rounded type="is-primary" @click="updateSystem" />
			</template>
		</footer>
		<!-- Modal-Card Footer End -->
	</div>
</template>

<script>
import escape from 'lodash/escape'
import { marked } from 'marked'
import { defineAsyncComponent } from 'vue'
import { backupTarget, backupTile } from '@/components/dashboard/healthTiles'

export default {
	props: {
		changeLog: {
			type: String,
			default: '',
		},
		// the version this box runs and the one on offer, for the head; the window works without them
		currentVersion: {
			type: String,
			default: '',
		},
		newVersion: {
			type: String,
			default: '',
		},
		// The last update's log, read once, and no Upgrade Now: "See the log" on a
		// paused automatic update opens this.
		logOnly: {
			type: Boolean,
			default: false,
		},
	},
	data() {
		return {
			timer: 0,
			updateTimer: 0,
			reloading: false,
			isUpdating: false,
			markdown: ``,
			updateLogs: ``,
			noteTab: 0,
			// the destination the box backup goes to; '' when none is set up (or an older box), and the button stays out
			backupTo: '',
			// the core's check of the download servers; null when not done, or a core without it
			netCheck: null,
			netChecking: false,
			netFailed: false,
		}
	},
	mounted() {
		if (!this.logOnly) {
			this.readBackupTarget()
			this.checkNetwork()
		}
		if (this.logOnly) {
			this.$api.file.getContent(`/var/log/casaos/upgrade.log`).then((res) => {
				this.updateLogs = res.data.data
			}).catch(() => {})
		}
	},
	// This modal is opened programmatically, outside the router view, so closing it
	// unmounts the component while its two intervals go on running. The log poll
	// then outlives the dialog by however long the update takes -- and its success
	// branch calls reloadWhenBackendIsBack, which DELETES the session. The restart
	// rotates the token keys, so that poll 401s, the interceptor bounces the browser
	// to /login, the owner signs in -- and the poll, still running, finally gets its
	// success line with the NEW token and clears the session it never knew about.
	// That is the second login. The sibling dialog has had this hook all along.
	beforeUnmount() {
		clearInterval(this.updateTimer)
		clearInterval(this.timer)
	},
	computed: {
		markdownToHtml() {
			const tabs = this.notes.tabs
			return tabs.length > 1 ? tabs[this.noteTab]?.html ?? '' : marked.parse(this.changeLog)
		},
		// The core sends the notes of every release after this box's (core v0.4.148), each opening
		// with "## [0.5.N] - date". Split on parsed tokens: a heading inside a code block stays where
		// it is, and a reference link was resolved against the whole text before the split.
		notes() {
			const lead = []
			const tabs = []
			let older = ''
			for (const token of marked.lexer(this.changeLog)) {
				const version = token.type === 'heading' && token.depth === 2 && /^\[v?([^\]]+)\]/.exec(token.text)?.[1]
				if (version)
					tabs.push({ label: `v${version}`, tokens: [token] })
				// the core's own last line when it cut the list (service/release_notes.go): under the tabs, not in the oldest one
				else if (token.type === 'paragraph' && token.text.startsWith('Older versions are not shown here'))
					older = marked.parser([token])
				else
					(tabs.at(-1)?.tokens ?? lead).push(token)
			}
			if (tabs.length < 2)
				return { tabs: [], older: '' }
			tabs[0].tokens.unshift(...lead)
			return { tabs: tabs.map(tab => ({ label: tab.label, html: marked.parser(tab.tokens) })), older }
		},
		netLine() {
			return {
				ok: { class: 'has-text-success-on-scheme', text: this.$t('The download servers answer.') },
				slow: { class: 'has-text-warning-on-scheme', text: this.$t('The download servers are slow: the update may take a long time.') },
				unreachable: { class: 'has-text-danger-on-scheme', text: this.$t('The download servers do not answer: the update would fail now.') },
			}[this.netCheck?.status] ?? { class: '', text: '' }
		},
		// the log of an update that failed ends on the installer's own words for it
		logFailed() {
			return this.logOnly && this.updateLogText.includes('CasaOS upgrade failed')
		},
		updateLogText() {
			// The installer writes plain text; drop the colour codes a sub-command may leave behind.
			// eslint-disable-next-line no-control-regex -- strips ANSI colour codes from the update log
			return this.updateLogs.replace(/\u001B\[[0-9;]*m/g, '')
		},
	},
	watch: {
		noteTab() {
			if (this.$refs.log)
				this.$refs.log.scrollTop = 0
		},
		updateLogs() {
			this.$nextTick(() => {
				const log = this.$refs.log
				if (log)
					log.scrollTop = log.scrollHeight
			})
		},
	},
	methods: {
		// where the last backup went, else the first destination, as the dashboard's Back up does
		async readBackupTarget() {
			try {
				const [destinations, runs] = await Promise.all([this.$api.backup.getDestinations(), this.$api.backup.getRuns()])
				this.backupTo = backupTarget(destinations.data.data || [], backupTile(runs.data.data || []).destination)
			} catch {
				this.backupTo = ''
			}
		},
		// an older core has no check (400 or 404): no line, the window as before. Any other failure
		// (the 60 s timeout of a slow network, a 5xx, no answer) is said, not hidden
		async checkNetwork() {
			this.netChecking = true
			this.netFailed = false
			try {
				const res = await this.$api.sys.checkUpdateNetwork()
				const result = res.data.data
				const known = ['ok', 'slow', 'unreachable'].includes(result?.status)
				this.netCheck = known ? result : null
				this.netFailed = !known
			} catch (error) {
				this.netCheck = null
				this.netFailed = ![400, 404].includes(error?.response?.status)
			} finally {
				this.netChecking = false
			}
		},
		// the box itself, said first: the services holding its files are stopped for the copy. Its progress is the Backups dialog's.
		backupBox() {
			const name = this.backupTo
			this.$buefy.dialog.confirm({
				title: this.$t('Back up this box to {name}?', { name }),
				message: this.$t('The services holding its files are stopped for the length of the copy, so the dashboard is unreachable for a few seconds. The backup shows in History as "This box".'),
				confirmText: this.$t('Back up'),
				cancelText: this.$t('Cancel'),
				onConfirm: async () => {
					try {
						await this.$api.backup.backupSystem(name, true)
					} catch (error) {
						const detail = error?.response?.data?.message
						this.$buefy.toast.open({ message: escape(detail || error.message), type: 'is-danger', duration: 6000 })
						return
					}
					this.$buefy.toast.open({ message: this.$t('Backup of this box started.'), type: 'is-success', duration: 5000 })
					this.$buefy.modal.open({
						component: defineAsyncComponent(() => import('@/components/settings/BackupDestinations.vue')),
						props: { initialTab: 'running' },
						hasModalCard: true,
						customClass: 'backup-modal',
						trapFocus: true,
						canCancel: ['escape'],
						scroll: 'keep',
						animation: 'zoom-in',
					})
				},
			})
		},
		/**
		 * @description: Update System Version and check update state
		 * @return {*} void
		 */
		async updateSystem() {
			this.isUpdating = true
			try {
				await this.$api.sys.updateCasaOS()
			} catch (error) {
				// refused (409: a package update or a package manager is working) or not started:
				// the button comes back, with the core's reason when it gave one
				this.isUpdating = false
				const detail = error?.response?.data?.message
				this.$buefy.toast.open({
					message: escape(this.$t('The update could not be started.') + (typeof detail === 'string' && detail ? ` ${detail}` : '')),
					type: 'is-danger',
				})
				return
			}
			// this.checkUpdateState();
			this.getUpdateLogs()
		},

		/**
		 * @description: Get update logs
		 * @return {*} void
		 */
		getUpdateLogs() {
			this.updateTimer = setInterval(() => {
				this.$api.file.getContent(`/var/log/casaos/upgrade.log`).then((res) => {
					this.updateLogs = res.data.data
					if (this.updateLogs.includes(`CasaOS upgrade successfully`)) {
						clearInterval(this.updateTimer)
						// responses still in flight carry the same line: reload once
						if (this.reloading)
							return
						this.reloading = true
						localStorage.setItem('is_update', 'true')
						this.reloadWhenBackendIsBack()
					} else if (this.updateLogs.includes(`CasaOS upgrade failed`)) {
						this.$buefy.toast.open({
							message: this.$t(`There seems to be a problem with the upgrade process, please try again!`),
							type: 'is-danger',
						})
						clearInterval(this.updateTimer)
						setTimeout(() => {
							this.isUpdating = false
						}, 1000)
					}
				}).catch(() => {}) // the services restart mid-update; the log comes back with them
			}, 200)
		},
		/**
		 * The upgrade restarts every service and rotates the token keys, so the session
		 * that started it is over either way. The page reloads - into the UI just
		 * installed - once the backend answers, or after two minutes regardless. Each
		 * probe is given three seconds: a probe left pending by a restarting service
		 * must not hold the reload.
		 *
		 * It does NOT clear the session, and that is the point. The tokens are already
		 * dead, so clearing them changes nothing in the case this was written for -- the
		 * first request after the reload 401s and the interceptor lands on the login page
		 * anyway. What it did change was the case nobody meant: this runs from an interval
		 * that used to outlive the dialog, so it could fire AFTER the owner had signed in
		 * again, and then it deleted a session that was alive. The unmount hook below stops
		 * that interval, but only in the dashboard doing the reloading -- and the dashboard
		 * doing the reloading is the OLD one, the version being replaced. Not clearing is
		 * what makes this safe no matter which version drove the upgrade.
		 */
		reloadWhenBackendIsBack() {
			const deadline = Date.now() + 120000
			const probe = () => Promise.race([
				this.$api.users.getUserStatus(),
				new Promise((_, reject) => setTimeout(() => reject(new Error('no answer')), 3000)),
			])
			const poll = () => probe()
				.then(() => location.reload())
				.catch(() => {
					if (Date.now() < deadline)
						setTimeout(poll, 1000)
					else
						location.reload()
				})
			setTimeout(poll, 1000)
		},
		/**
		 * @description: check update state if is_need is false then reload page
		 * @return {*} void
		 */
		checkUpdateState() {
			this.timer = setInterval(() => {
				this.$api.sys.getVersion().then((res) => {
					if (res.data.success == 200) {
						if (!res.data.data.is_need) {
							clearInterval(this.timer)
							location.reload()
						}
					}
				})
			}, 3000)
		},
	},
}
</script>

<style lang="scss">
.fixed-height {
	max-height: 20rem;
	overflow-y: auto;
}

// a bar only: the notes under it are the one panel, so the empty tab panels take no room
.update-modal .release-tabs {
	margin-bottom: 0.75rem;

	.tab-content {
		display: none;
	}
}

.update-log {
	min-height: 20rem;
	padding: 0;
	background: transparent;
	color: inherit;
	line-height: 1.5rem;
	white-space: pre-wrap;
	word-break: break-all;
}

.update-info-container {
	line-height: 1.5rem;
	// UpdateCompleteModal's unscoped rule of the same name says 0.75rem and came later in the bundle;
	// the two are kept equal so the import order cannot decide it.
	border-radius: 0.75rem;
	overflow: hidden;
	min-height: 20rem;

	h1,
	h2,
	h3,
	h4,
	h5,
	h6 {
		font-weight: bold;
		margin-bottom: 0.4rem;
	}

	h1 {
		font-size: 2em;
	}

	h2 {
		font-size: 1.5em;
	}

	h3 {
		font-size: 1.17em;
	}

	h4 {
		font-size: 1em;
	}

	h5 {
		font-size: 0.83em;
	}

	h6 {
		font-size: 0.67em;
	}

	ul {
		margin-bottom: 0.5em;

		li {
			list-style: disc;
			margin-left: 1rem;
		}
	}
}
</style>
