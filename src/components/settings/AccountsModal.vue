<template>
	<div class="modal-card accounts-modal touch-targets">
		<header class="modal-card-head has-tile">
			<span class="_tile" aria-hidden="true"><b-icon icon="account-multiple-outline" /></span>
			<div class="_text">
				<h3 class="title is-header">
					{{ $t('Accounts') }}
				</h3>
				<p v-if="isAdmin && accounts.length" class="is-size-7 _has-text-gray">{{ accounts.length === 1 ? $t('{count} account', { count: 1 }) : $t('{count} accounts', { count: accounts.length }) }}<template v-if="networkCount"> · {{ $t('{count} with network access', { count: networkCount }) }}</template></p>
			</div>
		</header>

		<section class="modal-card-body">
			<b-loading :is-full-page="false" :model-value="waitingForRole" :can-cancel="false" />
			<b-message v-if="roleUnconfirmed" size="is-small" type="is-warning">
				{{ $t('Your account could not be confirmed with the box. Reload the page to try again.') }}
			</b-message>
			<template v-if="isAdmin">
				<b-message v-if="error" class="mb-3" size="is-small" type="is-danger">
					{{ error }}
				</b-message>

				<!-- a row is drawn again after a save of its rights: a box the server did not keep is unticked even when the
					answer says the same as before. The others keep their place and the keyboard's. -->
				<section v-for="a in accounts" :key="`${a.id}:${rowVersion[a.id] || 0}`" class="settings-card has-anatomy _account">
					<div class="_head">
						<span :class="{ 'is-plain': a.role !== 'admin' }" class="_tile" aria-hidden="true">{{ (a.username || '?').charAt(0).toUpperCase() }}</span>
						<div class="_text">
							<p class="_name">{{ a.username }}</p>
							<p v-if="a.role !== 'admin'" class="_hint">{{ rightsCount(a) === 1 ? $t('sees {count} part of the dashboard', { count: 1 }) : $t('sees {count} parts of the dashboard', { count: rightsCount(a) }) }} · {{ foldersOf(a).length === 1 ? $t('{count} folder', { count: 1 }) : $t('{count} folders', { count: foldersOf(a).length }) }}</p>
						</div>
						<span :class="{ 'is-info': a.role === 'admin' }" class="_chip">{{ a.role === 'admin' ? $t('Owner') : $t('Account') }}</span>
						<b-button v-if="a.role !== 'admin'" class="delete-account" rounded size="is-small" type="is-danger is-light" @click="remove(a)">
							{{ $t('Delete {name}', { name: a.username }) }}
						</b-button>
					</div>
					<div v-if="a.role !== 'admin'" class="_body">
						<!-- what the account may read besides its apps: the owner reads everything -->
						<div class="rights">
							<div v-for="m in modules" :key="m.name">
								<b-checkbox :disabled="!!savingRights[a.id]" :model-value="hasRight(a, m.name)"
									:native-value="m.name" :name="`right-${a.id}-${m.name}`" class="mb-0"
									@update:model-value="setRight(a, m.name, $event)">
									{{ $t(m.label) }}
								</b-checkbox>
								<p class="right-help is-size-7 _has-text-gray ml-5">{{ $t(m.help) }}</p>
							</div>
						</div>
						<!-- the folders of Files the account reaches, each to read or to read and write; none: no Files -->
						<div class="folders" :data-folders="a.id">
							<div class="_section-head">
								<p class="_group">{{ $t('Folders in Files') }}</p>
								<b-button :disabled="!!savingFolders[a.id] || openingPicker === a.id" :loading="openingPicker === a.id" class="add-folder" icon-left="folder-plus-outline" rounded size="is-small" @click="addFolder(a)">
									{{ $t('Add a folder') }}
								</b-button>
							</div>
							<p v-if="!foldersOf(a).length" class="is-size-7 _has-text-gray">{{ $t('No folder: Files stays closed to this account.') }}</p>
							<div v-else class="_list">
								<div v-for="f in foldersOf(a)" :key="f.path" class="_row" :data-folder="f.path">
									<b-icon class="_has-text-gray" icon="folder-outline" size="is-small" aria-hidden="true" />
									<span class="is-size-7 _grow _mono folder-path">{{ f.path }}</span>
									<b-select :disabled="!!savingFolders[a.id] || openingPicker === a.id" :model-value="f.write ? 'write' : 'read'" size="is-small"
										:aria-label="$t('Access to {path}', { path: f.path })" @update:model-value="setFolderWrite(a, f.path, $event === 'write')">
										<option value="read">{{ $t('Read') }}</option>
										<option value="write">{{ $t('Read and write') }}</option>
									</b-select>
									<b-button :disabled="!!savingFolders[a.id] || openingPicker === a.id" class="remove-folder" icon-left="close" rounded size="is-small" type="is-text"
										:aria-label="$t('Remove {path}', { path: f.path })" @click="removeFolder(a, f.path)" />
								</div>
							</div>
						</div>
						<!-- network shares (Samba): a share account of the same name, its own password -->
						<div class="network" :data-network="a.id">
							<div class="_section-head">
								<p class="_group">{{ $t('Network shares') }}</p>
								<span v-if="hasNetwork(a)" class="_chip is-ok">{{ $t('Network access') }}</span>
							</div>
							<template v-if="hasNetwork(a)">
								<p class="is-size-7 _has-text-gray mb-1">{{ $t('The account {name} opens network shares with its own password.', { name: a.username }) }}</p>
								<div class="_buttons">
									<b-button v-if="foldersOf(a).length" class="use-folders" rounded size="is-small" type="is-primary is-light" @click="networkFolders(a, true)">
										{{ $t('Open its Files folders on the network') }}
									</b-button>
									<b-button class="network-folders" rounded size="is-small" @click="networkFolders(a, false)">
										{{ $t('Network folders') }}
									</b-button>
									<b-button class="network-password" rounded size="is-small" @click="networkPassword(a)">
										{{ $t('Change network password') }}
									</b-button>
									<b-button class="remove-network" rounded size="is-small" type="is-danger is-light" @click="removeNetwork(a)">
										{{ $t('Remove network access') }}
									</b-button>
								</div>
							</template>
							<template v-else-if="shareNameOk(a.username)">
								<p class="is-size-7 _has-text-gray mb-1">{{ $t('No network access.') }}</p>
								<b-button class="give-network" icon-left="lan" rounded size="is-small" @click="giveNetwork(a)">
									{{ $t('Give network access') }}
								</b-button>
							</template>
							<p v-else class="is-size-7 _has-text-gray">
								{{ $t('This name cannot be a network account: use 1 to 31 lowercase letters, digits, underscores and hyphens, starting with a letter or underscore.') }}
							</p>
						</div>
					</div>
				</section>

				<!-- an uninstalled app keeps its entry, so what it left stays hidden; the owner removes the ones no longer wanted -->
				<section v-if="orphans.length" class="settings-card has-anatomy orphans">
					<div class="_head">
						<span class="_tile is-warn" aria-hidden="true"><b-icon icon="eye-off-outline" /></span>
						<div class="_text">
							<p class="_name">{{ $t('Apps no longer installed that stay hidden') }}</p>
							<p class="_hint">{{ $t('Their logs, statistics and backups stay hidden from the same accounts until the entry is removed.') }}</p>
						</div>
						<span class="_chip">{{ orphans.length }}</span>
					</div>
					<div class="_body">
						<div class="_rows">
							<div v-for="app in orphans" :key="app" class="_row">
								<span class="_grow">{{ app }}</span>
								<b-button class="remove-orphan" rounded size="is-small" type="is-danger is-light" @click="removeOrphan(app)">
									{{ $t('Remove {name}', { name: app }) }}
								</b-button>
							</div>
						</div>
					</div>
				</section>

				<section class="settings-card has-anatomy _new">
					<div class="_head">
						<span class="_tile" aria-hidden="true"><b-icon icon="plus" /></span>
						<div class="_text">
							<p class="_name">{{ $t('New account') }}</p>
						</div>
					</div>
					<form class="_body" @submit.prevent="create">
						<div class="_fields">
							<b-field :label="$t('Username')" class="mb-0">
								<b-input v-model="username" autocomplete="off" name="new-account-name" />
							</b-field>
							<b-field :label="$t('Password')" class="mb-0">
								<b-input v-model="password" autocomplete="new-password" name="new-account-password" password-reveal type="password" />
							</b-field>
							<b-button class="create-account" :disabled="!username.trim() || !password" :loading="saving" native-type="submit" rounded type="is-primary">
								{{ $t('Create') }}
							</b-button>
						</div>
					</form>
				</section>
			</template>
		</section>

		<footer class="modal-card-foot is-flex is-justify-content-flex-end">
			<b-button :label="$t('Close')" rounded @click="$emit('close')" />
		</footer>
	</div>
