<template>
	<div class="modal-card vm-path-picker">
		<header class="modal-card-head has-tile b-line">
			<span class="_tile is-plain" aria-hidden="true"><b-icon :icon="folderOnly ? 'folder-outline' : (isoOnly ? 'disc' : 'harddisk')" /></span>
			<div class="_text">
				<h3 class="title is-5 has-text-black">{{ folderOnly ? $t('Choose a folder') : (isoOnly ? $t('Choose an ISO') : $t('Choose an image')) }}</h3>
			</div>
		</header>

		<section class="modal-card-body">
			<!-- the roots: the data folder and the drives under /media, or the caller's -->
			<b-field v-if="choices.length > 1" class="mb-2 roots">
				<b-radio-button v-for="r in choices" :key="r" :model-value="root" :native-value="r" size="is-small"
					@update:model-value="switchRoot">{{ r }}</b-radio-button>
			</b-field>
			<nav v-if="choices.length" class="is-flex is-align-items-center is-flex-wrap-wrap mb-3 is-size-7">
				<template v-for="(crumb, i) in crumbs" :key="crumb.path">
					<span v-if="i > 0" class="mx-1 has-text-full-03">/</span>
					<a class="crumb" @click="open(crumb.path)">{{ crumb.name }}</a>
				</template>
			</nav>

			<b-message v-if="error" size="is-small" type="is-danger">{{ error }}</b-message>

			<b-loading :active="loading" :is-full-page="false"></b-loading>

			<section v-if="!loading" class="settings-card">
				<ul class="entries">
					<li v-if="path !== root" class="entry is-clickable" @click="open(parent)">
						<b-icon icon="folder-arrow-up-outline" size="is-small" class="mr-2" />..
					</li>
					<li v-for="entry in entries" :key="entry.path" :class="{ 'is-selected': entry.path === selected }"
						class="entry is-clickable" @click="pick(entry)" @dblclick="entry.is_dir ? null : $emit('select', entry.path)">
						<b-icon :icon="entry.is_dir ? 'folder' : (entry.kind === 'iso' ? 'disc' : 'harddisk')" class="mr-2"
							size="is-small" />
						<span class="is-flex-grow-1 one-line">{{ entry.name }}</span>
						<span v-if="!entry.is_dir" class="has-text-full-03 is-size-7 ml-2">{{ formatBytes(entry.size, $i18n.locale) }}</span>
					</li>
					<li v-if="!entries.length" class="has-text-full-03 is-size-7 py-2">
						{{ folderOnly ? $t('No folders here.') : (isoOnly ? $t('No ISO in this folder.') : $t('No image in this folder.')) }}
					</li>
				</ul>
			</section>
		</section>

		<footer class="modal-card-foot is-flex is-justify-content-flex-end">
			<b-button class="mr-2" rounded @click="$emit('close')">{{ $t('Cancel') }}</b-button>
			<b-button :disabled="unusable" rounded type="is-primary"
				@click="$emit('select', folderOnly ? path : selected)">
				{{ folderOnly ? $t('Use this folder') : $t('Select') }}
			</b-button>
		</footer>
	</div>
</template>

<script>
import { formatBytes, imageKind } from './vms'

const ROOT = '/DATA'
// where VM disks may go, as the service allows
const FOLDER_ROOTS = ['/DATA', '/media']

