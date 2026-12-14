<template>
	<div class="modal-card member-folders-modal">
		<header class="modal-card-head has-tile">
			<span class="_tile" aria-hidden="true"><b-icon icon="folder-account-outline" /></span>
			<div class="_text">
				<h3 class="title is-header">
					{{ $t('Folders of {name}', { name: username }) }}
				</h3>
			</div>
		</header>

		<section class="modal-card-body">
			<p class="has-text-full-03 is-size-7 mb-3">
				{{ $t('The folders this account can open:') }}
			</p>
			<!-- opened from Accounts: the account's folders in Files, ticked with their mode, to review before Save -->
			<b-message v-if="preset.length" class="mb-3" size="is-small" type="is-info" data-preset>
				{{ $t('Its folders in Files are ticked, each as it reads or writes there. Folders already shared keep their other accounts; a folder shared for the first time is shared with this account alone.') }}
			</b-message>

			<b-message v-if="error" class="mb-3" size="is-small" type="is-danger">
				{{ error }}
			</b-message>

			<b-loading v-model="isLoading" :is-full-page="false" />

			<section class="settings-card has-anatomy">
				<!-- The top-level folders of /DATA, the mounted disks and whatever is
				already shared. Ticking one that is not shared yet shares it with this
				account on Save. A guest share is open to everyone, so it is shown
				ticked and fixed. -->
				<div v-if="rows.length" class="_rows px-4 py-1">
					<div v-for="row in rows" :key="row.path"
						:class="row.disk ? 'is-flex-wrap-wrap' : 'is-flex-wrap-nowrap'" class="member-folders-modal__row _row">
						<b-checkbox v-model="selected[row.path]" :disabled="row.guest" class="mr-0" />
						<b-icon :icon="row.disk ? 'harddisk' : 'folder-outline'" size="is-small" />
						<span :class="{ 'has-text-full-03': !selected[row.path] }" :title="row.path"
							class="member-folders-modal__name _grow" style="flex-basis: 0">
							{{ row.name }}
						</span>
						<span v-if="row.guest" class="has-text-full-03 is-size-7 is-flex-shrink-0">{{ $t('Everyone') }}</span>
						<b-select v-else v-model="access[row.path]" :disabled="!selected[row.path]" size="is-small">
							<option value="rw">{{ $t('Read and write') }}</option>
							<option value="ro">{{ $t('Read only') }}</option>
						</b-select>
						<!-- a disk's own second line: the box ticks all of it, the button goes inside -->
						<div v-if="row.disk" class="member-folders-modal__disk is-flex is-align-items-center is-flex-wrap-wrap">
							<span class="has-text-full-03 is-size-7 mr-3">{{ $t('Whole disk') }}</span>
							<b-button v-if="row.inside" :aria-label="$t('Choose a folder inside {name}', { name: row.name })"
								class="choose-inside" icon-left="folder-search-outline" rounded size="is-small"
								@click="addFolder(row.path)">
								{{ $t('Choose a folder inside') }}
							</b-button>
						</div>
					</div>
				</div>
				<div class="_foot">
					<b-button icon-left="plus" rounded size="is-small" @click="addFolder()">
						{{ $t('Add folder') }}
					</b-button>
				</div>
			</section>
		</section>

		<footer class="modal-card-foot is-flex is-align-items-center">
			<div class="is-flex-grow-1"></div>
			<b-button :label="$t('Cancel')" rounded @click="$emit('close')" />
			<b-button :disabled="!canSave" :label="$t('Save')" :loading="isSaving" rounded type="is-primary"
				@click="save" />
		</footer>
	</div>
</template>

<script>
import PathPicker from '@/components/VirtualMachines/PathPicker.vue'
import { dataPartitions, SHARE_ROOTS, underShareRoot } from './folderRoots'
import { legacyUsername, NEVER_OFFERED, shareMembers } from './shareMembers'

