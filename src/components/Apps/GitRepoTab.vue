<template>
	<section class="modal-card-body git-repo-tab">
		<b-message v-if="error" size="is-small" type="is-danger">{{ error }}</b-message>

		<b-message v-if="gitApp.origin === 'adoptable'" size="is-small" type="is-info">
			{{ followable
				? $t('This app runs from a git work tree. Nothing changes until you act here: the first action makes CasaOS follow its repository.')
				: $t('This folder is not on a branch with a remote, so CasaOS cannot follow its repository yet.') }}
		</b-message>
		<b-message v-if="gitApp.blocked" size="is-small" type="is-danger">
			{{ $t('A rollback failed, so automatic rebuilds are stopped. Deploy or revert by hand to resume them.') }}
		</b-message>
		<b-message v-else-if="gitApp.auto_paused" size="is-small" type="is-warning">
			{{ $t('Automatic rebuild is paused since a revert. Turn it on again, or deploy by hand, to resume it.') }}
		</b-message>
		<!-- the same name on another commit: never redeployed automatically -->
		<b-message v-if="tagMoved" size="is-small" type="is-warning">
			<p>{{ $t('The tag {tag} now points at another commit: it is not redeployed automatically.', { tag: gitApp.check.remote_tag }) }}</p>
			<b-button :disabled="!canAct" :loading="busy === 'redeploy'" class="mt-2" rounded size="is-small"
				@click="deployTag(gitApp.check.remote_tag, 'redeploy')">
				{{ $t('Redeploy {tag}', { tag: gitApp.check.remote_tag }) }}
			</b-button>
		</b-message>

		<!-- one column: the repository and how it is reached, what calls it, what it last built and deployed -->
		<fold-card :name="$t('Repository')" :open="isOpen('repo')" :summary="summaries.repo" bare icon="source-branch" @update:open="setOpen('repo', $event)">
			<template v-if="stateTag" #side>
				<span :class="chipTone(stateTag.type)" class="_chip">{{ $t(stateTag.label) }}</span>
			</template>
			<div class="_body pt-2">
				<table class="table is-narrow is-fullwidth is-size-7">
					<tbody>
						<tr>
							<th>{{ $t('Remote') }}</th>
							<td class="git-repo-tab__mono">{{ gitApp.remote || '-' }}</td>
						</tr>
						<!-- an AppManagement older than tags sends no `follow`: the branch, as it was -->
						<tr v-if="!gitApp.follow">
							<th>{{ $t('Branch') }}</th>
							<td>{{ gitApp.branch || '-' }}</td>
						</tr>
						<tr v-else class="git-repo-tab__follow">
							<th>{{ $t('Mode') }}</th>
							<td>
								<div class="is-flex is-align-items-center is-flex-wrap-wrap">
									<b-select v-model="follow" :disabled="!canAct" class="mr-2 mb-1" size="is-small">
										<option value="branch">{{ $t('Follow a branch') }}</option>
										<option value="tags">{{ $t('Follow tags') }}</option>
									</b-select>
									<template v-if="follow === 'tags'">
										<b-input v-model="tagPattern" :disabled="!canAct" :placeholder="$t('Every version tag')" class="mr-2 mb-1" size="is-small"></b-input>
										<b-checkbox v-model="prereleases" :disabled="!canAct" class="mr-2 mb-1" size="is-small">
											{{ $t('Include pre-releases (-rc, -beta)') }}
										</b-checkbox>
									</template>
									<!-- the branch of a cloned app is the one its folder is on -->
									<span v-else-if="gitApp.follow === 'branch'" class="mr-2 mb-1">{{ gitApp.branch || '-' }}</span>
									<b-input v-else v-model="branch" :disabled="!canAct" :placeholder="$t('Default branch')" class="mr-2 mb-1" size="is-small"></b-input>
									<b-button v-if="followChanged" :disabled="!canAct" :loading="busy === 'follow'" class="mb-1" rounded size="is-small" @click="saveFollow">
										{{ $t('Save') }}
									</b-button>
								</div>
								<p v-if="firstInMode" class="_has-text-gray">{{ $t('The first deployment in this mode is manual; automatic deployment resumes after it.') }}</p>
							</td>
						</tr>
						<tr>
							<th>{{ $t('Deployed') }}</th>
							<td>
								<template v-if="gitApp.deployed">
									<span class="git-repo-tab__mono">{{ version(gitApp.deployed) }}</span>
									{{ gitApp.deployed.subject }} · {{ when(gitApp.deployed.at) }}
								</template>
								<span v-else class="_has-text-gray">{{ $t('Not deployed yet.') }}</span>
							</td>
						</tr>
						<tr v-if="gitApp.head">
							<th>{{ $t('In the folder') }}</th>
							<td>
								<span class="git-repo-tab__mono">{{ short(gitApp.head.commit) }}</span>
								{{ gitApp.head.subject }}
								<p v-if="!gitApp.head.tracked_files_clean" class="has-text-danger-on-scheme">
									{{ $t('Tracked files were modified in the folder. Every deployment is refused until they are restored.') }}
								</p>
							</td>
						</tr>
						<tr>
							<th>{{ $t('Last check') }}</th>
							<td>
								<span v-if="gitApp.check">{{ when(gitApp.check.at) }} · </span>{{ $t(checkLine.message, checkLine.params) }}
							</td>
						</tr>
						<tr v-if="stateTag">
							<th>{{ $t('State') }}</th>
							<td><b-tag :type="stateTag.type">{{ $t(stateTag.label) }}</b-tag></td>
						</tr>
					</tbody>
				</table>
			</div>
			<!-- what is done with the repository, under what is known of it -->
			<div class="_foot">
				<b-button :disabled="!canAct" :loading="busy === 'check'" rounded size="is-small" @click="check('check')">
					{{ $t('Check now') }}
				</b-button>
				<b-button :disabled="!canAct" :loading="busy === 'deploy'" rounded size="is-small" type="is-primary" @click="deploy">
					{{ $t('Fetch and rebuild') }}
				</b-button>
				<b-button v-if="tagMode" :disabled="!canAct" :loading="busy === 'tags'" rounded size="is-small" @click="listTags">
					{{ $t('Deploy a tag…') }}
				</b-button>
			</div>
			<!-- the remote's eligible tags, highest first, as the server answered them -->
			<div v-if="tags && tagMode" class="_body pt-3">
				<p v-if="!tags.length" class="is-size-7 _has-text-gray">{{ $t('No tag to deploy.') }}</p>
				<table v-else class="table is-narrow is-fullwidth is-size-7">
					<tbody>
						<tr v-for="(tag, index) in tags" :key="tag.name" class="git-repo-tab__tag">
							<td>
								<span class="git-repo-tab__mono">{{ tag.name }}</span> <span class="git-repo-tab__mono _has-text-gray">{{ short(tag.commit) }}</span>
							</td>
							<td>
								<b-tag v-for="label in labelsOf(tag, index)" :key="label" class="mr-1">{{ $t(label) }}</b-tag>
							</td>
							<td class="has-text-right">
								<b-button v-if="!labelsOf(tag, index).includes('deployed')" :disabled="!canAct" :loading="busy === `tag:${tag.name}`"
									rounded size="is-small" @click="pickTag(tag)">
									{{ $t('Deploy') }}
								</b-button>
							</td>
						</tr>
					</tbody>
				</table>
			</div>
		</fold-card>

		<fold-card :name="$t('Access')" :open="isOpen('access')" :summary="summaries.access" :tone="accessRefused ? 'is-bad' : ''" bare icon="key-variant" @update:open="setOpen('access', $event)">
			<div class="_body pt-2">
				<div class="is-flex is-align-items-center is-flex-wrap-wrap">
					<b-select v-model="access" :disabled="!canAct" class="mr-2 mb-2" size="is-small">
						<option value="none">{{ $t('Public repository, nothing needed') }}</option>
						<option value="key">{{ $t('Deploy key') }}</option>
						<option value="token">{{ $t('Access token') }}</option>
					</b-select>
					<!-- write-only: a saved token never comes back -->
					<b-input v-if="access === 'token'" v-model="token" :disabled="!canAct"
						:placeholder="gitApp.token_set ? $t('A token is saved. Type one to replace it.') : $t('Token')"
						autocomplete="off" class="mr-2 mb-2 _token" password-reveal size="is-small" type="password"></b-input>
					<b-button :disabled="!canAct" :loading="busy === 'access'" class="mr-2 mb-2" rounded size="is-small" @click="saveAccess">
						{{ $t('Save') }}
					</b-button>
					<b-button :disabled="!canAct" :loading="busy === 'test'" class="mb-2" rounded size="is-small" @click="check('test')">
						{{ $t('Test access') }}
					</b-button>
				</div>
				<div v-if="gitApp.access === 'key' && gitApp.public_key" class="is-flex is-align-items-flex-start">
					<pre class="git-repo-tab__text is-flex-grow-1 mr-2">{{ gitApp.public_key }}</pre>
					<b-button :aria-label="$t('Copy the public key')" :label="$t('Copy')" rounded size="is-small" @click="copyText(gitApp.public_key)"></b-button>
				</div>
			</div>
		</fold-card>

		<!-- one line, never folded: the switch and what it means are all there is -->
		<section class="settings-card has-anatomy">
			<div class="_head git-repo-tab__auto">
				<span aria-hidden="true" class="_tile is-plain"><b-icon icon="autorenew" /></span>
				<div class="_text">
					<p class="_name">{{ $t('Automatic rebuild') }}</p>
					<p class="_hint">
						{{ tagMode ? $t('Deploy a newer tag as soon as a check finds it') : $t('Deploy a new commit as soon as a check finds it') }}
					</p>
					<p class="is-size-7 has-text-danger-on-scheme">
						{{ tagMode ? $t('It runs whatever is tagged with a higher version.') : $t('It runs whatever is pushed to the branch.') }}
					</p>
				</div>
				<b-switch :disabled="!canAct" :model-value="autoDeploy" class="mr-0" size="is-small" @update:model-value="setAutoDeploy">
					<span class="is-sr-only">{{ tagMode ? $t('Deploy a newer tag as soon as a check finds it') : $t('Deploy a new commit as soon as a check finds it') }}</span>
				</b-switch>
			</div>
		</section>

		<!-- an AppManagement older than webhooks sends no `webhook`: nothing to show -->
		<fold-card v-if="webhook" :name="$t('Webhook')" :open="isOpen('webhook')" :summary="summaries.webhook" bare icon="webhook" @update:open="setOpen('webhook', $event)">
			<!-- beside the folding button, not in it: it works with the card folded -->
			<template #side>
				<b-switch :disabled="!canAct" :model-value="webhookOn" class="mr-0" size="is-small" @update:model-value="setWebhook">
					<span class="is-sr-only">{{ $t('Check on every push') }}</span>
				</b-switch>
			</template>
			<div class="_body">
				<p v-if="!webhook.enabled" class="is-size-7 _has-text-gray">
					{{ $t('Off: new commits wait for the five-minute check. A restored app comes back with its webhook off; turning it on makes a new secret to give the forge.') }}
				</p>
				<div v-else class="is-size-7">
					<p class="has-text-weight-bold mb-1">{{ $t('URL') }}</p>
					<div class="is-flex is-align-items-center mb-1">
						<span class="git-repo-tab__mono is-flex-grow-1 mr-2">{{ webhookUrl }}</span>
						<b-button :aria-label="$t('Copy the URL')" :label="$t('Copy')" rounded size="is-small" @click="copyText(webhookUrl)"></b-button>
					</div>
					<p class="is-size-7 _has-text-gray mb-2">{{ $t('If your forge reaches the box by another address (a domain, a tunnel), use that one instead.') }}</p>

					<p class="has-text-weight-bold mb-1">{{ $t('Secret') }}</p>
					<div class="is-flex is-align-items-center is-flex-wrap-wrap mb-2">
						<!-- hidden until asked: the screen may be shared -->
						<span v-if="showSecret" class="git-repo-tab__mono is-flex-grow-1 mr-2 mb-1">{{ webhook.secret }}</span>
						<span v-else :aria-label="$t('Hidden')" class="git-repo-tab__mono is-flex-grow-1 mr-2 mb-1" role="img">••••••••••••••••</span>
						<b-button :label="showSecret ? $t('Hide') : $t('Show')" class="mr-2 mb-1" rounded size="is-small" @click="showSecret = !showSecret"></b-button>
						<b-button :aria-label="$t('Copy the secret')" :label="$t('Copy')" class="mr-2 mb-1" rounded size="is-small" @click="copyText(webhook.secret)"></b-button>
						<b-button :disabled="!canAct" :label="$t('Regenerate')" :loading="busy === 'secret'" class="mb-1" rounded size="is-small" @click="confirmRegenerate"></b-button>
					</div>

					<p class="has-text-weight-bold mb-1">{{ $t('How to set it up') }}</p>
					<b-tabs v-model="howTo" :animated="false" size="is-small">
						<b-tab-item v-for="guide in howTos" :key="guide.forge" :label="guide.forge" :value="guide.forge">
							<ol class="git-repo-tab__steps">
								<li v-for="step in guide.steps" :key="step">{{ $t(step) }}</li>
							</ol>
						</b-tab-item>
					</b-tabs>
				</div>
			</div>
			<div v-if="webhook.enabled" class="_foot is-size-7">
				<p class="has-text-weight-bold">{{ $t('Last delivery') }}</p>
				<p v-if="webhook.last_delivery" class="_grow">{{ deliveryLine }}</p>
				<p v-else class="_grow _has-text-gray">
					{{ $t('No delivery yet.') }} {{ $t('The forge must be able to reach the box. GitHub sends a ping as the webhook is saved: that is enough to check.') }}
				</p>
			</div>
		</fold-card>

		<fold-card :name="$t('Last build')" :open="isOpen('build')" :summary="summaries.build" :tone="lastFailed ? 'is-bad' : ''" bare icon="console" @update:open="setOpen('build', $event)">
			<div class="_body pt-2">
				<pre ref="log" class="git-repo-tab__text git-repo-tab__log">{{ log || noLog }}</pre>
			</div>
		</fold-card>

		<fold-card :name="$t('Last deployments')" :open="isOpen('deployments')" :summary="summaries.deployments" bare icon="history" @update:open="setOpen('deployments', $event)">
			<div class="_body pt-2">
				<p v-if="!history.length" class="is-size-7 _has-text-gray">{{ $t('No deployment yet.') }}</p>
				<table v-else class="table is-narrow is-fullwidth is-size-7">
					<tbody>
						<tr v-for="entry in history" :key="`${entry.commit}-${entry.at}`" class="git-repo-tab__deployment">
							<td>
								<span class="git-repo-tab__mono">{{ version(entry) }}</span> {{ entry.subject }}
								<p class="_has-text-gray">{{ when(entry.at) }}</p>
							</td>
							<td>
								<b-tag :type="outcomeTag(entry.outcome).type">{{ $t(outcomeTag(entry.outcome).label) }}</b-tag>
								<p v-if="entry.reason" class="_has-text-gray">{{ entry.reason }}</p>
							</td>
							<td class="has-text-right">
								<b-button v-if="canRevert(gitApp, entry)" :disabled="!canAct" :loading="busy === entry.commit" rounded
									size="is-small" @click="confirmRevert(entry)">
									{{ $t('Revert to this version') }}
								</b-button>
							</td>
						</tr>
					</tbody>
				</table>
			</div>
		</fold-card>
	</section>
