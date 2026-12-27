<template>
	<div class="modal-card git-app">
		<header class="modal-card-head has-tile">
			<span class="_tile" aria-hidden="true"><b-icon icon="source-branch" /></span>
			<div class="_text">
				<h3 class="title is-header">{{ $t('An app from a git repository') }}</h3>
				<p v-if="step === 'review'" class="is-size-7 _has-text-gray">{{ $t('Read from {files}.', { files: app.compose.files.join(', ') }) }}</p>
			</div>
			<!-- while it runs, where the deployment stands; its end is said in full under the steps -->
			<span v-if="step === 'deploy' && !outcome" class="_chip is-info">{{ status }}</span>
		</header>

		<section class="modal-card-body">
			<!-- where the three steps stand -->
			<ol class="_steps mb-3">
				<li v-for="(label, index) in stepLabels" :key="label" :aria-current="index === stepIndex ? 'step' : null" :class="{ 'is-current': index === stepIndex, 'is-done': index < stepIndex }" class="is-size-7">
					<span class="_mark" aria-hidden="true">{{ index < stepIndex ? '✓' : index + 1 }}</span>
					<span>{{ $t(label) }}</span>
				</li>
			</ol>

			<b-message v-if="error" class="mb-3" size="is-small" type="is-danger">
				<p>{{ error }}</p>
				<!-- a repository without a compose file: what to add, as the server wrote it -->
				<pre v-if="example" class="git-app__text mt-2">{{ example }}</pre>
			</b-message>

			<!-- 1. the repository, and how to reach it -->
			<template v-if="step === 'repository'">
				<section class="settings-card has-anatomy">
					<div class="_body pt-3">
						<b-field :label="$t('Repository URL')">
							<b-input v-model="url" :disabled="!!app" placeholder="https://github.com/owner/app.git"></b-input>
						</b-field>
						<b-field :label="$t('Mode')">
							<b-select v-model="follow" :disabled="!!app" expanded>
								<option value="branch">{{ $t('Follow a branch') }}</option>
								<option value="tags">{{ $t('Follow tags') }}</option>
							</b-select>
						</b-field>
						<b-field v-if="follow === 'branch'" :label="$t('Branch')" :message="$t('Empty: the branch the repository names as its default.')">
							<b-input v-model="branch" :disabled="!!app"></b-input>
						</b-field>
						<template v-else>
							<b-field :label="$t('Tag pattern')" :message="$t('For example v2.* to stay on version 2; empty for every version tag.')">
								<b-input v-model="tagPattern" :disabled="!!app"></b-input>
							</b-field>
							<b-field>
								<b-checkbox v-model="prereleases" :disabled="!!app">{{ $t('Include pre-releases (-rc, -beta)') }}</b-checkbox>
							</b-field>
						</template>
						<b-field :label="$t('App name')" class="mb-0">
							<b-input v-model="name" :disabled="!!app"></b-input>
						</b-field>
					</div>
				</section>

				<section class="settings-card has-anatomy">
					<div class="_body pt-3">
						<b-field :label="$t('Access')" class="mb-0">
							<b-select v-model="access" :disabled="!!app" expanded>
								<option value="none">{{ $t('Public repository, nothing needed') }}</option>
								<option value="key">{{ $t('Deploy key') }}</option>
								<option value="token">{{ $t('Access token') }}</option>
							</b-select>
						</b-field>
						<b-field v-if="access === 'token'" :label="$t('Token')" class="mb-0">
							<b-input v-model="token" :disabled="!!app" autocomplete="off" password-reveal type="password"></b-input>
						</b-field>

						<!-- The key is made as the app is registered, and nothing is cloned until
							the owner has added it to the repository. -->
						<template v-if="app && app.public_key">
							<p class="is-size-7">{{ $t('Add this key to the repository as a read-only deploy key, then continue.') }}</p>
							<div class="is-flex is-align-items-flex-start">
								<pre class="git-app__text is-flex-grow-1 mr-2">{{ app.public_key }}</pre>
								<b-button :label="$t('Copy')" rounded size="is-small" @click="copyKey"></b-button>
							</div>
						</template>
					</div>
				</section>

				<!-- the check runs on the server, and Cancel waits for it: say what takes the time -->
				<p v-if="cloning" class="is-size-7 _has-text-gray mt-2">{{ $t('Cloning the repository…') }}</p>
			</template>

			<!-- 2. what the repository will run, before anything runs -->
			<template v-else-if="step === 'review'">
				<section v-for="service in app.compose.services" :key="service.name" class="git-app__service settings-card has-anatomy">
					<div class="_head">
						<div class="_text">
							<p class="_name">{{ service.name }}</p>

							<p v-if="service.ports && service.ports.length" class="_hint">
								{{ $t('Published ports: {ports}', { ports: service.ports.join(', ') }) }}
							</p>
							<p v-if="service.volumes && service.volumes.length" class="_hint">
								{{ $t('Volumes: {volumes}', { volumes: service.volumes.join(', ') }) }}
							</p>
						</div>
						<span v-if="service.build" class="_chip is-info">{{ $t('built from the repository') }}</span>
						<span v-else class="_chip _mono _image">{{ service.image }}</span>
					</div>
				</section>

				<b-message v-if="sensitive.length" class="mb-3" size="is-small" type="is-warning">
					<p>{{ $t('These services reach beyond their own container. Deploy them only from a repository you trust.') }}</p>
					<p v-for="service in sensitive" :key="service.name">
						{{ service.name }}: {{ service.sensitive.map(option => $t(sensitiveLabel(option))).join(', ') }}
					</p>
				</b-message>

				<section class="settings-card has-anatomy">
					<div class="_head pb-0">
						<p class="_text _name">.env</p>
					</div>
					<div class="_body pt-2">
						<p class="is-size-7 _has-text-gray">
							{{ $t('As with docker compose, COMPOSE_FILE names the compose file to deploy (docker-compose.prod.yml) and COMPOSE_PROFILES turns profiles on. The summary above shows the default file until the first deployment.') }}
						</p>
						<p v-if="app.env_tracked" class="is-size-7 _has-text-gray">
							{{ $t('The repository tracks its .env file, so it cannot be edited here: an edit would modify a tracked file and block every later deployment.') }}
						</p>
						<Codemirror :options="envOptions" :value="env" class="git-app__env" @input="env = $event"></Codemirror>
					</div>
				</section>

				<!-- an env_file the clone lacks (backend/.env beside backend/env.example, #285): written with the first deployment -->
				<section v-for="file in app.env_files || []" :key="file.path" class="settings-card has-anatomy">
					<div class="_head pb-0">
						<p class="_text _name _mono">{{ file.path }}</p>
					</div>
					<div class="_body pt-2">
						<p class="is-size-7 _has-text-gray">
							{{ file.exists
								? $t('This file is already in the folder, from a deployment that failed. Leave it empty to keep it, or write it again here.')
								: file.template !== null
									? $t('The compose file reads this file and the repository does not have it: it is prefilled from the example beside it.')
									: $t('The compose file reads this file and the repository does not have it: write it here, or the deployment fails.') }}
						</p>
						<Codemirror :options="envFileOptions" :value="envFiles[file.path]" class="git-app__env" @input="envFiles[file.path] = $event"></Codemirror>
					</div>
				</section>
			</template>

			<!-- 3. the deployment, and the build as it goes -->
			<section v-else class="settings-card has-anatomy">
				<div class="_body pt-3">
					<p v-if="outcome" :class="statusClass" class="is-size-7 has-text-weight-semibold">{{ status }}</p>
					<pre ref="log" class="git-app__text git-app__log">{{ log }}</pre>
				</div>
			</section>
		</section>

		<footer class="modal-card-foot is-flex is-justify-content-flex-end">
			<b-button v-if="step !== 'deploy'" :disabled="busy" rounded @click="cancel">{{ $t('Cancel') }}</b-button>
			<b-button v-if="step === 'repository' && !app" :disabled="!canRegister" :loading="busy" rounded type="is-primary" @click="register">
				{{ $t('Next') }}
			</b-button>
			<b-button v-else-if="step === 'repository' && !tagsRefused" :loading="busy" rounded type="is-primary" @click="clone">
				{{ error ? $t('Retry') : $t('Continue') }}
			</b-button>
			<b-button v-else-if="step === 'review'" :loading="busy" rounded type="is-primary" @click="deploy">
				{{ $t('Deploy') }}
			</b-button>
			<template v-else-if="step === 'deploy'">
				<!-- a first deployment that failed leaves an app on no card: it is retried
					or deleted here, or it holds its name for nothing. Close is never the
					primary button. -->
				<b-button v-if="failed" :disabled="busy" rounded type="is-danger" @click="cancel">{{ $t('Delete this app') }}</b-button>
				<b-button rounded @click="$emit('close')">
					{{ outcome ? $t('Close') : $t('Continue in background') }}
				</b-button>
				<b-button v-if="failed" :loading="busy" rounded type="is-primary" @click="deploy">{{ $t('Deploy again') }}</b-button>
			</template>
		</footer>
	</div>
</template>

<script>
import copy from 'clipboard-copy'
import Codemirror from '@/components/basicComponents/CodeMirror.vue'
import events from '@/events/events'
import { appendLog, checkEnded, projectName, sensitiveLabel, sensitiveServices } from './gitApps'

// An app from a git repository, in three steps: register it (a deploy key is
// made there), clone it and review what it runs, then deploy it and follow the
// build. The dialog closes only through its own buttons, because Cancel deletes
// an app registered and never deployed.
export default {
	name: 'GitAppModal',
	components: { Codemirror },
	emits: ['close'],
	data() {
		return {
			step: 'repository',
			url: '',
			// "branch" or "tags"
			follow: 'branch',
			branch: '',
			tagPattern: '',
			prereleases: false,
			name: '',
			access: 'none',
			token: '',
			// the GitApp as the server last answered, once registered
			app: null,
			env: '',
			// by path, the env_files to write with the first deployment
			envFiles: {},
			log: '',
			built: false,
			// '' while it runs, then deployed, build_failed or failed
			outcome: '',
			reason: '',
			busy: false,
			cloning: false,
			error: '',
			example: '',
			// set as the dialog goes, so a check it waits for stops being read
			closed: false,
		}
	},
	computed: {
		// the three steps, as the head of the window names them
		stepLabels() {
			return ['Repository', 'Review (step)', 'Deployment']
		},
		stepIndex() {
			return ['repository', 'review', 'deploy'].indexOf(this.step)
		},
		canRegister() {
			return Boolean(this.url.trim() && this.name.trim() && (this.access !== 'token' || this.token))
		},
		sensitive() {
			return sensitiveServices(this.app && this.app.compose)
		},
		// tags asked for, and a branch app registered: a server older than tags
		tagsRefused() {
			return this.follow === 'tags' && Boolean(this.app) && this.app.follow !== 'tags'
		},
		// read once, as the editor mounts on the review step
		// an env_file is never tracked: it stays editable when the root .env is not
		envFileOptions() {
			return { ...this.envOptions, readOnly: false }
		},
		envOptions() {
			return { mode: 'text/x-sh', theme: 'monokai', lineNumbers: true, lineWrapping: true, readOnly: Boolean(this.app && this.app.env_tracked) }
		},
		status() {
			if (this.outcome === 'deployed')
				return this.$t('Deployed')
			if (this.outcome === 'build_failed')
				return this.$t('The build failed: {reason}', { reason: this.reason })
			if (this.outcome === 'failed')
				return this.$t('The deployment failed: {reason}', { reason: this.reason })
			return this.built ? this.$t('Built. Starting the app…') : this.$t('Building…')
		},
		failed() {
			return Boolean(this.outcome) && this.outcome !== 'deployed'
		},
		statusClass() {
			return { 'has-text-success-on-scheme': this.outcome === 'deployed', 'has-text-danger-on-scheme': this.failed }
		},
	},
	watch: {
		// The name follows the URL until somebody types one.
		url(next, previous) {
			if (this.name === projectName(previous))
				this.name = projectName(next)
		},
		log() {
			this.$nextTick(() => {
				if (this.$refs.log)
					this.$refs.log.scrollTop = this.$refs.log.scrollHeight
			})
		},
	},
	beforeUnmount() {
		this.closed = true
	},
	methods: {
		sensitiveLabel,

		async register() {
			const tags = this.follow === 'tags'
			this.busy = true
			this.error = ''
			try {
				// a branch app is registered with the body it always had
				const res = await this.$api.gitApps.create({
					name: this.name.trim(),
					url: this.url.trim(),
					branch: tags ? undefined : this.branch.trim() || undefined,
					follow: tags ? 'tags' : undefined,
					tag_pattern: tags ? this.tagPattern.trim() || undefined : undefined,
					prereleases: tags ? this.prereleases : undefined,
					access: this.access,
					token: this.access === 'token' ? this.token : undefined,
				})
				this.app = res.data.data
				// An AppManagement older than tags ignores them and registers a branch
				// app, which would deploy every push: take it back.
				if (this.tagsRefused) {
					this.error = this.$t('This CasaOS cannot follow tags yet: update it, or follow a branch.')
					try {
						await this.$api.gitApps.remove(this.app.app)
						this.app = null
					} catch {
						// kept, so that Cancel deletes it; the footer offers nothing else
					}
					return
				}
			} catch (error) {
				this.fail(error)
				return
			} finally {
				this.busy = false
			}
			// with a key, the owner adds it to the repository before anything is cloned
			if (this.access !== 'key')
				await this.clone()
		},

		// The check answers as it starts; the clone has ended once no check runs.
		// A clone that failed -- no access, no compose file -- says why in
		// check.error, and a missing compose file comes with an example to add.
		async clone() {
			this.busy = true
			this.cloning = true
			this.error = ''
			this.example = ''
			try {
				const name = this.app.app
				const started = await this.$api.gitApps.check(name)
				const app = await checkEnded(started.data.data, () => this.$api.gitApps.get(name).then(res => res.data.data), { stop: () => this.closed })
				if (this.closed)
					return
				this.app = app
				if (!app.cloned || !app.compose) {
					this.error = (app.check && app.check.error) || this.$t('CasaOS could not clone the repository.')
					this.example = app.compose_example || ''
					return
				}
				this.env = app.env_template || ''
				// one already there (a deployment that failed) is kept unless written again
				this.envFiles = Object.fromEntries((app.env_files || []).map(file => [file.path, file.exists ? '' : file.template || '']))
				this.step = 'review'
			} catch (error) {
				this.fail(error)
			} finally {
				this.busy = false
				this.cloning = false
			}
		},

		async deploy() {
			const before = { outcome: this.outcome, reason: this.reason }
			// Cleared before the request: the events of a build that fails at once can
			// arrive ahead of its answer.
			this.outcome = ''
			this.reason = ''
			this.built = false
			this.busy = true
			this.error = ''
			try {
				// a repository that tracks .env deploys its own
				const body = this.app.env_tracked ? {} : { env: this.env }
				const files = (this.app.env_files || []).filter(file => !file.exists || this.envFiles[file.path] !== '')
				if (files.length)
					body.env_files = Object.fromEntries(files.map(file => [file.path, this.envFiles[file.path] || '']))
				await this.$api.gitApps.deploy(this.app.app, body)
				this.step = 'deploy'
			} catch (error) {
				// nothing started, so what the last attempt said still stands
				this.outcome = before.outcome
				this.reason = before.reason
				this.fail(error)
			} finally {
				this.busy = false
			}
		},

		// Registered and never deployed, the app is deleted rather than left holding
		// its name and its clone.
		async cancel() {
			if (!this.app) {
				this.$emit('close')
				return
			}
			this.busy = true
			this.error = ''
			try {
				await this.$api.gitApps.remove(this.app.app)
				this.$emit('close')
			} catch (error) {
				this.fail(error)
			} finally {
				this.busy = false
			}
		},

		copyKey() {
			copy(this.app.public_key)
			this.$buefy.toast.open({ message: this.$t('Copied to clipboard'), type: 'is-success' })
		},

		fail(error) {
			const data = error && error.response && error.response.data
			this.error = (data && data.message) || (error && error.message) || String(error)
		},

		finish(outcome, reason) {
			this.outcome = outcome
			this.reason = reason || ''
			// the app is on the grid once its containers exist, whatever became of them
			this.$EventBus.$emit(events.RELOAD_APP_LIST)
		},

		isMine(res) {
			return Boolean(this.app) && res.Properties['app:name'] === this.app.app
		},
	},
	sockets: {
		'app:git-build-begin': function (res) {
			if (this.isMine(res)) {
				this.log = ''
				this.built = false
			}
		},
		'app:git-build-progress': function (res) {
			if (this.isMine(res))
				this.log = appendLog(this.log, res.Properties.message)
		},
		'app:git-build-end': function (res) {
			if (this.isMine(res))
				this.built = true
		},
		'app:git-build-error': function (res) {
			if (this.isMine(res))
				this.finish('build_failed', res.Properties.message)
		},
		'app:git-deploy-error': function (res) {
			if (this.isMine(res))
				this.finish('failed', res.Properties.message)
		},
		'app:git-deploy-end': function (res) {
			if (this.isMine(res))
				this.finish('deployed', '')
		},
	},
}
</script>

<style lang="scss" scoped>
// a field's help line is secondary text
:deep(.help) {
	color: var(--casa-text-hint);
}

.git-app__text {
	white-space: pre-wrap;
	word-break: break-all;
	font-size: 0.75rem;
}

.git-app__log {
	height: 20rem;
	overflow-y: auto;
}

.git-app__env :deep(.CodeMirror) {
	height: 12rem;
	border-radius: 0.5rem;
	font-size: 0.8125rem;
}

// an image reference can be long: its chip wraps on a phone, where a chip otherwise never does
.git-app__service ._chip._image {
	height: auto;
	min-height: 1.375rem;
	max-width: 100%;
	padding-top: 0.125rem;
	padding-bottom: 0.125rem;
	white-space: normal;
}

// the three steps, as the two-factor setup writes its own
._steps {
	display: flex;
	flex-wrap: wrap;
	gap: 0.375rem 0.875rem;
	margin: 0;
	list-style: none;
	color: var(--casa-text-secondary);

	li {
		display: flex;
		align-items: center;
		gap: 0.375rem;
	}

	._mark {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 1.375rem;
		height: 1.375rem;
		border-radius: 50%;
		background: var(--casa-hover-tint);
		font-weight: 600;
	}

	.is-current {
		color: var(--casa-text-strong);
		font-weight: 600;

		._mark {
			background: var(--casa-accent);
			color: var(--casa-on-accent);
		}
	}

	.is-done ._mark {
		background: rgba($success, 0.16);
		color: $success;
	}
}
</style>
