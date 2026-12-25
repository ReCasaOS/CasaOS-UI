<template>
	<!-- the fleet's cluster (a Docker swarm), on the master; nothing at all on a core that knows no clusters -->
	<section v-if="swarm" :aria-label="$t('Cluster')" class="fleet-cluster">
		<header class="fleet-cluster-head">
			<h4>{{ $t('Cluster') }}</h4>
			<b-tag :type="swarm.on ? 'is-success' : ''" size="is-small">{{ swarm.on ? $t('On') : $t('Off') }}</b-tag>
			<b-tag v-if="swarm.on && swarm.mode" size="is-small">{{ swarm.mode === 'local' ? $t('Local network') : $t('Fleet network') }}{{ swarm.addr ? ` · ${swarm.addr}` : '' }}</b-tag>
			<span class="fleet-toolbar-gap"></span>
			<template v-if="swarm.on">
				<b-button :disabled="!!busy" rounded size="is-small" @click="openManagers">{{ $t('Managers') }}</b-button>
				<b-button :disabled="!!busy" outlined rounded size="is-small" type="is-danger" @click="confirmOff">{{ $t('Turn off') }}</b-button>
			</template>
		</header>

		<b-message v-if="error || readError" class="mb-3" role="alert" size="is-small" type="is-danger">{{ error || readError }}</b-message>
		<!-- a turn-off that Docker's absence refused: the record can be dropped when Docker is gone for good -->
		<div v-if="swarm.on && canForget" class="mb-3">
			<b-button :disabled="!!busy" :loading="busy === 'forget'" outlined rounded size="is-small" type="is-danger" @click="confirmForget">{{ $t('Forget the cluster') }}</b-button>
		</div>

		<template v-if="!swarm.on">
			<p class="mb-2">{{ $t('Join the boxes of the fleet in one Docker cluster, so that they can be run as a whole. Each box has to accept it on its own Fleet settings first.') }}</p>
			<p v-if="swarm.reason" class="mb-3 has-text-warning">{{ reasonText(swarm.reason, $t) }}</p>
			<div class="mb-3">
				<b-field v-if="swarm.default_addr">
					<b-radio v-model="mode" native-value="fleet">{{ $t('Fleet address') }} ({{ swarm.default_addr }})</b-radio>
				</b-field>
				<b-field>
					<b-radio v-model="mode" native-value="local">{{ $t('An address of this box on the local network') }}</b-radio>
				</b-field>
				<b-field v-if="mode === 'local'" :message="addrText" :type="addrText ? 'is-danger' : ''">
					<b-input v-model="addr" :aria-label="$t('An address of this box on the local network')" placeholder="192.168.1.10" />
				</b-field>
			</div>
			<b-button :disabled="!!swarm.reason || !!addrText || (mode === 'local' && !addr.trim())" :loading="busy === 'on'" rounded size="is-small" type="is-primary" @click="turnOn">{{ $t('Turn on the cluster') }}</b-button>
		</template>

		<template v-else>
			<p v-if="swarm.error" class="mb-2 has-text-warning">{{ $t('The cluster could not be read: {error}', { error: swarm.error }) }}</p>
			<div class="fleet-cards">
				<div v-for="box in swarm.boxes" :key="box.id || 'self'" class="fleet-row is-card">
					<span :class="{ 'is-online': box.online }" aria-hidden="true" class="fleet-dot"></span>
					<div class="fleet-row-title">
						{{ box.name }}
						<b-tag v-if="box.self" size="is-small">{{ $t('This box') }}</b-tag>
						<template v-if="box.node">
							<b-tag :type="tone(box.node)" size="is-small">{{ word(STATE_WORDS, box.node.state) }}</b-tag>
							<b-tag size="is-small">{{ word(ROLE_WORDS, box.node.role) }}{{ box.node.leader ? ` · ${$t('Leader')}` : '' }}</b-tag>
							<b-tag v-if="box.node.availability && box.node.availability !== 'active'" size="is-small" type="is-warning">{{ word(AVAILABILITY_WORDS, box.node.availability) }}</b-tag>
							<b-tag v-if="box.node.engine" :type="dockerOld(box.node.engine) ? 'is-warning' : ''" size="is-small">Docker {{ box.node.engine }}</b-tag>
							<span v-if="labelLine(box.node)" class="ml-1 is-size-7 has-text-full-03">{{ labelLine(box.node) }}</span>
							<span v-if="dockerOld(box.node.engine)" class="fleet-docker-old is-size-7 has-text-warning">{{ $t('Docker is older than {version} on this box: update Docker on it', { version: MIN_DOCKER }) }}</span>
						</template>
						<span v-else-if="box.reason" class="is-size-7 has-text-full-03">{{ reasonText(box.reason, $t) }}</span>
					</div>
					<div class="fleet-row-actions">
						<b-button v-if="box.node && box.id" :disabled="!!busy" rounded size="is-small" @click="openLabels(box.id, box.name, box.node)">{{ $t('Labels') }}</b-button>
						<b-button v-if="!box.node && box.id" :disabled="!!busy || !!box.reason" :loading="busy === `join:${box.id}`" rounded size="is-small" type="is-primary" @click="join(box)">{{ $t('Join') }}</b-button>
						<b-button v-if="box.node && box.id && !box.self" :disabled="!!busy" :loading="busy === `remove:${box.id}`" outlined rounded size="is-small" type="is-danger" @click="confirmRemove(box.id, box.name)">{{ $t('Remove') }}</b-button>
					</div>
				</div>
				<!-- nodes that are no box of the fleet -->
				<div v-for="node in swarm.others || []" :key="node.id" class="fleet-row is-card">
					<span :class="{ 'is-online': node.state === 'ready' }" aria-hidden="true" class="fleet-dot"></span>
					<div class="fleet-row-title">
						{{ node.hostname || node.id }}
						<b-tag size="is-small">{{ $t('Not a box of the fleet') }}</b-tag>
						<b-tag :type="tone(node)" size="is-small">{{ word(STATE_WORDS, node.state) }}</b-tag>
						<b-tag size="is-small">{{ word(ROLE_WORDS, node.role) }}</b-tag>
						<b-tag v-if="node.engine" :type="dockerOld(node.engine) ? 'is-warning' : ''" size="is-small">Docker {{ node.engine }}</b-tag>
						<span v-if="labelLine(node)" class="ml-1 is-size-7 has-text-full-03">{{ labelLine(node) }}</span>
						<span v-if="dockerOld(node.engine)" class="fleet-docker-old is-size-7 has-text-warning">{{ $t('Docker is older than {version} on this box: update Docker on it', { version: MIN_DOCKER }) }}</span>
					</div>
					<div class="fleet-row-actions">
						<b-button :disabled="!!busy" :loading="busy === `remove:${node.id}`" outlined rounded size="is-small" type="is-danger" @click="confirmRemove(node.id, node.hostname || node.id)">{{ $t('Remove') }}</b-button>
					</div>
				</div>
			</div>
		</template>
	</section>
