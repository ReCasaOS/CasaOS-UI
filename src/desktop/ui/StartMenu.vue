<template>
	<div :aria-label="$t('Start')" class="dk-start dk-glass dk-pop" aria-modal="true" role="dialog" @keydown="onKey">
		<div class="dk-start-search">
			<label class="is-sr-only" for="dk-start-q">{{ $t('Search apps') }}</label>
			<input id="dk-start-q" ref="query" v-model="query" autocomplete="off" :placeholder="$t('Search apps')" type="search">
		</div>

		<!-- always in place, so a change of its words is announced -->
		<p aria-live="polite" class="dk-start-nomatch">{{ query.trim() && !results.length && !foundActions.length ? $t('No app or setting is called that. Enter searches the web.') : '' }}</p>
		<template v-if="query.trim()">
			<div class="dk-start-head">
				<span>{{ $t('Results') }}</span>
			</div>
			<div class="dk-start-results dk-start-list">
				<button v-for="app in results" :key="app.ref" class="dk-start-row dk-hover" type="button" @click="$emit('open', app)">
					<AppTile :app="app" :size="32" />
					<span class="dk-start-app-name">{{ titleOf(app) }}</span>
				</button>
				<button v-for="item in foundActions" :key="item.action" class="dk-start-row dk-start-action dk-hover" type="button" @click="$emit('action', item.action)">
					<span aria-hidden="true" class="dk-start-glyph"><b-icon :icon="item.glyph" size="is-small" /></span>
					<span>{{ $t(item.label) }}</span>
				</button>
				<button class="dk-start-row dk-start-web dk-hover" type="button" @click="searchWeb">
					<span aria-hidden="true" class="dk-start-glyph"><b-icon icon="magnify" size="is-small" /></span>
					<span>{{ $t('Search the web for “{q}”', { q: query.trim() }) }}</span>
				</button>
			</div>
		</template>

		<template v-else>
			<div v-if="pinnedApps.length" class="dk-start-head">
				<span>{{ $t('Pinned') }}</span>
			</div>
			<div class="dk-start-pinned">
				<button v-for="app in pinnedApps" :key="app.ref" class="dk-start-pin dk-hover" type="button" @click="$emit('open', app)"
					@contextmenu.prevent="$emit('menu', app, { x: $event.clientX, y: $event.clientY })">
					<AppTile :app="app" :size="42" />
					<span class="dk-start-app-name">{{ titleOf(app) }}</span>
				</button>
			</div>
			<div class="dk-start-head">
				<span>{{ $t('All apps') }}</span>
			</div>
			<div class="dk-start-all dk-start-list">
				<button v-for="app in allApps" :key="app.ref" class="dk-start-row dk-hover" type="button" @click="$emit('open', app)"
					@contextmenu.prevent="$emit('menu', app, { x: $event.clientX, y: $event.clientY })">
					<AppTile :app="app" :size="32" />
					<span class="dk-start-app-name">{{ titleOf(app) }}</span>
				</button>
			</div>
		</template>

		<div class="dk-start-device">
			<label class="dk-start-toggle">{{ $t('Look') }}
				<select name="dk-theme" :value="theme" @change="$emit('theme', $event.target.value)">
					<option v-for="[value, label] in themes" :key="value" :value="value">{{ $t(label) }}</option>
				</select>
			</label>
			<span class="dk-start-device-title">{{ $t('On this device') }}</span>
			<label class="dk-start-toggle"><input :checked="look.biggerText" name="dk-bigger-text" type="checkbox" @change="setLook('biggerText', $event.target.checked)">{{ $t('Bigger text') }}</label>
			<label class="dk-start-toggle"><input :checked="look.highContrast" name="dk-high-contrast" type="checkbox" @change="setLook('highContrast', $event.target.checked)">{{ $t('High contrast') }}</label>
			<label class="dk-start-toggle" :title="$t('No blur and no animation: easier on a slow device.')">{{ $t('Fewer effects') }}
				<select name="dk-light" :value="look.light" @change="setLook('light', $event.target.value)">
					<option value="auto">{{ $t('Automatic') }}</option>
					<option value="on">{{ $t('On') }}</option>
					<option value="off">{{ $t('Off') }}</option>
				</select>
			</label>
		</div>
		<div class="dk-start-foot">
			<button class="dk-start-account dk-hover" :title="$t('Account')" type="button" @click="$emit('account')">
				<span aria-hidden="true" class="dk-start-avatar">{{ initial }}</span>
				<span class="dk-start-user">{{ username }}</span>
			</button>
			<button class="dk-start-export dk-hover" :title="$t('Export my desktop')" type="button" @click="$emit('exportDesktop')">
				<b-icon icon="download-outline" size="is-small" /><span class="is-sr-only">{{ $t('Export my desktop') }}</span>
			</button>
			<button class="dk-start-import dk-hover" :title="$t('Import a desktop')" type="button" @click="$emit('importDesktop')">
				<b-icon icon="upload-outline" size="is-small" /><span class="is-sr-only">{{ $t('Import a desktop') }}</span>
			</button>
			<button v-if="owner" :aria-label="$t('Power')" class="dk-start-power dk-hover" :title="$t('Power')" type="button" @click.stop="$emit('power', { x: $event.clientX, y: $event.clientY })">
				<svg aria-hidden="true" height="17" viewBox="0 0 24 24" width="17"><path d="M12 3v9M6.3 7.2a8 8 0 1011.4 0" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2" /></svg>
			</button>
			<span aria-hidden="true" class="dk-start-foot-break"></span>
			<button class="dk-start-settings dk-hover" type="button" @click="$emit('settings')">
				{{ $t('Settings') }}
			</button>
			<button class="dk-start-classic dk-hover" type="button" @click="$emit('leave')">
				{{ $t('Back to the dashboard') }}
			</button>
			<button class="dk-start-signout dk-hover" type="button" @click="signOut">
				{{ $t('Sign out') }}
			</button>
		</div>
	</div>