</template>

<script>
import copy from 'clipboard-copy'
import escape from 'lodash/escape'
import FoldCard from './FoldCard.vue'
import { appendLog, canFollow, canRevert, checkEnded, checkSummary, gitBadge, isOlderTag, outcomeTag, shortCommit, tagLabels, timeAgo, versionName } from './gitApps'

const appOf = res => res.data.data

// The forge of a webhook delivery, as the server names it, as it is written.
const FORGES = { github: 'GitHub', gitea: 'Gitea', forgejo: 'Forgejo', gogs: 'Gogs', gitlab: 'GitLab' }

// Where each forge takes a webhook, and what to fill in. The field names are the
// forges' own English labels.
const HOW_TO = [
	{
		forge: 'GitHub',
		steps: [
			'In the repository: Settings › Webhooks › Add webhook.',
			'Payload URL: the URL above.',
			'Content type: application/json.',
			'Secret: the secret above.',
			'Which events: “Just the push event”.',
		],
	},
	{
		forge: 'Gitea/Forgejo',
		steps: [
			'In the repository: Settings › Webhooks › Add webhook › Gitea (or Forgejo).',
			'Target URL: the URL above.',
			'HTTP method: POST. POST content type: application/json.',
			'Secret: the secret above.',
			'Trigger on: Push events.',
		],
	},
	{
		forge: 'GitLab',
		steps: [
			'In the project: Settings › Webhooks › Add new webhook.',
			'URL: the URL above.',
			'Secret token: the secret above.',
			'Trigger: Push events and Tag push events.',
		],
	},
]

