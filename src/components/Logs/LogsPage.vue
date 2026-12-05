<template>
	<div class="modal-card logs-page touch-targets">
		<header class="modal-card-head has-tile">
			<span aria-hidden="true" class="_tile"><b-icon icon="text-box-outline" /></span>
			<div class="is-flex is-align-items-center is-flex-grow-1">
				<button :aria-expanded="String(drawer)" :aria-label="$t('Show the apps')" class="logs-drawer-toggle mr-2" type="button" @click="drawer = !drawer">
					<b-icon icon="menu" />
				</button>
				<h3 class="title is-header mb-0 mr-2" tabindex="-1">{{ $t('Logs') }}</h3>
			</div>
			<NewTabButton :params="{ app: selectedApps.length === 1 ? selectedApps[0] : '', box }" page="logs" />
			<button :aria-label="$t('Close')" class="close-button ml-2" type="button" @click="$emit('close')">
				<b-icon icon="close-outline" pack="casa" />
			</button>
		</header>

		<section class="modal-card-body">
			<div :class="{ 'is-drawer-open': drawer }" class="logs-split">
				<aside class="logs-side">
					<p v-if="appsState === 'outdated'" class="logs-note" role="status">{{ $t('Update this box to read its logs') }}</p>
					<b-checkbox v-if="hasUninstalled" v-model="showUninstalled" class="logs-uninstalled" size="is-small">{{ $t('Show uninstalled apps') }}</b-checkbox>
					<ul class="logs-apps">
						<li v-for="app in visibleApps" :key="app.app">
							<div class="logs-app">
								<b-checkbox :model-value="selectedApps.includes(app.app)" size="is-small" @update:model-value="toggleApp(app.app, $event)">
									<span class="logs-app-label">
										<img :src="app.icon || defaultIcon" alt="" class="logs-app-icon" @error="$event.target.src = defaultIcon">
										<span :class="{ 'is-running': isRunning(app) }" class="logs-dot" aria-hidden="true"></span>
										<span class="logs-app-name">{{ titleOf(app) }}</span>
									</span>
								</b-checkbox>
								<b-tag v-if="app.uninstalled" size="is-small">{{ $t('Uninstalled') }}</b-tag>
								<button v-if="app.services?.length"
									:aria-expanded="String(!!open[app.app])"
									:aria-label="$t('Show the services')"
									class="logs-expand"
									type="button"
									@click="open = { ...open, [app.app]: !open[app.app] }">
									<b-icon :icon="open[app.app] ? 'chevron-up' : 'chevron-down'" size="is-small" />
								</button>
							</div>
							<ul v-if="open[app.app]" class="logs-services">
								<li v-for="s in app.services" :key="s.container">
									<b-checkbox :model-value="selectedServices.includes(`${app.app}/${s.service}`)" size="is-small" @update:model-value="toggleService(app.app, s.service, $event)">
										{{ s.service }}
									</b-checkbox>
								</li>
							</ul>
						</li>
					</ul>
				</aside>

				<div class="logs-main">
					<p v-if="capText" class="logs-cap" role="status">{{ capText }}</p>
					<!-- on a phone: one line of tools, the filters set as chips, the rest in two sheets -->
					<div class="logs-phonebar">
						<b-input v-model="qInput" :aria-label="$t('Search the logs')" :placeholder="$t('Search')" class="logs-phone-search" icon="magnify" type="search" />
						<button class="logs-filters-button" type="button" @click="sheet = 'filters'">
							<b-icon icon="filter-variant" size="is-small" />
							<span>{{ $t('Filters') }}</span>
							<span v-if="filterCount" class="logs-count">{{ filterCount }}</span>
						</button>
						<button :aria-label="$t('Actions')" class="logs-more-button" type="button" @click="sheet = 'actions'">
							<b-icon icon="dots-horizontal" />
						</button>
					</div>
					<div v-if="chips.length" class="logs-chips">
						<span v-for="chip in chips" :key="chip.key" class="logs-chip">
							{{ chip.label }}
							<button :aria-label="$t('Remove this filter')" type="button" @click="clearFilter(chip.key)"><b-icon icon="close" size="is-small" /></button>
						</span>
					</div>
					<div class="logs-toolbar">
						<b-input v-model="qInput" :aria-label="$t('Search the logs')" :placeholder="$t('Search the logs')" icon="magnify" size="is-small" type="search" />
						<b-checkbox v-model="regex" size="is-small">{{ $t('Regex') }}</b-checkbox>
						<b-select v-model="stream" size="is-small">
							<option value="">{{ $t('All streams') }}</option>
							<option value="o">stdout</option>
							<option value="e">stderr</option>
						</b-select>
						<b-select v-model="level" size="is-small">
							<option value="">{{ $t('All levels') }}</option>
							<option value="warn">{{ $t('Warnings and errors') }}</option>
							<option value="error">{{ $t('Errors only') }}</option>
						</b-select>
						<b-select v-model="rangeId" size="is-small">
							<option v-for="r in ranges" :key="r.id" :value="r.id">{{ $t(r.label) }}</option>
						</b-select>
						<template v-if="rangeId === 'custom'">
							<b-datetimepicker v-model="custom.since" :placeholder="$t('Range start')" size="is-small" />
							<b-datetimepicker v-model="custom.until" :placeholder="$t('Range end')" size="is-small" />
						</template>
						<b-select v-if="boxes.length" v-model="box" :aria-label="$t('Box')" class="logs-box" size="is-small">
							<option :value="null">{{ $t('This box') }}</option>
							<option v-for="b in boxes" :key="b.id" :disabled="b.online !== true" :value="b.id">{{ b.name }}</option>
						</b-select>
						<div class="logs-actions">
							<b-button rounded size="is-small" @click="togglePause">{{ status.paused ? $t('Resume') : $t('Pause') }}</b-button>
							<b-button rounded size="is-small" @click="$refs.stream.jumpToNow()">{{ $t('Jump to now') }}</b-button>
							<b-button rounded size="is-small" @click="$refs.stream.download()">{{ $t('Download') }}</b-button>
							<b-button rounded size="is-small" @click="$refs.stream.clear()">{{ $t('Clear') }}</b-button>
							<b-select v-model="time" :aria-label="$t('Time')" class="logs-time" size="is-small">
								<option v-for="t in times" :key="t.id" :value="t.id">{{ $t('Time: {how}', { how: $t(t.label) }) }}</option>
							</b-select>
							<template v-if="controlled && canWrite">
								<b-button :loading="acting === 'restart'" rounded size="is-small" @click="setStatus('restart')">{{ $t('Restart') }}</b-button>
								<b-button :loading="acting === 'stop'" outlined rounded size="is-small" type="is-danger" @click="setStatus('stop')">{{ $t('Stop') }}</b-button>
							</template>
						</div>
					</div>
					<log-stream ref="stream"
						:apps="selectedApps"
						:box="box"
						:filter="filter"
						:focus-at="focusAt"
						:range="range"
						:services="selectedServices.length ? selectedServices : null"
						:time="time"
						:hide-label="hideLabel"
						@event="shownEvent = $event"
						@status="status = $event" />
				</div>
			</div>
		</section>

		<div v-if="sheet" class="logs-scrim" @click="sheet = ''"></div>
		<div v-if="sheet === 'actions'" :aria-label="$t('Actions')" class="logs-sheet" role="dialog" @keydown.esc="sheet = ''">
			<span aria-hidden="true" class="logs-grab"></span>
			<button class="logs-sheet-row" type="button" @click="act(togglePause)"><b-icon :icon="status.paused ? 'play' : 'pause'" />{{ status.paused ? $t('Resume') : $t('Pause') }}</button>
			<button class="logs-sheet-row" type="button" @click="act(() => $refs.stream.jumpToNow())"><b-icon icon="arrow-down" />{{ $t('Jump to now') }}</button>
			<button class="logs-sheet-row" type="button" @click="act(() => $refs.stream.download())"><b-icon icon="download" />{{ $t('Download') }}</button>
			<button class="logs-sheet-row" type="button" @click="act(() => $refs.stream.clear())"><b-icon icon="delete-outline" />{{ $t('Clear') }}</button>
			<hr>
			<div class="logs-sheet-field">
				<span>{{ $t('Time') }}</span>
				<div :aria-label="$t('Time')" class="logs-seg" role="radiogroup">
					<button v-for="t in times" :key="t.id" :aria-checked="String(time === t.id)" role="radio" type="button" @click="time = t.id">{{ $t(t.label) }}</button>
				</div>
			</div>
			<template v-if="controlled && canWrite">
				<hr>
				<span class="logs-sheet-app">{{ titleOf(selectedApp) }}</span>
				<button class="logs-sheet-row" type="button" @click="act(() => setStatus('restart'))"><b-icon icon="restart" />{{ $t('Restart') }}</button>
				<button class="logs-sheet-row is-danger" type="button" @click="act(() => setStatus('stop'))"><b-icon icon="stop" />{{ $t('Stop') }}</button>
			</template>
		</div>
		<div v-if="sheet === 'filters'" :aria-label="$t('Filters')" class="logs-sheet" role="dialog" @keydown.esc="sheet = ''">
			<span aria-hidden="true" class="logs-grab"></span>
			<div class="logs-sheet-field">
				<span>{{ $t('Range') }}</span>
				<div :aria-label="$t('Range')" class="logs-seg" role="radiogroup">
					<button v-for="r in ranges" :key="r.id" :aria-checked="String(rangeId === r.id)" role="radio" type="button" @click="rangeId = r.id">{{ $t(r.label) }}</button>
				</div>
				<template v-if="rangeId === 'custom'">
					<b-datetimepicker v-model="custom.since" :placeholder="$t('Range start')" />
					<b-datetimepicker v-model="custom.until" :placeholder="$t('Range end')" />
				</template>
			</div>
			<div class="logs-sheet-field">
				<span>{{ $t('Level') }}</span>
				<div :aria-label="$t('Level')" class="logs-seg" role="radiogroup">
					<button v-for="l in levels" :key="l.id" :aria-checked="String(level === l.id)" role="radio" type="button" @click="level = l.id">{{ $t(l.label) }}</button>
				</div>
			</div>
			<div class="logs-sheet-field">
				<span>{{ $t('Output') }}</span>
				<div :aria-label="$t('Output')" class="logs-seg" role="radiogroup">
					<button v-for="o in streams" :key="o.id" :aria-checked="String(stream === o.id)" role="radio" type="button" @click="stream = o.id">{{ o.id ? o.label : $t(o.label) }}</button>
				</div>
			</div>
			<div v-if="boxes.length" class="logs-sheet-field">
				<span>{{ $t('Box') }}</span>
				<b-select v-model="box" :aria-label="$t('Box')" expanded>
					<option :value="null">{{ $t('This box') }}</option>
					<option v-for="b in boxes" :key="b.id" :disabled="b.online !== true" :value="b.id">{{ b.name }}</option>
				</b-select>
			</div>
			<b-checkbox v-model="regex">{{ $t('Search with a regular expression') }}</b-checkbox>
			<div class="logs-sheet-foot">
				<b-button expanded rounded @click="resetFilters">{{ $t('Reset all') }}</b-button>
				<b-button expanded rounded type="is-primary" @click="sheet = ''">{{ $t('Show the lines') }}</b-button>
			</div>
		</div>

		<b-modal :model-value="!!shownEvent" width="66rem" @update:model-value="shownEvent = null">
			<div v-if="shownEvent" class="box">
				<dl class="logs-event">
					<template v-for="(value, key) in shownEvent" :key="key">
						<dt>{{ key }}</dt>
						<dd>{{ value }}</dd>
					</template>
				</dl>
			</div>
		</b-modal>
	</div>
