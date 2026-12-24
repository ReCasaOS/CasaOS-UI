<template>
	<div class="modal-card snapraid-create">
		<header class="modal-card-head has-tile">
			<span class="_tile" aria-hidden="true"><b-icon icon="shield-outline" /></span>
			<div class="_text">
				<h3 class="title is-header">{{ $t('Create a SnapRAID storage') }}</h3>
			</div>
			<b-icon v-if="phase !== 'running'" class="close-button" icon="close-outline" pack="casa" @click="close" />
		</header>
		<section class="modal-card-body">
			<!-- running, or stopped at a step -->
			<template v-if="phase !== 'choose'">
				<section class="settings-card has-anatomy">
					<div class="_body _steps">
						<p v-for="item in steps" :key="item.id" class="_row">
							<span class="_grow">{{ item.label }}</span>
							<span :class="stateTag[item.state]" class="_chip">{{ stateText[item.state] }}</span>
						</p>
					</div>
				</section>
				<b-message v-if="failure" class="mt-3 failure" type="is-danger">{{ failure }}</b-message>
			</template>

			<section v-else-if="disks.length < 2" class="settings-card has-anatomy">
				<div class="_head">
					<span class="_tile is-plain" aria-hidden="true"><b-icon icon="harddisk" /></span>
					<p class="_text _hint">{{ $t('Plug at least two drives to make a SnapRAID.') }}</p>
				</div>
			</section>

			<template v-else>
				<p class="mb-3">{{ $t('SnapRAID merges several drives into one storage and keeps a drive that can rebuild any one of them if it fails. Your files stay on their drives, as ordinary files.') }}</p>
				<section class="settings-card has-anatomy">
					<div class="_head pb-0">
						<p class="_text _name">{{ $t('Drives to merge') }}</p>
					</div>
					<div class="_body _lines pt-2">
						<div v-for="disk in disks" :key="disk.key">
							<b-checkbox v-model="dataKeys" :native-value="disk.key">
								{{ disk.name }} ({{ size(disk.size) }})
								<span v-if="disk.erased" class="_chip is-bad ml-2">{{ $t('Will be erased') }}</span>
							</b-checkbox>
						</div>
					</div>
				</section>
				<section class="settings-card has-anatomy">
					<div class="_head pb-0">
						<p class="_text _name">{{ $t('Drive that protects them') }}</p>
					</div>
					<div class="_body _lines pt-2">
						<p v-if="!parityOptions.length" class="help">{{ $t('Leave at least one drive out of the merge: it holds the protection.') }}</p>
						<div v-for="disk in parityOptions" :key="disk.key">
							<b-radio v-model="parityKey" :native-value="disk.key">
								{{ disk.name }} ({{ size(disk.size) }})
								<span v-if="disk.erased" class="_chip is-bad ml-2">{{ $t('Will be erased') }}</span>
							</b-radio>
						</div>
						<p v-if="parityTooSmall" class="help is-danger">{{ $t('This drive is smaller than the biggest merged drive: the protection would be refused.') }}</p>
					</div>
				</section>
				<section class="settings-card has-anatomy">
					<div class="_body pt-3">
						<b-field :label="$t('Folder')" :type="folderError ? 'is-danger' : ''" :message="folderError || $t('Where the merged storage appears. What you put there is spread over the drives.')" class="mb-0">
							<b-input v-model="folder" autocomplete="off"></b-input>
						</b-field>
					</div>
				</section>
				<template v-if="parity && dataDisks.length">
					<p class="mb-2">{{ $t('The merged storage holds {size}. If a drive fails, it is rebuilt from {parity}. Files written since the last daily sync are not protected yet.', { size: size(poolSize), parity: parity.name }) }}</p>
					<p v-if="erasedNames" class="has-text-danger mb-2">{{ $t('Erased: {names}. Nothing else is erased.', { names: erasedNames }) }}</p>
					<template v-if="inData">
						<p class="mb-2">{{ $t('Existing data outside AppData may be hidden while merged storage is active. Back up important files before continuing.') }}</p>
						<p class="mb-3">{{ $t('Your apps are stopped for a moment and started again.') }}</p>
					</template>
					<p v-else class="mb-3">{{ $t('The merged storage appears in {folder}. Your apps keep running.', { folder: folderPath }) }}</p>
					<section class="settings-card has-anatomy">
						<div class="_body pt-3">
							<b-field :label="$t('Enter &quot;I AM SURE&quot; to proceed with the operation.')" class="mb-0">
								<b-input v-model="typed" autocomplete="off"></b-input>
							</b-field>
						</div>
					</section>
				</template>
			</template>
		</section>
		<footer class="modal-card-foot is-justify-content-flex-end">
			<template v-if="phase === 'choose'">
				<b-button rounded @click="close">{{ $t('Cancel') }}</b-button>
				<b-button :disabled="!ready" rounded type="is-danger" @click="create">{{ $t('Create and protect') }}</b-button>
			</template>
			<b-button v-else-if="phase === 'failed'" rounded @click="close">{{ $t('Close') }}</b-button>
		</footer>
	</div>