</template>

<script>
// The Start menu: search, pinned apps, every app, the account.
import { search } from '../apps/search'
import AppTile from './AppTile.vue'
import { THEME_ROWS } from './menus'

const DESK_ACTIONS = [
	{ action: 'settings', label: 'Settings', glyph: 'cog-outline' },
	{ action: 'wallpaper', label: 'Change wallpaper', glyph: 'image-outline' },
	{ action: 'newFolder', label: 'New folder', glyph: 'folder-plus-outline' },
	{ action: 'sort:name', label: 'Arrange icons by name', glyph: 'sort-alphabetical-ascending' },
	{ action: 'togglePanel', label: 'Show or hide the This box panel', glyph: 'view-dashboard-outline' },
]

export default {
	name: 'StartMenu',
	components: { AppTile },
	props: {
		catalog: { type: Array, required: true },
		pinned: { type: Array, required: true }, // refs
		username: { type: String, default: '' },
		// the desktop's own actions, found by their names too
		actions: { type: Array, default: () => DESK_ACTIONS },
		panel: { type: Boolean, default: true }, // the account sees the This box panel
		searchEngine: { type: String, default: '' }, // the account's web search, as the dashboard's search bar
		initialQuery: { type: String, default: '' }, // a letter typed on the desktop opened Start
		look: { type: Object, default: () => ({ biggerText: false, highContrast: false, light: 'auto' }) }, // ui/look.js
		theme: { type: String, default: 'aurora' }, // the account's look (layout.theme)
		owner: { type: Boolean, default: false }, // may restart or shut down the box
	},
	emits: ['open', 'close', 'leave', 'menu', 'settings', 'action', 'web', 'look', 'theme', 'account', 'power', 'exportDesktop', 'importDesktop'],
	data() {
		return { query: this.initialQuery, themes: THEME_ROWS }
	},
	computed: {
		byRef() {
			return Object.fromEntries(this.catalog.map(app => [app.ref, app]))
		},
		pinnedApps() {
			const named = Object.fromEntries(this.named.map(app => [app.ref, app]))
			return this.pinned.map(ref => named[ref]).filter(Boolean)
		},
		// the dashboard's tools by their names in the account's language, as shown
		named() {
			return this.catalog.map(app => (app.kind === 'tool' ? { ...app, title: this.$t(app.title) } : app))
		},
		allApps() {
			return search(this.named, '')
		},
		results() {
			return search(this.named, this.query)
		},
		foundActions() {
			const q = this.query.trim().toLowerCase()
			return this.actions.filter(item => (this.panel || item.action !== 'togglePanel') && (this.$t(item.label).toLowerCase().includes(q) || item.label.toLowerCase().includes(q)))
		},
		initial() {
			return (this.username || '?').slice(0, 1).toUpperCase()
		},
	},
	mounted() {
		this.$refs.query.focus()
	},
	methods: {
		// as the account panel signs out (AccountPanel.logout): the login page and the next account in
		// this tab start from the default wallpaper
		signOut() {
			this.$store.commit('SET_DEFAULT_WALLPAPER')
			this.$router.push('/logout')
		},
		setLook(key, value) {
			this.$emit('look', { ...this.look, [key]: value })
		},
		searchWeb() {
			const engine = this.searchEngine || 'https://duckduckgo.com/?q='
			this.$emit('web', `${engine}${encodeURIComponent(this.query.trim())}`)
		},
		titleOf(app) {
			return app.title
		},
		onKey(event) {
			// a dialog keeps the focus: Tab and Shift+Tab go round inside Start
			if (event.key === 'Tab') {
				const stops = [...this.$el.querySelectorAll('button, input, select, [tabindex]:not([tabindex="-1"])')].filter(el => !el.disabled)
				const first = stops[0]
				const last = stops.at(-1)
				if (event.shiftKey && document.activeElement === first) {
					event.preventDefault()
					last?.focus()
				} else if (!event.shiftKey && document.activeElement === last) {
					event.preventDefault()
					first?.focus()
				}
				return
			}
			if (event.key === 'Escape') {
				event.preventDefault()
				this.$emit('close')
			} else if (event.key === 'Enter' && !event.isComposing && event.keyCode !== 229 && event.target === this.$refs.query && this.query.trim()) {
				event.preventDefault()
				if (this.results.length)
					this.$emit('open', this.results[0])
				else if (this.foundActions.length)
					this.$emit('action', this.foundActions[0].action)
				else
					this.searchWeb()
			}
		},
	},
}
</script>

