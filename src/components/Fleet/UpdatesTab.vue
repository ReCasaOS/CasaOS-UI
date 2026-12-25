<template>
	<div class="fleet-updates">
		<div v-if="error" class="fleet-error" role="status">
			<span>{{ $t('The fleet could not be read.') }}</span>
			<button class="button is-small is-rounded ml-2" type="button" @click="retry">{{ $t('Retry') }}</button>
		</div>

		<template v-else>
			<div class="fleet-toolbar">
				<span class="fleet-toolbar-gap"></span>
				<b-button :disabled="!releases.length" rounded size="is-small" type="is-primary" @click="confirmRelease">{{ $t('Update ReCasaOS') }} ({{ releases.length }})</b-button>
				<b-button :disabled="!selected.length" rounded size="is-small" @click="confirmPackages">{{ $t('Update packages') }} ({{ selected.length }})</b-button>
				<b-button :disabled="!withApps.length" rounded size="is-small" @click="confirmApps">{{ $t('Update apps') }} ({{ withApps.length }})</b-button>
			</div>

			<div class="fleet-filters">
				<b-checkbox :disabled="!actionableOf(sorted).length" :model-value="allChecked(sorted)" @update:model-value="toggleAll(sorted)">{{ $t('Select all') }}</b-checkbox>
				<span class="fleet-toolbar-gap"></span>
				<input v-model="search" :aria-label="$t('Search')" :placeholder="$t('Search')" class="input is-small fleet-search" type="search">
			</div>

			<!-- one card per box; its four tiles are what the box has to update, its result is read in its head -->
			<div class="fleet-cards is-list">
				<b-loading :active="loading && !rows.length" :is-full-page="false" />

				<article v-for="row in sorted" :key="row.key" :aria-label="row.name" :class="{ 'is-offline': !row.online, 'is-checked': isChecked(row) }" class="fleet-tcard">
					<header class="fleet-tcard-head">
						<b-checkbox :aria-label="row.name" :disabled="!row.actionable" :model-value="isChecked(row)" @update:model-value="toggle(row)" />
						<h4>{{ row.name }}</h4>
						<span :class="row.online ? 'is-online' : 'is-offline'" aria-hidden="true" class="fleet-dot"></span>
						<span class="is-size-7">{{ row.online ? $t('Online') : $t('Offline') }}</span>
						<span class="fleet-toolbar-gap"></span>
						<span class="fleet-row-result"><result-cell :result="results[row.key] || null" /></span>
					</header>

					<div class="fleet-tiles">
						<div class="fleet-tile is-low" data-tile="release">
							<span class="fleet-tile-label">{{ $t('ReCasaOS') }}</span>
							<span v-if="isUpdating(row)" class="fleet-tile-value is-small">{{ $t('Updating…') }}</span>
							<template v-else-if="row.current">
								<span class="fleet-tile-value is-small">{{ row.current }}<template v-if="row.available && row.latest"> → {{ row.latest }}</template></span>
								<span v-if="row.available && row.latest" class="fleet-tile-chips"><b-tag size="is-small" type="is-info">{{ $t('Update ready') }}</b-tag></span>
							</template>
							<span v-else class="fleet-tile-value is-small has-text-full-03">{{ blank(row, 'version') }}</span>
							<span v-if="row.self" class="fleet-tile-sub">{{ $t('Update the master from its own settings') }}</span>
							<!-- an offline box: its update can wait for it -->
							<template v-else-if="waiting[row.id]">
								<span class="fleet-tile-sub fleet-waiting">{{ $t('Update waiting for the box, until {date}', { date: untilText(waiting[row.id]) }) }}</span>
								<span><b-button rounded size="is-small" @click="cancelWaiting(row)">{{ $t('Cancel') }}</b-button></span>
							</template>
							<span v-else-if="canWait && !row.online"><b-button rounded size="is-small" @click="confirmWait(row)">{{ $t('Update when it is back') }}</b-button></span>
						</div>

						<div class="fleet-tile is-low" data-tile="auto">
							<span class="fleet-tile-label">{{ $t('Automatic updates') }}</span>
							<span :class="{ 'has-text-full-03': !autoWord(row) }" class="fleet-tile-value is-small">{{ autoWord(row) || blank(row, 'autoupdate') }}</span>
						</div>

						<div class="fleet-tile is-low" data-tile="apps">
							<span class="fleet-tile-label">{{ $t('Applications') }}</span>
							<span v-if="appRuns[row.id]" class="fleet-tile-value is-small">{{ runText(appRuns[row.id]) }}</span>
							<span v-else-if="row.appUpdates === 1" class="fleet-tile-value is-small">{{ $t('{n} app to update', { n: 1 }) }}</span>
							<span v-else-if="row.appUpdates > 1" class="fleet-tile-value is-small">{{ $t('{n} apps to update', { n: row.appUpdates }) }}</span>
							<span v-else class="fleet-tile-value is-small has-text-full-03">{{ blank(row, 'grid') }}</span>
						</div>

						<div class="fleet-tile is-low" data-tile="packages">
							<span class="fleet-tile-label">{{ $t('System packages') }}</span>
							<!-- read on demand: the route runs apt-get update on the box -->
							<span v-if="!packagesText(row)"><b-button :disabled="!row.online" :loading="packages[row.id]?.checking === true" rounded size="is-small" @click="checkPackages(row)">{{ $t('Check') }}</b-button></span>
							<span v-else class="fleet-tile-value is-small">{{ packagesText(row) }}</span>
						</div>
					</div>
				</article>
			</div>
		</template>
	</div>
