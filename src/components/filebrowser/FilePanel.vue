<template>
	<div :class="containerClass">
		<div class="modal-card">
			<!-- Modal-Card Body Start -->
			<section class="modal-card-body is-flex">
				<!-- Viewer Start -->
				<transition name="c-zoom-in">
					<component :is="panelType" v-if="isShowDetial" ref="previewPanel" :item="currentItem" :list="listData"
						@close="isShowDetial = false; isModalOpen = false;"></component>
				</transition>
				<!-- Viewer End -->

				<!-- NavBar Start -->
				<b-sidebar ref="sidebar" v-model="isSideBarOpen" :overlay="isMobile" :position="sideBarPosition"
					fullheight @click="closeOnOverlay">
					<div class="nav-bar is-flex is-flex-direction-column">
						<div class="is-flex-grow-1 is-flex-shrink-1 nav-bar-top scrollbars-light">
							<!-- Files Start -->
							<div class="files-section">
								<!--  storage settings requirement document -->
								<div class="is-flex is-align-items-center pt-3">
									<div class="is-flex-grow-1">
										<h3 class="title is-3 mb-0 pb-3 pt-3 has-text-left">
											{{ $t("Files") }}
										</h3>
									</div>
									<div v-show="hasMergerFunction && !isAccount" class="is-flex-shrink-0 mr-5 is-clickable"
										@click="showStorageSettingsModal">
										<b-icon custom-size="mdi-18px" icon="cog-outline"></b-icon>
									</div>
								</div>
								<div class="list-container scrollbars-light pt-0 is-flex-grow-1">
									<tree-list :auto-load="true" :is-active="pageType == `file`"
										:path="rootPath"></tree-list>
								</div>
							</div>
							<!-- Files End -->
							<details v-if="startupLoaded" class="mx-3 my-2 files-startup">
								<summary class="is-clickable">{{ $t('Files startup directory') }}</summary>
								<p class="is-size-7 mt-1">{{ $t(startup.mode === 'custom' ? 'Selected directory' : startup.mode === 'last' ? 'Last opened directory' : 'Default directory') }}</p>
								<p v-if="startup.mode === 'custom' || startup.mode === 'last'" class="is-size-7 startup-path">{{ startup.mode === 'custom' ? startup.directory : lastDirectory }}</p>
								<div class="buttons mt-2">
									<b-button size="is-small" :disabled="startupSaving" :aria-pressed="startup.mode === 'default'" @click="changeStartup('default')">{{ $t('Default directory') }}</b-button>
									<b-button size="is-small" :disabled="startupSaving" :aria-pressed="startup.mode === 'custom'" @click="chooseStartupDirectory">{{ $t('Choose a folder') }}</b-button>
									<b-button size="is-small" :disabled="startupSaving" :aria-pressed="startup.mode === 'last'" @click="changeStartup('last')">{{ $t('Last opened directory') }}</b-button>
								</div>
								<p v-if="startupFallback" class="is-size-7" role="status">{{ $t('Startup directory unavailable') }}</p>
								<p v-if="startupError || lastWriteError" class="has-text-danger is-size-7" role="alert">{{ $t('Could not save Files settings') }}</p>
							</details>

							<!-- Mounted Start: the drives of the box, the owner's -->
							<div v-if="!isAccount" class="mounted-section">
								<div class="is-flex is-align-items-center">
									<div class="is-flex-grow-1">
										<h3 class="title is-3 mb-0 pb-3 pt-3 has-text-left">
											{{ $t("Location") }}
										</h3>
									</div>
									<div class="is-flex-shrink-0 mr-5">
										<mount-action-button></mount-action-button>
									</div>
								</div>

								<div class="list-container pt-0 is-flex-grow-1">
									<mount-list :auto-load="true"
										:has-merger-function="hasMergerFunction" :is-active="pageType == `file`"
										:path="rootPath"></mount-list>
								</div>
							</div>
							<!-- Mounted End -->
						</div>

						<!-- Bottom Action Start -->
						<!-- the transfer between devices, the shares and the trash are the owner's -->
						<div v-if="!isAccount" class="bottom-area">
							<drop-entry-button v-if="!$demo" :active="pageType == `drop`" :title="$t('FilesDrop')"
								@open="showDropPage"></drop-entry-button>
							<share-entry-button :active="pageType == `share`"
								@open="showSharedList"></share-entry-button>
							<trash-entry-button :active="pageType == `trash`"
								@open="showTrash"></trash-entry-button>
						</div>
						<!-- Bottom Action End -->
					</div>
				</b-sidebar>
				<!-- NavBar Start -->

				<!-- Main Content Start -->
				<template v-if="pageType == `file`">
					<div class="content is-flex-grow-1">
						<uploader ref="uploader" :options="options" class="uploader-example">
							<uploader-unsupport></uploader-unsupport>
							<!-- Header Start -->
							<header :class="{ 'is-flex-wrap-wrap': isMobile }" class="modal-card-head">
								<div id="bread-container" class="is-flex-grow-1 is-flex breadcrumb-container">
									<!-- SideBar Button Start -->
									<sidebar-menu-button></sidebar-menu-button>
									<!-- SideBar Button End -->
									<file-breadcrumb v-if="!isMobile"></file-breadcrumb>
									<!-- the search by name (CasaOS#184), the owner's: Enter searches this folder and below, Ctrl+K comes here -->
									<b-input v-if="!isAccount && !isMobile" ref="searchInput" v-model="searchText" :aria-label="$t('Search in this folder')"
										:placeholder="$t('Search in this folder')" class="files-search ml-2" data-files-search icon="magnify" rounded
										size="is-small" @keydown.enter.prevent="runSearch(false)" @keydown.esc.prevent="clearSearch" />
								</div>
								<div class="is-flex is-align-items-center">
									<!-- Paste Button Start -->
									<b-button v-if="hasPasteData && canChangeHere" :label="$t('Paste')" :loading="isPasting" class="mr-3"
										icon-left="content-paste" rounded size="is-small" type="is-success"
										@click="paste('overwrite')" />
									<!-- Paste Button End -->

									<!-- Operation Status Start -->
									<operation-status-bar></operation-status-bar>
									<!-- Operation Status End -->

									<!-- Upload Button Start -->
									<global-action-button v-if="canChangeHere" @showNewFileModal="showNewFileModal"
										@showNewFolderModal="showNewFolderModal"></global-action-button>
									<!-- Upload Button End -->

									<!--  Close Button Start -->
									<div
										class="is-flex is-align-items-center modal-close-container modal-close-container-line">
										<NewTabButton :params="{ path: currentPath }" class="mr-2" page="files" />
										<div class="close-button" @click="$emit('close')">
											<b-icon icon="close-outline" pack="casa"></b-icon>
										</div>
									</div>
									<!--  Close Button End -->
								</div>
								<div v-if="isMobile" class="pt-2" style="width: 100%">
									<file-breadcrumb></file-breadcrumb>
								</div>
							</header>

							<!-- Header End -->

							<!-- what the search found, and where: the list below is its hits until a folder is opened -->
							<div v-if="search" class="search-bar is-flex is-align-items-center mt-2 is-size-14px" data-search-bar>
								<span class="is-flex-grow-1">
									{{ $t(search.truncated ? 'The first {n} results for "{q}" in {path}' : '{n} results for "{q}" in {path}', { n: search.count, q: search.query, path: search.path }) }}
								</span>
								<a v-if="search.path !== '/'" class="mr-3" data-search-everywhere role="button" @click="runSearch(true)">{{ $t('Search everywhere') }}</a>
								<a data-search-clear role="button" @click="clearSearch">{{ $t('Close') }}</a>
							</div>

							<!-- what the disk answers an error for is not in the list: said rather than left out (CasaOS#364) -->
							<div v-if="unreadable.length" class="search-bar is-flex is-flex-wrap-wrap mt-2 is-size-14px" data-unreadable role="status">
								<span>{{ $t('Entries of this folder that cannot be read: {n}. The disk may have errors to repair.', { n: unreadable.length }) }}</span>
								<span class="has-text-grey un-break-word">{{ unreadableNames }}</span>
							</div>

							<!-- Tool Bar Start -->
							<div v-if="allListData.length > 0" class="tool-bar is-flex mb-2 mt-2 is-flex-shrink-0">
								<div class="is-flex-grow-1 has-text-left is-flex is-align-items-center">
									<b-field class="ml-1 is-flex is-size-14px mb-0" expanded>
										<b-checkbox v-model="isSelectAll" :class="selectState" size="is-small"
											@update:model-value="handleSelect">
											{{
												selectState != "none"
													? $t("select-items", selectLabel)
													: $t("total-items", selectLabel)
											}}
										</b-checkbox>
									</b-field>
									<!-- the room left where this folder is (CasaOS#184), the owner's: an account is not shown the disks -->
									<span v-if="space" :title="space.title" class="is-size-7 ml-3 has-text-grey-light space-left" data-files-space>
										{{ space.text }}
									</span>
								</div>
								<div class="view-btns is-flex-shrink-0">
									<b-tooltip :label="showHiddenFilesLabel" position="is-left" type="is-dark">
										<p :aria-label="showHiddenFilesLabel" :aria-pressed="showHiddenFiles"
											class="is-clickable none-line-height mr-3" role="button" tabindex="0"
											@keydown.enter.prevent="toggleHiddenFiles" @keydown.space.prevent="toggleHiddenFiles"
											@click="toggleHiddenFiles">
											<b-icon :icon="hiddenFilesIcon" pack="casa"></b-icon>
										</p>
									</b-tooltip>
									<b-dropdown position="is-bottom-left" aria-role="menu" class="mr-3" @update:model-value="pickSort">
										<template #trigger>
											<b-tooltip :label="$t('Sort by')" position="is-left" type="is-dark">
												<p :aria-label="$t('Sort by')" class="is-clickable none-line-height" role="button" tabindex="0">
													<b-icon icon="sort"></b-icon>
												</p>
											</b-tooltip>
										</template>
										<b-dropdown-item v-for="option in sortOptions" :key="option.sort" :value="option.sort"
											:class="{ 'is-active': $store.state.sort === option.sort }" aria-role="menuitem">
											{{ $t(option.text) }}
											<span v-if="$store.state.sort === option.sort" class="ml-1">{{ $store.state.order === 'asc' ? '↑' : '↓' }}</span>
										</b-dropdown-item>
									</b-dropdown>
									<b-tooltip :label="$t('Change View')" position="is-left" type="is-dark">
										<p :aria-label="$t('Change View')" class="is-clickable none-line-height" role="button" tabindex="0"
											@click="changeView" @keydown.enter.prevent="changeView" @keydown.space.prevent="changeView">
											<b-icon :icon="viewIcon"></b-icon>
										</p>
									</b-tooltip>
								</div>
							</div>
							<!-- Tool Bar End -->

							<!-- List View Start -->
							<div id="dropTarget" class="is-flex-grow-1 is-flex over is-justify-content-center ">
								<!-- Drag and Drop Mask Start -->
								<div v-if="isDragIn && canChangeHere"
									class="drag-mask is-flex is-align-items-flex-end is-flex-direction-row ">
									<div class="mb-6">
										<div class="upload-icon">
											<b-icon icon="arrow-up" size="is-medium"></b-icon>
										</div>
										<p class="has-text-primary">
											{{ $t("Upload to") }} {{ currentPathName }}
										</p>
									</div>
								</div>
								<!-- Drag and Drop Mask End -->

								<component :is="listView" ref="listview" :list-data="listData" :is-loading="isLoading"
									@change="handelListChange" @gotoFolder="getFileList" @reload="reload" @reorder="setSort"
									@showDetailModal="showDetailModal">
									<empty-holder v-if="isEmpty" @newFile="showNewFileModal"
										@newFolder="showNewFolderModal"></empty-holder>
									<error-holder v-else :error="errorMsg"></error-holder>
								</component>
							</div>
							<!-- List View End -->

							<!-- Upload List Start -->
							<div v-show="showUploadList" class="upload-list">
								<b-collapse v-model="openUploadList" animation="slide1"
									aria-id="contentIdForA11y3" class="card">
									<template #trigger>
										<div :aria-expanded="openUploadList" aria-controls="contentIdForA11y3"
											class="card-header" role="button">
											<p class="card-header-title">
												<b-icon :icon="openUploadList ? 'down-outline' : 'up-outline'
												" pack="casa" class="mr-2"></b-icon>
												{{ $t(uploaderListHeaderText) }}
											</p>
											<a class="card-header-icon" @click.prevent="closeUploaderList">
												<b-icon icon="close-outline" pack="casa"></b-icon>
											</a>
										</div>
									</template>

									<div class="card-content scrollbars-light">
										<div class="content">
											<uploader-list></uploader-list>
										</div>
									</div>
								</b-collapse>
							</div>
							<!-- Upload List End -->
						</uploader>
						<!-- Toolbar Start -->
						<operation-toolbar v-model="isToolbarShow" :can-change="canChangeHere" @close="handleClose" @copy="handleCopy"
							@download="handleDownload" @move="handleMove" @remove="handleRemove"></operation-toolbar>
						<!-- Toolbar End -->
					</div>
				</template>

				<!-- Share Page Start -->
				<template v-else-if="pageType == `share`">
					<share-list-page ref="shareList" @close="$emit('close')"></share-list-page>
				</template>
				<!-- Share Page End -->

				<!-- Drop Page Start -->
				<template v-else-if="pageType == `drop`">
					<drop-page @close="$emit('close')"></drop-page>
				</template>
				<!-- Drop Page End -->

				<template v-else-if="pageType == `trash`">
					<trash-page @close="$emit('close')"></trash-page>
				</template>
				<!-- Main Content End -->
			</section>
			<!-- Modal-Card Body End -->
			<b-loading v-model="isLoading" :is-full-page="false">
				<b-image :src="$asset('/img/loading/waiting.svg')" alt="pending" class="is-100x100 mt-6" />
			</b-loading>
		</div>
	</div>
</template>

<script>
import dropRight from 'lodash/dropRight'
import escape from 'lodash/escape'
import { nanoid } from 'nanoid'
import { defineAsyncComponent } from 'vue'
import NewTabButton from '@/components/basicComponents/NewTabButton.vue'

import MergeStorages from '@/components/Storage/MergeStorages.vue'
import PathPicker from '@/components/VirtualMachines/PathPicker.vue'
// Drop
import { sayNotInDemo } from '@/demo.js'
import { currentToken } from '@/desktop/signedIn'
import events from '@/events/events'
import VueBreakpointMixin from '@/mixins/breakpoint'
import { filterHiddenFiles, sortFiles } from '@/mixins/file_utils'
import { mixin } from '@/mixins/mixin'

import { getAccessToken } from '@/service/session'
import { archiveFormats } from './archives'
import EmptyHolder from './components/EmptyHolder.vue'

import ErrorHolder from './components/ErrorHolder.vue'
import FileBreadcrumb from './components/FileBreadcrumb.vue'
import GirdView from './components/GirdView.vue'
import GlobalActionButton from './components/GlobalActionButton.vue'
import ListView from './components/ListView.vue'
import MountActionButton from './components/MountActionButton.vue'

import OperationStatusBar from './components/OperationStatusBar.vue'
import OperationToolbar from './components/OperationToolbar.vue'
import SidebarMenuButton from './components/SidebarMenuButton.vue'
// storage settings requirement document
import DropEntryButton from './drop/DropEntryButton.vue'

import { accountFoldersFrom, canChangeIn, FILE_ROOTS_TIMEOUT_MS, fileRootFrom, withTimeout } from './fileRoot.js'
import ChecksumModal from './modals/ChecksumModal.vue'
import DetailModal from './modals/DetailModal.vue'
import NewFileModal from './modals/NewFileModal.vue'
import NewFolderModal from './modals/NewFolderModal.vue'
import RenameModal from './modals/RenameModal.vue'
import SelectShareModal from './shared/SelectShareModal.vue'
import ShareDetial from './shared/ShareDetial.vue'
import ShareEntryButton from './shared/ShareEntryButton.vue'
import ShareListPage from './shared/ShareListPage.vue'
import MountList from './sidebar/MountList.vue'

import TreeList from './sidebar/TreeList.vue'
import { DEFAULT_STARTUP, FILES_CONFIG, LAST_DIRECTORY, pendingLastDirectoryWrite, readSetting, registerLastDirectoryWrite, releaseLastDirectoryWrite, sameAccount, saveStartup, startupChoice, validDirectory, writeSetting } from './startupDirectory.js'
import TrashEntryButton from './trash/TrashEntryButton.vue'
import { cancelUploads } from './uploader/common/cancel'
import UploaderList from './uploader/components/list.vue'
import UploaderUnsupport from './uploader/components/unsupport.vue'
import Uploader from './uploader/components/uploader.vue'

const SHOW_HIDDEN_FILES_STORAGE_KEY = 'casaos-filebrowser-show-hidden-files'

export default {
	name: 'file-panel',
	mixins: [mixin, VueBreakpointMixin],
	provide() {
		return {
			filePanel: this,
		}
	},
	props: {
		// whether the panel is the one in use: false while its window in Desktop mode is behind
		// another one or minimised; always true in its own pop-up and on its own tab
		active: { type: Boolean, default: true },
	},
	components: {
		NewTabButton,
		ListView,
		GirdView,
		FileBreadcrumb,
		TreeList,
		Uploader,
		UploaderUnsupport,
		UploaderList,
		CodeEditor: defineAsyncComponent(() => import('./viewers/CodeEditor.vue')),
		VideoPlayer: defineAsyncComponent(() => import('./viewers/VideoPlayer.vue')),
		ImageViewer: defineAsyncComponent(() => import('./viewers/ImageViewer.vue')),
		DocViewer: defineAsyncComponent(() => import('./viewers/DocViewer.vue')),
		ExcelViewer: defineAsyncComponent(() => import('./viewers/ExcelViewer.vue')),
		PdfViewer: defineAsyncComponent(() => import('./viewers/PdfViewer.vue')),
		EmptyHolder,
		ErrorHolder,
		OperationToolbar,
		RenameModal,
		ChecksumModal,
		OperationStatusBar,
		GlobalActionButton,
		// Shared
		ShareEntryButton,
		ShareListPage,
		TrashEntryButton,
		TrashPage: defineAsyncComponent(() => import('./trash/TrashPage.vue')),
		MountList,
		MountActionButton,
		// Drop
		DropPage: defineAsyncComponent(() => import('./drop/DropPage.vue')),
		DropEntryButton,
		SidebarMenuButton,
	},
	data() {
		return {
			// the search typed, and what it found: { query, path, count, truncated }, null while the folder is shown
			searchText: '',
			search: null,
			// the names of the entries of the folder shown that the box cannot read
			unreadable: [],
			// the room left where the folder shown is: { text, title }, null while unknown
			space: null,
			spaceRead: 0,
			startup: { ...DEFAULT_STARTUP },
			startupLoaded: false,
			startupSaving: false,
			startupError: false,
			// a last-directory write failed; cleared by the next successful one, without touching startupError
			lastWriteError: false,
			startupAccount: '',
			lastDirectory: '',
			loadedDirectory: '',
			lastTimer: null,
			pendingLastDirectory: '',
			startupFallback: false,
			fileRoots: [],
			openTicket: 0,
			navigationTicket: 0,
			listTicket: 0,
			pendingOpen: false,
			pendingPath: undefined,
			isUnmounted: false,
			isLoading: true,
			isModalOpen: false,
			isDragIn: false,
			isPasting: false,
			isShowDetial: false,
			isSideBarOpen: false,
			pageType: 'file',
			panelType: null,
			currentItem: null,
			rootPath: '/DATA',
			fileRootReady: false,
			// the folders given to an account and the ones it may write (CasaOS#168); null for the owner
			accountFolders: null,
			currentPath: '',
			currentPathName: '',
			isViewGird: true,
			showHiddenFiles: localStorage.getItem(SHOW_HIDDEN_FILES_STORAGE_KEY) === 'true',
			sortOptions: [
				{ sort: 'name', text: 'File name' },
				{ sort: 'date', text: 'Date Modified' },
				{ sort: 'size', text: 'Size' },
				{ sort: 'format', text: 'Type' },
			],
			allListData: [],
			listData: [],
			selectedArray: [],
			file: null,
			timeout: null,
			uploadPercentage: 0,
			hasPasteData: this.$store.state.operateObject != null,
			uploaderInstance: {},
			selectState: 'none',
			isSelectAll: false,
			selectLabel: {},
			isToolbarShow: false,
			isEmpty: true,
			errorMsg: '',

			attrs: {
				accept: '*',
			},
			// Uploader List
			showUploadList: false,
			openUploadList: true,
			uploaderListHeaderText: 'Uploading',
			hasMergerFunction: false,
			// what the box extracts and makes; none from an older core (CasaOS#335)
			archiveFormats: [],
			compressFormats: [],
		}
	},

	computed: {
		unreadableNames() {
			return (this.unreadable.length > 5 ? [...this.unreadable.slice(0, 5), '…'] : this.unreadable).join(', ')
		},
		// an account given folders, not the owner: Files shows its folders only
		isAccount() {
			return this.accountFolders !== null
		},
		// what is shown may be changed: anywhere by the owner, in a writable folder by an account
		canChangeHere() {
			return canChangeIn(this.currentPath, this.accountFolders)
		},
		viewIcon() {
			return this.$store.state.isViewGird
				? 'view-grid-outline'
				: 'format-list-bulleted'
		},
		hiddenFilesIcon() {
			return this.showHiddenFiles ? 'eye-off-outline' : 'eye-outline'
		},
		showHiddenFilesLabel() {
			return this.$t(this.showHiddenFiles ? 'Hide hidden files' : 'Show hidden files')
		},
		listView() {
			return this.$store.state.isViewGird ? 'gird-view' : 'list-view'
		},
		containerClass() {
			return this.$route.path == '/files' ? 'file-panel full-screen ' : ''
		},
		// absolute, not fixed: Buefy moves a fixed sidebar to <body>, under the Files window (CasaOS#268)
		sideBarPosition() {
			return this.isMobile ? 'absolute' : 'static'
		},
		token() {
			return (
				this.$store.state.access_token || getAccessToken()
			)
		},
	},
	watch: {
		'$store.state.currentPath': {
			handler(path) {
				this.readSpace(path)
			},
			immediate: true,
		},
		'$store.state.access_token': {
			handler(val) {
				this.options.headers.Authorization = val
			},
			deep: true,
		},
		'$store.state.operateObject': {
			handler(val) {
				this.hasPasteData = val != null
			},
			deep: true,
		},
		pageType(val) {
			switch (val) {
				case 'file':
					this.$nextTick(() => {
						this.beforeInit()
					})

					break
				case 'share':
					this.destroyedAction()
					break
				case 'drop':
				case 'trash':
					this.destroyedAction()
					break
				default:
					break
			}
		},
		isMobile(val) {
			if (val) {
				this.isSideBarOpen = false
			} else {
				this.isSideBarOpen = true
			}
		},
	},
	async created() {
		archiveFormats(this.$api).then((formats) => {
			this.archiveFormats = formats.extract
			this.compressFormats = formats.compress
		})
		this.options = {
			target: this.getTargetUrl(),
			testChunks: false,
			uploadMethod: 'POST',
			successStatuses: [200, 201, 202, 2002],
			// 403: a folder an account may only read, or one it was not given
			permanentErrors: [403, 404, 409, 415, 500, 501],
			allowDuplicateUploads: true,
			headers: {
				Authorization: this.token,
			},
			query: (file) => {
				return {
					path: file.targetPath,
				}
			},
			// one name per upload, not the default size and file name: the box keeps an upload's
			// chunks under it, so a file sent again (or a second one of that name and size) never
			// counts chunks of another
			generateUniqueIdentifier: () => nanoid(),
			// chunkSize: 1024 * 1024 * 1024 * 1024 * 1024,
			// forceChunkSize: true,
		}
		// get merge info: the storage settings are the owner's
		if (!this.$store.getters.canWrite)
			return
		try {
			const hasMergeState = await this.$api.local_storage
				.getMergerfsInfo()
				.then(res => res.status)
			this.hasMergerFunction = hasMergeState == 200
		} catch (e) {
			console.error(e)
		}
	},

	mounted() {
		// everything that listens is set up now; only the first folder waits for the root
		if (this.pageType == 'file') {
			this.beforeInit()
		}

		this.isSideBarOpen = !this.isMobile

		document.addEventListener('contextmenu', this.hideContextMenu)
		document.addEventListener('keydown', this.onSearchKey)
		window.addEventListener('pagehide', this.flushLastOnPageHide)
		this.$EventBus.$on(events.GOTO, this.onGoto)

		this.$EventBus.$on(events.SELECT_SHARE, this.handleSelectShare)
		this.$EventBus.$on(events.UN_SHARE, this.handleUnShare)
		this.$EventBus.$on(events.SHOW_FILES_SIDEBAR, this.handleShowSideBar)
		this.$EventBus.$on(events.HIDE_FILES_SIDEBAR, this.handleHideSideBar)

		this.openFirstFolder()
	},
	unmounted() {
		document.removeEventListener('keydown', this.onSearchKey)
		window.removeEventListener('pagehide', this.flushLastOnPageHide)
		this.flushLastDirectory()
		this.isUnmounted = true
		this.$EventBus.$off(events.GOTO, this.onGoto)
		this.$EventBus.$off(events.SELECT_SHARE, this.handleSelectShare)
		this.$EventBus.$off(events.UN_SHARE, this.handleUnShare)
		this.$EventBus.$off(events.SHOW_FILES_SIDEBAR, this.handleShowSideBar)
		this.$EventBus.$off(events.HIDE_FILES_SIDEBAR, this.handleHideSideBar)
		this.destroyedAction()
	},

	methods: {
		/*************************************************
		 * PART 0  Self
		 **************************************************/

		beforeInit() {
			this.setUploaderOpts()
			// Listen to ESC button to exit preview
			document.onkeyup = (e) => {
				switch (e.code) {
					case 'Escape':
						if (this.isShowDetial) {
							this.$refs.previewPanel.close()
						}
						break
					case 'Backspace':
						this.backLevel()
						break

					default:
						break
				}
			}
			// paste
			document.onpaste = () => {
				if (!this.isShowDetial && !this.isModalOpen) {
					this.paste('overwrite')
				}
			}
		},

		destroyedAction() {
			if (this.pageType == 'file') {
				this.uploaderInstance.off('fileSuccess')
				this.uploaderInstance.off('fileError')
				this.uploaderInstance.off('fileProgress')
				this.uploaderInstance.off('dragleave')
				this.uploaderInstance.off('dragover')
				this.uploaderInstance.off('uploadStart')

				this.$store.commit('SET_OPERATE_OBJECT', null)
				document.onpaste = null
				document.onkeyup = null
			}
			document.removeEventListener('contextmenu', this.hideContextMenu)
			// this.uploaderInstance.off('dragover')
			// this.uploaderInstance.off('uploadStart')
			// document.removeEventListener('contextmenu', this.hideContextMenu)
			// this.$store.commit('SET_OPERATE_OBJECT', null)
			// document.onpaste = null;
			// document.onkeyup = null;
		},

		showSharedList() {
			this.pageType = 'share'
			this.hideMobileSidebar()
		},

		showDropPage() {
			this.pageType = 'drop'
			this.hideMobileSidebar()
		},

		showTrash() {
			this.pageType = 'trash'
			this.hideMobileSidebar()
		},

		async openFirstFolder() {
			await this.resolveFileRoot()
			if (this.isUnmounted)
				return
			this.$EventBus.$emit(events.RELOAD_FILE_LIST)
			if (this.$route.path === '/files')
				this.init(this.$route.query.path)
			else if (this.pendingOpen)
				this.init(this.pendingPath)
		},

		async resolveFileRoot() {
			try {
				const res = await withTimeout(this.$api.file.getRoots(), FILE_ROOTS_TIMEOUT_MS)
				this.accountFolders = accountFoldersFrom(res?.data?.data)
				this.fileRoots = Array.isArray(res?.data?.data?.roots) ? res.data.data.roots : []
				this.rootPath = this.accountFolders ? (this.accountFolders.folders[0] || '/') : fileRootFrom(this.fileRoots)
			} catch {
				this.rootPath = '/DATA'
			}
			this.fileRootReady = true
		},

		async init(path) {
			if (!this.fileRootReady) {
				this.pendingOpen = true
				this.pendingPath = path
				return
			}
			this.pendingOpen = false
			const pendingWrite = this.flushLastDirectory()
			this.listTicket++
			this.loadedDirectory = ''
			const ticket = ++this.openTicket
			const navigation = this.navigationTicket
			const username = this.$store.state.user?.username
			this.startupAccount = username
			this.startupLoaded = false
			this.startup = { ...DEFAULT_STARTUP }
			this.lastDirectory = ''
			this.startupError = false
			this.lastWriteError = false
			this.startupFallback = false
			const signedIn = sameAccount(this.$store, username)
			if (username && !signedIn)
				return
			const current = () => !this.isUnmounted && ticket === this.openTicket && (!signedIn || sameAccount(this.$store, username))
			const stillOpening = () => current() && navigation === this.navigationTicket
			const explicit = typeof path === 'string' && path
			// An explicit opening need not wait for account preferences.
			const explicitList = explicit ? this.getFileList(path, { remember: false, startup: true }) : null
			if (this.accountFolders && this.openTicket > 1)
				await this.resolveFileRoot()
			let loaded = false
			try {
				await pendingWrite
				if (!current())
					return
				if (sameAccount(this.$store, username)) {
					const data = await withTimeout(readSetting(this.$api.users, FILES_CONFIG), FILE_ROOTS_TIMEOUT_MS)
					if (!current() || !sameAccount(this.$store, username))
						return
					this.startup = startupChoice(data)
					loaded = true
					if (this.startup.mode === 'last') {
						// A window closed mid-write leaves its promise registered: wait for it, so the
						// read below sees the value the closed panel was going to commit.
						await pendingLastDirectoryWrite(username)
						if (!current() || !sameAccount(this.$store, username))
							return
						const last = await withTimeout(readSetting(this.$api.users, LAST_DIRECTORY), FILE_ROOTS_TIMEOUT_MS)
						if (!current() || !sameAccount(this.$store, username))
							return
						this.lastDirectory = validDirectory(last) ? last : ''
					}
				}
			} catch {
				// An older or temporarily unavailable account service: use the usual directory.
			} finally {
				if (current())
					this.startupLoaded = loaded
			}
			if (!stillOpening())
				return
			if (explicit) {
				if (await explicitList && stillOpening())
					this.rememberDirectory(path)
				return
			}
			const preferred = this.startup.mode === 'custom' ? this.startup.directory : this.startup.mode === 'last' ? this.lastDirectory : ''
			if (preferred && preferred !== this.rootPath) {
				const opened = await this.getFileList(preferred, { quiet: true, remember: false, startup: true })
				if (opened || !stillOpening())
					return
			}
			this.startupFallback = Boolean(preferred && preferred !== this.rootPath)
			for (const root of [...new Set([this.rootPath, ...this.fileRoots])]) {
				const opened = await this.getFileList(root, { remember: false, startup: true })
				if (opened || !stillOpening())
					return
			}
		},

		async changeStartup(mode, directory = '') {
			if (this.startupSaving || !sameAccount(this.$store, this.startupAccount))
				return
			const choice = startupChoice({ mode, directory })
			if (choice.mode !== mode || (choice.mode === this.startup.mode && choice.directory === this.startup.directory))
				return
			const username = this.startupAccount
			const current = () => !this.isUnmounted && sameAccount(this.$store, username)
			this.startupSaving = true
			this.startupError = false
			try {
				await saveStartup(this.$api.users, choice, current)
				if (current()) {
					this.startup = choice
					clearTimeout(this.lastTimer)
					if (mode === 'last') {
						// A visit buffered while the mode was not yet resolved counts here too,
						// not only the folder shown.
						const visit = this.pendingLastDirectory || this.loadedDirectory
						this.pendingLastDirectory = ''
						this.rememberDirectory(visit)
					} else {
						this.pendingLastDirectory = ''
					}
				}
			} catch {
				if (current())
					this.startupError = true
			} finally {
				this.startupSaving = false
			}
		},

		chooseStartupDirectory() {
			const roots = this.accountFolders ? this.accountFolders.folders : this.fileRoots.length ? this.fileRoots : [this.rootPath, '/media', '/']
			const username = this.startupAccount
			// the picker is a modal like the others: while it is open, paste must not reach the panel behind
			this.isModalOpen = true
			const modal = this.$buefy.modal.open({
				component: PathPicker,
				hasModalCard: true,
				trapFocus: true,
				props: { folderOnly: true, roots, lazyRoots: true, start: this.startup.directory || this.loadedDirectory || this.rootPath },
				events: {
					select: (directory) => {
						// Buefy 3.1.0 binds events to the child component only, so the
						// programmatic close() below does not fire events.close: reset the
						// paste guard explicitly here.
						this.isModalOpen = false
						modal.close()
						if (sameAccount(this.$store, username) && !this.isUnmounted)
							this.changeStartup('custom', directory)
					},
					close: () => {
						this.isModalOpen = false
					},
				},
				// escape/x/outside cancel through the wrapper's cancelCallback, which forwards
				// to onCancel; events.close never fires on those paths either.
				onCancel: () => {
					this.isModalOpen = false
				},
			})
		},

		rememberDirectory(path) {
			if (!validDirectory(path))
				return
			clearTimeout(this.lastTimer)
			this.pendingLastDirectory = ''
			if (this.startup?.mode !== 'last') {
				// Buffer the visit even while the mode is not resolved (or an older service
				// left it at default); nothing is sent to the server until the mode is 'last'.
				this.pendingLastDirectory = path
				return
			}
			if (path === this.lastDirectory && !this.lastWriting)
				return
			this.pendingLastDirectory = path
			this.lastTimer = setTimeout(() => this.flushLastDirectory(), 500)
		},

		// Like the desktop layout, send a small pending value with the current token on page hide.
		// If a write is already underway, keep the normal serialized queue to avoid reordering it.
		flushLastOnPageHide() {
			const path = this.pendingLastDirectory
			const token = currentToken()
			if (!path || !token || !sameAccount(this.$store, this.startupAccount) || this.startup?.mode !== 'last')
				return
			if (this.lastWriting) {
				this.flushLastDirectory()
				return
			}
			clearTimeout(this.lastTimer)
			this.pendingLastDirectory = ''
			fetch(`/v1/users/current/custom/${LAST_DIRECTORY}`, {
				method: 'POST',
				keepalive: true,
				headers: { 'Authorization': token, 'Content-Type': 'application/json' },
				body: JSON.stringify(path),
			}).catch(() => {})
		},

		flushLastDirectory() {
			clearTimeout(this.lastTimer)
			const path = this.pendingLastDirectory
			this.pendingLastDirectory = ''
			const username = this.startupAccount
			// A visit buffered while the mode was not 'last' is dropped here, not sent: only
			// the 'last' mode persists the directory.
			if (!path || this.startup?.mode !== 'last' || !sameAccount(this.$store, username))
				return this.lastWrite
			// Flush on close and serialize saves in this panel. Across devices the last completed write wins.
			this.lastWriting = true
			const write = Promise.resolve(this.lastWrite).then(async () => {
				if (!sameAccount(this.$store, username) || path === this.lastDirectory)
					return
				try {
					await writeSetting(this.$api.users, LAST_DIRECTORY, path)
					// The ack survives the close: it is a local field, and a later flush must
					// deduplicate against the last committed value, not a stale one.
					if (sameAccount(this.$store, username)) {
						this.lastDirectory = path
						this.lastWriteError = false
					}
				} catch {
					if (!this.isUnmounted && sameAccount(this.$store, username))
						this.lastWriteError = true
				}
			})
			// Registered for the account: a panel opened after this one closes mid-write waits for it.
			registerLastDirectoryWrite(username, write)
			this.lastWrite = write
			write.finally(() => {
				releaseLastDirectoryWrite(username, write)
				if (this.lastWrite === write)
					this.lastWriting = false
			})
			return write
		},

		/**
		 * @description: Get File Tree List
		 * @param {string} path
		 * @return {*}
		 */
		getFileList(path, { quiet = false, remember = true, startup = false } = {}) {
			if (!startup && remember)
				this.navigationTicket++
			const username = this.$store.state.user?.username
			const signedIn = sameAccount(this.$store, username)
			const sameUser = () => !username || (signedIn && sameAccount(this.$store, username))
			if (!sameUser())
				return Promise.resolve(false)
			const ticket = this.listTicket = (this.listTicket || 0) + 1
			this.loadedDirectory = ''
			this.search = null
			this.unreadable = []
			this.isLoading = true
			// path = path.replace("//", "/")
			this.pageType = 'file'
			if (!quiet) {
				this.currentPath = path
				this.$store.commit('SET_CURRENT_PATH', path)
			}
			this.hideMobileSidebar()
			return (quiet ? this.$api.folder.probe(path) : this.$api.folder.getList(path))
				.then((res) => {
					if (this.isUnmounted || ticket !== this.listTicket || !sameUser())
						return false
					if (res.data.success !== 200)
						throw new Error('Folder unavailable')
					if (quiet) {
						this.currentPath = path
						this.$store.commit('SET_CURRENT_PATH', path)
					}
					this.isLoading = false
					this.currentPathName = path.split('/').pop()
					const fileList = res.data.data.content
					this.unreadable = res.data.data.unreadable || [] // none from an older core
					this.allListData = fileList.map((item) => {
						return {
							date: item.date,
							isSelected: false,
							is_dir: item.is_dir,
							name: item.name,
							path: item.path,
							size: item.size,
							write: item.write,
							extensions: item.extensions,
						}
					})
					this.updateVisibleList()
					this.handelListChange(this.listData)
					this.errorMsg = ''
					this.isEmpty = true
					this.loadedDirectory = path
					if (remember)
						this.rememberDirectory(path)
					return true
				})
				.catch((error) => {
					if (this.isUnmounted || ticket !== this.listTicket || !sameUser())
						return false
					this.isLoading = false
					this.isEmpty = false
					this.allListData = []
					this.listData = []
					this.errorMsg = error.response?.data?.data || error.message
					this.handelListChange(this.listData)
					return false
				})
		},

		// Searches the folder shown and below, or every root ("/") when everywhere; its hits take the
		// list's place until a folder is opened or the search is closed.
		runSearch(everywhere) {
			const query = this.searchText.trim()
			if (query.length < 2) {
				return
			}
			const path = everywhere ? '/' : this.$store.state.currentPath
			this.isLoading = true
			return this.$api.file.search(path, query).then((res) => {
				const { content, truncated } = res.data.data
				this.allListData = (content || []).map(item => ({
					date: item.date,
					isSelected: false,
					is_dir: item.is_dir,
					name: item.name,
					path: item.path,
					size: item.size,
					extensions: item.extensions,
				}))
				this.unreadable = []
				this.search = { query, path, count: this.allListData.length, truncated }
				this.updateVisibleList()
				this.handelListChange(this.listData)
				this.errorMsg = ''
				this.isEmpty = true
			}).catch((error) => {
				this.$buefy.toast.open({ message: this.$t('The search failed: {error}', { error: escape(error?.response?.data?.message || error.message) }), type: 'is-danger' })
			}).finally(() => {
				this.isLoading = false
			})
		},

		clearSearch() {
			this.searchText = ''
			if (this.search) {
				this.getFileList(this.$store.state.currentPath, { remember: false })
			}
		},

		onGoto(event) {
			this.getFileList(event.path)
		},
		// Ctrl+K (Cmd+K on a Mac) goes to the search while a folder is shown
		onSearchKey(event) {
			// a panel behind another window (Desktop mode) leaves the keys to that window
			if (this.active === false)
				return
			if ((event.ctrlKey || event.metaKey) && event.key?.toLowerCase() === 'k' && this.pageType === 'file' && this.$refs.searchInput) {
				event.preventDefault()
				this.$refs.searchInput.focus()
			}
			// the phone drawer is not fixed, so Buefy leaves Escape to us
			if (event.key === 'Escape' && this.isMobile) {
				this.isSideBarOpen = false
			}
		},

		// The free and total space of the file system the folder is on. The owner's only (an account is
		// not shown the disks, and the Gateway refuses it the call); a failed read shows nothing.
		readSpace(path) {
			const read = ++this.spaceRead
			if (!path || this.isAccount || !this.$api?.disks?.size) {
				this.space = null
				return
			}
			this.$api.disks.size(path).then((res) => {
				const { free, used } = res.data.data || {}
				if (read !== this.spaceRead || !(free >= 0) || !(used >= 0)) {
					return
				}
				this.space = {
					text: this.$t('{free} free of {total}', { free: this.renderSize(free), total: this.renderSize(free + used) }),
					title: this.$t('{used} used', { used: this.renderSize(used) }),
				}
			}).catch(() => {
				if (read === this.spaceRead) {
					this.space = null
				}
			})
		},

		/**
		 * @description: Reload current folder
		 * @return {*}
		 */
		reload() {
			this.getFileList(this.$store.state.currentPath, { remember: false })
			this.$EventBus.$emit(events.RELOAD_FILE_LIST)
		},

		/**
		 * @description: Change View List/Gird
		 * @return {*}
		 */
		// Sorts the folder on screen and keeps the choice for the next visit.
		setSort({ sort, order }) {
			this.$store.commit('SET_FILE_SORT', { sort, order })
			this.updateVisibleList()
		},

		// From the toolbar menu: the field already in use flips its order, another starts A to Z (newest first for dates).
		pickSort(sort) {
			const { sort: current, order } = this.$store.state
			if (sort === current)
				this.setSort({ sort, order: order === 'asc' ? 'desc' : 'asc' })
			else
				this.setSort({ sort, order: sort === 'date' ? 'desc' : 'asc' })
		},

		changeView() {
			this.isViewGird = !this.$store.state.isViewGird
			this.$store.commit('SET_IS_VIEW_GRID', this.isViewGird)
		},

		/**
		 * @description: Apply the hidden-file preference to the current folder.
		 * @return {*}
		 */
		updateVisibleList() {
			const visibleList = filterHiddenFiles(this.allListData, this.showHiddenFiles)
			this.listData = sortFiles(visibleList, this.$store.state.sort, this.$store.state.order)
		},

		/**
		 * @description: Reset selection state after changing the visible list.
		 * @return {*}
		 */
		clearSelection() {
			this.allListData.forEach((item) => {
				item.isSelected = false
			})
			this.selectedArray = []
			this.selectState = 'none'
			this.isSelectAll = false
			this.isToolbarShow = false
			if (this.$refs.listview) {
				this.$refs.listview.selectList = []
			}
		},

		/**
		 * @description: Toggle visibility of dot-prefixed files and folders.
		 * @return {*}
		 */
		toggleHiddenFiles() {
			this.showHiddenFiles = !this.showHiddenFiles
			localStorage.setItem(SHOW_HIDDEN_FILES_STORAGE_KEY, String(this.showHiddenFiles))
			this.clearSelection()
			this.updateVisibleList()
			this.handelListChange(this.listData)
		},

		/**
		 * @description: Handle Select All Action
		 * @param {*} bool
		 * @return {*}
		 */
		handleSelect(bool) {
			if (bool) {
				this.listData.forEach((item, index) => {
					item.isSelected = true
					this.$refs.listview.selectList.push(index)
				})
			} else {
				this.listData.forEach((item) => {
					item.isSelected = false
				})
				this.$refs.listview.selectList = []
			}
			this.handelListChange(this.listData)
		},

		/**
		 * @description: Handle List data change (Selected State)
		 * @param {*} list
		 * @return {*}
		 */
		handelListChange(list) {
			this.selectedArray = list.filter((item) => {
				return item.isSelected
			})
			if (this.selectedArray.length == list.length && list.length > 0) {
				this.selectState = 'all'
				this.isSelectAll = true
				this.selectLabel = { num: list.length }
				this.isToolbarShow = true
			} else if (
				this.selectedArray.length < list.length
				&& this.selectedArray.length > 0
			) {
				this.selectState = 'part'
				this.isSelectAll = false
				this.selectLabel = { num: this.selectedArray.length }
				this.isToolbarShow = true
			} else {
				this.selectState = 'none'
				this.isSelectAll = false
				this.selectLabel = { num: list.length }
				this.isToolbarShow = false
			}
		},

		/**
		 * @description: Handle Backspace Event Back to upper level
		 * @return {*}
		 */
		backLevel() {
			if (this.isModalOpen)
				return false
			const pathArr = this.$store.state.currentPath.substr(1).split('/')
			if (pathArr.length == 1) {
				return false
			}
			const newPath = `/${dropRight(pathArr).join('/')}`
			this.getFileList(newPath)
		},

		/**
		 * @description: Paste Files
		 * @return {*}
		 */
		paste(style = 'overwrite') {
			if (this.$store.state.operateObject == null)
				return false
			this.isPasting = true
			const operateObject = this.$store.state.operateObject
			operateObject.to = this.$store.state.currentPath
			operateObject.style = style

			this.$api.batch.task(operateObject).then((res) => {
				this.isPasting = false
				if (res.data.success == 200) {
					this.$store.commit('SET_OPERATE_OBJECT', null)
				} else {
					this.$buefy.toast.open({
						message: escape(res.data.message),
						type: 'is-danger',
					})
				}
			})
		},

		/**
		 * @description: Hide Context Menu
		 * @return {*}
		 */
		hideContextMenu() {
			if (this.$refs.moreBtn) {
				this.$refs.moreBtn.isActive = false
			}
		},

		/*************************************************
		 * PART 1  Uploader
		 **************************************************/

		/**
		 * @description: Get Uploader Target URL
		 * @return {*}
		 */
		getTargetUrl() {
			return `${this.$protocol}//${this.$baseURL}/v2/casaos/file/upload`
		},

		/**
		 * @description: Set Uploader Options
		 * @return {*}
		 */
		setUploaderOpts() {
			this.uploaderInstance = this.$refs.uploader.uploader
			this.assignUploadButtons()

			this.uploaderInstance.on('fileAdded', (file) => {
				file.targetPath = this.currentPath
			})

			// Drag Over
			this.uploaderInstance.on('dragover', (event) => {
				this.isDragIn = true
				this.openUploadList = false
				if (this.timeout !== null) {
					clearTimeout(this.timeout)
				}
				this.timeout = setTimeout(() => {
					this.isDragIn = false
					this.timeout = null
				}, 120)
				event.stopPropagation()
				event.preventDefault()
			})

			this.uploaderInstance.on('uploadStart', () => {
				this.isDragIn = false
				this.showUploadList = true
				this.openUploadList = true
				this.uploaderListHeaderText = 'Uploading'
			})

			this.uploaderInstance.on('complete', () => {
				this.getFileList(this.currentPath, { remember: false })
				this.uploaderListHeaderText = 'Completed'
			})
		},

		/**
		 * @description: Close Uploader List
		 * @return {*}
		 */
		closeUploaderList() {
			this.showUploadList = false
			cancelUploads(this.$api, this.uploaderInstance.files, () => this.uploaderInstance.cancel())
		},

		/**
		 * @description: Assig nUpload Buttons
		 * @return {*}
		 */
		assignUploadButtons() {
			const target = document.getElementById('dropTarget')
			// the public demo has no files to receive, but a dropped file must not make the browser leave the page
			if (this.$demo) {
				target?.addEventListener('dragover', e => e.preventDefault())
				target?.addEventListener('drop', (e) => {
					e.preventDefault()
					sayNotInDemo()
				})
				return
			}
			this.uploaderInstance.assignDrop(target)
		},

		/*************************************************
		 * PART 2  Modals
		 **************************************************/

		/**
		 * @description: Show Detail Modal
		 * @param {object} item
		 * @return {*}
		 */
		showDetailModal(item) {
			this.isModalOpen = true
			this.panelType = this.getPanelType(item)
			if (this.panelType !== null) {
				this.currentItem = item
				this.isShowDetial = true
			} else {
				this.$buefy.modal.open({
					component: DetailModal,
					hasModalCard: true,
					customClass: 'file-modal',
					trapFocus: true,
					canCancel: [],
					scroll: 'keep',
					animation: 'zoom-in',
					props: {
						item,
					},
					events: {
						close: () => {
							this.isModalOpen = false
						},
					},
				})
			}
		},

		/**
		 * @description: Show New Folder Modal
		 * @return {*}
		 */
		showNewFolderModal() {
			this.isModalOpen = true
			this.$buefy.modal.open({
				component: NewFolderModal,
				hasModalCard: true,
				customClass: 'file-modal',
				trapFocus: true,
				canCancel: [''],
				scroll: 'keep',
				animation: 'zoom-in',
				props: {
					currentPath: this.currentPath,
					rootPath: this.rootPath,
				},
				events: {
					reload: () => {
						this.reload()
					},
					close: () => {
						this.isModalOpen = false
					},
				},
			})
		},

		/**
		 * @description: Show New File Modal
		 * @return {*}
		 */
		showNewFileModal() {
			this.isModalOpen = true
			this.$buefy.modal.open({
				component: NewFileModal,
				hasModalCard: true,
				customClass: 'file-modal',
				trapFocus: true,
				canCancel: [''],
				scroll: 'keep',
				animation: 'zoom-in',
				props: {
					currentPath: this.currentPath,
				},
				events: {
					reload: () => {
						this.reload()
					},
					close: () => {
						this.isModalOpen = false
					},
				},
			})
		},

		// The SHA-256 of a file, calculated on the box (CasaOS#325)
		showChecksumModal(item) {
			// as for the other windows: no paste, no Backspace behind it
			this.isModalOpen = true
			this.$buefy.modal.open({
				component: ChecksumModal,
				hasModalCard: true,
				customClass: 'file-modal',
				trapFocus: true,
				canCancel: ['escape', 'outside'],
				scroll: 'keep',
				animation: 'zoom-in',
				props: { item },
				events: {
					close: () => {
						this.isModalOpen = false
					},
				},
				onCancel: () => {
					this.isModalOpen = false
				},
			})
		},

		/**
		 * @description: Show Rename Modal
		 * @param {object} item
		 * @return {*}
		 */
		showRenameModal(item) {
			this.isModalOpen = true
			this.$buefy.modal.open({
				component: RenameModal,
				hasModalCard: true,
				customClass: 'file-modal',
				trapFocus: true,
				canCancel: [''],
				scroll: 'keep',
				animation: 'zoom-in',
				events: {
					reload: () => {
						this.reload()
					},
					close: () => {
						this.isModalOpen = false
					},
				},
				props: {
					item,
				},
			})
		},

		/*************************************************
		 * PART 3  Toolbar Action
		 **************************************************/

		/**
		 * @description: handle Toolbar Close
		 * @return {*}
		 */
		handleClose() {
			this.isSelectAll = false
			this.handleSelect(this.isSelectAll)
		},

		/**
		 * @description: handle Toolbar Remove
		 * @return {*}
		 */
		handleRemove() {
			this.confirmDelete(this.selectedArray, () => this.handleClose())
		},

		// shared by the toolbar and the right-click menu: a reliable modal, not an inline confirm the menu can dismiss before the second click
		confirmDelete(items, afterConfirm) {
			this.$buefy.dialog.confirm({
				title: this.$t('Deleting files'),
				// 30: trash.Retention in the core
				message: `${this.$t('These items go to the trash, where you can restore them for {days} days.', { days: 30 })}
					<label class="checkbox is-flex is-align-items-center mt-4"><input id="deletePermanently" class="mr-2" type="checkbox">${this.$t('Delete permanently instead: this cannot be undone')}</label>`,
				confirmText: this.$t('Delete'),
				type: 'is-danger',
				hasIcon: true,
				onConfirm: () => {
					const permanent = document.getElementById('deletePermanently')?.checked === true
					this.deleteItem(items, permanent)
					if (afterConfirm) {
						afterConfirm()
					}
				},
			})
		},

		/**
		 * @description: Handle Toolbar Move
		 * @return {*}
		 */
		handleMove() {
			this.operate('move', this.selectedArray)
			this.handleClose()
		},

		/**
		 * @description: Handle Toolbar copy
		 * @return {*}
		 */
		handleCopy() {
			this.operate('copy', this.selectedArray)
			this.handleClose()
		},

		/**
		 * @description: handle Toolbar Download
		 * @return {*}
		 */
		handleDownload() {
			const downItem
				= this.selectedArray.length == 1
					? this.selectedArray[0]
					: this.selectedArray
			this.downloadFile(downItem)
			this.handleClose()
		},

		/*************************************************
		 * PART 4  Share Action
		 **************************************************/

		handleUnShare(item) {
			this.$buefy.dialog.confirm({
				title: this.$t('Unsharing Folder'),
				message: this.$t('Are you sure you want to unshare this Folder?'),
				confirmText: this.$t('UnShare'),
				cancelText: this.$t('Cancel'),
				iconPack: 'casa',
				icon: 'danger',
				type: 'is-danger',
				hasIcon: true,
				onConfirm: () => {
					this.$api.samba
						.deleteShare(item.id)
						.then(() => {
							this.reloadShare()
							this.$buefy.toast.open({
								message: this.$t('Folder unshared.'),
								type: 'is-success',
							})
						})
						.catch(() => {
							this.$buefy.toast.open({
								message: this.$t('Unshared failed.'),
								type: 'is-danger',
							})
						})
				},
			})
		},

		reloadShare() {
			switch (this.pageType) {
				case 'share':
					this.$refs.shareList.getSharedList()
					this.$EventBus.$emit(events.RELOAD_FILE_LIST)
					break
				case 'file':
					this.reload()
					break
				default:
					break
			}
		},

		handleSelectShare() {
			this.$buefy.modal.open({
				component: SelectShareModal,
				hasModalCard: true,
				customClass: 'share-detial-panel file-modal',
				trapFocus: true,
				canCancel: [''],
				scroll: 'keep',
				animation: 'zoom-in',
				events: {
					close: () => {
						// this.isModalOpen = false
					},
					reload: () => {
						this.reloadShare()
					},
				},
			})
		},
		getShareLink(item) {
			this.$buefy.modal.open({
				component: ShareDetial,
				hasModalCard: true,
				customClass: 'share-detial-panel file-modal',
				trapFocus: true,
				canCancel: [''],
				scroll: 'keep',
				animation: 'zoom-in',
				props: {
					item,
				},
			})
		},

		/*************************************************
		 * PART 5  storage settings Action
		 **************************************************/

		/*
		 * storage settings modal
		 * */
		// show storage settings modal
		async showStorageSettingsModal() {
			// TODO: the part is repetition
			//  with APPs Installation Location requirement document
			// 获取merge信息
			let mergeStorageList
			try {
				mergeStorageList = await this.$api.local_storage
					.getMergerfsInfo()
					.then(res => res.data.data[0].source_volume_uuids)
			} catch (e) {
				mergeStorageList = []
				console.log(e)
			}
			this.$buefy.modal.open({
				component: MergeStorages,
				hasModalCard: true,
				canCancel: false,
				animation: 'zoom-in',
				props: {
					mergeStorageList,
				},
				events: {},
			})
		},

		handleShowSideBar() {
			this.isSideBarOpen = true
		},
		handleHideSideBar() {
			this.isSideBarOpen = false
		},
		// Buefy closes on an outside tap only when fixed
		closeOnOverlay(event) {
			if (event.target.classList.contains('sidebar-background')) {
				this.isSideBarOpen = false
			}
		},

		hideMobileSidebar() {
			if (this.isMobile) {
				this.$refs.sidebar.close()
			}
		},
	},
	sockets: {
		'casaos:file:operate': function (res) {
			const file_operate = JSON.parse(res.Properties.file_operate)
			const taskList = file_operate.data
			taskList.forEach((task) => {
				if (task.finished && task.to === this.currentPath) {
					this.reload()
				}
			})
		},
		'casaos:system:utilization': function () {
			// USB
			// this.usbDisks = data.body.sys_usb
		},
		storage_status() {
			// Storage
			this.reload()
		},
		'local-storage:disk:added': function () {
			setTimeout(() => {
				if (this.currentPath == this.rootPath) {
					this.reload()
				}
			}, 500)
		},
	},
}
</script>

<style lang="scss" scoped>
.startup-path {
	overflow-wrap: anywhere;
}
.files-search {
	max-width: 16rem;
}

.search-bar {
	gap: 0.5rem;
	padding: 0.25rem 0.5rem;
	border-radius: 0.5rem;
	background: rgba(127, 127, 127, 0.12);
}

.full-screen {
	position: absolute;
	width: 100%;
	height: 100%;
	background-color: var(--casa-surface);
	z-index: 20;
	display: flex;

	// on a tab of its own (#/files) the panel is the whole window
	.modal-card {
		width: 100% !important;
		height: 100% !important;
		max-height: 100% !important;
		border-radius: 0;
		overflow: hidden;
	}
}
</style>