<style scoped>
.dk-start {
	position: absolute;
	/* in the middle, above the taskbar's Start button */
	left: max(12px, calc(50% - 300px));
	bottom: calc(var(--dk-bar-bottom) + var(--dk-bar-height) + 10px);
	z-index: 150;
	width: 600px;
	max-width: calc(100vw - 24px);
	max-height: calc(100% - var(--dk-bar-bottom) - var(--dk-bar-height) - 24px);
	display: flex;
	flex-direction: column;
	/* on a very short screen, once the lists have given all their room, the menu itself scrolls:
	Settings and Sign out stay within reach */
	overflow-x: hidden;
	overflow-y: auto;
	border-radius: 18px;
	background: rgb(var(--dk-panel) / 0.88);
}

.dk-start-search {
	padding: 20px 20px 6px;
}

.dk-start-search input {
	width: 100%;
	box-sizing: border-box;
	height: 44px;
	padding: 0 16px;
	border-radius: 22px;
	border: 1px solid rgb(var(--dk-ink) / 0.16);
	border-bottom: 2px solid var(--dk-accent);
	background: rgb(var(--dk-well) / 0.55);
	font-size: 14.5px;
}

.dk-start-search input::placeholder {
	color: var(--dk-muted);
}

.dk-start-head {
	padding: 14px 24px 6px;
	font-weight: 500;
}

