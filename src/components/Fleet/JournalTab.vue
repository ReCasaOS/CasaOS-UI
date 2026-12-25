<template>
	<div class="fleet-journal">
		<div class="fleet-filters">
			<div class="select is-small">
				<select v-model="box" :aria-label="$t('Box')" class="fleet-journal-filter" @change="changeBox">
					<option value="">{{ $t('All boxes') }}</option>
					<option v-for="b in boxOptions" :key="b.id" :value="b.id">{{ b.name }}</option>
				</select>
			</div>
		</div>

		<div v-if="error" class="fleet-error" role="status">
			<span>{{ $t('The journal could not be read.') }}</span>
			<button class="button is-small is-rounded ml-2" type="button" @click="retry">{{ $t('Retry') }}</button>
		</div>

		<div v-else :aria-busy="loading" class="fleet-list is-cards">
			<b-loading :active="loading && !entries.length" :is-full-page="false" />
			<p v-if="!loading && !entries.length" class="fleet-journal-empty has-text-centered has-text-full-03">{{ $t('Nothing in the journal yet: boxes going offline or coming back, and the actions launched from here, will be listed here.') }}</p>
			<section v-for="day in days" :key="day.key" class="fleet-group">
				<div class="fleet-group-head">
					<h4>{{ dayLabel(day.key) }}</h4>
				</div>
				<ul class="fleet-journal-lines">
					<li v-for="e in day.entries" :key="e.id" class="fleet-journal-line">
						<span :class="e.line.tone && `is-${e.line.tone}`" aria-hidden="true" class="fleet-journal-icon">
							<b-icon :icon="e.line.icon" size="is-small" />
						</span>
						<span class="fleet-journal-text">
							{{ e.line.text }}
							<span v-if="e.line.result" :class="e.line.tone && `is-${e.line.tone}`" class="fleet-journal-result">{{ e.line.result }}</span>
						</span>
						<span class="fleet-journal-box">{{ e.name || '—' }}</span>
						<time :datetime="e.at" class="fleet-journal-time">{{ timeOf(e.at) }}</time>
					</li>
				</ul>
			</section>
		</div>

		<div v-if="more && !error" class="has-text-centered mt-3">
			<b-button :loading="loadingMore" rounded size="is-small" @click="loadMore">{{ $t('Load more') }}</b-button>
		</div>
	</div>
</template>

<script>
import { createPoller } from '@/components/Stats/poller'
import { fleetApi } from '@/service/fleet'
import { listBoxes } from './fleetLoader'
import { byDay, dayLabel, lineOf, merge } from './journalData'

const PAGE = 50

