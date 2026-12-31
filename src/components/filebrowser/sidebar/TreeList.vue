<template>
	<div class="ul">
		<!-- Root List Start -->
		<tree-list-item v-for="item in rootDataList" :key="item.path" :is-active="isActive" :item="item"
			icon-color="casa-color-blue"></tree-list-item>
		<!-- Root List End -->

		<!-- Data List Start -->
		<tree-list-item v-for="item in dataList" :key="`${item.name}:${item.path}`" :edit-label="item.home ? $t('Change folder') : ''"
			:icon-label="item.moved ? $t('Back to the default folder') : ''" :icon-name="item.moved ? 'close-outline' : ''"
			:is-active="isActive" :is-share="checkSharevisibility(item)" :item="item" icon-color="casa-color-blue"
			@edit="changePlace" @right-icon-click="item => setPlace(item, null)"></tree-list-item>
		<!-- Data List End -->

		<!-- Starred Start -->
		<template v-if="filePanel.fileRootReady">
			<h3 class="title is-3 mb-0 pb-3 pt-3 has-text-left starred-title is-flex is-align-items-center">
				<span class="is-flex-grow-1">{{ $t('Starred') }}</span>
				<button :aria-label="$t('Add to Starred')" :title="$t('Add to Starred')" class="add-star" data-add-star type="button"
					@click="addStar">
					<b-icon class="casa-color-gray" custom-size="casa-16px" icon="plus-outline" pack="casa"></b-icon>
				</button>
			</h3>
			<tree-list-item v-for="item in starredList" :key="`starred:${item.path}`" :edit-label="$t('Name and icon')" :icon-label="$t('Remove from Starred')"
				:is-active="isActive" :is-share="checkSharevisibility(item)" :item="item" icon-color="casa-color-blue"
				icon-name="close-outline" @edit="editStar" @right-icon-click="unstar"></tree-list-item>
		</template>
		<!-- Starred End -->
	</div>
</template>

<script>
import escape from 'lodash/escape'
import has from 'lodash/has'
import PathPicker from '@/components/VirtualMachines/PathPicker.vue'
import events from '@/events/events'
import { mixin } from '@/mixins/mixin'
import { accountFolderItems, homeFolders } from '../fileRoot.js'
import StarredModal from '../modals/StarredModal.vue'
import { ownerRoots, within } from '../shared/folderRoots'
import { readPlaces, savePlace } from './places.js'
import { checkStarred } from './starred.js'
import TreeListItem from './TreeListItem.vue'