export default {
	name: 'VmPathPicker',
	props: {
		// the folder to start in; anything outside /DATA starts at /DATA
		start: { type: String, default: '/DATA/VM/iso' },
		// only ISOs, for the CD-ROM drive
		isoOnly: { type: Boolean, default: false },
		// a folder, not a file: where VM disks go
		folderOnly: { type: Boolean, default: false },
		// the folder roots to offer instead of the VM disks' two: those the box lists
		roots: { type: Array, default: null },
		// Files supplies allowed roots and lists only the root actually selected.
		lazyRoots: { type: Boolean, default: false },
	},
	emits: ['close', 'select'],
	data() {
		return {
			root: ROOT,
			path: ROOT,
			// of the roots given, those that could be listed
			listable: [],
			// the folder shown could not be listed: with a caller's roots it is not an answer
			failed: false,
			entries: [],
			selected: '',
			loading: false,
			error: '',
		}
	},
	computed: {
		choices() {
			if (!this.folderOnly) {
				return [ROOT]
			}
			return this.roots ? this.listable : FOLDER_ROOTS
		},
		// nothing to answer with: no file picked, or no root to take a folder from
		unusable() {
			if (!this.folderOnly) {
				return !this.selected
			}
			return !this.choices.length || (!!this.roots && (this.loading || this.failed))
		},
		parent() {
			const i = this.path.lastIndexOf('/')
			return i > 0 && this.path.length > this.root.length ? this.path.slice(0, i) : this.root
		},
		crumbs() {
			const parts = this.path.slice(this.root.length).split('/').filter(Boolean)
			const crumbs = [{ name: this.root === '/' ? '/' : this.root.slice(1), path: this.root }]
			let path = this.root
			for (const part of parts) {
				path = `${path === '/' ? '' : path}/${part}`
				crumbs.push({ name: part, path })
			}
			return crumbs
		},
	},
	async mounted() {
		// a root the box does not have, or does not let this account list, is not offered
		if (this.roots && this.lazyRoots) {
			this.listable = this.roots
			if (!this.listable.length)
				return
		} else if (this.roots) {
			this.loading = true
			const listed = await Promise.allSettled(this.roots.map(r => this.$api.folder.probe(r)))
			this.listable = this.roots.filter((r, i) => listed[i].status === 'fulfilled')
			if (!this.listable.length) {
				this.loading = false
				return
			}
		}
		const start = this.start || ''
		this.root = this.choices.find(r => start === r || start.startsWith(r === '/' ? '/' : `${r}/`)) || this.choices[0]
		this.open(start === this.root || start.startsWith(this.root === '/' ? '/' : `${this.root}/`) ? start : this.root, true)
	},
	methods: {
		formatBytes,
		async open(path, fallBackToRoot) {
			// an answer that another folder was asked after is dropped
			const ticket = (this.ticket = (this.ticket || 0) + 1)
			this.loading = true
			this.error = ''
			this.failed = false
			this.selected = ''
			try {
				const res = await this.$api.folder.getList(path)
				if (ticket !== this.ticket) {
					return
				}
				if (res.data.success !== 200)
					throw new Error(res.data.message || 'Folder unavailable')
				const content = res.data.data?.content || []
				this.path = path
				this.entries = content
					.filter(e => !e.name.startsWith('.'))
					.map(e => ({ ...e, kind: e.is_dir ? '' : imageKind(e.name) }))
					.filter(e => e.is_dir || (!this.folderOnly && (this.isoOnly ? e.kind === 'iso' : e.kind)))
					.sort((a, b) => (b.is_dir - a.is_dir) || a.name.localeCompare(b.name))
			} catch (e) {
				if (ticket !== this.ticket) {
					return
				}
				// a caller's start is what was asked for: its failure is shown, not swapped for the root
				if (fallBackToRoot && !this.roots && path !== this.root) {
					return this.open(this.root)
				}
				this.error = e.response?.data?.message || e.message
				if (this.roots) {
					this.failed = true
					this.path = path
					this.entries = []
				}
			} finally {
				if (ticket === this.ticket) {
					this.loading = false
				}
			}
		},
		switchRoot(root) {
			this.root = root
			this.open(root)
		},
		pick(entry) {
			if (entry.is_dir) {
				this.open(entry.path)
			} else {
				this.selected = entry.path
			}
		},
	},
}
</script>

<style lang="scss" scoped>
.vm-path-picker {
	max-width: 100%;

	.modal-card-body {
		position: relative;
		min-height: 18rem;
	}

	// a caller's roots can be more than one line holds
	.roots :deep(.field.has-addons) {
		flex-wrap: wrap;
	}

	// the rows carry their own padding
	.settings-card {
		padding: 0.5rem;
	}

	.crumb {
		color: var(--casa-text-link, #1f7ae0);
	}

	.entries {
		.entry {
			display: flex;
			align-items: center;
			padding: 0.4rem 0.5rem;
			border-radius: 0.375rem;

			&:hover {
				background: var(--casa-hover, rgba(0, 0, 0, 0.05));
			}

			&.is-selected {
				background: rgba(31, 122, 224, 0.15);
			}
		}
	}
}
</style>
