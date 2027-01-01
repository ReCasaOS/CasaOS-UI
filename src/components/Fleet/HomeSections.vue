<template>
	<div v-if="sections.length" class="fleet-home has-text-left">
		<p v-if="error" class="fleet-home-note mb-4" role="status">
			{{ $t('The fleet could not be read.') }}
			<button class="fleet-home-link" type="button" @click="poller.now()">{{ $t('Retry') }}</button>
		</p>

		<section v-for="box in sections" :key="box.id" :aria-label="box.name" :data-fleet-box="box.id" class="fleet-home-box">
			<div class="fleet-home-head">
				<button :aria-controls="`fleet-home-${box.id}`" :aria-expanded="String(!folded.includes(box.id))" class="fleet-home-toggle" type="button" @click="fold(box.id)">
					<b-icon :icon="folded.includes(box.id) ? 'chevron-right' : 'chevron-down'" />
					<span class="fleet-home-name">{{ box.name }}</span>
					<span :class="`is-${box.state}`" aria-hidden="true" class="fleet-home-dot"></span>
					<span class="fleet-home-facts">{{ facts(box) }}</span>
				</button>
				<!-- a box added without its address: its apps are listed, and open once it has one; a pencil corrects it later -->
				<button v-if="box.state !== 'offline'" :aria-label="$t('Address of the dashboard of {name}', { name: box.name })" :title="box.address" class="fleet-home-link" data-set-address type="button" @click="askAddress(box)">
					<b-icon v-if="box.address" icon="pencil-outline" size="is-small" />
					<template v-else>{{ $t('Set its address') }}</template>
				</button>
			</div>

			<div v-show="!folded.includes(box.id)" :id="`fleet-home-${box.id}`">
				<p v-if="box.state === 'online' && !box.tiles.length" class="fleet-home-note">{{ $t('No app') }}</p>
				<div v-else class="fleet-home-tiles">
					<!-- a link when there is something to open; no Referer, as the box's own cards open theirs (CasaOS#202) -->
					<component :is="tile.url ? 'a' : 'div'" v-for="tile in box.tiles" :key="tile.key" :data-tile="tile.key" class="common-card app-card is-compact is-flex is-align-items-center"
						v-bind="tile.url ? { href: tile.url, target: '_blank', rel: 'noopener noreferrer' } : {}">
						<div class="blur-background"></div>
						<div class="cards-content">
							<div class="img-c is-flex">
								<div class="is-flex">
									<span v-if="tile.kind === 'vm'" aria-hidden="true" class="fleet-home-vm">VM</span>
									<b-image v-else :class="tile.state === 'running' ? 'start' : 'stop'" :src="tile.icon || $asset('/img/app/default.svg')" :src-fallback="$asset('/img/app/default.svg')" alt="" class="is-64x64" />
								</div>
								<div class="app-text">
									<p :title="tile.title" class="one-line">{{ tile.title }}</p>
									<p class="one-line app-state"><span :class="tile.state === 'running' ? 'is-running' : 'is-stopped'" class="state-dot"></span> {{ stateWord(tile) }}</p>
								</div>
							</div>
						</div>
					</component>
				</div>
			</div>
		</section>
	</div>
</template>

<script>
import escape from 'lodash/escape'
import { createPoller } from '@/components/Stats/poller'
import events from '@/events/events'
import { fleetApi } from '@/service/fleet'
import { ask, readFleet } from './fleetLoader'
import { STATE_WORDS, VM_STATE_WORDS } from './fleetWords'
import { boxSection, otherBoxes } from './homeBoxes'

// slower than the Fleet page: the home stays open all day, and every read of an app grid costs its box (CasaOS#223)
const INTERVAL_MS = 30000
const FOLDED_KEY = 'fleet-home-folded'

function readFolded() {
	try {
		const ids = JSON.parse(localStorage.getItem(FOLDED_KEY))
		return Array.isArray(ids) ? ids : []
	} catch {
		return []
	}
}