</template>

<script>
import { createPoller } from '@/components/Stats/poller'
import { fleetApi } from '@/service/fleet'
import { addressProblem, currentManagers, dockerOld, managerCandidates, MIN_DOCKER, nodeTone, reasonText, refusalText, SWARM_AVAILABILITY_WORDS, SWARM_ROLE_WORDS, SWARM_STATE_WORDS } from './swarmData'
import SwarmLabelsDialog from './SwarmLabelsDialog.vue'
import SwarmManagersDialog from './SwarmManagersDialog.vue'

export default {
	name: 'ClusterCard',
	emits: ['state'],
	data() {
		return {
			// GET /v1/fleet/swarm, or null: unread, or a core that knows no clusters (404), or not a master (409)
			swarm: null,
			// what runs now: 'on', 'off', `join:${id}`, `remove:${id}`, 'labels', 'managers'
			busy: '',
			error: '',
			// the last read that failed, cleared by the next that works; apart from a refused action's
			readError: '',
			// turning off was refused for want of Docker: Forget is offered
			canForget: false,
			// counts the writes shown: a read that started before one is stale
			generation: 0,
			mode: 'local',
			addr: '',
			STATE_WORDS: SWARM_STATE_WORDS,
			ROLE_WORDS: SWARM_ROLE_WORDS,
			AVAILABILITY_WORDS: SWARM_AVAILABILITY_WORDS,
			MIN_DOCKER,
		}
	},
	computed: {
		addrText() {
			return this.mode === 'local' && this.addr.trim() && addressProblem(this.addr) ? this.$t(addressProblem(this.addr)) : ''
		},
	},
	created() {
		this.poller = createPoller({ run: () => this.load(), intervalMs: 15000 })
	},
	mounted() {
		document.addEventListener('visibilitychange', this.onVisibility)
		this.poller.start()
	},
	beforeUnmount() {
		document.removeEventListener('visibilitychange', this.onVisibility)
		this.poller.stop()
	},
	methods: {
		reasonText,
		dockerOld,
		onVisibility() {
			this.poller.visibilityChanged()
		},
		word(words, key) {
			return words[key] ? this.$t(words[key]) : String(key ?? '')
		},
		tone: nodeTone,
		// the owner's labels, as "zone=cellar, ssd=yes"
		labelLine(node) {
			return Object.entries(node.labels || {}).map(([k, v]) => v === '' ? k : `${k}=${v}`).join(', ')
		},
		show(swarm) {
			this.generation++
			this.swarm = swarm
			this.mode = this.mode === 'fleet' && !swarm.default_addr ? 'local' : this.mode
			this.$emit('state', swarm)
		},
		async load() {
			const generation = this.generation
			try {
				const res = await fleetApi.swarm()
				const swarm = res?.data?.data
				// a write answered meanwhile: its state is newer than this read
				if (generation !== this.generation) {
					return
				}
				if (swarm && typeof swarm === 'object') {
					if (!this.swarm) {
						this.mode = swarm.default_addr ? 'fleet' : 'local'
					}
					this.show({ ...swarm, boxes: Array.isArray(swarm.boxes) ? swarm.boxes : [] })
					this.readError = ''
					if (!swarm.on) {
						this.canForget = false
					}
				}
			} catch (e) {
				// 404: a core before clusters; 409: not a master. Either way there is no card.
				if (e?.response?.status === 404 || e?.response?.status === 409) {
					this.swarm = null
					this.$emit('state', null)
				} else if (this.swarm && generation === this.generation) {
					this.readError = refusalText(e, this.$t)
				}
			}
		},
		// one write; it answers the state, which is shown at once
		async write(key, call) {
			if (this.busy) {
				return false
			}
			this.busy = key
			this.error = ''
			this.canForget = false
			try {
				const res = await call()
				const swarm = res?.data?.data
				if (swarm && typeof swarm === 'object' && Array.isArray(swarm.boxes)) {
					this.show(swarm)
				} else {
					await this.load()
				}
				return true
			} catch (e) {
				this.error = refusalText(e, this.$t, { message: key === 'forget' })
				// Docker missing or stopped: the turn-off kept the record, and Forget can drop it
				this.canForget = (key === 'off' && e?.response?.status === 503) || (key === 'forget' && e?.response?.status === 504)
				// a refusal tells what the boxes are now
				this.poller.now()
				return false
			} finally {
				this.busy = ''
			}
		},
		turnOn() {
			const local = this.mode === 'local'
			return this.write('on', () => fleetApi.setSwarm(local ? { enabled: true, addr: this.addr.trim() } : { enabled: true }))
		},
		confirmOff() {
			this.$buefy.dialog.confirm({
				title: this.$t('Turn the cluster off?'),
				message: this.$t('Every box that is online is told to leave the cluster, and the cluster ends. Turning it on again starts a new one. While it is on, the fleet cannot be turned off or handed to another master.'),
				type: 'is-danger',
				hasIcon: true,
				confirmText: this.$t('Turn off'),
				cancelText: this.$t('Cancel'),
				focusOn: 'cancel',
				onConfirm: () => this.write('off', () => fleetApi.setSwarm({ enabled: false })),
			})
		},
		confirmForget() {
			this.$buefy.dialog.confirm({
				title: this.$t('Forget the cluster?'),
				message: this.$t('This drops the record this box keeps of the cluster. The boxes that are online are told to leave, as far as they can be reached; a box that is offline stays in the cluster until it comes back. Use it on a box whose Docker is gone for good, and turn the cluster off instead whenever Docker answers.'),
				type: 'is-danger',
				hasIcon: true,
				confirmText: this.$t('Forget'),
				cancelText: this.$t('Cancel'),
				focusOn: 'cancel',
				onConfirm: () => this.write('forget', () => fleetApi.setSwarm({ enabled: false, forget: true })),
			})
		},
		join(box) {
			return this.write(`join:${box.id}`, () => fleetApi.joinSwarm(box.id))
		},
		confirmRemove(id, name) {
			this.$buefy.dialog.confirm({
				title: this.$t('Remove {name} from the cluster?', { name }),
				message: this.$t('It leaves the cluster. It stays in the fleet, and has to accept the cluster again before it can rejoin.'),
				type: 'is-danger',
				hasIcon: true,
				confirmText: this.$t('Remove'),
				cancelText: this.$t('Cancel'),
				focusOn: 'cancel',
				onConfirm: () => this.write(`remove:${id}`, () => fleetApi.removeSwarmNode(id)),
			})
		},
		openLabels(id, name, node) {
			this.$buefy.modal.open({
				component: SwarmLabelsDialog,
				hasModalCard: true,
				trapFocus: true,
				props: {
					name,
					labels: node.labels || {},
					system: node.system_labels || {},
					save: async (labels) => {
						const res = await fleetApi.setSwarmLabels(id, labels)
						const swarm = res?.data?.data
						if (swarm && Array.isArray(swarm.boxes)) {
							this.show(swarm)
						}
					},
				},
			})
		},
		openManagers() {
			this.$buefy.modal.open({
				component: SwarmManagersDialog,
				hasModalCard: true,
				trapFocus: true,
				props: {
					candidates: managerCandidates(this.swarm.boxes),
					current: currentManagers(this.swarm.boxes),
					save: async (boxes) => {
						const res = await fleetApi.setSwarmManagers(boxes)
						const swarm = res?.data?.data
						if (swarm && Array.isArray(swarm.boxes)) {
							this.show(swarm)
						}
					},
				},
			})
		},
	},
}
</script>

<style lang="scss" scoped>
.fleet-cluster {
	margin-top: 1.25rem;
	padding: 1rem;
	border: 1px solid rgba(255, 255, 255, 0.14);
	border-radius: 0.875rem;
	background: rgba(255, 255, 255, 0.06);
}

.fleet-cluster-head {
	display: flex;
	flex-wrap: wrap;
	gap: 0.5rem;
	align-items: center;
	margin-bottom: 0.75rem;

	h4 {
		margin: 0;
		font-size: 1.125rem;
		font-weight: 600;
	}

	.fleet-toolbar-gap {
		flex-grow: 1;
	}
}

.fleet-row-title .tag {
	margin-left: 0.25rem;
}

.fleet-docker-old {
	display: block;
	font-weight: normal;
}
</style>
