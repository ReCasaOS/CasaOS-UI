<template>
	<div class="modal-card rebuild-modal touch-targets">
		<header class="modal-card-head has-tile">
			<span class="_tile" aria-hidden="true"><b-icon icon="backup-restore" /></span>
			<div class="_text">
				<h3 class="title is-header">{{ clone ? $t('Clone to this box') : $t('Rebuild this box') }}</h3>
				<p class="is-size-7 _has-text-gray">
					{{ $t('Settings first, then each app, from {name}.', { name: job ? job.destination : destination }) }}
				</p>
			</div>
		</header>

		<section class="modal-card-body">
			<b-loading v-model="isLoading" :is-full-page="false" />
			<b-message v-if="error" class="mb-3" size="is-small" type="is-danger">{{ error }}</b-message>
			<b-message v-if="hint" class="mb-3" size="is-small" type="is-warning">{{ hint }}</b-message>

			<!-- before: what would be restored, and what is missing -->
			<template v-if="!job && check">
				<b-message v-if="clone" class="mb-3" size="is-small" type="is-info">
					{{ $t('This box keeps its identity: it does not replace the other one, which can stay on.') }}
					<span class="is-block mt-2">{{ $t('Comes back: accounts and passwords, settings, file shares, destinations, backup plans and syncs (switched off).') }}</span>
					<span class="is-block">{{ $t('Stays from here: this box\'s identity, fleet, public sharing, disks and storage.') }}</span>
				</b-message>
				<b-message v-else class="mb-3" size="is-small" type="is-warning">
					{{ $t('Accounts, shares and fleet of the old box replace the ones here: you will have to sign in again with an account of the old box.') }}
					<span class="is-block mt-2">{{ $t('The old box must stay off: on the private network it would pass for this one.') }}</span>
				</b-message>
				<b-message v-if="check.needs_password" class="mb-3" size="is-small" type="is-warning">
					{{ $t('This destination keeps backups in a repository: enter its password in Backups first, or they are not read.') }}
				</b-message>
				<p class="is-size-7 _has-text-gray mb-3">
					{{ $t('If /DATA was merged from several disks on the old box, merge them again before rebuilding.') }}
				</p>
				<b-field :label="$t('Backup of the box')">
					<b-select v-model="boxStamp" expanded size="is-small">
						<option v-for="stamp in check.box_stamps" :key="stamp" :value="stamp">{{ when(stamp) }}</option>
					</b-select>
				</b-field>
				<div v-for="app in check.apps" :key="app.name" class="mb-2">
					<template v-if="clone">
						<span class="has-text-weight-medium">{{ app.name }}</span>
						<span class="is-size-7 _has-text-gray"> · {{ when(app.stamp) }} · {{ app.bytes ? size(app.bytes) : $t('size unknown') }}</span>
						<b-field :aria-label="app.name" class="mt-1" role="radiogroup">
							<b-radio-button v-for="option in choices" :key="option.value" :disabled="!!app.unreadable" :model-value="choice(app)" :name="`clone-${app.name}`" :native-value="option.value" size="is-small" @update:model-value="choose(app, $event)">
								{{ option.label }}
							</b-radio-button>
						</b-field>
					</template>
					<b-checkbox v-else :disabled="!!app.unreadable" :model-value="picked.includes(app.name)" @update:model-value="toggle(app)">
						<span class="has-text-weight-medium">{{ app.name }}</span>
						<span class="is-size-7 _has-text-gray"> · {{ when(app.stamp) }} · {{ app.bytes ? size(app.bytes) : $t('size unknown') }}</span>
					</b-checkbox>
					<p v-if="app.unreadable" class="is-size-7 has-text-danger">{{ app.unreadable }}</p>
					<p v-if="app.missing" class="is-size-7 has-text-warning">
						{{ $t('Not mounted: {paths}', { paths: app.missing.join(', ') }) }}
					</p>
				</div>
				<p v-if="modulesBack.length" class="is-size-7 mt-3">{{ $t('Modules installed again: {list}', { list: modulesBack.join(', ') }) }}</p>
				<p v-if="modulesHere.length" class="is-size-7 _has-text-gray">{{ $t('Modules already installed: {list}', { list: modulesHere.join(', ') }) }}</p>
				<p v-if="!clone && vmsBack.length" class="is-size-7 mt-3">{{ $t('Virtual machines put back: {list}', { list: vmsBack.join(', ') }) }}</p>
				<p v-if="!clone && vmsWithoutDisk.length" class="is-size-7 has-text-warning">{{ $t('Virtual machines whose disk is not on this machine: {list}', { list: vmsWithoutDisk.join(', ') }) }}</p>
				<p class="is-size-7 mt-3" :class="{ 'has-text-danger': tooBig }">
					{{ $t('About {need} needed, {free} free.', { need: size(need), free: size(check.free_bytes) }) }}
					<template v-if="check.unknown_sizes">{{ $t('Some backups do not say their size.') }}</template>
				</p>
			</template>

			<!-- under way, then the report -->
			<template v-if="job">
				<p class="mb-3">{{ phaseText }}</p>
				<p v-for="(note, i) in job.box_notes || []" :key="`note-${i}`" class="is-size-7 mb-3">{{ note }}</p>
				<b-message v-if="job.error" class="mb-3" size="is-small" type="is-danger">{{ job.error }}</b-message>
				<div v-for="app in job.apps" :key="app.name" class="mb-2">
					<span class="has-text-weight-medium">{{ app.name }}</span>
					<span class="is-size-7"> · {{ stateText(app.state) }}</span>
					<p v-if="app.reason" class="is-size-7 _has-text-gray">{{ app.reason }}</p>
					<p v-for="(item, i) in app.missing || []" :key="i" class="is-size-7 _has-text-gray">
						{{ $t('Missing: {what}', { what: item.volume || item.source || item.destination }) }}
					</p>
				</div>
				<template v-if="job.modules && job.modules.length">
					<p class="is-size-7 mt-3">{{ $t('Modules') }}</p>
					<div v-for="module in job.modules" :key="`module-${module.name}`" class="mb-2">
						<span class="has-text-weight-medium">{{ module.name }}</span>
						<span class="is-size-7"> · {{ moduleText(module) }}</span>
						<p v-if="moduleMissing(module)" class="is-size-7 _has-text-gray">{{ $t('Install it from the Modules window.') }}</p>
					</div>
				</template>
				<template v-if="job.vms && job.vms.length">
					<p class="is-size-7 mt-3">{{ $t('Virtual machines') }}</p>
					<div v-for="vm in job.vms" :key="`vm-${vm.name}`" class="mb-2">
						<span class="has-text-weight-medium">{{ vm.title }}</span>
						<span class="is-size-7"> · {{ vmText(vm) }}</span>
						<p v-for="(note, i) in vm.notes || []" :key="i" class="is-size-7 _has-text-gray">{{ note }}</p>
					</div>
				</template>
				<template v-if="job.shared && job.shared.length">
					<p class="is-size-7 mt-3">{{ $t('Folders two apps share, left as the newer backup has them:') }}</p>
					<p v-for="folder in job.shared" :key="folder" class="is-size-7 _has-text-gray">{{ folder }}</p>
				</template>
				<template v-if="clone">
					<p class="is-size-7 mt-3">{{ $t('Sign in again with the account of the other box.') }}</p>
					<p class="is-size-7 _has-text-gray">{{ $t('Cloud connections are shared with the other box; signing in again here separates them.') }}</p>
				</template>
				<template v-if="job.planned_pauses && job.planned_pauses.length">
					<p class="is-size-7 mt-3">{{ $t('These stay off when you close the report:') }}</p>
					<p v-for="(paused, i) in job.planned_pauses" :key="i" class="is-size-7 _has-text-gray">
						{{ pausedKind(paused.kind) }} · {{ paused.name }}<template v-if="paused.destination"> → {{ paused.destination }}</template> — {{ paused.reason }}
					</p>
				</template>
			</template>
		</section>

		<footer class="modal-card-foot is-flex is-justify-content-flex-end">
			<b-button rounded @click="$emit('close')">{{ $t('Hide') }}</b-button>
			<b-button v-if="!job && check" :disabled="tooBig || !boxStamp" :loading="busy" rounded type="is-primary" @click="confirmStart">
				{{ clone ? $t('Clone to this box') : $t('Rebuild') }}
			</b-button>
			<b-button v-if="underWay" :loading="busy" rounded type="is-danger" @click="abort">{{ $t('Stop after this step') }}</b-button>
			<!-- a document nobody can read holds everything: closing it is the way out -->
			<b-button v-if="unreadable" :loading="busy" rounded type="is-primary" @click="confirmClose">{{ $t('Close the report') }}</b-button>
			<template v-if="job && !underWay">
				<b-button v-if="canResume" :loading="busy" rounded @click="resume">
					{{ job.phase === 'report' ? $t('Try the missing ones again') : $t('Resume') }}
				</b-button>
				<b-button :loading="busy" rounded type="is-primary" @click="confirmClose">{{ $t('Close the report') }}</b-button>
			</template>
		</footer>
	</div>