</template>

<script>
import escape from 'lodash/escape'
import { dataPartitions, SHARE_ROOTS, underShareRoot } from '@/components/filebrowser/shared/folderRoots'
import MemberFoldersModal from '@/components/filebrowser/shared/MemberFoldersModal.vue'
import PathPicker from '@/components/VirtualMachines/PathPicker.vue'
import { createAccount, deleteAccount, listAccounts, setFolders, setRights } from '@/service/accounts'
import { forgetApp, listOrphans } from '@/service/visibility'

// the names Samba takes for a share account, as the core checks them
const SHARE_NAME = /^[a-z_][a-z0-9_-]{0,30}$/

// the box's own minimum for a password
const MIN_PASSWORD = 6

// the rights the box knows (UserService's list), in the order of the screen;
// help: what the box opens, as the dashboard shows it to such an account
const MODULES = [
	{ name: 'storage', label: 'Storage', help: 'The disks and their health, RAID, SnapRAID and ZFS, on the new dashboard.' },
	{ name: 'vm', label: 'Virtual Machines', help: 'The virtual machines and their state, on their card and on the new dashboard, and their statistics. No console, no change.' },
	{ name: 'backups', label: 'Backups', help: 'The last backup of each app, on its card, and the backups card of the new dashboard. No restore, no keys.' },
	{ name: 'fleet', label: 'Fleet', help: 'The boxes of the fleet and whether they are online, on the new dashboard. No access to the boxes.' },
	{ name: 'system', label: 'System', help: 'The load, memory, network and disk space of this box, on the widgets and on the new dashboard, and its statistics.' },
]

