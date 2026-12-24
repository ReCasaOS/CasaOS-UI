<template>
	<section class="backup-chosen-files settings-card has-anatomy">
		<div class="_head">
			<span class="_tile" aria-hidden="true"><b-icon icon="file-cog-outline" /></span>
			<div class="_text">
				<p class="_name">{{ $t('System files') }}</p>
				<p class="_hint">
					{{ $t('Files and folders of this box that no app holds: /etc/fstab, a folder of systemd units, a script. They are backed up together, under "System files".') }}
				</p>
			</div>
			<span v-if="loaded" class="_chip">{{ count === 1 ? $t('{count} item', { count }) : $t('{count} items', { count }) }}</span>
		</div>

		<div class="_body">
			<b-message v-if="error" class="mb-0" size="is-small" type="is-danger">{{ error }}</b-message>

			<!-- nothing can be typed until the list has loaded: saving over a list that
				failed to load would empty it -->
			<b-input v-model="text" :aria-label="$t('Files and folders to back up, one per line')" :disabled="!loaded || busy" placeholder="/etc/fstab" size="is-small" type="textarea"></b-input>
			<p class="_has-text-gray is-size-7">
				{{ $t('The full path on this box. A symbolic link is refused, and so are the folders of the system and of CasaOS: /proc, /sys, /dev, /run, /tmp, /DATA, /var/lib/casaos, the Docker folder, /etc/shadow. All together they may hold 1 GiB at most.') }}
			</p>
			<p class="_has-text-gray is-size-7">
				{{ $t('Owners and permissions are kept only with a Restic destination. These files may hold passwords and keys: back them up to a destination you trust, encrypted. Each backup is kept and deleted like the others of that destination.') }}
			</p>
		</div>

		<div class="_foot">
			<span class="_has-text-gray is-size-7 is-flex-grow-1">{{ $t('One path per line.') }}</span>
			<b-button :disabled="!loaded" :loading="busy" rounded size="is-small" type="is-primary" @click="save">
				{{ $t('Save') }}
			</b-button>
		</div>

		<div v-if="destinations.length" class="_foot">
			<span class="_has-text-gray is-size-7 is-flex-grow-1">{{ $t('Backs up the list as saved. For a schedule, tick \"System files\" in Schedules.') }}</span>
			<b-select v-model="destination" :aria-label="$t('Destination')" size="is-small">
				<option v-for="name in destinations" :key="name" :value="name">{{ name }}</option>
			</b-select>
			<b-button :disabled="!loaded || !saved || !destination" :loading="starting" rounded size="is-small" @click="backUp">
				{{ $t('Back up now') }}
			</b-button>
		</div>

		<!-- what restores put aside stays until the owner deletes it -->
		<div class="_foot">
			<span class="_has-text-gray is-size-7 is-flex-grow-1">{{ $t('A restore puts the files aside in /var/lib/casaos/restored unless asked otherwise. They stay there until deleted.') }}</span>
			<b-button :loading="emptying" rounded size="is-small" @click="confirmEmpty">
				{{ $t('Delete what was put aside…') }}
			</b-button>
		</div>
	</section>
</template>

<script>
import escape from 'lodash/escape'

export default {
	name: 'backup-chosen-files',
	props: {
		// the names of the destinations, to back the files up now
		destinations: { type: Array, default: () => [] },
	},
	data() {
		return { text: '', saved: 0, loaded: false, busy: false, starting: false, emptying: false, error: '', destination: this.destinations[0] || '' }
	},
	computed: {
		count() {
			return this.text.split('\n').filter(line => line.trim()).length
		},
	},
	watch: {
		destinations(names) {
			if (!names.includes(this.destination)) {
				this.destination = names[0] || ''
			}
		},
	},
	mounted() {
		this.load()
	},
	methods: {
		async load() {
			try {
				this.show(await this.$api.backup.getExtraPaths())
				this.loaded = true
			} catch (error) {
				this.error = this.$t('The chosen files could not be loaded: {error}', { error: this.messageOf(error) })
			}
		},

		async save() {
			this.busy = true
			this.error = ''
			try {
				const paths = this.text.split('\n').map(line => line.trim()).filter(Boolean)
				// the box answers the list as it keeps it: cleaned, once each, sorted
				this.show(await this.$api.backup.saveExtraPaths(paths))
				this.$buefy.toast.open({ message: this.$t('Saved'), type: 'is-success' })
			} catch (error) {
				this.error = this.messageOf(error)
			} finally {
				this.busy = false
			}
		},

		async backUp() {
			this.starting = true
			try {
				await this.$api.backup.backupFiles(this.destination)
				this.$buefy.toast.open({ message: this.$t('Backup of the system files started.'), type: 'is-success', duration: 5000 })
			} catch (error) {
				this.$buefy.toast.open({ message: escape(this.messageOf(error)), type: 'is-danger', duration: 6000 })
			} finally {
				this.starting = false
			}
		},

		confirmEmpty() {
			this.$buefy.dialog.confirm({
				title: this.$t('Delete what was put aside?'),
				message: escape(this.$t('Every file that restores put aside in /var/lib/casaos/restored is deleted. The backups and the files of the box are not touched. This cannot be undone.')),
				confirmText: this.$t('Delete'),
				cancelText: this.$t('Cancel'),
				type: 'is-danger',
				hasIcon: true,
				onConfirm: () => this.empty(),
			})
		},

		async empty() {
			this.emptying = true
			try {
				await this.$api.backup.emptyFilesRestored()
				this.$buefy.toast.open({ message: this.$t('Deleted'), type: 'is-success' })
			} catch (error) {
				this.$buefy.toast.open({ message: escape(this.messageOf(error)), type: 'is-danger', duration: 6000 })
			} finally {
				this.emptying = false
			}
		},

		// an answer with no list in it is not an empty list
		show(res) {
			const paths = res.data && res.data.data && res.data.data.paths
			if (!Array.isArray(paths)) {
				throw new TypeError(this.$t('This box did not answer with a list.'))
			}
			this.text = paths.join('\n')
			this.saved = paths.length
		},

		messageOf(error) {
			const data = error.response && error.response.data

			return (data && data.message) || error.message || String(error)
		},
	},
}
</script>

<style lang="scss" scoped>
.backup-chosen-files :deep(textarea.textarea) {
	height: 8rem;
	font-family: monospace;
}
</style>