</template>

<script>
import escape from 'lodash/escape'
import NewTabButton from '@/components/basicComponents/NewTabButton.vue'
import { listBoxes } from '@/components/Fleet/fleetLoader'
import { assetUrl } from '@/plugins/assetUrl'
import { fleetApi } from '@/service/fleet'
import { logsApi } from '@/service/logs'
import { rangeBounds } from './logsModel'
import LogStream from './LogStream.vue'

const RANGES = [
	{ id: 'live', label: 'Live' },
	{ id: '1h', label: 'Last hour' },
	{ id: '24h', label: 'Last 24 hours' },
	{ id: '7d', label: 'Last 7 days' },
	{ id: 'custom', label: 'Custom range' },
]

const DAY_MS = 86400000

const TIMES = [
	{ id: 'hidden', label: 'Not shown' },
	{ id: 'short', label: 'Short' },
	{ id: 'full', label: 'Full' },
]
const LEVELS = [
	{ id: '', label: 'All levels' },
	{ id: 'warn', label: 'Warnings and errors' },
	{ id: 'error', label: 'Errors only' },
]
const STREAMS = [
	{ id: '', label: 'All streams' },
	{ id: 'o', label: 'stdout' },
	{ id: 'e', label: 'stderr' },
]
const FILTER_DEFAULTS = { stream: '', level: '', range: 'live', regex: false, box: null }
// the time of a line, as this browser last chose it
const TIME_KEY = 'logs.time'
const narrow = () => !!window.matchMedia?.('(max-width: 768px)').matches