</template>

<script>
import escape from 'lodash/escape'
import { renderSize } from '@/mixins/file_utils'
import { createSnapRaid, DEFAULT_FOLDER, errorMessage, folderProblem, normalizeFolder, parityChoices, POOL, POOL_STEPS, poolDisks, suggestParity } from './snapraidPool'

export default {
	name: 'snap-raid-create',
	props: {
		// the storages and the drives that are no storage yet, as the Storage manager has them
		storages: {
			type: Array,
			default: () => [],
		},
		drives: {
			type: Array,
			default: () => [],
		},
	},
	emits: ['close', 'changed'],
	data() {
		return { dataKeys: [], pickedParity: '', folder: DEFAULT_FOLDER, typed: '', phase: 'choose', steps: [], failure: '' }
	},
	computed: {
		disks() {
			return poolDisks(this.storages, this.drives, this.$store?.state?.driveNames)
		},
		dataDisks() {
			return this.disks.filter(disk => this.dataKeys.includes(disk.key))
		},
		parityOptions() {
			return parityChoices(this.disks, this.dataKeys)
		},
		// what was picked while it is still on offer, else the biggest drive left
		parityKey: {
			get() {
				if (this.parityOptions.some(disk => disk.key === this.pickedParity)) {
					return this.pickedParity
				}
				return suggestParity(this.disks, this.dataKeys)?.key || ''
			},
			set(key) {
				this.pickedParity = key
			},
		},
		parity() {
			return this.parityOptions.find(disk => disk.key === this.parityKey) || null
		},
		poolSize() {
			return this.dataDisks.reduce((total, disk) => total + disk.size, 0)
		},
		parityTooSmall() {
			return Boolean(this.parity) && this.dataDisks.some(disk => disk.size > this.parity.size)
		},
		folderPath() {
			return normalizeFolder(this.folder)
		},
		inData() {
			return this.folderPath === POOL
		},
		folderError() {
			const problem = folderProblem(this.folder, this.storages)
			return {
				path: this.$t('Use an absolute folder such as /media/Pool, with letters, digits, dots, dashes and underscores only.'),
				taken: this.$t('This folder is a storage, holds one or lies inside one.'),
			}[problem] || ''
		},
		erasedNames() {
			return [...this.dataDisks, this.parity].filter(disk => disk?.erased).map(disk => disk.name).join(', ')
		},
		ready() {
			return this.dataDisks.length > 0 && Boolean(this.parity) && !this.folderError && this.typed === 'I AM SURE'
		},
		stateTag() {
			return { waiting: '', doing: 'is-info', done: 'is-ok', failed: 'is-bad' }
		},
		stateText() {
			return { waiting: this.$t('Waiting'), doing: this.$t('In progress'), done: this.$t('Done'), failed: this.$t('Failed') }
		},
	},
	methods: {
		size(bytes) {
			return renderSize(bytes)
		},
		stepLabel(id) {
			return {
				storages: this.$t('Preparing the drives'),
				protection: this.$t('Setting up the protection'),
				merge: this.$t('Merging the storages'),
				sync: this.$t('Starting the first sync'),
			}[id]
		},
		// the step that was at work is done, and this one begins
		begin(id) {
			this.steps.forEach((item) => {
				if (item.state === 'doing') {
					item.state = 'done'
				}
			})
			this.steps.find(item => item.id === id).state = 'doing'
		},
		close() {
			// drives may have been made storages before a step failed: the Storage manager reads them again
			if (this.phase !== 'choose') {
				this.$emit('changed')
			}
			this.$emit('close')
		},
		async create() {
			this.phase = 'running'
			this.steps = POOL_STEPS.map(id => ({ id, label: this.stepLabel(id), state: 'waiting' }))
			try {
				const result = await createSnapRaid(this, { data: this.dataDisks, parity: this.parity, taken: this.storages.map(storage => storage.name), folder: this.folderPath }, this.begin)
				this.steps.forEach((item) => {
					item.state = 'done'
				})
				const message = result.syncStarted
					? this.$t('The SnapRAID storage is created: the first sync is running.')
					: this.$t('The SnapRAID storage is created, but the first sync did not start: {reason}. The daily sync will do it.', { reason: result.reason })
				this.$buefy.toast.open({ message: escape(message), type: result.syncStarted ? 'is-success' : 'is-warning', duration: 6000 })
				this.$emit('changed')
				this.$emit('close')
			} catch (e) {
				const failed = this.steps.find(item => item.state === 'doing')
				if (failed) {
					failed.state = 'failed'
				}
				this.failure = errorMessage(e)
				this.phase = 'failed'
			}
		},
	},
}
</script>

<style lang="scss" scoped>
.failure {
	white-space: pre-wrap;
}

.snapraid-create {
	// one drive per line, close together
	._lines {
		gap: 0.25rem;
	}

	// the steps of the creation: one line each, the card's rule between them
	._steps {
		gap: 0;
		padding-top: 0.25rem;
		padding-bottom: 0.25rem;
	}
}
</style>
