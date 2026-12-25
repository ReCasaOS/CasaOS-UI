<template>
	<div class="fleet-backups">
		<div v-if="error" class="fleet-error" role="status">
			<span>{{ $t('The fleet could not be read.') }}</span>
			<button class="button is-small is-rounded ml-2" type="button" @click="retry">{{ $t('Retry') }}</button>
		</div>

		<template v-else-if="data">
			<div v-if="!data.notify" class="fleet-backups-notify" role="alert">
				<backup-mark :label="$t('No alert channel is set on the master: nothing will warn you.')" level="warning" />
				<span class="fleet-backups-notify-text">{{ $t('No alert channel is set on the master: nothing will warn you.') }}</span>
				<button class="button is-small is-rounded" type="button" @click="openAlerts">{{ $t('Set up alerts') }}</button>
			</div>

			<p v-if="!data.boxes.length" class="has-text-centered py-4 has-text-full-03">{{ $t('No box in the fleet yet') }}</p>

			<template v-else>
				<div :class="summaryClass" class="fleet-backups-summary" role="status">
					<backup-mark :label="summaryText" :level="summaryLevel" />
					<span class="has-text-weight-semibold">{{ summaryText }}</span>
				</div>

				<div class="fleet-backups-bar">
					<b-checkbox :model-value="allTicked" @update:model-value="tickAll"><span class="is-sr-only">{{ $t('Select all boxes') }}</span></b-checkbox>
					<span class="has-text-weight-semibold">{{ $t('{n} selected', { n: selectedRows.length }) }}</span>
					<span class="fleet-backups-bar-gap"></span>
					<b-button :disabled="!selectedRows.length || barBusy" rounded size="is-small" type="is-primary" @click="backupNow">{{ $t('Back up now') }}</b-button>
					<b-button :disabled="!selectedRows.length || barBusy" rounded size="is-small" @click="openSchedule">{{ $t('Schedule verification…') }}</b-button>
				</div>

				<div class="fleet-filters">
					<input v-model="search" :aria-label="$t('Search')" :placeholder="$t('Search')" class="input is-small fleet-search" type="search">
				</div>

				<!-- one card per box, the worst first; a box with a problem arrives open, on the whole width -->
				<div class="fleet-backups-cards">
					<b-loading :active="loading" :is-full-page="false" />

					<article v-for="row in sorted" :key="row.box_id" :aria-label="row.name" :class="{ 'is-open': isOpen(row), 'is-offline': !row.online, 'is-checked': isTicked(row), 'is-alert': levelOf(row) === 'danger' }" class="fleet-tcard">
						<header class="fleet-tcard-head">
							<b-checkbox :model-value="isTicked(row)" @update:model-value="tick(row, $event)"><span class="is-sr-only">{{ $t('Select {name}', { name: row.name }) }}</span></b-checkbox>
							<div class="fleet-tcard-title">
								<h4>{{ row.name }}</h4>
								<span v-if="!row.online || row.stale" :title="when(row.polled_at)" class="has-text-full-03 is-size-7">{{ readText(row) }}</span>
							</div>
							<span class="fleet-backups-state">
								<backup-mark :label="boxWord(row)" :level="levelOf(row)" />
								<span>{{ boxWord(row) }}</span>
							</span>
							<button :aria-expanded="isOpen(row)" :aria-label="$t('Details of {name}', { name: row.name })" class="fleet-fold fleet-backups-toggle" type="button" @click="toggle(row)"><fleet-icon :name="isOpen(row) ? 'down' : 'right'" /></button>
						</header>

						<div class="fleet-tiles is-three">
							<div class="fleet-tile is-low" data-tile="last-ok">
								<span class="fleet-tile-label">{{ $t('Last success') }}</span>
								<span v-if="lastOk(row)" :title="when(lastOk(row))" class="fleet-tile-value is-small">{{ age(lastOk(row)) }}</span>
								<span v-else class="fleet-tile-value is-small has-text-full-03">—</span>
							</div>
							<div class="fleet-tile is-low" data-tile="next">
								<span class="fleet-tile-label">{{ $t('Next backup') }}</span>
								<span v-if="next(row)" class="fleet-tile-value is-small">{{ when(next(row)) }}</span>
								<span v-else class="fleet-tile-value is-small has-text-full-03">—</span>
							</div>
							<div class="fleet-tile is-low" data-tile="verify">
								<span class="fleet-tile-label">{{ $t('Last verification') }}</span>
								<span v-if="lastVerify(row)" :title="when(lastVerify(row))" class="fleet-tile-value is-small">{{ age(lastVerify(row)) }}</span>
								<span v-else class="fleet-tile-value is-small has-text-full-03">—</span>
							</div>
						</div>

						<result-cell v-if="results[row.box_id]" :result="results[row.box_id]" class="fleet-backups-result" />

						<template v-if="isOpen(row)">
							<p v-if="row.error" class="fleet-backups-box-error">{{ row.error }}</p>
							<!-- no couples because nothing could be read is not "nothing is scheduled" -->
							<!-- an error first: an old box that cannot answer was never read either, and the error is the news -->
							<p v-if="!couples(row).length && row.error" class="fleet-backups-unread has-text-full-03">{{ $t('The backups of this box could not be read') }}</p>
							<p v-else-if="!couples(row).length && neverRead(row)" class="fleet-backups-unread has-text-full-03">{{ $t('Not read yet') }}</p>
							<p v-else-if="!couples(row).length" class="has-text-full-03">{{ $t('No backup is scheduled on this box') }}</p>
							<!-- each backup, an app to a destination, is a line of its own -->
							<div v-else class="fleet-backups-couples">
								<div v-for="c in couples(row)" :key="`${c.app}/${c.destination}`" class="fleet-backups-couple">
									<div>
										<span class="has-text-weight-semibold">{{ c.app }}</span>
										<span class="fleet-tile-sub">→ {{ c.destination }}</span>
									</div>
									<div>
										<div class="fleet-backups-state">
											<backup-mark :label="stateWord(c.state)" :level="calm(row, stateLevel(c.state))" />
											<span>{{ stateWord(c.state) }}</span>
											<b-tag v-if="c.running" size="is-small" type="is-info">{{ $t('Running') }}</b-tag>
										</div>
										<div v-if="c.last_error" class="fleet-backups-error">{{ c.last_error }}</div>
									</div>
									<div>
										<span class="fleet-tile-label">{{ $t('Last run') }}</span>
										<span v-if="c.last_run_at">{{ when(c.last_run_at) }} <span class="has-text-full-03">({{ age(c.last_run_at) }})</span></span>
										<span v-else class="has-text-full-03">—</span>
									</div>
									<div>
										<span class="fleet-tile-label">{{ $t('Next backup') }}</span>
										<span v-if="c.next_slot">{{ when(c.next_slot) }}</span>
										<span v-else class="has-text-full-03">—</span>
									</div>
									<div class="fleet-backups-verify">
										<span class="fleet-tile-label">{{ $t('Verification') }}</span>
										<div class="fleet-backups-state">
											<backup-mark :label="verifyWord(c)" :level="calm(row, verifyLevel(c))" />
											<span>{{ verifyWord(c) }}</span>
											<span v-if="c.verify && c.verify.at" class="has-text-full-03">({{ age(c.verify.at) }})</span>
										</div>
										<div v-if="c.verify && c.verify.error" class="fleet-backups-error">{{ c.verify.error }}</div>
										<div v-if="c.restic && c.restic_check" class="fleet-backups-state fleet-backups-check">
											<backup-mark :label="checkWord(c)" :level="calm(row, c.restic_check.ok ? 'ok' : 'danger')" />
											<span>{{ checkWord(c) }}</span>
											<span v-if="c.restic_check.at" class="has-text-full-03">({{ age(c.restic_check.at) }})</span>
										</div>
										<div v-if="c.restic_check && c.restic_check.error" class="fleet-backups-error">{{ c.restic_check.error }}</div>
									</div>
									<div class="fleet-backups-actions">
										<div class="fleet-backups-buttons">
											<b-button :aria-label="$t('Back up {app} to {destination}', c)" :disabled="coupleBusy(row, c)" rounded size="is-small" @click="backupOne(row, c)">{{ $t('Back up') }}</b-button>
											<b-button v-if="c.restic" :aria-label="$t('Check repository of {destination}', c)" :disabled="coupleBusy(row, c)" rounded size="is-small" @click="resticCheck(row, c)">{{ $t('Check repository') }}</b-button>
											<b-button v-else
												:aria-label="verifyLabel(c)"
												:disabled="!c.last_ok_stamp || coupleBusy(row, c)"
												:title="c.last_ok_stamp ? '' : noVerifyReason(c)"
												rounded
												size="is-small"
												@click="verifyCouple(row, c)">{{ $t('Verify') }}</b-button>
										</div>
										<result-cell :result="coupleResults[coupleKey(row, c)] || null" />
									</div>
								</div>
							</div>
						</template>
					</article>
				</div>
			</template>
		</template>
	</div>
