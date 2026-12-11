<template>
	<section class="backup-exclusions settings-card has-anatomy">
		<div class="_head">
			<span class="_tile is-warn" aria-hidden="true"><b-icon icon="folder-remove-outline" /></span>
			<div class="_text">
				<p class="_name">{{ $t('Folders left out') }}</p>
				<p class="_hint">
					{{ $t('Folders no backup of an app copies, whichever app mounts them: a share on a NAS, a media library kept somewhere else.') }}
				</p>
			</div>
			<span v-if="loaded" class="_chip">{{ count === 1 ? $t('{count} folder', { count }) : $t('{count} folders', { count }) }}</span>
		</div>

		<div class="_body">
			<b-message v-if="error" class="mb-0" size="is-small" type="is-danger">{{ error }}</b-message>

			<!-- nothing can be typed until the list has loaded: saving over a list that
				failed to load would empty it, and the next backup would copy it all. Nor
				while it is saved: the answer replaces what is in the field -->
			<b-input v-model="text" :aria-label="$t('Folders left out, one per line')" :disabled="!loaded || busy" placeholder="/mnt/nas" size="is-small" type="textarea"></b-input>
			<p class="_has-text-gray is-size-7">
				{{ $t('The full path of the folder on this box, not the one inside the app. Everything in it is left out, and a restore does not write to it. When an app mounts a larger folder that contains it, the rest of that folder is copied and only this one is left out. Backups already taken keep what they copied.') }}
			</p>
		</div>

		<div class="_foot">
			<span class="_has-text-gray is-size-7 is-flex-grow-1">{{ $t('One folder per line.') }}</span>
			<b-button :disabled="!loaded" :loading="busy" rounded size="is-small" type="is-primary" @click="save">
				{{ $t('Save') }}
			</b-button>
		</div>
	</section>
</template>

<script>
export default {
	name: 'backup-exclusions',
	data() {
		return { text: '', loaded: false, busy: false, error: '' }
	},
	computed: {
		// the folders typed so far, blank lines aside
		count() {
			return this.text.split('\n').filter(line => line.trim()).length
		},
	},
	mounted() {
		this.load()
	},
	methods: {
		async load() {
			try {
				this.show(await this.$api.backup.getExclusions())
				this.loaded = true
			} catch (error) {
				this.error = this.$t('The folders left out could not be loaded: {error}', { error: this.messageOf(error) })
			}
		},

		async save() {
			this.busy = true
			this.error = ''
			try {
				const paths = this.text.split('\n').map(line => line.trim()).filter(Boolean)
				// the box answers the list as it keeps it: cleaned, once each, sorted
				this.show(await this.$api.backup.saveExclusions(paths))
				this.$buefy.toast.open({ message: this.$t('Saved'), type: 'is-success' })
			} catch (error) {
				this.error = this.messageOf(error)
			} finally {
				this.busy = false
			}
		},

		// an answer with no list in it is not an empty list
		show(res) {
			const paths = res.data && res.data.data && res.data.data.paths
			if (!Array.isArray(paths)) {
				throw new TypeError(this.$t('This box did not answer with a list.'))
			}
			this.text = paths.join('\n')
		},

		messageOf(error) {
			const data = error.response && error.response.data

			return (data && data.message) || error.message || String(error)
		},
	},
}
</script>

<style lang="scss" scoped>
// a modal gives every field the height of one line; the tag makes this rule the stronger one
.backup-exclusions :deep(textarea.textarea) {
	height: 8rem;
	font-family: monospace;
}
</style>