// A build or a deployment of this app moved on: read the app again.
function reloadMine(res) {
	if (this.isMine(res))
		this.reload()
}

// A build of this app ended. One that sent no line leaves no live log to show: the log the server kept takes its
// place, and the card stops saying that a build runs.
function buildOver(res) {
	if (!this.isMine(res))
		return
	if (this.liveLog === '')
		this.liveLog = null
	this.reload()
}

// The Repository tab: a git app, or a compose app whose folder is a git work
// tree. The panel owns the app; every answer carries the whole of it, and goes
// back up as `change`.
export default {
	name: 'GitRepoTab',
	components: { FoldCard },
	props: {
		appId: { type: String, required: true },
		gitApp: { type: Object, required: true },
	},
	emits: ['change'],
	data() {
		return {
			access: this.gitApp.access,
			token: '',
			autoDeploy: this.gitApp.auto_deploy,
			// what the Mode row shows until it is saved: the mode, the branch to
			// switch to, the tag filter
			follow: this.gitApp.follow || 'branch',
			branch: '',
			tagPattern: this.gitApp.tag_pattern || '',
			prereleases: Boolean(this.gitApp.prereleases),
			// null until "Deploy a tag…" lists them, then [{ name, commit }]
			tags: null,
			webhookOn: Boolean(this.gitApp.webhook && this.gitApp.webhook.enabled),
			showSecret: false,
			howTo: HOW_TO[0].forge,
			howTos: HOW_TO,
			// '' or what runs: access, auto, follow, webhook, secret, test, check, deploy,
			// tags, redeploy, tag:<name> of a listed tag, or the commit of a revert
			busy: '',
			error: '',
			// null until a build is followed live, then the log as its events bring it
			liveLog: null,
			// set as the panel closes, so a check it waits for stops being read
			closed: false,
			// card -> open or not, once the person folded or opened it, or once it opened by itself
			folds: {},
			// "Test access" ended on a check that failed, and neither a test passed nor the access was saved since
			testRefused: false,
			// on a phone only the repository starts open
			narrow: typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 768px)').matches,
		}
	},
	computed: {
		followable() {
			return canFollow(this.gitApp)
		},
		// nothing is sent while something runs: the server would answer 409
		canAct() {
			return !this.busy && !this.gitApp.operation && this.followable
		},
		checkLine() {
			return checkSummary(this.gitApp)
		},
		// the mode the server has, not the one being chosen
		tagMode() {
			return this.gitApp.follow === 'tags'
		},
		// a check that found no eligible tag keeps the tag it found before, and the
		// view still compares it: nothing to warn of then
		tagMoved() {
			const check = this.gitApp.check
			return this.tagMode && Boolean(check && !check.error && check.tag_moved)
		},
		followChanged() {
			if (this.follow !== this.gitApp.follow)
				return true
			return this.follow === 'tags' && (this.tagPattern.trim() !== (this.gitApp.tag_pattern || '') || this.prereleases !== Boolean(this.gitApp.prereleases))
		},
		// A mode chosen, or saved and not deployed in yet: the server deploys
		// automatically in tags only after a tag was deployed, in a branch only after
		// a commit was deployed from it, so the first one is by hand.
		firstInMode() {
			const deployed = this.gitApp.deployed
			return this.follow !== this.gitApp.follow || Boolean(deployed && this.tagMode !== Boolean(deployed.tag))
		},
		stateTag() {
			return gitBadge({ state: this.gitApp.state })
		},
		history() {
			return this.gitApp.history || []
		},
		log() {
			return this.liveLog === null ? (this.gitApp.build_log || '') : this.liveLog
		},
		// what stands for a log that has no line: a build runs (one followed live that has just started, or one
		// found running as the tab opens), or nothing was ever built
		noLog() {
			const operation = this.gitApp.operation
			return this.$t(this.liveLog === '' || (operation && operation.kind !== 'check') ? 'Building…' : 'No build yet.')
		},
		webhook() {
			return this.gitApp.webhook || null
		},
		// The access was refused at its test and no check has reached the repository since: one that does, whatever
		// started it, shows that the access works.
		accessRefused() {
			return this.testRefused && Boolean(this.gitApp.check && this.gitApp.check.error)
		},
		// the last deployment ended on a failure that the log explains: a repository that could not be reached, or a
		// run that was interrupted, left nothing to read there
		lastFailed() {
			return this.history.length > 0 && ['build_failed', 'failed', 'rolled_back'].includes(this.history[0].outcome)
		},
		// which failure it is, so that a new one is told from the one before
		failedBuild() {
			return this.lastFailed ? `${this.history[0].commit}-${this.history[0].at}` : ''
		},
		// A folded card opens by itself when what it holds is needed: the access after a test of it that was refused,
		// the webhook while the forge has not called yet (its URL and its secret are to copy), the build while one
		// runs and after one failed.
		auto() {
			return {
				access: this.accessRefused,
				webhook: Boolean(this.webhook && this.webhook.enabled && !this.webhook.last_delivery),
				// a check builds nothing: it does not open the log
				build: this.liveLog !== null || Boolean(this.gitApp.operation && this.gitApp.operation.kind !== 'check') || this.lastFailed,
			}
		},
		// What each folded card says of itself, from what the tab already shows.
		summaries() {
			// the last line of the log, without cutting all of it at every event of a build
			const text = this.log.trimEnd()
			const lastLine = text.slice(text.lastIndexOf('\n') + 1).trim()
			const access = { key: 'Deploy key', token: 'Access token' }[this.gitApp.access] || 'Public repository, nothing needed'
			const count = this.history.length
			// the address as it reads: no scheme, no account written in it, no ".git"
			const remote = String(this.gitApp.remote || '').replace(/^\w+:\/\/(?:[^@/]*@)?/, '').replace(/\.git$/, '')
			return {
				repo: [remote, this.tagMode ? '' : this.gitApp.branch].filter(Boolean).join(' · ') || '-',
				access: [this.$t(access), this.gitApp.access === 'token' && this.gitApp.token_set ? this.$t('a token is saved') : ''].filter(Boolean).join(' · '),
				webhook: this.webhook
					? (this.webhook.enabled
							? [this.$t('Check on every push'), this.webhook.last_delivery ? this.deliveryLine : this.$t('No delivery yet.')].join(' · ')
						// off, the line starts with the word: read alone, "Check on every push" would sound on
							: this.$t('Off: new commits wait for the five-minute check. A restored app comes back with its webhook off; turning it on makes a new secret to give the forge.'))
					: '',
				build: lastLine || this.noLog,
				deployments: count ? this.$t(count === 1 ? '{count} deployment' : '{count} deployments', { count }) : this.$t('No deployment yet.'),
			}
		},
		// the forge reaches the box where the owner does, unless told otherwise
		webhookUrl() {
			return window.location.origin + this.webhook.path
		},
		// ponytail: worded when the app is read, not redrawn while the tab stays open; add a minute timer if owners watch it
		deliveryLine() {
			const delivery = this.webhook.last_delivery
			// the time in the language of the message: a language without it falls
			// back to English, and a free-text locale never reaches Intl
			const locale = this.$te('Received {when}', this.$i18n.locale) ? this.$i18n.locale : 'en_us'
			return [
				this.$t('Received {when}', { when: timeAgo(delivery.at, locale) }),
				FORGES[delivery.forge] || this.$t('Unknown forge'),
				delivery.event,
				this.$t(delivery.result),
			].filter(Boolean).join(' · ')
		},
	},
	watch: {
		// A reason that appears opens its card, one folded by hand too; the card then stays as it is: it does not
		// fold under the eyes when its reason goes, and it can be folded while the reason holds.
		'auto': {
			immediate: true,
			handler(auto, before = {}) {
				const opened = Object.keys(auto).filter(card => auto[card] && !before[card])
				if (opened.length)
					this.folds = { ...this.folds, ...Object.fromEntries(opened.map(card => [card, true])) }
			},
		},
		// a build that fails opens its log, also one folded while the build ran
		'failedBuild': function (failed) {
			if (failed)
				this.folds = { ...this.folds, build: true }
		},
		'gitApp.access': function (value) {
			this.access = value
		},
		'gitApp.auto_deploy': function (value) {
			this.autoDeploy = value
		},
		'gitApp.follow': function (value) {
			this.follow = value || 'branch'
		},
		'gitApp.tag_pattern': function (value) {
			this.tagPattern = value || ''
		},
		'gitApp.prereleases': function (value) {
			this.prereleases = Boolean(value)
		},
		'gitApp.webhook.enabled': function (value) {
			this.webhookOn = Boolean(value)
			this.showSecret = false
		},
		log() {
			this.$nextTick(() => {
				if (this.$refs.log)
					this.$refs.log.scrollTop = this.$refs.log.scrollHeight
			})
		},
	},
	// Back from the forge's settings, where saving the webhook sends a ping: the last
	// delivery shows it without closing the panel.
	mounted() {
		window.addEventListener('focus', this.onFocus)
	},
	beforeUnmount() {
		this.closed = true
		window.removeEventListener('focus', this.onFocus)
	},
	methods: {
		// the repository and the deployments start open (the repository alone on a phone, and when nothing was
		// deployed yet), the rest folded
		isOpen(card) {
			const chosen = this.folds[card]
			if (chosen !== undefined)
				return chosen
			return card === 'repo' || (card === 'deployments' && !this.narrow && this.history.length > 0)
		},
		// Folded or opened by the person: it stays so until a new reason opens it again.
		setOpen(card, open) {
			this.folds = { ...this.folds, [card]: open }
			// the log could not scroll while it was hidden
			if (card === 'build' && open) {
				this.$nextTick(() => {
					if (this.$refs.log)
						this.$refs.log.scrollTop = this.$refs.log.scrollHeight
				})
			}
		},
		// the tone of a chip for the type of a tag, which is good or bad
		chipTone(type) {
			return type === 'is-success' ? 'is-ok' : 'is-bad'
		},
		canRevert,
		outcomeTag,
		short: shortCommit,
		version: versionName,

		labelsOf(tag, index) {
			return tagLabels(this.gitApp, tag, index)
		},

		when(at) {
			return new Date(at).toLocaleString()
		},

		messageOf(error) {
			const data = error && error.response && error.response.data
			return (data && data.message) || (error && error.message) || String(error)
		},

		// One action at a time; `request` resolves to the app the server answered.
		// True when the server took the action.
		async run(kind, request) {
			this.busy = kind
			this.error = ''
			try {
				this.$emit('change', await request())
				return true
			} catch (error) {
				this.error = this.messageOf(error)
				return false
			} finally {
				this.busy = ''
			}
		},

		// "Check now" and "Test access" run the same check; `kind` spins the right
		// button. The check answers as it starts, and the button spins until it ends.
		check(kind) {
			return this.run(kind, async () => {
				const started = appOf(await this.$api.gitApps.check(this.appId))
				this.$emit('change', started)
				const ended = await checkEnded(started, () => this.$api.gitApps.get(this.appId).then(appOf), { stop: () => this.closed })
				// asked from the Access card, a check that fails is an access that was refused
				if (kind === 'test')
					this.testRefused = Boolean(ended.check && ended.check.error)
				return ended
			})
		},

		// With no tag named, an app that follows tags gets the newest one there is,
		// which is older than the deployed one once that tag is gone: say so first.
		// ponytail: best-effort, from the last check; the server decides at the request
		// and a lower tag by hand is allowed, so a tag deleted since goes unasked.
		deploy() {
			const check = this.gitApp.check
			const newest = this.tagMode && check && !check.error ? check.remote_tag : ''
			return this.confirmOlder(newest, () => this.run('deploy', () => this.$api.gitApps.deploy(this.appId).then(appOf)))
		},

		// At once, or once confirmed when `tag` is an older version than the one
		// deployed; the server then pauses automatic deployment, as after a revert.
		// The title carries the tag: Buefy renders the message as HTML, the title as
		// text.
		confirmOlder(tag, action) {
			if (!isOlderTag(tag, this.gitApp.deployed && this.gitApp.deployed.tag))
				return action()
			this.$buefy.dialog.confirm({
				title: tag,
				message: this.$t('This is an older version than the one deployed; automatic rebuild is paused until you turn it on again or deploy by hand.'),
				confirmText: this.$t('Deploy'),
				cancelText: this.$t('Cancel'),
				type: 'is-warning',
				onConfirm: action,
			})
		},

		// The remote's eligible tags: it asks the remote, as a check does.
		async listTags() {
			this.busy = 'tags'
			this.error = ''
			try {
				this.tags = (await this.$api.gitApps.tags(this.appId)).data.data
			} catch (error) {
				this.error = this.messageOf(error)
			} finally {
				this.busy = ''
			}
		},

		pickTag(tag) {
			return this.confirmOlder(tag.name, () => this.deployTag(tag.name, `tag:${tag.name}`))
		},

		// Any eligible tag by hand, a moved one included; the list is done with once
		// the server took it.
		async deployTag(tag, kind) {
			if (await this.run(kind, () => this.$api.gitApps.deploy(this.appId, { tag }).then(appOf)))
				this.tags = null
		},

		async saveAccess() {
			// an empty token field keeps the token that is saved
			const body = this.access === 'token' && this.token ? { access: this.access, token: this.token } : { access: this.access }
			if (await this.run('access', () => this.$api.gitApps.update(this.appId, body).then(appOf))) {
				this.token = ''
				// the access that was refused is no longer the one that is saved
				this.testRefused = false
			}
		},

		async setAutoDeploy(value) {
			this.autoDeploy = value
			if (!await this.run('auto', () => this.$api.gitApps.update(this.appId, { auto_deploy: value }).then(appOf)))
				this.autoDeploy = this.gitApp.auto_deploy
		},

		// A pattern and pre-releases for tags; a branch left empty is the remote's
		// default. The server keeps the tag filter while the app follows a branch.
		async saveFollow() {
			const body = this.follow === 'tags'
				? { follow: 'tags', tag_pattern: this.tagPattern.trim(), prereleases: this.prereleases }
				: { follow: 'branch', branch: this.branch.trim() || undefined }
			if (await this.run('follow', () => this.$api.gitApps.update(this.appId, body).then(appOf)))
				this.branch = ''
		},

		// For tags, the server pauses only on the way down; a version that is no older
		// lifts the pause, as any tag deployed by hand does.
		confirmRevert(entry) {
			const pauses = !this.tagMode || isOlderTag(entry.tag, this.gitApp.deployed && this.gitApp.deployed.tag)
			this.$buefy.dialog.confirm({
				title: this.$t('Revert to this version'),
				message: escape(pauses
					? this.$t('The app goes back to {commit}, and automatic rebuild is paused until you turn it on again or deploy by hand.', { commit: shortCommit(entry.commit) })
					: this.$t('The app goes back to {commit}.', { commit: shortCommit(entry.commit) })),
				confirmText: this.$t('Revert to this version'),
				cancelText: this.$t('Cancel'),
				type: 'is-warning',
				onConfirm: () => this.run(entry.commit, () => this.$api.gitApps.deploy(this.appId, { commit: entry.commit }).then(appOf)),
			})
		},

		// A browser may refuse the clipboard (a box served over plain http): say so.
		copyText(text) {
			Promise.resolve(copy(text)).then(
				() => this.$buefy.toast.open({ message: this.$t('Copied to clipboard'), type: 'is-success' }),
				() => this.$buefy.toast.open({ message: this.$t('The text could not be copied.'), type: 'is-danger' }),
			)
		},

		onFocus() {
			if (this.webhook && this.webhook.enabled && !this.busy)
				this.reload()
		},

		// On at once; off only once confirmed, since the secret goes with it.
		setWebhook(value) {
			this.webhookOn = value
			if (value)
				return this.saveWebhook({ webhook_enabled: true })
			this.$buefy.dialog.confirm({
				title: this.$t('Turn the webhook off'),
				message: this.$t('The secret is forgotten. Turning the webhook on again makes a new one, to give the forge again.'),
				confirmText: this.$t('Turn off'),
				cancelText: this.$t('Cancel'),
				type: 'is-warning',
				onConfirm: () => this.saveWebhook({ webhook_enabled: false }),
				onCancel: () => {
					this.webhookOn = true
				},
			})
		},

		// The switch goes back to what the server has when it refuses.
		async saveWebhook(body) {
			if (!await this.run('webhook', () => this.$api.gitApps.update(this.appId, body).then(appOf)))
				this.webhookOn = Boolean(this.webhook.enabled)
		},

		confirmRegenerate() {
			this.$buefy.dialog.confirm({
				title: this.$t('Regenerate the secret'),
				message: this.$t('The forge is refused from this moment until it is given the new secret.'),
				confirmText: this.$t('Regenerate'),
				cancelText: this.$t('Cancel'),
				type: 'is-warning',
				onConfirm: () => this.run('secret', () => this.$api.gitApps.update(this.appId, { regenerate_webhook_secret: true }).then(appOf)),
			})
		},

		async reload() {
			try {
				this.$emit('change', appOf(await this.$api.gitApps.get(this.appId)))
			} catch (error) {
				this.error = this.messageOf(error)
			}
		},

		isMine(res) {
			return res.Properties['app:name'] === this.appId
		},
	},
	sockets: {
		'app:git-build-begin': function (res) {
			if (!this.isMine(res))
				return
			this.liveLog = ''
			// every build that starts opens its log, also one folded during the build before
			this.folds = { ...this.folds, build: true }
			this.reload()
		},
		'app:git-build-progress': function (res) {
			if (this.isMine(res))
				this.liveLog = appendLog(this.log, res.Properties.message)
		},
		'app:git-build-end': buildOver,
		'app:git-build-error': buildOver,
		'app:git-deploy-end': reloadMine,
		'app:git-deploy-error': reloadMine,
	},
}
</script>