</template>

<script>
import escape from 'lodash/escape'
import { renderSize } from '@/mixins/file_utils'

const POLL_MS = 5000

export default {
	name: 'rebuild-modal',
	props: {
		// empty when the window is opened on a rebuild already there
		destination: { type: String, default: '' },
		// 'clone': this box keeps its identity and takes the other box's settings and chosen apps
		mode: { type: String, default: 'rebuild' },
	},
	emits: ['close'],
	data() {
		return { job: null, check: null, boxStamp: '', picked: [], withData: [], allowed: [], isLoading: false, busy: false, error: '', hint: '', unreadable: false }
	},
	computed: {
		// an open job says what it is: the window is opened on it without a mode
		clone() {
			return (this.job ? this.job.mode : this.mode) === 'clone'
		},
		choices() {
			return [{ value: 'no', label: this.$t('No') }, { value: 'without', label: this.$t('Without data') }, { value: 'with', label: this.$t('With data') }]
		},
		underWay() {
			return !!this.job && (this.job.phase === 'box' || this.job.phase === 'apps')
		},
		canResume() {
			return this.job.phase !== 'report' || this.job.apps.some(app => app.state === 'failed' || app.state === 'partial') || (this.job.modules || []).some(this.moduleMissing) || (this.job.vms || []).some(this.vmMissing)
		},
		// in the check: the modules a rebuild installs again, and those this machine has
		modulesBack() {
			return ((this.check && this.check.modules) || []).filter(module => !module.installed).map(module => module.name)
		},
		modulesHere() {
			return ((this.check && this.check.modules) || []).filter(module => module.installed).map(module => module.name)
		},
		// the modules come after the apps, while the phase is still the apps'
		installingModules() {
			return this.job.phase === 'apps' && (this.job.modules || []).some(module => module.state === 'running' || module.state === 'todo') && !this.job.apps.some(app => app.state === 'running' || app.state === 'todo')
		},
		// in the check: the VMs a rebuild puts back, and those it cannot
		vmsBack() {
			return ((this.check && this.check.vms) || []).filter(vm => vm.disks_found).map(vm => vm.title)
		},
		vmsWithoutDisk() {
			return ((this.check && this.check.vms) || []).filter(vm => !vm.disks_found).map(vm => vm.title)
		},
		// the VMs come last, while the phase is still the apps'
		puttingVMsBack() {
			const busy = item => item.state === 'running' || item.state === 'todo'

			return this.job.phase === 'apps' && (this.job.vms || []).some(vm => vm.state === 'todo') && !this.job.apps.some(busy) && !(this.job.modules || []).some(busy)
		},
		need() {
			return this.check.apps.filter(app => this.picked.includes(app.name) && (!this.clone || this.withData.includes(app.name))).reduce((sum, app) => sum + (app.bytes || 0), 0)
		},
		tooBig() {
			return !!this.check && this.need > this.check.free_bytes
		},
		phaseText() {
			const texts = {
				box: this.$t('Restoring the settings of the box…'),
				apps: this.$t('Restoring the apps, one after the other…'),
				interrupted: this.$t('The rebuild was cut short. Nothing resumes by itself.'),
				failed: this.$t('The rebuild stopped.'),
				report: this.$t('The rebuild is over. Scheduled tasks wait until you close this report.'),
			}

			if (this.installingModules)
				return this.$t('Installing the modules again…')
			if (this.puttingVMsBack)
				return this.$t('Putting the virtual machines back…')

			return texts[this.job.phase] || this.job.phase
		},
	},
	mounted() {
		this.load()
	},
	beforeUnmount() {
		clearTimeout(this.timer)
	},
	methods: {
		size(bytes) {
			return renderSize(bytes)
		},
		when(stamp) {
			const date = new Date(stamp.replace(/^(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})Z$/, '$1T$2:$3:$4Z'))

			return Number.isNaN(date.getTime()) ? stamp : date.toLocaleString()
		},
		message(error) {
			const data = error.response && error.response.data

			return (data && data.message) || error.message
		},
		stateText(state) {
			const texts = {
				todo: this.$t('waiting'),
				running: this.$t('being restored'),
				done: this.$t('restored'),
				partial: this.$t('restored in part'),
				failed: this.$t('failed'),
				skipped: this.$t('left out'),
			}

			return texts[state] || state
		},
		moduleMissing(module) {
			return ['refused', 'failed', 'cut', 'skipped'].includes(module.state)
		},
		vmMissing(vm) {
			return ['missing_disk', 'refused', 'not_restored', 'skipped'].includes(vm.state)
		},
		// detail comes from the VM module, in English
		vmText(vm) {
			const texts = {
				todo: this.$t('waiting'),
				restored: this.$t('put back'),
				present: this.$t('already here'),
				missing_disk: this.$t('not put back: disk not found ({detail})', { detail: vm.detail }),
				refused: this.$t('not put back: refused ({detail})', { detail: vm.detail }),
				not_restored: this.$t('not put back: {detail}', { detail: vm.detail }),
				skipped: this.$t('not put back: the rebuild was stopped'),
			}

			return texts[vm.state] || vm.state
		},
		moduleText(module) {
			const texts = {
				todo: this.$t('waiting'),
				running: this.$t('installing…'),
				installed: this.$t('installed again'),
				present: this.$t('already installed'),
				refused: this.$t('not installed: refused ({code})', { code: module.code }),
				failed: module.step ? this.$t('not installed: failed at {step} ({code})', { step: module.step, code: module.code }) : this.$t('not installed: failed ({code})', { code: module.code }),
				cut: this.$t('not installed: the install was cut short'),
				skipped: this.$t('not installed: the rebuild was stopped'),
			}

			return texts[module.state] || module.state
		},
		async load() {
			this.isLoading = true
			this.error = ''
			try {
				if (await this.read())
					return
				if (!this.destination) {
					this.$emit('close')
					return
				}
				this.check = (await this.$api.backup.checkRebuild(this.destination)).data.data
				this.boxStamp = this.check.box_stamps[0]
				this.picked = this.check.apps.filter(app => !app.unreadable && !app.missing).map(app => app.name)
				this.allowed = []
				this.withData = []
			} catch (error) {
				this.error = this.message(error)
				this.unreadable = !this.check && !!error.response && error.response.status === 500
			} finally {
				this.isLoading = false
			}
		},
		// read takes the rebuild there is, and looks again while it is under way.
		async read() {
			const res = await this.$api.backup.getRebuild()
			this.job = res.status === 204 ? null : res.data.data
			this.hint = ''
			this.again()

			return !!this.job
		},
		again() {
			clearTimeout(this.timer)
			if (!this.underWay)
				return
			this.timer = setTimeout(async () => {
				try {
					await this.read()
				} catch (error) {
					// the box restore restarts the gateway and replaces the accounts:
					// what is shown stays, and it is looked for again
					if (error.response && error.response.status === 401)
						this.hint = this.clone ? this.$t('Sign in again with the account of the other box.') : this.$t('Sign in again with an account of the old box to follow the rebuild.')
					this.again()
				}
			}, POLL_MS)
		},
		pausedKind(kind) {
			return { sync: this.$t('Cloud sync'), verification: this.$t('Backup verifications') }[kind] || this.$t('Scheduled backup')
		},
		choice(app) {
			return !this.picked.includes(app.name) ? 'no' : this.withData.includes(app.name) ? 'with' : 'without'
		},
		// the three positions of a clone: an app left out, or taken with or without its data
		choose(app, value) {
			const others = this.withData.filter(name => name !== app.name)
			const set = () => {
				this.withData = value === 'with' ? [...others, app.name] : others
			}
			if (value === 'no') {
				this.picked = this.picked.filter(name => name !== app.name)
				set()
			} else if (this.picked.includes(app.name)) {
				set()
			} else {
				this.pick(app, set)
			}
		},
		toggle(app) {
			if (this.picked.includes(app.name))
				this.picked = this.picked.filter(name => name !== app.name)
			else
				this.pick(app)
		},
		// pick takes an app in, once the owner agreed to what its missing disk means
		pick(app, then = () => {}) {
			const take = () => {
				const all = this.check.apps.map(a => a.name)
				this.picked = all.filter(name => name === app.name || this.picked.includes(name))
				then()
			}
			if (!app.missing) {
				take()
				return
			}
			this.$buefy.dialog.confirm({
				message: escape(this.$t('{app} would be written on the system disk, since its disk is not mounted. Continue?', { app: app.name })),
				confirmText: this.$t('Continue'),
				cancelText: this.$t('Cancel'),
				type: 'is-warning',
				hasIcon: true,
				onConfirm: () => {
					this.allowed = [...this.allowed, app.name]
					take()
				},
			})
		},
		// act runs one call, then reads what the box says now.
		async act(call) {
			this.busy = true
			this.error = ''
			try {
				await call()
				await this.read()
			} catch (error) {
				this.error = this.message(error)
			} finally {
				this.busy = false
			}
		},
		// on a box in use a restore deletes what is newer than the backup: said first.
		// A clone keeps this box's identity: only an app taken with its data, already here, is said.
		confirmStart() {
			const here = this.check.apps.filter(app => app.installed && this.picked.includes(app.name) && (!this.clone || this.withData.includes(app.name))).map(app => app.name)
			if (this.clone && !here.length) {
				this.start()
				return
			}
			let message = this.clone ? '' : this.$t('Rebuild this box from the backup taken on {when}? Accounts, shares, fleet and settings are replaced.', { when: this.when(this.boxStamp) })
			if (here.length)
				message += `${message ? ' ' : ''}${this.$t('The data of {names} is replaced by their backups, and newer files are removed.', { names: here.join(', ') })}`
			this.$buefy.dialog.confirm({
				message: escape(message),
				confirmText: this.clone ? this.$t('Clone to this box') : this.$t('Rebuild'),
				cancelText: this.$t('Cancel'),
				type: 'is-danger',
				hasIcon: true,
				onConfirm: () => this.start(),
			})
		},
		start() {
			const apps = this.check.apps.filter(app => this.picked.includes(app.name))

			return this.act(() => this.$api.backup.startRebuild({
				destination: this.destination,
				box_stamp: this.boxStamp,
				apps: apps.map(app => this.clone ? { name: app.name, stamp: app.stamp, data: this.withData.includes(app.name) } : { name: app.name, stamp: app.stamp }),
				allow_missing: this.allowed.filter(name => this.picked.includes(name)),
				...(this.clone ? { mode: 'clone' } : {}),
			}))
		},
		resume() {
			return this.act(() => this.$api.backup.resumeRebuild())
		},
		abort() {
			return this.act(() => this.$api.backup.abortRebuild())
		},
		confirmClose() {
			this.$buefy.dialog.confirm({
				message: escape(this.$t('Close the report? Scheduled tasks run again, except those listed as staying off.')),
				confirmText: this.$t('Close the report'),
				cancelText: this.$t('Cancel'),
				type: 'is-warning',
				hasIcon: true,
				onConfirm: async () => {
					this.busy = true
					try {
						await this.$api.backup.closeRebuild()
						this.$emit('close')
					} catch (error) {
						this.error = this.message(error)
					} finally {
						this.busy = false
					}
				},
			})
		},
	},
}
</script>

<style lang="scss" scoped>
.rebuild-modal .modal-card-body {
	min-height: 12rem;
}
</style>