</template>

<script>
import { createPoller } from '@/components/Stats/poller'
import { fleetApi } from '@/service/fleet'
import BackupMark from './BackupMark.vue'
import { ageText, boxLevel, couplesOf, lastOkOf, lastVerifyOf, nextOf, stateLevel, summaryOf, vouchedFor } from './backupsData'
import { actions, runBulk } from './bulk'
import FleetIcon from './FleetIcon.vue'
import { BACKUP_WORDS, VERIFY_WORDS } from './fleetWords'
import ResultCell from './ResultCell.vue'
import VerificationScheduleModal from './VerificationScheduleModal.vue'

const WORST_FIRST = { danger: 0, warning: 1, none: 2, ok: 3 }

export default {
	name: 'BackupsTab',
	components: { BackupMark, FleetIcon, ResultCell },
	data() {
		return {
			data: null,
			search: '',
			loading: true,
			error: false,
			// box id → its detail is open, once the owner chose; until then a box with a problem arrives open
			opened: {},
			now: new Date(),
			// the newest read: an older answer never replaces a newer one
			ticket: 0,
			// the ids of the ticked boxes
			ticked: [],
			// box id → { state, message }, the last grouped action's
			results: {},
			// "box/app/destination" → { state, message }, the last action on that couple
			coupleResults: {},
		}
	},
	computed: {
		summary() {
			return summaryOf(this.data?.boxes ?? [])
		},
		summaryLevel() {
			if (this.summary.allGreen) {
				return 'ok'
			}
			return this.summary.problems > 0 ? 'danger' : 'warning'
		},
		summaryClass() {
			return `is-${this.summaryLevel}`
		},
		summaryText() {
			const { allGreen, problems, offline, unknown } = this.summary
			if (allGreen) {
				return this.$t('Everything is green')
			}
			return [
				problems === 1 && this.$t('{n} problem', { n: 1 }),
				problems > 1 && this.$t('{n} problems', { n: problems }),
				offline && this.$t('{n} offline', { n: offline }),
				unknown && this.$t('{n} unknown', { n: unknown }),
			].filter(Boolean).join(', ')
		},
		// the ticked boxes as the list shows them now (a search hides the others), as the rows a grouped action takes
		selectedRows() {
			const ids = new Set(this.ticked)
			return this.sorted.filter(b => ids.has(b.box_id)).map(b => ({ key: b.box_id, id: b.box_id, name: b.name }))
		},
		allTicked() {
			const boxes = this.sorted
			return boxes.length > 0 && boxes.every(b => this.ticked.includes(b.box_id))
		},
		// a grouped action is out: its buttons wait for the answers
		barBusy() {
			return Object.values(this.results).some(r => r.state === 'running')
		},
		// the boxes in trouble first
		sorted() {
			const text = this.search.trim().toLowerCase()
			return (this.data?.boxes ?? []).filter(b => !text || b.name.toLowerCase().includes(text)).sort((a, b) => WORST_FIRST[boxLevel(a)] - WORST_FIRST[boxLevel(b)] || a.name.localeCompare(b.name))
		},
	},
	created() {
		this.poller = createPoller({ run: () => this.load(), intervalMs: 30000 })
	},
	mounted() {
		document.addEventListener('visibilitychange', this.onVisibility)
		this.poller.start()
	},
	beforeUnmount() {
		document.removeEventListener('visibilitychange', this.onVisibility)
		this.poller.stop()
		clearTimeout(this.refreshTimer)
	},
	methods: {
		stateLevel,
		onVisibility() {
			this.poller.visibilityChanged()
		},
		async load() {
			const ticket = ++this.ticket
			try {
				const res = await fleetApi.backups()
				const data = res?.data?.data
				if (!Array.isArray(data?.boxes)) {
					throw new TypeError('not a backups answer')
				}
				if (ticket === this.ticket) {
					this.data = data
					this.now = new Date()
					this.error = false
				}
			} catch {
				// including a 409: this node is not a master
				if (ticket === this.ticket) {
					this.error = true
				}
			}
			if (ticket === this.ticket) {
				this.loading = false
			}
		},
		isTicked(box) {
			return this.ticked.includes(box.box_id)
		},
		tick(box, on) {
			this.ticked = on ? [...this.ticked.filter(id => id !== box.box_id), box.box_id] : this.ticked.filter(id => id !== box.box_id)
		},
		tickAll(on) {
			const shown = this.sorted.map(b => b.box_id)
			this.ticked = on ? [...new Set([...this.ticked, ...shown])] : this.ticked.filter(id => !shown.includes(id))
		},
		coupleBusy(box, c) {
			return this.coupleResults[this.coupleKey(box, c)]?.state === 'running'
		},
		verifyLabel(c) {
			const label = this.$t('Verify {app} on {destination}', c)
			return c.last_ok_stamp ? label : `${label}. ${this.noVerifyReason(c)}`
		},
		// why a couple without a last good stamp cannot be verified: it never succeeded, or the box no longer lists its runs
		noVerifyReason(c) {
			return this.$t(c.state === 'never' ? 'Nothing to verify yet: no backup has succeeded' : 'No run of it is left in the log of the box')
		},
		// a box the master cannot vouch for is never green, whatever its last snapshot said
		calm(box, level) {
			return vouchedFor(box) ? level : 'none'
		},
		coupleKey: (box, c) => `${box.box_id}/${c.app}/${c.destination}`,
		// the box answers at once and runs on: read again a moment later
		refreshSoon() {
			clearTimeout(this.refreshTimer)
			this.refreshTimer = setTimeout(() => this.poller.now(), 3000)
		},
		// One call per row, a result per row, kept in `store` under the row's key.
		async act(call, rows, store, keep = false) {
			// a second click while the first is out neither posts again nor overwrites its result
			if (rows.some(r => this[store][r.key]?.state === 'running')) {
				return
			}
			const running = Object.fromEntries(rows.map(r => [r.key, { state: 'running', message: '' }]))
			this[store] = keep ? { ...this[store], ...running } : running
			const done = await runBulk(rows, call)
			this[store] = { ...this[store], ...Object.fromEntries(done) }
			this.refreshSoon()
		},
		backupNow() {
			if (this.barBusy) {
				return
			}
			return this.act(actions.box.backupNow, this.selectedRows, 'results')
		},
		couple(box, c, call) {
			return this.act(call, [{ key: this.coupleKey(box, c), id: box.box_id }], 'coupleResults', true)
		},
		backupOne(box, c) {
			return this.couple(box, c, row => actions.box.backupOne(row, { app: c.app, destination: c.destination }))
		},
		verifyCouple(box, c) {
			return this.couple(box, c, row => actions.box.verifyCouple(row, { app: c.app, destination: c.destination, stamp: c.last_ok_stamp }))
		},
		resticCheck(box, c) {
			return this.couple(box, c, row => actions.box.resticCheck(row, { destination: c.destination }))
		},
		openSchedule() {
			const rows = this.selectedRows
			// start from the boxes' schedule when the ticked boxes that have one agree; otherwise from the defaults, and say so
			const own = (this.data?.boxes ?? []).filter(b => b.verification_schedule && rows.some(r => r.id === b.box_id)).map(b => b.verification_schedule)
			const same = own.every(s => s.enabled === own[0].enabled && s.every_days === own[0].every_days && s.at === own[0].at)
			this.$buefy.modal.open({
				component: VerificationScheduleModal,
				props: { rows, current: same ? own[0] ?? null : null, differ: !same, afterApply: () => this.refreshSoon() },
				hasModalCard: true,
				trapFocus: true,
				canCancel: ['escape'],
				scroll: 'keep',
				animation: 'zoom-in',
			})
		},
		// the box has never been read: no couples because there was nothing to read from
		neverRead(box) {
			return !box.polled_at || new Date(box.polled_at).getFullYear() < 2000
		},
		retry() {
			this.loading = true
			this.error = false
			this.poller.now()
		},
		// The alerts settings are a modal of the top bar's menu; open the same one from here.
		openAlerts() {
			return import('../settings/AlertsModal.vue').then(({ default: AlertsModal }) => {
				this.$buefy.modal.open({ component: AlertsModal, hasModalCard: true, trapFocus: true, canCancel: ['escape'], scroll: 'keep', animation: 'zoom-in' })
			})
		},
		isOpen(box) {
			return this.opened[box.box_id] ?? boxLevel(box) === 'danger'
		},
		toggle(box) {
			this.opened[box.box_id] = !this.isOpen(box)
		},
		couples: couplesOf,
		lastOk: lastOkOf,
		next: nextOf,
		lastVerify: lastVerifyOf,
		levelOf: boxLevel,
		age(iso) {
			return ageText(iso, this.now, (key, params) => this.$t(key, params))
		},
		when(iso) {
			const date = iso ? new Date(iso) : null
			return date && date.getFullYear() >= 2000 ? date.toLocaleString() : ''
		},
		readText(box) {
			return box.polled_at ? this.$t('Last read {age}', { age: this.age(box.polled_at) }) : this.$t('Never read')
		},
		stateWord(state) {
			return this.$t(BACKUP_WORDS[state] ?? BACKUP_WORDS.unknown)
		},
		// the box's state in one word; a box that cannot be vouched for says so instead of its last state
		boxWord(box) {
			if (!box.online) {
				return this.$t('Offline')
			}
			if (box.stale) {
				return this.$t('Out of date')
			}
			const level = boxLevel(box)
			if (level === 'ok') {
				return this.stateWord('ok')
			}
			if (level === 'danger') {
				// danger without a failed state is a failed verification
				return box.state === 'failed' ? this.stateWord('failed') : this.$t('Verification failed')
			}
			// a state that says ok on a box that is not green is not a reason to look away
			return this.stateWord(box.state === 'ok' ? 'unknown' : box.state)
		},
		verifyWord(couple) {
			return this.$t(VERIFY_WORDS[couple.verify?.state] ?? VERIFY_WORDS.unknown)
		},
		// only a passed verification is green; running, not_verifiable, none and unknown are grey
		verifyLevel(couple) {
			const state = couple.verify?.state
			if (state === 'passed') {
				return 'ok'
			}
			return state === 'failed' ? 'danger' : 'none'
		},
		checkWord(couple) {
			return this.$t('Integrity check: {result}', { result: couple.restic_check.ok ? this.$t('Passed') : this.$t('Failed') })
		},
	},
}
</script>

