<template>
	<div class="modal-card restore-files touch-targets">
		<header class="modal-card-head has-tile">
			<span class="_tile" aria-hidden="true"><b-icon icon="folder-outline" /></span>
			<div class="_text">
				<h3 class="title is-header">{{ chosenFiles ? $t('Put back system files') : $t('Put back files of {app}', { app }) }}</h3>
				<p class="is-size-7 _has-text-gray">
					{{ $t('The backup taken on {when}. Open a folder by clicking its name, tick what to put back. Nothing else is touched.', { when }) }}
				</p>
			</div>
		</header>

		<section class="modal-card-body">
			<b-message v-if="error" class="mb-3" size="is-small" type="is-danger">{{ error }}</b-message>

			<!-- the chosen files are the box's own: by default they come back beside it, for
				the owner to look at, and over the live files only when asked -->
			<section v-if="chosenFiles" class="settings-card has-anatomy mb-3 _into">
				<div class="_body">
					<b-radio v-model="into" name="into" native-value="aside">{{ $t('Put aside') }}</b-radio>
					<p class="_has-text-gray is-size-7">{{ $t('Into a new folder under /var/lib/casaos/restored, readable by root only, at their original path. Nothing on the box is written over.') }}</p>
					<b-radio v-model="into" name="into" native-value="in_place">{{ $t('Put back in place') }}</b-radio>
					<p class="_has-text-gray is-size-7">{{ $t('Over the files that are there now, only where the list of System files still names them. A wrong /etc/fstab, network or systemd file can keep the box from starting or from being reached.') }} {{ $t('A folder goes back in place only where there is none now: put it aside, or choose the files in it.') }}</p>
				</div>
			</section>

			<section class="settings-card has-anatomy _list">
				<div class="_head">
					<nav class="breadcrumb is-small mb-0 _text" aria-label="breadcrumbs">
						<ul>
							<li :class="{ 'is-active': !crumbs.length }">
								<a href="#" @click.prevent="goTo(-1)">{{ $t('This backup') }}</a>
							</li>
							<li v-for="(crumb, index) in crumbs" :key="index" :class="{ 'is-active': index === crumbs.length - 1 }">
								<a href="#" @click.prevent="goTo(index)">{{ crumb }}</a>
							</li>
						</ul>
					</nav>
					<span v-if="!isLoading && files.length" class="_chip">{{ files.length === 1 ? $t('{count} item', { count: 1 }) : $t('{count} items', { count: files.length }) }}</span>
				</div>

				<b-loading v-model="isLoading" :is-full-page="false" />

				<p v-if="!isLoading && !error && !files.length" class="_has-text-gray is-size-7 _empty">
					{{ $t('This folder is empty.') }}
				</p>

				<ul class="files">
					<li v-for="file in files" :key="file.name" class="file is-flex is-align-items-center">
						<b-checkbox :model-value="isChosen(file)" :aria-label="file.name" @update:model-value="toggle(file)" />
						<b-icon :icon="file.directory ? 'folder-outline' : 'file-outline'" class="_has-text-gray" size="is-small" aria-hidden="true" />
						<a v-if="file.directory" class="name is-flex-grow-1" href="#" @click.prevent="open(file)">{{ file.name }}/<span v-if="file.target" class="_has-text-gray"> {{ file.target }}</span></a>
						<span v-else class="name is-flex-grow-1">{{ file.name }}<span v-if="file.target" class="_has-text-gray"> {{ file.target }}</span></span>
						<span v-if="!file.directory" class="size _has-text-gray is-size-7">{{ size(file.size) }}</span>
					</li>
				</ul>
			</section>
		</section>

		<footer class="modal-card-foot has-chip is-flex is-align-items-center">
			<span class="is-size-7 is-flex-grow-1">
				<span :class="{ 'is-info': chosen.length }" class="_chip">{{ chosen.length === 1 ? $t('{count} chosen (one)', { count: 1 }) : $t('{count} chosen', { count: chosen.length }) }}</span>
				<a v-if="chosen.length" class="ml-2" href="#" @click.prevent="chosen = []">{{ $t('Clear') }}</a>
			</span>
			<b-button class="mr-2" rounded @click="$emit('close')">{{ $t('Close') }}</b-button>
			<b-button :disabled="!chosen.length" :loading="restoring" :type="into === 'aside' ? 'is-primary' : 'is-danger'" rounded @click="confirmRestore">
				{{ $t('Put back…') }}
			</b-button>
		</footer>
	</div>
</template>

<script>
import escape from 'lodash/escape'
import { renderSize } from '@/mixins/file_utils'
import { FILES_APP } from './backupScheduleGroups.js'