export default {
	name: 'LogsPage',
	components: { NewTabButton, LogStream },
	props: {
		initialApp: { type: String, default: '' },
		initialAt: { type: String, default: '' },
		initialBox: { type: String, default: '' },
	},
	emits: ['close'],
	data() {
		return {
			// the grid's stand-in when an app has no icon or its icon does not load
			defaultIcon: assetUrl('/img/app/default.svg'),
			ranges: RANGES,
			boxes: [],
			// another box is read through the fleet's relay, the owner's: an account that cannot write reads this one
			box: (this.$store.getters.canWrite && this.initialBox) || null,
			apps: [],
			showUninstalled: false,
			appsState: 'loading',
			open: {},
			selectedApps: this.initialApp ? [this.initialApp] : [],
			selectedServices: [],
			qInput: '',
			q: '',
			regex: false,
			stream: '',
			level: '',
			rangeId: 'live',
			custom: { since: null, until: null },
			focusAt: this.initialAt || null,
			settings: null,
			status: { connected: false, lines: 0, paused: false },
			shownEvent: null,
			acting: '',
			drawer: false,
			times: TIMES,
			levels: LEVELS,
			streams: STREAMS,
			// the time this browser chose; none: a phone shows the hours and minutes, a wide screen the whole time
			chosenTime: TIMES.some(t => t.id === localStorage.getItem(TIME_KEY)) ? localStorage.getItem(TIME_KEY) : null,
			phone: narrow(),
			sheet: '',
		}
	},
	computed: {
		hasUninstalled() {
			return this.apps.some(a => a.uninstalled)
		},
		// an uninstalled app stays listed when it is selected, or when asked to be shown
		visibleApps() {
			return this.showUninstalled ? this.apps : this.apps.filter(a => !a.uninstalled || this.selectedApps.includes(a.app))
		},
		filter() {
			return { stream: this.stream, level: this.level, q: this.q, regex: this.regex }
		},
		range() {
			return this.rangeId === 'live' ? null : rangeBounds(this.rangeId, new Date(), this.custom)
		},
		selectedApp() {
			return this.selectedApps.length === 1 ? this.apps.find(a => a.app === this.selectedApps[0]) : null
		},
		// Restart and Stop write to the box: the owner's
		canWrite() {
			return this.$store.getters.canWrite
		},
		// Restart and Stop are compose routes: a v1 app, whose one service the server names "main", has none
		controlled() {
			const app = this.selectedApp
			const v1 = app?.services?.length === 1 && app.services[0].service === 'main'
			return !!app && !app.uninstalled && app.app !== '_other' && !v1
		},
		time: {
			get() {
				return this.chosenTime || (this.phone ? 'short' : 'full')
			},
			set(value) {
				this.chosenTime = value
				localStorage.setItem(TIME_KEY, value)
			},
		},
		// the filters set, as the chips under the phone's tool line say them; each chip takes its filter away
		chips() {
			const chips = []
			if (this.stream) {
				chips.push({ key: 'stream', label: this.stream === 'e' ? 'stderr' : 'stdout' })
			}
			if (this.level) {
				chips.push({ key: 'level', label: this.$t(LEVELS.find(l => l.id === this.level).label) })
			}
			if (this.rangeId !== 'live') {
				chips.push({ key: 'range', label: this.$t(RANGES.find(r => r.id === this.rangeId).label) })
			}
			if (this.regex) {
				chips.push({ key: 'regex', label: this.$t('Regex') })
			}
			if (this.box) {
				chips.push({ key: 'box', label: this.boxes.find(b => b.id === this.box)?.name || this.box })
			}
			return chips
		},
		filterCount() {
			return this.chips.length
		},
		// one app (or one of its services) on a phone: its name on every line says nothing
		hideLabel() {
			return this.phone && this.selectedApps.length === 1 && this.selectedServices.length <= 1
		},
		capText() {
			const s = this.settings
			if (this.box || !s || !(s.used_mb >= s.max_size_mb) || !s.oldest_at) {
				return ''
			}
			const n = Math.max(1, Math.round((Date.now() - Date.parse(s.oldest_at)) / DAY_MS))
			return this.$t('Logs go back {n} days, cap reached', { n })
		},
	},
	watch: {
		// the sheets are a phone's: a wider screen has the filters card and the buttons
		phone(narrowNow) {
			if (!narrowNow) {
				this.sheet = ''
			}
		},
		box() {
			if (this.keepSelection) {
				this.keepSelection = false
			} else {
				this.selectedApps = []
				this.selectedServices = []
				this.focusAt = null
			}
			this.loadApps()
		},
		// the search is asked of the server: one query per pause in the typing, not per key
		qInput(value) {
			clearTimeout(this.qTimer)
			this.qTimer = setTimeout(() => {
				this.q = value.trim()
			}, 300)
		},
	},
	mounted() {
		this.narrowQuery = window.matchMedia?.('(max-width: 768px)')
		this.onNarrow = (e) => {
			this.phone = e.matches
		}
		this.narrowQuery?.addEventListener?.('change', this.onNarrow)
		// another box's logs come through the fleet's relay, which is the owner's: an account that cannot write sees this box's logs only
		const boxesRead = !this.$store.getters.canWrite ? Promise.resolve([]) : listBoxes().catch(() => [])
		boxesRead.then((boxes) => {
			this.boxes = boxes
			// a box of the URL this master does not know (an unknown list proves nothing): this box, with the app and the moment kept
			if (this.box && boxes.length && !boxes.some(b => b.id === this.box)) {
				this.keepSelection = true
				this.box = null
			}
		})
		this.loadApps()
		logsApi.settings().then((res) => {
			this.settings = res.ok ? res.data : null
		})
	},
	beforeUnmount() {
		this.narrowQuery?.removeEventListener?.('change', this.onNarrow)
		clearTimeout(this.qTimer)
	},
	methods: {
		async loadApps() {
			const box = this.box
			this.appsState = 'loading'
			const res = await logsApi.apps(box)
			if (box !== this.box) {
				return
			}
			if (res.ok) {
				this.apps = res.data ?? []
				this.appsState = 'open'
				return
			}
			this.apps = []
			this.appsState = res.status === 404 ? 'outdated' : 'error'
			if (res.status !== 404) {
				this.$buefy.toast.open({ message: escape(res.error), type: 'is-danger' })
			}
		},
		titleOf(app) {
			if (app.app === '_other') {
				return this.$t('Other containers')
			}
			return app.title?.[this.$i18n.locale] || app.title?.en_us || app.app
		},
		isRunning(app) {
			return (app.services ?? []).some(s => s.running)
		},
		toggleApp(name, on) {
			this.selectedApps = on ? [...this.selectedApps, name] : this.selectedApps.filter(a => a !== name)
			if (!on) {
				this.selectedServices = this.selectedServices.filter(s => !s.startsWith(`${name}/`))
			}
		},
		// a service is "app/service": two apps may both have a "web"
		toggleService(app, service, on) {
			const key = `${app}/${service}`
			this.selectedServices = on ? [...this.selectedServices, key] : this.selectedServices.filter(s => s !== key)
			if (on && !this.selectedApps.includes(app)) {
				this.selectedApps = [...this.selectedApps, app]
			}
		},
		// an action of the sheet closes it first
		act(fn) {
			this.sheet = ''
			fn()
		},
		// a filter back to its default: the key is the data's name, as the chips name it
		clearFilter(key) {
			this[key === 'range' ? 'rangeId' : key] = FILTER_DEFAULTS[key]
		},
		resetFilters() {
			Object.keys(FILTER_DEFAULTS).forEach(key => this.clearFilter(key))
		},
		togglePause() {
			if (this.status.paused) {
				this.$refs.stream.resume()
			} else {
				this.$refs.stream.pause()
			}
		},
		// the same route as the app's own card; on a fleet box through the relay, which allows it
		async setStatus(status) {
			const id = this.selectedApp.app
			this.acting = status
			try {
				if (this.box) {
					await fleetApi.relay(this.box, 'put', `/v2/app_management/compose/${encodeURIComponent(id)}/status`, { data: JSON.stringify(status) })
				} else {
					await this.$openAPI.appManagement.compose.setComposeAppStatus(id, status)
				}
				this.$buefy.toast.open({ message: escape(this.$t(status === 'restart' ? '{app} is restarting' : '{app} is stopping', { app: this.titleOf(this.selectedApp) })), type: 'is-success' })
			} catch (e) {
				this.$buefy.toast.open({ message: escape(e?.response?.data?.message || e?.message || this.$t('Error')), type: 'is-danger' })
			} finally {
				this.acting = ''
			}
		},
	},
}
</script>