<style lang="scss" scoped>
.fleet-backups-notify,
.fleet-backups-summary {
	display: flex;
	flex-wrap: wrap;
	gap: 0.5rem 0.75rem;
	align-items: center;
	margin-bottom: 0.75rem;
	padding: 0.625rem 0.875rem;
	border: 1px solid rgba(255, 255, 255, 0.14);
	border-radius: 0.875rem;
	background: rgba(255, 255, 255, 0.06);
}

.fleet-backups-notify {
	border-color: #ffb44c;
}

.fleet-backups-notify-text {
	flex: 1 1 14rem;
}

.fleet-backups-bar {
	display: flex;
	flex-wrap: wrap;
	gap: 0.5rem;
	align-items: center;
	margin-bottom: 0.5rem;
}

.fleet-backups-bar-gap {
	flex: 1 1 auto;
}

.fleet-backups-buttons {
	display: flex;
	flex-wrap: wrap;
	gap: 0.375rem;
}

// a refusal names an app and a reason: let it wrap
.fleet-backups-actions :deep(.fleet-result),
.fleet-backups-result :deep(.fleet-result) {
	white-space: normal;
}

.fleet-backups-summary {
	&.is-ok {
		border-color: #3dd26b;
	}

	&.is-danger {
		border-color: #f14668;
	}

	&.is-warning {
		border-color: #ffb44c;
	}
}

.fleet-backups-cards {
	position: relative;
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(min(100%, 26rem), 1fr));
	gap: 0.75rem;
	align-items: start;
	min-height: 6rem;

	// an open box takes the whole width: its backups are lines to read across
	.is-open {
		grid-column: 1 / -1;
	}
}

.fleet-backups-state {
	display: flex;
	flex-wrap: wrap;
	gap: 0.375rem;
	align-items: center;
}

.fleet-backups-error,
.fleet-backups-box-error {
	margin-top: 0.25rem;
	color: #f14668;
	overflow-wrap: anywhere;
}

.fleet-backups-couples {
	display: flex;
	flex-direction: column;
	gap: 0.5rem;
}

// the cells fall under one another on a narrow window, each under its own word
.fleet-backups-couple {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
	gap: 0.5rem 1rem;
	align-items: start;
	padding: 0.625rem 0.75rem;
	border-radius: 0.625rem;
	background: rgba(255, 255, 255, 0.05);
	font-size: 0.8125rem;

	> div {
		display: flex;
		flex-direction: column;
		gap: 0.125rem;
		min-width: 0;
	}

	.fleet-backups-state {
		flex-direction: row;
	}
}
</style>