</template>

<script>
import escape from 'lodash/escape'
import { fleetApi } from '@/service/fleet'
import { actions, followAppUpdates, followPackages } from './bulk'
import { packagesView, updatesRow } from './fleetData'
import { ask } from './fleetLoader'
import { AUTO_WORDS } from './fleetWords'
import ResultCell from './ResultCell.vue'
import tabMixin from './tabMixin'

export default {
	name: 'UpdatesTab',
	components: { ResultCell },
	mixins: [tabMixin],
	data() {
		return {
			sources: ['version', 'autoupdate', 'grid'],
			intervalMs: 30000,
			actions,
			search: '',
			// box id → the version it had when its update was launched: "Updating…" until it answers another
			updating: {},
			// box id → { checking } | { count } | { error } | the update's status { state, error }
			packages: {},
			// box id → the run of its app updates, or { state, error }
			appRuns: {},
			// box id → its update that waits for it { id, expires }
			waiting: {},
			// false on a master whose core has no waiting actions: the button is not shown
			canWait: false,
			waitingTicket: 0,
		}
	},
	computed: {
		sorted() {
			const text = this.search.trim().toLowerCase()
			return this.rows.filter(r => !text || r.name.toLowerCase().includes(text)).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true }))
		},
		// the master's own box is updated from its own settings; a box that is current has nothing to take
		releases() {
			return this.selected.filter(r => !r.self && r.available)
		},
		withApps() {
			return this.selected.filter(r => r.appIds.length > 0)
		},
	},
	watch: {
		// a box the search hides is no longer checked: a grouped action never reaches a row that is not on screen
		search() {
			const shown = new Set(this.sorted.map(r => r.key))
			this.checkedRows = this.checkedRows.filter(r => shown.has(r.key))
		},
		// a box back with another version is no longer updating
		rows(rows) {
			for (const row of rows) {
				if (this.updating[row.id] !== undefined && row.online && row.current && row.current !== this.updating[row.id]) {
					delete this.updating[row.id]
				}
			}
		},
	},
	// the followers stop with the tab: a tab switch unmounts it
	beforeUnmount() {
		this.gone = true
	},
	methods: {
		build(box, answers) {
			return { ...updatesRow(box, answers), actionable: box.online === true }
		},
		isUpdating(row) {
			return this.updating[row.id] !== undefined
		},
		// the updates that wait are read with the boxes, at every pass: one that left or expired is no longer said waiting
		load() {
			return Promise.all([tabMixin.methods.load.call(this), this.loadWaiting()])
		},
		async loadWaiting() {
			const ticket = ++this.waitingTicket // the newest read wins: an older answer never replaces it
			let list = null
			try {
				list = (await fleetApi.waiting()).data?.data?.waiting ?? []
			} catch {
				// a master whose core has no waiting actions
			}
			if (ticket !== this.waitingTicket) {
				return
			}
			this.canWait = list !== null
			this.waiting = Object.fromEntries((list ?? []).filter(w => w.method === 'POST' && w.path === '/v1/sys/update').map(w => [w.box, w]))
		},
		untilText(w) {
			return new Date(w.expires).toLocaleDateString(String(this.$i18n?.locale ?? '').replace('_', '-') || undefined, { day: 'numeric', month: 'long' })
		},
		confirmWait(row) {
			this.confirm(
				this.$t('Update {name} when it is back?', { name: row.name }),
				this.$t('The update starts by itself when the box reaches the master again, even days from now. It waits 7 days, then it is dropped. You can cancel it here until then.'),
				this.$t('Update when it is back'),
				async () => {
					try {
						await fleetApi.wait(row.id, 'POST', '/v1/sys/update')
						this.results[row.key] = null
					} catch (e) {
						this.results[row.key] = { state: 'failed', message: e?.response?.data?.message || e?.message || '' }
					}
					this.poller.now()
				},
			)
		},
		async cancelWaiting(row) {
			try {
				await fleetApi.cancelWaiting(this.waiting[row.id].id)
			} catch {
				// it left or expired meanwhile: the list read below says so
			}
			await this.loadWaiting()
		},
		autoWord(row) {
			return AUTO_WORDS[row.autoState] ? this.$t(AUTO_WORDS[row.autoState]) : ''
		},
		// what the packages cell says, or nothing while the Check button is the cell
		packagesText(row) {
			const p = this.packages[row.id]
			if (!p || p.checking) {
				return ''
			}
			if (p.state) {
				switch (p.state) {
					case 'succeeded':
						return this.$t('Up to date')
					case 'failed':
						return this.$t('Failed: {error}', { error: p.error || '' })
					case 'offline':
						return this.$t('Box offline')
					default:
						return this.$t('Updating…')
				}
			}
			if (p.error) {
				return p.error === 'offline' ? this.$t('Box offline') : this.$t('Could not be read')
			}
			if (p.supported === false) {
				return p.reason ? this.$t('Not supported: {reason}', { reason: p.reason }) : this.$t('Not supported here')
			}
			return p.count === 0 ? this.$t('Up to date') : this.$t('{count} packages pending', { count: p.count })
		},
		async checkPackages(row) {
			this.packages[row.id] = { checking: true }
			this.packages[row.id] = packagesView(await ask({ id: row.id, online: row.online }, 'packages'))
		},
		// updated/total, the names that failed, an ellipsis while the run goes on
		runText(run) {
			if (run.state) {
				return run.state === 'offline' ? this.$t('Box offline') : this.$t('Failed: {error}', { error: run.error || '' })
			}
			const apps = Array.isArray(run.apps) ? run.apps : []
			const failed = apps.filter(a => a?.state === 'failed').map(a => String(a.id))
			let text = `${apps.filter(a => a?.state === 'updated').length}/${apps.length}`
			if (failed.length) {
				text += ` — ${this.$t('Failed: {error}', { error: failed.join(', ') })}`
			}
			return run.finished_at ? text : `${text} …`
		},
		confirm(title, message, confirmText, onConfirm) {
			this.$buefy.dialog.confirm({ title, message: escape(message), confirmText, cancelText: this.$t('Cancel'), type: 'is-warning', hasIcon: true, onConfirm })
		},
		confirmRelease() {
			this.confirm(
				this.$t('Update ReCasaOS on {count} boxes?', { count: this.releases.length }),
				this.$t('Each box goes offline for a few minutes and comes back with its new version.'),
				this.$t('Update'),
				async () => {
					const rows = this.releases
					const done = await this.act(this.actions.box.update, rows)
					rows.filter(r => done.get(r.key)?.state === 'done').forEach((r) => {
						this.updating[r.id] = r.current
					})
				},
			)
		},
		confirmPackages() {
			this.confirm(
				this.$t('Update the system packages on {count} boxes?', { count: this.selected.length }),
				this.$t('Docker is left out, as on a box.'),
				this.$t('Update packages'),
				async () => {
					const rows = this.selected
					// the core runs its checks before it answers: a start the relay gave up on (504) may be running,
					// and the status route says whether it is
					const late = new Set()
					const call = row => this.actions.box.packages(row).catch((e) => {
						if (e?.response?.status === 504) {
							late.add(row.key)
						}
						throw e
					})
					const done = await this.act(call, rows)
					rows.filter(r => done.get(r.key)?.state === 'done' || late.has(r.key)).forEach((r) => {
						this.packages[r.id] = { state: 'running' }
						if (late.has(r.key)) {
							this.results[r.key] = { state: 'running', message: '' }
						}
						followPackages(r.id, (status) => {
							this.packages[r.id] = status
						}, () => !this.gone).then((last) => {
							if (last.state === 'idle') {
								delete this.packages[r.id]
							}
							if (late.has(r.key)) {
								this.results[r.key] = last.state === 'succeeded'
									? { state: 'done', message: '' }
									: { state: last.state === 'offline' ? 'offline' : 'failed', message: last.error || '504' }
							}
						})
					})
				},
			)
		},
		confirmApps() {
			this.confirm(
				this.$t('Update the apps on {count} boxes?', { count: this.withApps.length }),
				'',
				this.$t('Update apps'),
				async () => {
					const rows = this.withApps
					const done = await this.act(row => this.actions.box.apps(row, row.appIds), rows)
					rows.filter(r => done.get(r.key)?.state === 'done').forEach((r) => {
						followAppUpdates(r.id, (run) => {
							this.appRuns[r.id] = run
						}, () => !this.gone)
					})
				},
			)
		},
	},
}
</script>