export default {
	name: 'restore-files-modal',
	props: {
		destination: { type: String, required: true },
		app: { type: String, required: true },
		stamp: { type: String, required: true },
	},
	emits: ['close'],
	data() {
		// `crumbs` are the folders opened, from the top of the backup
		return { files: [], crumbs: [], chosen: [], isLoading: false, restoring: false, error: '', into: this.app === FILES_APP ? 'aside' : '' }
	},
	computed: {
		chosenFiles() {
			return this.app === FILES_APP
		},

		when() {
			const iso = this.stamp.replace(/^(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})Z$/, '$1T$2:$3:$4Z')
			const date = new Date(iso)

			return Number.isNaN(date.getTime()) ? this.stamp : date.toLocaleString()
		},
	},
	mounted() {
		this.load()
	},
	methods: {
		pathOf(...names) {
			return [...this.crumbs, ...names].join('/')
		},

		async load() {
			this.isLoading = true
			this.error = ''
			try {
				const res = await this.$api.backup.browse(this.destination, this.app, this.stamp, this.pathOf())
				this.files = res.data.data || []
			} catch (error) {
				const data = error.response && error.response.data
				this.files = []
				this.error = this.$t('The backup could not be read: {error}', { error: (data && data.message) || error.message })
			} finally {
				this.isLoading = false
			}
		},

		open(file) {
			this.crumbs = [...this.crumbs, file.name]

			return this.load()
		},

		// -1 is the top of the backup
		goTo(index) {
			this.crumbs = this.crumbs.slice(0, index + 1)

			return this.load()
		},

		size(bytes) {
			return renderSize(bytes)
		},

		// a choice is kept while going from folder to folder
		isChosen(file) {
			return this.chosen.includes(this.pathOf(file.name))
		},

		toggle(file) {
			const path = this.pathOf(file.name)
			this.chosen = this.chosen.includes(path) ? this.chosen.filter(chosen => chosen !== path) : [...this.chosen, path]
		},

		// Said before it is done: where it goes, over what, and that the app stops.
		confirmRestore() {
			if (this.into === 'aside') {
				this.$buefy.dialog.confirm({
					title: this.$t('Put these aside?'),
					message: escape(this.$t('{count} chosen from the backup taken on {when} are copied into a new folder under /var/lib/casaos/restored, readable by root only. Nothing on the box is written over.', { count: this.chosen.length, when: this.when })),
					confirmText: this.$t('Put aside'),
					cancelText: this.$t('Cancel'),
					onConfirm: () => this.restore(),
				})
				return
			}
			if (this.into === 'in_place') {
				this.$buefy.dialog.confirm({
					title: this.$t('Put these back over the box\'s files?'),
					message: escape(this.$t('{count} chosen from the backup taken on {when} go back where they were, over the files that are there now. Nothing else is deleted. A wrong /etc/fstab, network or systemd file can keep the box from starting or from being reached. This cannot be undone.', { count: this.chosen.length, when: this.when })),
					confirmText: this.$t('Put back'),
					cancelText: this.$t('Cancel'),
					type: 'is-danger',
					hasIcon: true,
					onConfirm: () => this.restore(),
				})
				return
			}
			this.$buefy.dialog.confirm({
				title: this.$t('Put these back in {app}?', { app: this.app }),
				message: escape(this.$t('{count} chosen from the backup taken on {when} go back to where {app} keeps them now, over the files that are there. Nothing else is deleted. The app is stopped while they are copied. This cannot be undone.', { count: this.chosen.length, when: this.when, app: this.app })),
				confirmText: this.$t('Put back'),
				cancelText: this.$t('Cancel'),
				type: 'is-danger',
				hasIcon: true,
				onConfirm: () => this.restore(),
			})
		},

		async restore() {
			this.restoring = true
			try {
				const res = await this.$api.backup.restore(this.destination, this.app, this.stamp, this.chosen, ...(this.into ? [this.into] : []))
				// shortcut: the folder is read from the box's English message; a field of its own if more needs it
				const aside = this.into === 'aside' && /aside in (\/\S+)$/.exec((res && res.data && res.data.message) || '')
				this.$buefy.toast.open({
					message: aside
						? escape(this.$t('Restore started, into {folder}. Its outcome will appear in the History tab.', { folder: aside[1] }))
						: this.$t('Restore started. Its outcome will appear in the History tab.'),
					type: 'is-success',
					duration: aside ? 10000 : 5000,
				})
				this.$emit('close')
			} catch (error) {
				const data = error.response && error.response.data
				this.error = (data && data.message) || error.message
			} finally {
				this.restoring = false
			}
		},
	},
}
</script>

<style lang="scss" scoped>
.restore-files {
	.modal-card-body {
		min-height: 14rem;
	}

	// the loading veil covers the list, not the whole window
	._list {
		position: relative;
		min-height: 8rem;
	}

	._head {
		border-bottom: 1px solid var(--casa-divider-soft);
	}

	._empty {
		padding: 0.75rem 1rem;
	}

	.files {
		list-style: none;
		margin: 0;
		padding: 0.25rem 0;
	}

	// Bulma's separator is near black on the dark theme
	.breadcrumb li + li::before {
		color: var(--casa-text-secondary);
	}

	.file {
		gap: 0.5rem;
		min-height: 2.5rem;
		// Bulma's own .file (the upload control) spaces its siblings
		margin-bottom: 0;
		padding: 0.25rem 1rem;

		& + .file {
			border-top: 1px solid var(--casa-divider-soft);
		}
	}

	.name {
		overflow-wrap: anywhere;
	}
}
</style>
