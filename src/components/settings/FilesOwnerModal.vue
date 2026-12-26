<template>
	<div class="modal-card files-owner-modal touch-targets">
		<header class="modal-card-head">
			<h3 class="title is-header">
				{{ $t('Owner of files written by Files') }}
			</h3>
		</header>

		<section class="modal-card-body">
			<p class="settings-intro mb-3">
				{{ $t('The user and group given to the files and folders that Files uploads, creates and copies from now on. Apps that run as another user (PUID 1000, for example) can then change them. Files already there keep their owner.') }}
			</p>

			<b-message v-if="error" class="mb-3" size="is-small" type="is-danger">
				{{ error }}
			</b-message>

			<template v-if="loaded">
				<b-field :label="$t('Owner')">
					<b-select v-model="choice" :disabled="saving" data-files-owner-choice expanded>
						<option value="root">
							{{ $t('root (default)') }}
						</option>
						<option v-for="account in accounts" :key="keyOf(account)" :value="keyOf(account)">
							{{ account.name }} ({{ account.uid }}:{{ account.gid }})
						</option>
						<option value="other">
							{{ $t('Other') }}
						</option>
					</b-select>
				</b-field>
				<b-field v-if="choice === 'other'" grouped>
					<b-field :label="$t('User ID (uid)')" expanded>
						<b-input v-model="uid" :disabled="saving" data-files-owner-uid inputmode="numeric" />
					</b-field>
					<b-field :label="$t('Group ID (gid)')" expanded>
						<b-input v-model="gid" :disabled="saving" data-files-owner-gid inputmode="numeric" />
					</b-field>
				</b-field>
			</template>
			<b-loading :is-full-page="false" :model-value="!loaded && !error" />
		</section>

		<footer class="modal-card-foot is-flex is-justify-content-flex-end">
			<b-button :label="$t('Cancel')" rounded @click="$emit('close')" />
			<b-button :disabled="!loaded || saving" :label="$t('Save')" :loading="saving" data-files-owner-save rounded type="is-primary" @click="save" />
		</footer>
	</div>
</template>

<script>
// the core takes ids up to what an int holds on 32-bit builds
const MAX_ID = 2147483647

export default {
	name: 'FilesOwnerModal',
	emits: ['close'],
	data() {
		return { loaded: false, accounts: [], choice: 'root', uid: '', gid: '', saving: false, error: '' }
	},
	mounted() {
		this.load()
	},
	methods: {
		keyOf(account) {
			return `${account.uid}:${account.gid}`
		},
		async load() {
			try {
				const [owner, users] = await Promise.all([this.$api.file.getOwner(), this.$api.file.ownerUsers()])
				// root:root is the default's own choice
				this.accounts = (users.data.data || []).filter(account => account.uid !== 0 || account.gid !== 0)
				const set = owner.data.data
				if (set) {
					const key = this.keyOf(set)
					this.choice = this.accounts.some(account => this.keyOf(account) === key) ? key : 'other'
					this.uid = String(set.uid)
					this.gid = String(set.gid)
				}
				this.loaded = true
			} catch (error) {
				this.error = this.$t('The setting could not be loaded: {error}', { error: this.messageOf(error) })
			}
		},
		// what the PUT takes: null for root's, else { uid, gid }; undefined when a field is not an id
		owner() {
			if (this.choice === 'root') {
				return null
			}
			const [uid, gid] = this.choice === 'other' ? [this.uid, this.gid] : this.choice.split(':')
			const id = text => (/^\d+$/.test(String(text).trim()) && Number(text) <= MAX_ID ? Number(text) : undefined)
			if (id(uid) === undefined || id(gid) === undefined) {
				return undefined
			}
			return { uid: id(uid), gid: id(gid) }
		},
		async save() {
			const owner = this.owner()
			if (owner === undefined) {
				this.error = this.$t('The user and group IDs are whole numbers from 0 to {max}.', { max: MAX_ID })
				return
			}
			this.saving = true
			this.error = ''
			try {
				await this.$api.file.setOwner(owner)
				this.$emit('close')
			} catch (error) {
				this.error = this.$t('The setting could not be saved: {error}', { error: this.messageOf(error) })
			} finally {
				this.saving = false
			}
		},
		messageOf(error) {
			return error?.response?.data?.message || error?.message || ''
		},
	},
}
</script>