<style lang="scss" scoped>
.logs-page {
	position: relative;
	container-type: inline-size;

	.modal-card-body {
		position: relative;
		display: flex;
		height: min(80vh, 52rem);
		padding: 0.75rem;
	}

	button.close-button,
	.logs-drawer-toggle {
		padding: 0;
		border: 0;
		color: inherit;
		background-color: transparent;
		cursor: pointer;

		&:hover {
			background-color: var(--casa-hover-tint);
		}
	}

	.logs-drawer-toggle {
		display: none;
	}

	// on a phone the head keeps the room for the drawer button, the title and its two buttons
	@media (max-width: 768px) {
		.logs-drawer-toggle {
			display: inline-flex;
		}

		.modal-card-head ._tile {
			display: none;
		}
	}
}

// the three blocks of the page (the apps, the filters, the stream) are cards, as the blocks of a window are
%logs-card {
	border-radius: 12px;
	background: var(--casa-surface-card);
	border: 1px solid var(--casa-divider-soft);
}

.logs-split {
	position: relative;
	display: grid;
	grid-template-columns: 15rem minmax(0, 1fr);
	gap: 0.75rem;
	width: 100%;
	min-height: 0;
}

.logs-side {
	@extend %logs-card;

	overflow-y: auto;
	padding: 0.25rem 0.75rem;
}