.dk-start-pinned {
	padding: 0 14px;
	display: grid;
	grid-template-columns: repeat(6, minmax(0, 1fr));
	gap: 4px;
	/* two rows show, their names on two lines; more pins scroll, and a short screen shrinks them
	before the footer */
	flex: 0 1 auto;
	min-height: 0;
	/* in em: « Bigger text » makes the two rows taller */
	max-height: 16.2em;
	overflow-y: auto;
}

.dk-start-pin {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 8px;
	padding: 10px 2px 8px;
	border: 0;
	border-radius: 10px;
	background: transparent;
}

.dk-start-pin .dk-start-app-name {
	font-size: 12.5px;
	text-align: center;
	overflow-wrap: anywhere;
}

/* every app, two abreast */
.dk-start-all.dk-start-list {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	align-content: start;
	column-gap: 4px;
	/* this list gives way first, down to one row: the pins above keep their names whole */
	flex-shrink: 100;
	min-height: 48px;
}

.dk-start-list {
	min-height: 0;
	flex: 1;
	overflow: auto;
	padding: 0 14px 10px;
	display: flex;
	flex-direction: column;
	gap: 2px;
}

.dk-start-row {
	display: flex;
	align-items: center;
	gap: 12px;
	padding: 6px 10px;
	border: 0;
	border-radius: 8px;
	background: transparent;
	text-align: left;
}

.dk-start-glyph {
	width: 32px;
	height: 32px;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	border-radius: 9px;
	background: rgb(var(--dk-ink) / 0.08);
	color: var(--dk-text-2);
}

.dk-start-empty {
	padding: 10px;
	color: var(--dk-muted);
}

.dk-start-device {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 6px 16px;
	padding: 10px 20px;
	border-top: 1px solid rgb(var(--dk-ink) / 0.07);
	font-size: 13px;
}

.dk-start-device-title {
	width: 100%;
	font-size: 12px;
	color: var(--dk-muted);
}

.dk-start-toggle {
	display: inline-flex;
	align-items: center;
	gap: 7px;
	min-height: 32px;
	cursor: pointer;
}

.dk-start-toggle input {
	width: 16px;
	height: 16px;
	margin: 0;
	accent-color: var(--dk-accent);
}

.dk-start-toggle select {
	height: 30px;
	padding: 0 6px;
	border: 1px solid var(--dk-edge);
	border-radius: 6px;
	background: rgb(var(--dk-well) / 0.55);
	color: inherit;
	font: inherit;
}

/* two lines: who is signed in and the icons, then the worded actions, which stay whole */
.dk-start-foot {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 4px 8px;
	padding: 12px 16px;
	background: rgb(var(--dk-well) / 0.4);
	border-top: 1px solid rgb(var(--dk-ink) / 0.07);
}

.dk-start-avatar {
	width: 34px;
	height: 34px;
	flex: none;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 50%;
	background: var(--dk-accent);
	color: var(--dk-ground);
	font-weight: 600;
}

.dk-start-user {
	flex: 1;
	min-width: 0;
	overflow: hidden;
	white-space: nowrap;
	text-overflow: ellipsis;
}

/* the account: its picture and name open the dashboard's own account panel */
.dk-start-foot-break {
	flex-basis: 100%;
}

.dk-start-foot .dk-start-signout {
	margin-left: auto;
}

.dk-start-foot .dk-start-account {
	flex: 1;
	min-width: 0;
	display: flex;
	align-items: center;
	gap: 10px;
	padding: 4px 8px 4px 4px;
	text-align: left;
}

.dk-start-foot .dk-start-power {
	display: flex;
	align-items: center;
	padding: 9px 10px;
}

.dk-start-foot button {
	padding: 9px 12px;
	border: 0;
	border-radius: 8px;
	background: transparent;
	white-space: nowrap;
}
.dk-start-nomatch {
	padding: 6px 10px 2px;
	font-size: 12px;
	opacity: .75;
}
/* empty, it takes no room, but stays in the tree so a screen reader hears the next words */
.dk-start-nomatch:empty {
	height: 0;
	padding: 0;
	overflow: hidden;
}
</style>
