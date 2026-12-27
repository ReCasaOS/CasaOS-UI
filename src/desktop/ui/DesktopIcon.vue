<template>
	<button class="dk-icon" :class="{ 'is-selected': selected, 'is-stopped': stopped }" :title="hint" type="button"
		@click.stop="$emit('select')" @contextmenu.prevent.stop="menu" @dblclick.stop="$emit('open')">
		<span v-if="folder" aria-hidden="true" class="dk-folder-tile">
			<span v-for="mini in folderApps" :key="mini.ref" class="dk-mini">
				<img v-if="mini.icon" alt="" draggable="false" :src="mini.icon">
			</span>
		</span>
		<span v-else-if="app" class="dk-icon-tile">
			<AppTile :app="app" :size="size" />
			<!-- a stopped app needs no mark: its tile is grey -->
			<span v-if="badge?.kind && badge.kind !== 'stopped'" aria-hidden="true" class="dk-badge" :class="`is-${badge.kind}`">
				<svg v-if="badge.kind === 'update'" height="10" viewBox="0 0 12 12" width="10"><path d="M6 10V2.5M2.8 5.5 6 2.3l3.2 3.2" fill="none" stroke="#fff" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" /></svg>
				<!-- told from the green dot without their color -->
				<template v-else-if="badge.kind === 'link-danger'">!</template>
				<template v-else-if="badge.kind === 'link-warning'">?</template>
			</span>
			<!-- its backups, said in the button's own words below -->
			<BackupBadge v-if="badge?.backup" :kind="badge.backup.kind" :title="badge.backup.title" aria-hidden="true" class="dk-backup-mark" />
			<span v-if="tab" aria-hidden="true" class="dk-tab-mark">
				<svg height="9" viewBox="0 0 10 10" width="9"><path d="M3 1h6v6M9 1 1.5 8.5" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" /></svg>
			</span>
		</span>
		<span class="dk-icon-label">{{ label }}</span>
		<span v-if="badgeWords" class="dk-icon-badge-words is-sr-only">{{ badgeWords }}</span>
		<span v-if="tab" class="is-sr-only">{{ $t('Opens in a new tab') }}</span>
	</button>
</template>

<script>
// One icon on the desktop or in a folder: an app (its tile) or a folder (four of its apps, small).
import BackupBadge from '@/components/backup/BackupBadge.vue'
import AppTile from './AppTile.vue'

export default {
	name: 'DesktopIcon',
	components: { AppTile, BackupBadge },
	props: {
		app: { type: Object, default: null },
		folder: { type: Object, default: null }, // { name, apps: DesktopApp[] }
		selected: { type: Boolean, default: false },
		size: { type: Number, default: 58 },
		badge: { type: Object, default: null }, // apps/badges.js
		tab: { type: Boolean, default: false }, // it opens in a new browser tab, not in a window
	},
	emits: ['select', 'open', 'menu'],
	computed: {
		label() {
			if (this.folder)
				return this.folder.name
			return this.app.kind === 'tool' ? this.$t(this.app.title) : this.app.title
		},
		folderApps() {
			return this.folder.apps.slice(0, 4)
		},
		badgeWords() {
			if (!this.badge || !this.app)
				return ''
			const state = this.badge.said || (this.badge.words ? this.$t(this.badge.words, { app: this.app.title }) : '')
			return [state, this.badge.backup?.title].filter(Boolean).join(', ')
		},
		hint() {
			const words = [this.badgeWords, this.tab ? this.$t('Opens in a new tab') : ''].filter(Boolean).join(', ')
			return words ? `${this.label}: ${words}` : this.label
		},
		stopped() {
			return Boolean(this.app && this.app.kind === 'app' && this.app.status === 'stopped')
		},
	},
	methods: {
		menu(event) {
			this.$emit('menu', { x: event.clientX, y: event.clientY })
		},
	},
}
</script>

<style scoped>
.dk-icon {
	width: 100px;
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 9px;
	padding: 10px 4px 8px;
	border: 1px solid transparent;
	border-radius: 12px;
	background: transparent;
	touch-action: none;
}