// under 768 px the apps are a drawer over the stream
@media (max-width: 768px) {
	.logs-split {
		grid-template-columns: minmax(0, 1fr);
	}

	.logs-side {
		position: absolute;
		inset: 0 auto 0 0;
		// above the arrows of the selects, which Bulma lifts to 4
		z-index: 5;
		display: none;
		width: min(18rem, 85%);
		box-shadow: 0 4px 16px rgb(0 0 0 / 25%);
	}

	.is-drawer-open .logs-side {
		display: block;
	}
}

.logs-apps,
.logs-services {
	list-style: none;
	margin: 0;
}

.logs-services {
	padding: 0 0 0.5rem 1.75rem;
}

// one line per app, a rule between two apps; the checkbox above the list is a line of its own
.logs-apps > li + li,
.logs-uninstalled + .logs-apps {
	border-top: 1px solid var(--casa-divider-soft);
}

.logs-uninstalled {
	display: inline-flex;
	min-height: 2.5rem;
}

.logs-app {
	display: flex;
	align-items: center;
	gap: 0.25rem;
	min-height: 2.5rem;
	padding: 0.25rem 0;
}

.logs-app-label {
	display: inline-flex;
	align-items: center;
	gap: 0.375rem;
	min-width: 0;
}

.logs-app-icon {
	width: 1.25rem;
	height: 1.25rem;
	border-radius: 0.25rem;
}

