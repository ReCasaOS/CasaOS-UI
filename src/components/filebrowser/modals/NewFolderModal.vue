<template>
	<div class="modal-card">
		<header class="modal-card-head has-tile">
			<span class="_tile" aria-hidden="true"><b-icon icon="folder-plus-outline" /></span>
			<div class="_text">
				<h3 class="title is-header">{{ $t('New Folder') }}</h3>
			</div>
			<button :aria-label="$t('Close')" class="close-button" type="button" @click="$emit('close')">
				<b-icon icon="close-outline" pack="casa" />
			</button>
		</header>

		<section class="modal-card-body">
			<!-- the name, beside the picture of what is made -->
			<section class="settings-card has-anatomy">
				<div class="_head">
					<span class="_tile is-plain" aria-hidden="true"><img :src="require('@/assets/img/filebrowser/folder-default.svg')" alt=""></span>
					<b-field :message="errors" :type="errorType" class="_grow mb-0" expanded>
						<b-input v-model="folderName" @keyup.enter="createFolder" ref="inputs"
							@update:model-value="folderName = folderName.replace(/\//g, '')"></b-input>
					</b-field>
				</div>
			</section>

			<section class="settings-card has-anatomy">
				<div class="_rows px-4 py-1">
					<div v-if="isRootorDATA" class="_row">
						<b-checkbox v-model="shortcut" type="is-info">
							{{ $t('Add to Starred') }}
						</b-checkbox>
					</div>
					<div class="_row">
						<b-checkbox v-model="shared" type="is-info">
							{{ $t('Shared') }}
						</b-checkbox>
					</div>
					<!-- Ticking Shared used to put the folder on the network readable and
						writable by anyone, with nothing on screen saying so. -->
					<template v-if="shared">
						<div class="_row">
							<b-checkbox v-model="requireAccount" type="is-info">
								{{ $t('Require an account') }}
							</b-checkbox>
						</div>
						<div v-if="requireAccount" class="_row">
							<b-select v-model="username" class="_grow" expanded size="is-small">
								<option disabled hidden value="">{{ $t('Choose an account') }}</option>
								<option v-for="user in users" :key="user" :value="user">{{ user }}</option>
							</b-select>
						</div>
						<p class="_row has-text-full-03 is-size-7">
							<a v-if="requireAccount" href="#" @click.prevent="manageUsers">{{ $t('Manage accounts') }}</a>
							<template v-else>{{ $t('Anyone on the network can read and write this folder.') }}</template>
						</p>
					</template>
				</div>
			</section>
		</section>

		<footer class="modal-card-foot is-flex is-align-items-center">
			<div class="is-flex-grow-1"></div>
			<div>
				<b-button :disabled="shared && requireAccount && !username" :label="$t('Submit')" :loading="isloading"
					expaned rounded type="is-primary" @click="createFolder" />
			</div>
		</footer>
	</div>
</template>

<script>
import path from 'path'
import { mixin } from '@/mixins/mixin'
import SambaUsersModal from '@/components/filebrowser/shared/SambaUsersModal.vue'

export default {
	mixins: [mixin],
	props: {
		currentPath: String,
		rootPath: {
			type: String,
			default: '/DATA',
		},
	},
	data() {
		return {
			folderName: 'New Folder',
			errorType: '',
			errors: '',
			shortcut: false,
			shared: false,
			requireAccount: false,
			username: '',
			users: [],
			isloading: false,
		}
	},
	computed: {
		isRootorDATA() {
			return this.currentPath === '/' || this.currentPath === this.rootPath
		},
	},
	mounted() {
		this.loadUsers()
		this.isRootorDATA ? this.shortcut = true : this.shortcut = false
		this.$nextTick(() => {
			this.$refs.inputs.getElement().select()
		})
	},
	methods: {

		async loadUsers() {
			try {
				const response = await this.$api.samba.getUsers()
				this.users = response.data.data || []
			} catch {
				this.users = []
			}
		},

		manageUsers() {
			this.$buefy.modal.open({
				component: SambaUsersModal,
				hasModalCard: true,
				trapFocus: true,
				canCancel: ['escape'],
				scroll: 'keep',
				animation: 'zoom-in',
				events: { close: () => this.loadUsers() },
			})
		},

		async createFolder() {
			this.isloading = true

			// shortcut
			// src/components/filebrowser/components/ActionButton.vue:121
			const newPath = path.join(this.currentPath, this.folderName)

			this.$api.folder.create(newPath).then(async (res) => {
				if (res.data.success == 200) {
					try {
						if (this.shortcut) {
							// get shortcut detail
							// let shortcut = await this.$api.users.getShutcutDetail().then(v => v.data.data);
							// let shortcut = await this.$store.dispatch('SET_SHORTCUT_DATA').then(v => v.data.data);
							let shortcut = this.$store.state.shortcutData
							// shortcut data preprocess
							if (!shortcut) {
								shortcut = []
							}
							// add new shortcut
							shortcut.push({
								name: this.folderName,
								path: newPath,
								type: 'folder',
							})
							// save shortcut
							// await this.$api.users.saveShutcutDetail(shortcut);
							await this.$store.dispatch('SET_SHORTCUT_DATA', shortcut)
						}

						if (this.shared) {
							const username = this.requireAccount ? this.username : ''
							await this.$api.samba.createShare([{
								path: newPath,
								anonymous: username === '',
								username,
								time_machine: false,
							}])
						}
					} catch (e) {
						console.log(e)
					}
					this.$emit('reload')
					this.$emit('close')
				} else {
					this.errorType = 'is-danger'
					this.errors = res.data.message
				}
				this.isloading = false
			}).catch((err) => {
				console.log(err)
			})
		},
		// TODO refresh file list
		// reload() {
		//   this.$EventBus.$on(events.RELOAD_FILE_LIST, this.getNewList);
		// }
	},

}
</script>