.dk-icon.has-meter {
	padding-block: 2px;
	gap: 3px;
}

.dk-icon.has-meter .dk-icon-label {
	-webkit-line-clamp: 1;
}

.dk-icon:hover {
	background: rgb(var(--dk-ink) / 0.08);
}

.dk-icon.is-selected {
	background: var(--dk-accent-soft);
	border-color: rgba(242, 181, 74, 0.55); /* a browser without color-mix keeps the amber */
	border-color: color-mix(in srgb, var(--dk-accent) 55%, transparent);
}

/* a stopped app is grey as well as faint: told apart at a glance, on any wallpaper */
.dk-icon.is-stopped :deep(.dk-tile) {
	filter: grayscale(1);
	opacity: 0.6;
}

.dk-icon.is-stopped .dk-icon-label {
	opacity: 0.75;
}

.dk-icon-tile {
	position: relative;
	display: inline-flex;
}

.dk-badge {
	position: absolute;
	top: -3px;
	right: -3px;
	width: 14px;
	height: 14px;
	box-sizing: border-box;
	border: 2px solid var(--dk-ground);
	border-radius: 50%;
}

.dk-backup-mark {
	position: absolute;
	left: -5px;
	bottom: -5px;
}

/* the corner arrow of an app that opens in a new tab */
.dk-tab-mark {
	position: absolute;
	right: -4px;
	bottom: -4px;
	width: 17px;
	height: 17px;
	display: grid;
	place-items: center;
	border-radius: 50%;
	color: rgb(var(--dk-ink));
	background: var(--dk-ground);
	border: 1px solid rgb(var(--dk-ink) / 0.3);
}

/* an update is ready: a blue arrow up, as an update is shown on Windows and phones */
.dk-badge.is-update {
	top: -5px;
	right: -5px;
	width: 19px;
	height: 19px;
	display: grid;
	place-items: center;
	background: #2f7cf6;
}

.dk-badge.is-link-ok {
	background: #2fb463;
}

/* not read yet: a ring */
.dk-badge.is-link-none {
	border-color: #8b93a1;
	background: var(--dk-ground);
}

.dk-badge.is-link-warning,
.dk-badge.is-link-danger {
	top: -5px;
	right: -5px;
	width: 19px;
	height: 19px;
	display: grid;
	place-items: center;
	color: #fff;
	background: #d6383b;
	font-size: 12px;
	font-weight: 700;
	line-height: 1;
}

/* a read failed, the address is not down yet */
.dk-badge.is-link-warning {
	background: #b4590a;
}

.dk-badge.is-busy {
	border: 2px solid var(--dk-accent);
	border-right-color: transparent;
	background: var(--dk-ground);
	animation: dk-spin 0.9s linear infinite;
}

@keyframes dk-spin {
	to {
		transform: rotate(360deg);
	}
}

@media (prefers-reduced-motion: reduce) {
	.dk-badge.is-busy {
		animation: none;
	}
}

.dk-icon-label {
	max-width: 100%;
	font-size: 13px;
	line-height: 17px;
	text-align: center;
	text-shadow: var(--dk-label-shadow);
	padding: 0 5px;
	border-radius: 6px;
	background: var(--dk-label-bg);
	overflow: hidden;
	display: -webkit-box;
	-webkit-line-clamp: 2;
	-webkit-box-orient: vertical;
	overflow-wrap: anywhere;
}

.dk-folder-tile {
	width: 58px;
	height: 58px;
	box-sizing: border-box;
	padding: 8px;
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 5px;
	border-radius: 17px;
	background: rgb(var(--dk-ink) / 0.16);
	border: 1px solid rgb(var(--dk-ink) / 0.22);
}

.dk-mini {
	border-radius: 5px;
	background: rgb(var(--dk-ink) / 0.2);
	overflow: hidden;
}

.dk-mini img {
	width: 100%;
	height: 100%;
	object-fit: contain;
}
</style>