.logs-app-name {
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.logs-dot {
	flex-shrink: 0;
	width: 0.5rem;
	height: 0.5rem;
	border-radius: 50%;
	background: #8a8f98;

	&.is-running {
		background: #3dd26b;
	}
}

.logs-expand {
	margin-left: auto;
	padding: 0;
	border: 0;
	color: inherit;
	background: transparent;
	cursor: pointer;
}

.logs-main {
	display: flex;
	flex-direction: column;
	gap: 0.5rem;
	min-width: 0;
	min-height: 0;
}

.logs-toolbar {
	@extend %logs-card;

	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 0.5rem;
	padding: 0.75rem 1rem;
}

// the foot of the filters card: a line of its own, edge to edge
.logs-actions {
	display: flex;
	flex: 0 0 calc(100% + 2rem);
	flex-wrap: wrap;
	gap: 0.5rem;
	margin: 0.25rem -1rem -0.75rem;
	padding: 0.625rem 1rem;
	border-top: 1px solid var(--casa-divider-soft);
}

// the phone's tool line and its chips: only under 768 px, where they stand for the filters card
.logs-phonebar,
.logs-chips {
	display: none;
}

.logs-phonebar {
	align-items: center;
	gap: 0.5rem;

	.logs-phone-search {
		flex: 1 1 auto;
		min-width: 0;
	}

	:deep(.input) {
		height: 2.75rem;
	}
}

.logs-filters-button,
.logs-more-button {
	display: inline-flex;
	flex-shrink: 0;
	align-items: center;
	justify-content: center;
	gap: 0.375rem;
	height: 2.75rem;
	padding: 0 0.875rem;
	border: 1px solid var(--casa-border);
	border-radius: 1.375rem;
	color: inherit;
	background: var(--casa-surface-card);
	font: inherit;
	font-weight: 500;
	cursor: pointer;
}

.logs-more-button {
	width: 2.75rem;
	padding: 0;
}

.logs-count {
	min-width: 1.25rem;
	height: 1.25rem;
	padding: 0 0.25rem;
	border-radius: 0.625rem;
	color: #fff;
	background: var(--casa-primary, #3273dc);
	font-size: 0.75rem;
	font-weight: 600;
	line-height: 1.25rem;
	text-align: center;
}

.logs-chips {
	flex-wrap: wrap;
	gap: 0.375rem;
}

.logs-chip {
	display: inline-flex;
	align-items: center;
	gap: 0.125rem;
	height: 1.75rem;
	padding: 0 0.25rem 0 0.625rem;
	border-radius: 0.875rem;
	color: inherit;
	background: var(--casa-selected);
	font-size: 0.75rem;
	font-weight: 600;

	button {
		display: inline-flex;
		padding: 0;
		border: 0;
		color: inherit;
		background: none;
		cursor: pointer;
	}
}

@media (max-width: 768px) {
	.logs-phonebar,
	.logs-chips {
		display: flex;
	}

	.logs-toolbar {
		display: none;
	}
}

// the two sheets of a phone rise from the bottom of the page, over a veil
.logs-scrim {
	position: absolute;
	inset: 0;
	z-index: 20;
	background: rgb(0 0 0 / 40%);
}

.logs-sheet {
	position: absolute;
	right: 0;
	bottom: 0;
	left: 0;
	z-index: 21;
	display: flex;
	flex-direction: column;
	gap: 0.25rem;
	max-height: 85%;
	overflow-y: auto;
	padding: 0.5rem 1rem 1.25rem;
	border-top: 1px solid var(--casa-border);
	border-radius: 1.25rem 1.25rem 0 0;
	background: var(--casa-surface-card);
	box-shadow: 0 -4px 16px rgb(0 0 0 / 20%);

	hr {
		margin: 0.25rem 0;
		background: var(--casa-divider-soft);
	}
}

.logs-grab {
	align-self: center;
	width: 2.5rem;
	height: 0.25rem;
	margin: 0.25rem 0 0.5rem;
	border-radius: 0.125rem;
	background: var(--casa-border-strong);
}

.logs-sheet-row {
	display: flex;
	align-items: center;
	gap: 0.875rem;
	min-height: 3rem;
	padding: 0 0.25rem;
	border: 0;
	border-radius: 0.5rem;
	color: inherit;
	background: none;
	font: inherit;
	text-align: left;
	cursor: pointer;

	&:hover {
		background: var(--casa-hover-tint);
	}

	&.is-danger {
		color: var(--casa-text-danger);
	}
}

.logs-sheet-app {
	padding: 0.25rem 0.25rem 0;
	font-size: 0.75rem;
	color: var(--casa-text-hint);
}

.logs-sheet-field {
	display: flex;
	flex-direction: column;
	gap: 0.375rem;
	padding: 0.5rem 0.25rem;

	> span {
		font-size: 0.75rem;
		color: var(--casa-text-hint);
	}
}

// one choice among a few, all in sight: a segmented control
.logs-seg {
	display: flex;
	flex-wrap: wrap;
	overflow: hidden;
	border: 1px solid var(--casa-border);
	border-radius: 0.625rem;

	button {
		flex: 1 1 auto;
		min-height: 2.5rem;
		padding: 0 0.75rem;
		border: 0;
		color: inherit;
		background: none;
		font: inherit;
		font-size: 0.875rem;
		font-weight: 500;
		cursor: pointer;

		&[aria-checked='true'] {
			color: #fff;
			background: var(--casa-primary, #3273dc);
			font-weight: 600;
		}
	}
}

.logs-sheet-foot {
	display: flex;
	gap: 0.625rem;
	padding-top: 0.75rem;

	// two buttons sharing the line: Buefy's expanded is a whole line each
	> .button {
		flex: 1 1 0;
		width: auto;
		min-width: 0;
	}
}

.logs-cap,
.logs-note {
	font-size: 0.75rem;
	color: var(--casa-text-warning, #b26a00);
}

// the detail of an event: a card, one line per field
.logs-event {
	@extend %logs-card;

	display: grid;
	grid-template-columns: max-content 1fr;
	padding: 0.25rem 1rem;
	font-size: 0.875rem;

	dt,
	dd {
		padding: 0.5rem 0;
		border-top: 1px solid var(--casa-divider-soft);
	}

	dt:first-of-type,
	dt:first-of-type + dd {
		border-top: 0;
	}

	// no gap between the two columns: the rule above a line runs unbroken
	dt {
		padding-right: 0.75rem;
		color: var(--casa-text-hint);
	}

	dd {
		margin: 0;
		word-break: break-word;
	}
}
</style>

<style lang="scss">
// The modal the page opens in: as wide as the window allows, since a log line needs the room (Buefy's default is 640px).
.logs-modal {
	.animation-content {
		width: 100rem;
		max-width: calc(100vw - 2rem) !important;
	}

	.modal-card.logs-page {
		width: 100%;
		height: calc(100vh - 3rem);
		max-height: calc(100vh - 3rem);
	}
}
</style>