// The other boxes of the fleet on the home page of a master (CasaOS#425): their apps and virtual machines, to see and to
// open. Start, stop and update stay on the Fleet page. The boxes are read through the relay, which is the owner's: the
// home draws this for who may write, once the setting is on.
export default {
	name: 'FleetHomeSections',
	data() {
		return { sections: [], error: false, folded: readFolded() }
	},
	created() {
		// not a master: nothing is asked until the role changes. `changes` counts those, for an answer older than the last one
		this.asleep = false
		this.changes = 0
		this.poller = createPoller({ run: () => this.asleep ? null : this.load(), intervalMs: INTERVAL_MS })
	},
	mounted() {
		document.addEventListener('visibilitychange', this.poller.visibilityChanged)
		this.$EventBus.$on(events.FLEET_CHANGED, this.roleChanged)
		this.poller.start()
	},
	beforeUnmount() {
		document.removeEventListener('visibilitychange', this.poller.visibilityChanged)
		this.$EventBus.$off(events.FLEET_CHANGED, this.roleChanged)
		this.poller.stop()
	},
	methods: {
		roleChanged() {
			this.changes++
			this.asleep = false
			this.poller.now()
		},
		// The list of boxes, then each box as soon as it has answered: a slow one holds up its own section only.
		async load() {
			const changes = this.changes
			let boxes
			try {
				const fleet = await readFleet()
				boxes = otherBoxes(fleet)
				this.error = false
				this.asleep = fleet?.role !== 'master' && changes === this.changes
			} catch {
				this.error = true
				return
			}
			this.sections = boxes.map(box => boxSection(box, null, this.sections.find(section => section.id === box.id)))
			await Promise.all(boxes.map(async (box) => {
				const [grid, vms] = await Promise.all([ask(box, 'grid'), ask(box, 'vms')])
				const read = boxSection(box, { grid, vms }, null, this.$store.state.existingAppsSwitch !== false)
				this.sections = this.sections.map(section => section.id === box.id ? read : section)
			}))
		},
		fold(id) {
			this.folded = this.folded.includes(id) ? this.folded.filter(other => other !== id) : [...this.folded, id]
			try {
				localStorage.setItem(FOLDED_KEY, JSON.stringify(this.folded))
			} catch {
				// a browser that refuses its storage folds until the page is left
			}
		},
		facts(box) {
			const word = this.$t({ offline: 'Offline', loading: 'Loading…', failed: 'Could not be read', online: 'Online' }[box.state])
			const running = box.tiles.filter(tile => tile.state === 'running').length
			return box.tiles.length ? `${word} · ${this.$t('{running} of {total} running', { running, total: box.tiles.length })}` : word
		},
		stateWord(tile) {
			const word = (tile.kind === 'vm' ? VM_STATE_WORDS : STATE_WORDS)[tile.state]
			return word ? this.$t(word) : tile.state
		},
		askAddress(box) {
			this.$buefy.dialog.prompt({
				message: this.$t('Address of the dashboard of {name}', { name: escape(box.name) }),
				inputAttrs: { type: 'url', value: box.address, placeholder: 'http://192.168.1.20', pattern: 'https?://.+', required: true },
				confirmText: this.$t('Save'),
				cancelText: this.$t('Cancel'),
				trapFocus: true,
				onConfirm: url => fleetApi.renameBox(box.id, { url: url.trim() }).then(() => this.poller.now(), this.failed),
			})
		},
		failed(e) {
			this.$buefy.toast.open({ message: escape(e?.response?.data?.message || e?.message || String(e)), type: 'is-danger' })
		},
	},
}
</script>

<style lang="scss" scoped>
.fleet-home {
	margin-top: 1.5rem;
}

.fleet-home-box {
	margin-bottom: 1.25rem;
}

.fleet-home-head {
	display: flex;
	flex-wrap: wrap;
	gap: 0.25rem 0.75rem;
	align-items: center;
	margin-bottom: 0.5rem;
	color: var(--casa-on-glass);
}

.fleet-home-toggle,
.fleet-home-link {
	padding: 0.25rem 0.375rem;
	border: 0;
	border-radius: 0.5rem;
	background: none;
	color: inherit;
	font: inherit;
	cursor: pointer;

	&:focus-visible {
		outline: 2px solid currentColor;
		outline-offset: 1px;
	}
}

.fleet-home-toggle {
	display: inline-flex;
	gap: 0.375rem;
	align-items: center;
	min-width: 0;
	text-align: left;

	&:hover {
		background: var(--casa-hover-tint);
	}
}

.fleet-home-link {
	font-size: 0.75rem;
	text-decoration: underline;
}

.fleet-home-name {
	overflow: hidden;
	font-weight: 600;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.fleet-home-facts,
.fleet-home-note {
	font-size: 0.75rem;
	opacity: 0.85;
}

.fleet-home-note {
	color: var(--casa-on-glass);
}

.fleet-home-dot {
	flex: none;
	width: 0.6rem;
	height: 0.6rem;
	border-radius: 50%;
	background: #7a8794;

	&.is-online {
		background: #3dd26b;
	}

	&.is-offline,
	&.is-failed {
		background: #f14668;
	}
}

.fleet-home-tiles {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(14rem, 1fr));
	gap: 0.75rem;

	@include mobile {
		grid-template-columns: repeat(2, minmax(0, 1fr));
	}

	// a tile that opens nothing is no button
	div.app-card {
		cursor: default;
	}

	a.app-card:focus-visible {
		outline: 2px solid var(--casa-on-glass);
		outline-offset: 2px;
	}

	.app-text p {
		color: var(--casa-on-glass);
	}
}

.fleet-home-vm {
	display: flex;
	align-items: center;
	justify-content: center;
	width: 2.75rem;
	height: 2.75rem;
	border: 2px solid var(--casa-text);
	border-radius: 0.625rem;
	background: var(--casa-surface);
	color: var(--casa-text);
	font-size: 0.875rem;
	font-weight: 700;
}
</style>
