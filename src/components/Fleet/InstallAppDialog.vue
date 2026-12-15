<template>
	<!-- One app of the store, installed on the boxes that are ticked. Each box installs it from its own store and
		answers for itself: a line per box, nothing undone where it worked. -->
	<div class="modal-card fleet-install-dialog">
		<header class="modal-card-head has-tile">
			<span aria-hidden="true" class="_tile"><b-icon icon="apps" /></span>
			<div class="_text">
				<h3 class="title is-header">{{ $t('Install an app on several boxes') }}</h3>
			</div>
		</header>

		<section class="modal-card-body">
			<div v-if="state === 'error'" role="status">
				<span>{{ $t('The app store could not be read.') }}</span>
				<button class="button is-small is-rounded ml-2" type="button" @click="load">{{ $t('Retry') }}</button>
			</div>
			<template v-else>
				<label class="label is-small" for="fleet-install-search">{{ $t('App') }}</label>
				<input id="fleet-install-search" v-model="search" :disabled="running" :placeholder="$t('Search')" class="input is-small" type="search">
				<ul :aria-label="$t('App')" class="fleet-install-apps" role="listbox">
					<li v-for="app in shown" :key="app.id" :aria-selected="String(app.id === appId)" role="option">
						<button :class="{ 'is-selected': app.id === appId }" :disabled="running" type="button" @click="appId = app.id">{{ app.title }}</button>
					</li>
				</ul>
				<p v-if="state === 'ready' && !shown.length" class="has-text-full-03">{{ $t('No app matches') }}</p>

				<fieldset :disabled="running" class="fleet-install-boxes">
					<legend class="label is-small">{{ $t('Boxes') }}</legend>
					<div v-for="box in boxes" :key="box.id" class="fleet-install-box">
						<b-checkbox v-model="picked" :disabled="!box.online" :native-value="box.id" size="is-small">{{ box.name }}</b-checkbox>
						<span v-if="!box.online" class="has-text-full-03">{{ $t('Offline') }}</span>
						<result-cell v-else :done="$t('Installation started')" :result="results[box.id] || null" />
					</div>
				</fieldset>
				<p class="help">{{ $t('Each box installs the app from its own store and checks its own ports. A box that refuses says why and the others go on. Nothing is undone on the boxes where it worked.') }}</p>
			</template>
			<b-loading :active="state === 'loading'" :is-full-page="false" />
		</section>

		<footer class="modal-card-foot is-flex is-justify-content-flex-end">
			<b-button :label="$t('Close')" rounded @click="$emit('close')" />
			<b-button :disabled="!appId || !chosen.length || running" :loading="running" rounded type="is-primary" @click="install">{{ $t('Install on {count} boxes', { count: chosen.length }) }}</b-button>
		</footer>
	</div>
</template>

<script>
import { fleetApi } from '@/service/fleet'
import { actions, runBulk } from './bulk'
import ResultCell from './ResultCell.vue'

// the list shows this many matches: the search narrows it
const SHOWN = 50

// a store title is { en_US: 'Plex', fr_FR: ... }: the dashboard's language, else English, else the app's id
const titleOf = (title, lang, id) => String(title?.[lang] || title?.en_US || title?.en_us || id)

export default {
	name: 'InstallAppDialog',
	components: { ResultCell },
	emits: ['close', 'installed'],
	data() {
		return {
			state: 'loading',
			apps: [],
			boxes: [],
			search: '',
			appId: '',
			picked: [],
			// box id → { state, message }
			results: {},
			running: false,
		}
	},
	computed: {
		shown() {
			const text = this.search.trim().toLowerCase()
			return this.apps.filter(a => !text || a.title.toLowerCase().includes(text) || a.id.toLowerCase().includes(text)).slice(0, SHOWN)
		},
		// the ticked boxes that are still online
		chosen() {
			return this.boxes.filter(b => b.online && this.picked.includes(b.id))
		},
	},
	watch: {
		// the lines said what the boxes answered for the app that was picked: nothing was asked for another one
		appId() {
			this.results = {}
		},
	},
	created() {
		this.load()
	},
	methods: {
		async load() {
			this.state = 'loading'
			try {
				const [store, status] = await Promise.all([fleetApi.storeApps(), fleetApi.status()])
				const list = store.data?.data?.list ?? {}
				this.apps = Object.keys(list)
					.map(id => ({ id, title: titleOf(list[id]?.title, this.$i18n?.locale, id) }))
					.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base', numeric: true }))
				this.boxes = (status.data?.data?.master?.boxes ?? []).map(b => ({ id: b.id, name: b.name, online: b.online === true }))
				this.state = 'ready'
			} catch {
				this.state = 'error'
			}
		},
		async install() {
			const rows = this.chosen.map(b => ({ key: b.id, id: b.id }))
			const app = this.appId
			this.running = true
			this.results = Object.fromEntries(rows.map(r => [r.key, { state: 'running', message: '' }]))
			// a box whose core does not know this action refuses the route (403): it is not a failure of the install
			const call = row => actions.box.install(row, app).catch((e) => {
				throw e?.response?.status === 403 ? Object.assign(e, { response: { status: 501, data: { message: this.$t('this box must be updated first') } } }) : e
			})
			this.results = Object.fromEntries(await runBulk(rows, call))
			this.running = false
			this.$emit('installed')
		},
	},
}
</script>

<style lang="scss" scoped>
.fleet-install-dialog {
	width: 34rem;
	max-width: 100%;
}

.fleet-install-apps {
	max-height: 12rem;
	margin: 0.5rem 0 1rem;
	overflow-y: auto;
	border: 1px solid var(--border, rgb(128 128 128 / 30%));
	border-radius: 8px;

	button {
		display: block;
		width: 100%;
		padding: 0.35rem 0.75rem;
		font-size: 0.875rem;
		color: inherit;
		text-align: left;
		cursor: pointer;
		background: none;
		border: 0;

		&:hover,
		&:focus-visible {
			background: rgb(128 128 128 / 12%);
		}

		&.is-selected {
			font-weight: 600;
			background: rgb(128 128 128 / 22%);
		}
	}
}

.fleet-install-boxes {
	padding: 0;
	margin: 0 0 0.75rem;
	border: 0;
}

.fleet-install-box {
	display: flex;
	gap: 0.75rem;
	align-items: center;
	justify-content: space-between;
	padding: 0.2rem 0;
}
</style>