export default {
	mixins: [mixin],
	inject: ['filePanel'],
	components: {
		TreeListItem,
	},
	props: {
		path: {
			type: String,
			default: '',
		},
		autoLoad: {
			type: Boolean,
			default: false,
		},
		isActive: {
			type: Boolean,
			default: true,
		},
	},
	data() {
		return {
			rootDataList: [
				{
					name: 'Root',
					icon: 'root-outline',
					pack: 'casa',
					path: '/',
					visible: true,
					selected: true,
					extensions: null,
				},
			],

			dataList: [],
			starredList: [],
			// the home folders pointed elsewhere (places.js)
			places: {},
		}
	},
	computed: {
		initFolders() {
			return homeFolders(this.filePanel.rootPath || '/DATA')
		},
		// an account sees its folders, in place of Root and the home folders
		accountItems() {
			return this.filePanel.accountFolders ? accountFolderItems(this.filePanel.accountFolders.folders) : null
		},
	},
	watch: {
		'filePanel.fileRootReady': function (ready) {
			if (ready) {
				this.getNewList()
			}
		},
		// a star added or removed anywhere (context menu, new folder, a deleted item)
		'$store.state.shortcutData': function () {
			this.refreshStarred()
		},
	},
	async created() {
		// Get the shortcut detail for the first time and save it to store
		try {
			await this.$store.dispatch('GET_SHORTCUT_DATA')
		} catch (e) {
			console.log(e)
		}
		if (this.filePanel.fileRootReady) {
			this.getNewList()
		}
	},

	mounted() {
		this.$EventBus.$on(events.RELOAD_FILE_LIST, this.getNewList)

		this.dataList = [...this.initFolders]
	},
	methods: {
		async getNewList() {
			if (this.accountItems) {
				this.rootDataList = []
				this.dataList = this.accountItems
				this.refreshStarred()
				return
			}
			try {
				this.places = await readPlaces(this.$api)
			} catch (e) {
				// the folders the list had, or the default ones
				console.log(e)
			}
			const newList = await this.$api.folder.getList(this.rootDataList[0].path)
			const dataList = await this.$api.folder.getList(this.initFolders[0].path)

			const moved = await this.movedFolders()
			this.dataList = this.initFolders.map((dir, i) => moved[dir.name] || { ...dir, home: i > 0 })
			const contactList = []
			contactList.push(...newList.data.data.content, ...dataList.data.data.content)
			this.dataList.filter(dir => !dir.moved).forEach((dir) => {
				dir.visible = contactList.some(item => item.path == dir.path && item.is_dir)
				const isInArray = contactList.find(item => item.path == dir.path && item.is_dir)
				dir.extensions = isInArray ? isInArray.extensions : null
			})
			this.refreshStarred()
		},

		// the home folders pointed elsewhere, by name: one that is gone stays, marked unavailable
		async movedFolders() {
			const moved = this.initFolders.slice(1).filter(dir => this.places[dir.name])
			const items = moved.map(dir => ({ ...dir, type: 'folder', path: this.places[dir.name], home: true, moved: true, hint: this.places[dir.name] }))
			const checked = await checkStarred(items, path => this.$api.folder.getList(path).then(res => res.data.data.content))
			return Object.fromEntries(checked.map(item => [item.name, item]))
		},

		async changePlace(item) {
			const roots = await ownerRoots(this.$api)
			const picker = this.$buefy.modal.open({
				component: PathPicker,
				hasModalCard: true,
				trapFocus: true,
				props: { start: !item.unavailable && within(item.path, roots) ? item.path : roots[0], folderOnly: true, roots },
				events: {
					select: (path) => {
						picker.close()
						this.setPlace(item, path)
					},
				},
			})
		},

		// path is null for the default folder
		async setPlace(item, path) {
			try {
				this.places = await savePlace(this.$api, this.initFolders.find(dir => dir.name === item.name), path)
			} catch (e) {
				this.$buefy.toast.open({ message: escape(e?.response?.data?.message || this.$t('The operation failed.')), type: 'is-danger' })
				return
			}
			await this.getNewList()
		},

		// a folder picked, then its name and icon; one that is starred already is edited
		async addStar() {
			const account = this.filePanel.accountFolders
			const roots = account ? account.folders : await ownerRoots(this.$api)
			const here = this.$store.state.currentPath || ''
			const picker = this.$buefy.modal.open({
				component: PathPicker,
				hasModalCard: true,
				trapFocus: true,
				props: { start: within(here, roots) ? here : roots[0], folderOnly: true, roots },
				events: {
					select: (path) => {
						picker.close()
						const known = this.starredList.find(s => s.path === path)
						this.editStar(known || { name: path.split('/').pop(), path, type: 'folder', icon: 'folder-outline' })
					},
				},
			})
		},

		editStar(item) {
			const modal = this.$buefy.modal.open({
				component: StarredModal,
				hasModalCard: true,
				trapFocus: true,
				props: { item },
				events: {
					save: (change) => {
						modal.close()
						const starred = this.$store.state.shortcutData || []
						this.$store.dispatch('SET_SHORTCUT_DATA', starred.some(s => s.path === item.path)
							? starred.map(s => s.path === item.path ? { ...s, ...change } : s)
							: [...starred, { path: item.path, type: item.type, ...change }])
					},
				},
			})
		},

		async refreshStarred() {
			const starred = this.$store.state.shortcutData || []
			const list = await checkStarred(starred, path => this.$api.folder.getList(path).then(res => res.data.data.content))
			// a newer refresh may have started meanwhile: only the store's current list is drawn
			if (starred === this.$store.state.shortcutData) {
				this.starredList = list
			}
		},

		unstar(item) {
			this.$store.dispatch('SET_SHORTCUT_DATA', this.$store.state.shortcutData.filter(s => s.path !== item.path))
		},

		checkSharevisibility(item) {
			const extensions = item.extensions
			if (extensions === null) {
				return false
			} else {
				if (has(extensions, 'share')) {
					return extensions.share.shared === 'true'
				} else {
					return false
				}
			}
		},

	},
}
</script>

<style lang="scss" scoped>
// inside .list-container (padding 0.75rem): line up with the Files and Location headings outside it
.starred-title {
	margin-left: -0.75rem;
}

// over the crosses of the rows below
.add-star {
	display: flex;
	padding: 0.25rem;
	margin-right: -1rem;
	border: 0;
	border-radius: 4px;
	background: none;
	cursor: pointer;

	&:hover {
		background: var(--casa-hover-sunken);
	}
}
</style>