export default {
	name: 'MemberFoldersModal',
	props: {
		// the share account whose folders these are
		username: { type: String, required: true },
		// folders to tick on opening, [{ path, write }]: the account's folders in Files
		preset: { type: Array, default: () => [] },
	},
	emits: ['close', 'saved'],
	data() {
		return {
			shares: [],
			folders: [],
			extra: [],
			selected: {},
			access: {},
			initial: '',
			isLoading: true,
			isSaving: false,
			error: '',
		}
	},
	computed: {
		// One row per folder: the shared ones, the top-level folders and disks,
		// and any picked with Add folder, by path.
		rows() {
			const byPath = {}

			const add = (path, disk, name) => {
				if (!byPath[path]) {
					byPath[path] = { path, name: name || path.split('/').pop(), disk, share: null, guest: false }
				}
				return byPath[path]
			}

			this.folders.forEach(f => add(f.path, f.disk, f.name))
			this.extra.forEach(path => add(path, false))
			this.shares.forEach((share) => {
				const row = add(share.path, false)
				row.share = share
				row.guest = shareMembers(share).length === 0
			})

			// a disk can be gone into where the core lets a folder of it be shared
			return Object.values(byPath)
				.map(row => ({ ...row, inside: row.disk && underShareRoot(row.path) }))
				.sort((a, b) => a.path.localeCompare(b.path))
		},

		// what is ticked, as a comparable string
		choice() {
			return this.rows
				.filter(r => !r.guest && this.selected[r.path])
				.map(r => `${r.path}:${this.access[r.path] || 'rw'}`)
				.join(' ')
		},

		canSave() {
			return !this.isLoading && !this.isSaving && this.choice !== this.initial
		},
	},
	async mounted() {
		await Promise.all([this.loadShares(), this.loadFolders()])
		this.initial = this.choice
		this.applyPreset()
		this.isLoading = false
	},
	methods: {
		messageOf(e) {
			return (e && e.response && e.response.data && e.response.data.message) || this.$t('Something went wrong.')
		},

		// tick the shares this account is in, and every guest share
		async loadShares() {
			try {
				const res = await this.$api.samba.getShares()
				this.shares = res.data.data || []
			} catch (e) {
				this.error = this.messageOf(e)
				this.shares = []
			}

			this.shares.forEach((share) => {
				const members = shareMembers(share)
				const me = members.find(m => m.username === this.username)
				this.selected[share.path] = members.length === 0 || !!me
				this.access[share.path] = me && me.read_only ? 'ro' : 'rw'
			})
		},

		// The top-level folders of /DATA, and the disks actually mounted: /media
		// on a desktop also holds each user's own folder, which only looks like
		// a disk.
		async loadFolders() {
			const folders = []

			try {
				const res = await this.$api.folder.getList('/DATA')
				const content = res.data.data?.content || []
				content
					.filter(e => e.is_dir && !e.name.startsWith('.') && !NEVER_OFFERED.includes(e.path))
					.forEach(e => folders.push({ path: e.path, disk: false }))
			} catch {
				// a box whose /DATA cannot be read
			}

			try {
				const disks = await this.$api.storage.list({ system: 'show' }).then(v => v.data.data || [])
				dataPartitions(disks)
					.forEach(part => folders.push({ path: part.mount_point, disk: true, name: part.label }))
			} catch {
				// no storage service: no disks to offer
			}

			folders.forEach((f) => {
				if (!this.access[f.path]) {
					this.access[f.path] = 'rw'
				}
			})
			this.folders = folders
		},

		// The preset folders, ticked with their mode; nothing else is unticked. The choice
		// differs from what was there, so Save is ready once something is to change.
		applyPreset() {
			this.preset.forEach((folder) => {
				// Files opens folders the core does not share: ticking one would fail the save
				if (!underShareRoot(folder.path) && !this.shares.some(s => s.path === folder.path)) {
					return
				}
				if (!this.rows.some(r => r.path === folder.path)) {
					this.extra.push(folder.path)
				}
				this.selected[folder.path] = true
				this.access[folder.path] = folder.write ? 'rw' : 'ro'
			})
		},

		// A folder deeper down joins the list, ticked; it is shared on Save.
		addFolder(start = '/DATA') {
			const picker = this.$buefy.modal.open({
				component: PathPicker,
				hasModalCard: true,
				trapFocus: true,
				props: { start, folderOnly: true, roots: SHARE_ROOTS },
				events: {
					select: (path) => {
						picker.close()
						if (!this.extra.includes(path)) {
							this.extra.push(path)
						}
						this.selected[path] = true
						this.access[path] = this.access[path] || 'rw'
					},
				},
			})
		},

		// the protected shares this account is to open, and how
		wantedShares() {
			return this.shares
				.filter(s => shareMembers(s).length > 0 && this.selected[s.path])
				.map(s => ({ id: s.id, read_only: this.access[s.path] === 'ro' }))
		},

		// the folders ticked that are not shared yet, as shares of this account alone
		freshShares() {
			return this.rows.filter(r => !r.share && this.selected[r.path]).map((r) => {
				const members = [{ username: this.username, read_only: this.access[r.path] === 'ro' }]
				return { path: r.path, anonymous: false, username: legacyUsername(members), members, time_machine: false }
			})
		},

		async save() {
			if (!this.canSave) {
				return
			}

			this.isSaving = true
			this.error = ''

			try {
				// The shares there are first: the core may refuse (a share this
				// account is the only member of, unticked), and then nothing was
				// created. Shares made after are not in this list, and keep the account.
				await this.$api.samba.setUserShares(this.username, this.wantedShares())

				// Folders not shared yet become shares of this account alone.
				const fresh = this.freshShares()
				if (fresh.length > 0) {
					await this.$api.samba.createShare(fresh)
				}

				this.$emit('saved')
				this.$emit('close')
			} catch (e) {
				this.error = this.messageOf(e)
			} finally {
				this.isSaving = false
			}
		},
	},
}
</script>

<style lang="scss" scoped>
.member-folders-modal {
  .modal-card-body {
    position: relative;
    min-height: 10rem;
    max-height: 60vh;
    overflow-y: auto;
  }

  // alone on its card while the folders are read: no line above it
  ._foot:first-child {
    border-top: 0;
  }

  &__disk {
    flex-basis: 100%;
  }

  &__name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}
</style>