export default {
	name: 'JournalTab',
	data() {
		return {
			entries: [],
			more: false,
			loading: true,
			loadingMore: false,
			error: false,
			// '' for every box, else a box id
			box: '',
			// the master's boxes now, for the filter
			boxes: [],
			now: new Date(),
			// the newest read: an older answer never replaces a newer one
			ticket: 0,
		}
	},
	computed: {
		lines() {
			return this.entries.map(e => ({ ...e, line: lineOf(e, this.t) }))
		},
		days() {
			return byDay(this.lines)
		},
		// the boxes there are, and the ones that are gone but still named in the lines read
		boxOptions() {
			const named = new Map(this.boxes.map(b => [b.id, b.name]))
			for (const e of this.entries) {
				if (e.box && e.name && !named.has(e.box)) {
					named.set(e.box, e.name)
				}
			}
			return [...named].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name))
		},
		locale() {
			return String(this.$i18n?.locale ?? '').replace('_', '-') || undefined
		},
	},
	created() {
		this.poller = createPoller({ run: () => this.load(), intervalMs: 30000 })
	},
	mounted() {
		document.addEventListener('visibilitychange', this.onVisibility)
		this.poller.start()
		listBoxes().then((boxes) => {
			this.boxes = boxes
		}).catch(() => {})
	},
	beforeUnmount() {
		document.removeEventListener('visibilitychange', this.onVisibility)
		this.poller.stop()
	},
	methods: {
		t(key, params) {
			return this.$t(key, params)
		},
		onVisibility() {
			this.poller.visibilityChanged()
		},
		params(before) {
			return { limit: PAGE, ...(before ? { before } : {}), ...(this.box ? { box: this.box } : {}) }
		},
		// The newest page, merged into what is shown: a page loaded with "Load more" stays.
		async load() {
			const ticket = ++this.ticket
			try {
				const data = (await fleetApi.journal(this.params()))?.data?.data
				if (!Array.isArray(data?.entries)) {
					throw new TypeError('not a journal answer')
				}
				if (ticket === this.ticket) {
					if (!this.entries.length) {
						this.more = Boolean(data.more)
					}
					this.entries = merge(this.entries, data.entries)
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
		async loadMore() {
			const last = this.entries.at(-1)
			if (!last || this.loadingMore) {
				return
			}
			const ticket = this.ticket
			this.loadingMore = true
			try {
				const data = (await fleetApi.journal(this.params(last.id)))?.data?.data
				if (ticket === this.ticket && Array.isArray(data?.entries)) {
					this.entries = merge(this.entries, data.entries)
					this.more = Boolean(data.more)
				}
			} catch {
				// the button stays: another click tries again
			}
			this.loadingMore = false
		},
		changeBox() {
			this.ticket++
			this.entries = []
			this.more = false
			this.loading = true
			this.poller.now()
		},
		retry() {
			this.loading = true
			this.error = false
			this.poller.now()
		},
		dayLabel(key) {
			return dayLabel(key, this.now, this.t, this.locale)
		},
		timeOf(iso) {
			return new Date(iso).toLocaleTimeString(this.locale, { hour: '2-digit', minute: '2-digit' })
		},
	},
}
</script>

<style lang="scss" scoped>
// a weekday is lowercase in French
.fleet-group-head h4::first-letter {
	text-transform: uppercase;
}

.fleet-journal-empty {
	padding: 2rem 1.25rem;
}

.fleet-journal-lines {
	display: flex;
	flex-direction: column;
	gap: 0.375rem;
	margin: 0;
	padding: 0.5rem 0 0;
	list-style: none;
}

.fleet-journal-line {
	display: flex;
	flex-wrap: wrap;
	gap: 0.25rem 0.75rem;
	align-items: center;
	min-height: 3rem;
	padding: 0.375rem 1rem 0.375rem 0.75rem;
	border: 1px solid rgba(255, 255, 255, 0.14);
	border-radius: 0.875rem;
	background: rgba(255, 255, 255, 0.06);
}

.fleet-journal-icon {
	display: inline-flex;
	flex: none;
	align-items: center;
	justify-content: center;
	width: 2rem;
	height: 2rem;
	border-radius: 0.625rem;
	background: rgba(127, 127, 127, 0.14);

	&.is-danger {
		background: rgba(241, 70, 104, 0.2);
		color: #f14668;
	}

	&.is-success {
		background: rgba(61, 210, 107, 0.18);
		color: #3dd26b;
	}
}

.fleet-journal-text {
	flex: 1 1 14rem;
	min-width: 0;
	overflow-wrap: anywhere;
}

.fleet-journal-result {
	margin-left: 0.375rem;
	font-size: 0.8125rem;
	font-weight: 600;

	&.is-danger {
		color: #f14668;
	}

	&.is-success {
		color: #3dd26b;
	}
}

.fleet-journal-box {
	flex: 0 1 10rem;
	min-width: 0;
	font-weight: 600;
	overflow-wrap: anywhere;
}

.fleet-journal-time {
	flex: none;
	min-width: 3.5rem;
	font-size: 0.8125rem;
	text-align: right;
	opacity: 0.75;
}
</style>