<style lang="scss" scoped>
.git-repo-tab__mono {
	font-family: monospace;
	word-break: break-all;
}

.git-repo-tab__text {
	white-space: pre-wrap;
	word-break: break-all;
	font-size: 0.75rem;
}

.git-repo-tab__log {
	max-height: 16rem;
	overflow-y: auto;
}

.git-repo-tab__steps {
	list-style: decimal;
	padding-left: 1.5rem;
}

.git-repo-tab {
	// on a phone the three cells of a deployment go one under the other: side by side they are wider than the card
	@media (max-width: 768px) {
		.git-repo-tab__deployment {
			display: flex;
			flex-direction: column;
			padding: 0.375rem 0;

			td {
				padding-top: 0.125rem;
				padding-bottom: 0.125rem;
				border-bottom: 0;
				text-align: left !important;
			}

			& + .git-repo-tab__deployment {
				border-top: 1px solid var(--casa-divider-soft);
			}
		}
	}

	// the switch keeps its place at the right of the card's one line
	._head.git-repo-tab__auto {
		flex-wrap: nowrap;

		@media (max-width: 768px) {
			._tile {
				display: none;
			}
		}
	}

	// one column, messages and cards alike, no wider than a line reads well; the window keeps its width for the
	// other tabs
	> * {
		max-width: 46rem;
		margin-right: auto;
		margin-left: auto;
	}

	// a table is its card's body: no ground of its own
	.table {
		margin-bottom: 0;
		background: transparent;

		th {
			color: var(--casa-text-secondary);
			font-weight: 600;
			white-space: nowrap;

			// on a phone the names wrap: the values keep the room a select needs
			@media (max-width: 768px) {
				white-space: normal;
			}
		}

		td,
		th {
			border-color: var(--casa-divider-soft);
		}

		tr:last-child td,
		tr:last-child th {
			border-bottom-width: 0;
		}
	}

	// the placeholder of a saved token is a sentence: the field takes the line
	._token {
		flex: 1 1 14rem;
	}
}
</style>