export default {
	name: 'AccountsModal',
	emits: ['close'],
	data() {
		return { accounts: [], orphans: [], shareAccounts: [], username: '', password: '', error: '', saving: false, savingRights: {}, savingFolders: {}, modules: MODULES, rowVersion: {}, openingPicker: null }
	},
	computed: {
		// how many accounts open network shares
		networkCount() {
			return this.accounts.filter(a => this.hasNetwork(a)).length
		},
		// the stored role opens the screen only once the server has confirmed it
		// the stored role says owner, the server has not confirmed it yet
		waitingForRole() {
			return this.$store.getters.isAdmin && this.$store.state.roleConfirmed === false && !this.$store.state.roleFailed
		},
		// asked twice, no answer: no spinner for ever
		roleUnconfirmed() {
			return this.$store.getters.isAdmin && this.$store.state.roleConfirmed === false && !!this.$store.state.roleFailed
		},
		isAdmin() {
			return this.$store.getters.isAdmin && this.$store.state.roleConfirmed !== false
		},
	},
	watch: {
		isAdmin(is) {
			if (is) {
				this.refresh()
			}
		},
	},
	mounted() {
		// the entry is the admin's only; the server refuses anyone else anyway
		if (this.isAdmin) {
			return this.refresh()
		}
	},
	beforeUnmount() {
		this.closed = true
	},
	methods: {
		// the server's message, in the language of the screen when it has the sentence; a plain sentence when the box could not be reached
		reason(e, fallback) {
			const m = e?.response?.data?.message
			if (typeof m !== 'string' || !m) {
				return fallback
			}
			return this.$te?.(m) ? this.$t(m) : m
		},
		// the answers come back in the order they were asked: a slower, older one is dropped
		async refresh() {
			this.readOrphans()
			this.readShareAccounts()
			const ticket = (this.refreshTicket = (this.refreshTicket || 0) + 1)
			try {
				const accounts = (await listAccounts()).data.data || []
				if (ticket === this.refreshTicket) {
					this.accounts = accounts
				}
			} catch (e) {
				if (ticket === this.refreshTicket) {
					this.error = this.reason(e, this.$t('The accounts could not be read'))
				}
			}
		},
		// the share accounts of Samba; none when they cannot be read (the section then offers access)
		async readShareAccounts() {
			try {
				const users = (await this.$api.samba.getUsers()).data.data
				this.shareAccounts = Array.isArray(users) ? users : []
			} catch {
				this.shareAccounts = []
			}
		},
		// how many of the five parts of the dashboard the account may see
		rightsCount(a) {
			return this.modules.filter(m => this.hasRight(a, m.name)).length
		},
		hasNetwork(account) {
			return this.shareAccounts.includes(account.username)
		},
		shareNameOk(name) {
			return SHARE_NAME.test(name || '')
		},
		// a share account of the same name, with a password of its own: Samba cannot use the sign-in's
		giveNetwork(account) {
			this.$buefy.dialog.prompt({
				message: this.$t('Network password for {name}: the password network shares ask for, apart from the one to sign in.', { name: escape(account.username) }),
				inputAttrs: { type: 'password', required: true, minlength: MIN_PASSWORD },
				confirmText: this.$t('Give network access'),
				cancelText: this.$t('Cancel'),
				trapFocus: true,
				onConfirm: async (password) => {
					this.error = ''
					try {
						await this.$api.samba.createUser({ username: account.username, password })
					} catch (e) {
						this.error = this.reason(e, this.$t('The network access could not be given'))
					}
					await this.readShareAccounts()
				},
			})
		},
		networkPassword(account) {
			this.$buefy.dialog.prompt({
				message: this.$t('New network password for {name}', { name: escape(account.username) }),
				inputAttrs: { type: 'password', required: true, minlength: MIN_PASSWORD },
				confirmText: this.$t('Save'),
				cancelText: this.$t('Cancel'),
				trapFocus: true,
				onConfirm: async (password) => {
					this.error = ''
					try {
						await this.$api.samba.setUserPassword(account.username, password)
					} catch (e) {
						this.error = this.reason(e, this.$t('The network password could not be changed'))
					}
				},
			})
		},
		removeNetwork(account) {
			this.$buefy.dialog.confirm({
				message: this.$t('Remove the network access of {name}? Its network shares stop opening for it; its folders in Files stay.', { name: escape(account.username) }),
				type: 'is-danger',
				confirmText: this.$t('Remove'),
				cancelText: this.$t('Cancel'),
				onConfirm: async () => {
					this.error = ''
					try {
						await this.$api.samba.deleteUser(account.username)
					} catch (e) {
						this.error = this.reason(e, this.$t('The network access could not be removed'))
					}
					await this.readShareAccounts()
				},
			})
		},
		// the folders the account opens on the network; with its Files folders ticked to review
		networkFolders(account, fromFiles) {
			this.$buefy.modal.open({
				component: MemberFoldersModal,
				hasModalCard: true,
				trapFocus: true,
				canCancel: ['escape'],
				props: { username: account.username, preset: fromFiles ? this.foldersOf(account) : [] },
			})
		},
		// a list that cannot be read is no list: the screen is the accounts' first
		async readOrphans() {
			const ticket = (this.orphansTicket = (this.orphansTicket || 0) + 1)
			try {
				const orphans = (await listOrphans()).data.data
				if (ticket === this.orphansTicket) {
					this.orphans = Array.isArray(orphans) ? orphans : []
				}
			} catch {
				if (ticket === this.orphansTicket) {
					this.orphans = []
				}
			}
		},
		removeOrphan(app) {
			this.$buefy.dialog.confirm({
				message: this.$t('Remove the entry of {name}? What the app left becomes visible to every account.', { name: escape(app) }),
				type: 'is-danger',
				confirmText: this.$t('Remove'),
				cancelText: this.$t('Cancel'),
				onConfirm: async () => {
					this.error = ''
					try {
						await forgetApp(app)
					} catch (e) {
						this.error = this.reason(e, this.$t('The entry could not be removed'))
					}
					await this.readOrphans()
				},
			})
		},
		hasRight(account, name) {
			return Array.isArray(account.rights) && account.rights.includes(name)
		},
		// the whole list is sent, in the screen's order; the list is read again after, so the boxes show what the server kept
		async setRight(account, name, on) {
			if (this.savingRights[account.id]) {
				return
			}
			const rights = MODULES.map(m => m.name).filter(n => (n === name ? on : this.hasRight(account, n)))
			this.savingRights[account.id] = true
			this.error = ''
			try {
				const saved = (await setRights(account.id, rights)).data?.data
				// what the server kept, shown at once: the list read again below may not come
				account.rights = Array.isArray(saved) ? saved : rights
			} catch (e) {
				this.error = this.reason(e, this.$t('The rights could not be saved'))
			} finally {
				this.savingRights[account.id] = false
			}
			this.rowVersion[account.id] = (this.rowVersion[account.id] || 0) + 1
			// the row was drawn again: the keyboard goes back to the box it was on
			await this.$nextTick()
			this.$el.querySelector?.(`input[name="right-${account.id}-${name}"]`)?.focus()
			await this.refresh()
		},
		foldersOf(account) {
			return Array.isArray(account.folders) ? account.folders : []
		},
		// one folder, one mode: a folder inside another of the account, or holding one, is refused
		nested(account, path) {
			return this.foldersOf(account).some(f => f.path === path || path.startsWith(`${f.path}/`) || f.path.startsWith(`${path}/`))
		},
		// Files opens any folder an account is given: the share roots, and each disk mounted outside them
		async folderRoots() {
			try {
				const disks = (await this.$api.storage.list({ system: 'show' })).data.data || []
				const outside = dataPartitions(disks).map(p => p.mount_point).filter(p => !underShareRoot(p))
				return [...SHARE_ROOTS, ...new Set(outside)]
			} catch {
				return SHARE_ROOTS
			}
		},
		async addFolder(account) {
			// a second click while the disks are read would open a second picker
			if (this.openingPicker !== null) {
				return
			}
			this.openingPicker = account.id
			const roots = await this.folderRoots()
			this.openingPicker = null
			// the screen was closed while the disks were read
			if (this.closed) {
				return
			}
			const modal = this.$buefy.modal.open({
				component: PathPicker,
				hasModalCard: true,
				trapFocus: true,
				props: { folderOnly: true, start: '/DATA', roots },
				events: {
					select: (path) => {
						modal.close()
						// the list may have been read again since the click: the account as it is now
						const current = this.accounts.find(a => a.id === account.id) || account
						if (this.nested(current, path)) {
							this.error = this.$t('This folder is already given, or is inside or around a folder given to this account.')
							return
						}
						this.saveFolders(current, [...this.foldersOf(current), { path, write: false }])
					},
				},
			})
		},
		setFolderWrite(account, path, write) {
			this.saveFolders(account, this.foldersOf(account).map(f => (f.path === path ? { path, write } : f)))
		},
		removeFolder(account, path) {
			this.saveFolders(account, this.foldersOf(account).filter(f => f.path !== path))
		},
		// the whole list is sent; the account shows what the server kept
		async saveFolders(account, folders) {
			if (this.savingFolders[account.id]) {
				return
			}
			this.savingFolders[account.id] = true
			this.error = ''
			try {
				const saved = (await setFolders(account.id, folders)).data?.data
				account.folders = Array.isArray(saved) ? saved : folders
			} catch (e) {
				this.error = this.reason(e, this.$t('The folders could not be saved'))
			} finally {
				this.savingFolders[account.id] = false
			}
			await this.refresh()
		},
		async create() {
			if (this.saving) {
				return
			}
			const username = this.username.trim()
			if (!username) {
				return
			}
			if (this.password.length < MIN_PASSWORD) {
				this.error = this.$t('The password must have at least 6 characters.')
				return
			}
			this.saving = true
			this.error = ''
			try {
				await createAccount(username, this.password)
				this.username = ''
				this.password = ''
			} catch (e) {
				this.error = this.reason(e, this.$t('The account could not be created'))
			} finally {
				this.saving = false
			}
			await this.refresh()
		},
		remove(account) {
			this.$buefy.dialog.confirm({
				message: this.$t('Delete the account {name}? Its apps and files stay.', { name: escape(account.username) }),
				type: 'is-danger',
				confirmText: this.$t('Delete'),
				cancelText: this.$t('Cancel'),
				onConfirm: async () => {
					this.error = ''
					try {
						await deleteAccount(account.id)
					} catch (e) {
						this.error = this.reason(e, this.$t('The account could not be deleted'))
					}
					await this.refresh()
				},
			})
		},
	},
}
</script>

<style lang="scss" scoped>
.accounts-modal {
	._tile {
		font-weight: 600;
	}

	._body {
		gap: 0.875rem;
	}

	// the five things an account may see, two by two when there is room
	.rights {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(15rem, 1fr));
		gap: 0.5rem 1rem;
	}

	.network ._group {
		flex: 0 1 auto;
	}

	._group {
		flex: 1 1 auto;
		color: var(--casa-text-secondary);
		font-size: 0.75rem;
		font-weight: 600;
		letter-spacing: 0.04em;
		text-transform: uppercase;
	}

	._section-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
		margin-bottom: 0.375rem;
	}

	._list {
		padding: 0 0.625rem;
		border: 1px solid var(--casa-divider-soft);
		border-radius: 0.625rem;
	}

	._buttons {
		display: flex;
		flex-wrap: wrap;
		gap: 0.375rem;
	}

	._new {
		border-color: var(--casa-accent);
	}

	// name, password and the button on one line; the button under them on a phone
	._fields {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: 0.625rem;

		.field {
			flex: 1 1 12rem;
		}
	}
}
</style>
