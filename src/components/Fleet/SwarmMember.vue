<template>
	<!-- on a box that follows a master: whether this box accepts to be a node of the fleet's cluster. Nothing on a core before clusters. -->
	<section v-if="view" :aria-label="$t('Cluster')" class="settings-card swarm-member">
		<p class="has-text-weight-semibold mb-1">{{ $t('Cluster') }}</p>
		<b-message v-if="error || readError" class="mb-2" role="alert" size="is-small" type="is-danger">{{ error || readError }}</b-message>
		<!-- a leave that Docker's absence refused: the record can be dropped when Docker is gone for good -->
		<div v-if="canForget && view.accepted" class="mb-2">
			<b-button :disabled="busy" outlined rounded size="is-small" type="is-danger" @click="confirmForget">{{ $t('Forget the cluster') }}</b-button>
		</div>

		<template v-if="view.accepted">
			<p class="mb-1">{{ status }}</p>
			<p v-if="reason" class="mb-1 has-text-warning">{{ reason }}</p>
			<b-button :disabled="busy" :loading="busy" class="mt-2" outlined rounded size="is-small" type="is-danger" @click="confirmLeave">{{ $t('Leave the cluster') }}</b-button>
		</template>
		<template v-else>
			<p class="mb-2">{{ $t('Your master can join this box to a Docker cluster of the fleet. It does so only after you accept here.') }}</p>
			<p v-if="reason" class="mb-2 has-text-warning">{{ reason }}</p>
			<b-button :disabled="busy || !!view.reason" :loading="busy" rounded size="is-small" @click="confirmAccept">{{ $t('Accept the cluster…') }}</b-button>
		</template>
	</section>
</template>

<script>
import { createPoller } from '@/components/Stats/poller'
import { fleetApi } from '@/service/fleet'
import { reasonText, refusalText, SWARM_MEMBER_STATE_WORDS, SWARM_ROLE_WORDS } from './swarmData'

export default {
	name: 'SwarmMember',
	data() {
		// GET /v1/fleet/member/swarm: { accepted, accepted_at, joined, manager, state, reason }
		// readError: the last read that failed, cleared by the next that works; error: the last action's
		return { view: null, error: '', readError: '', busy: false, canForget: false }
	},
	computed: {
		reason() {
			return reasonText(this.view?.reason, this.$t)
		},
		// accepted, then where this box stands in the cluster
		status() {
			const v = this.view
			if (!v.joined) {
				return this.$t('Accepted. The master has not joined this box to the cluster yet.')
			}
			const role = this.$t(SWARM_ROLE_WORDS[v.manager ? 'manager' : 'worker'])
			const state = SWARM_MEMBER_STATE_WORDS[v.state] ? this.$t(SWARM_MEMBER_STATE_WORDS[v.state]) : String(v.state || '')
			return this.$t('In the cluster as a {role} ({state})', { role: role.toLowerCase(), state: state.toLowerCase() })
		},
	},
	created() {
		// the master can join this box without a word here: the state is read again while the settings are open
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
		onVisibility() {
			this.poller.visibilityChanged()
		},
		async load() {
			try {
				const res = await fleetApi.memberSwarm()
				const v = res?.data?.data
				this.view = v && typeof v === 'object' ? v : null
				this.readError = ''
			} catch (e) {
				// 404: a core before clusters, 409: no master to follow. Any other failure keeps what was shown, and says so.
				if ([404, 409].includes(e?.response?.status)) {
					this.view = null
					this.readError = ''
				} else if (this.view) {
					this.readError = refusalText(e, this.$t)
				}
			}
		},
		confirmAccept() {
			this.$buefy.dialog.confirm({
				title: this.$t('Accept to join the cluster?'),
				message: `<p class="mb-2">${this.$t('Once this box is in the cluster, your master can run anything on it: start containers, read and write any folder, and act as an administrator. The same goes for every box the master makes a manager of the cluster.')}</p><p>${this.$t('Accept only if you trust the master and everyone who can sign in to it. You can leave the cluster from here at any time.')}</p>`,
				type: 'is-danger',
				hasIcon: true,
				confirmText: this.$t('Accept'),
				cancelText: this.$t('Cancel'),
				focusOn: 'cancel',
				onConfirm: () => this.run(() => fleetApi.acceptSwarm(), 'accept'),
			})
		},
		confirmLeave() {
			this.$buefy.dialog.confirm({
				title: this.$t('Leave the cluster?'),
				message: this.$t('This box leaves the cluster now and withdraws its acceptance. You must accept again before the master can add this box back.'),
				type: 'is-danger',
				hasIcon: true,
				confirmText: this.$t('Leave'),
				cancelText: this.$t('Cancel'),
				focusOn: 'cancel',
				onConfirm: () => this.run(() => fleetApi.leaveSwarm(), 'leave'),
			})
		},
		confirmForget() {
			this.$buefy.dialog.confirm({
				title: this.$t('Forget the cluster?'),
				message: this.$t('This only drops the record this box keeps of the cluster. The master is not told, and the cluster is not left. Use it when Docker on this box is gone for good, and leave the cluster instead whenever Docker answers.'),
				type: 'is-danger',
				hasIcon: true,
				confirmText: this.$t('Forget'),
				cancelText: this.$t('Cancel'),
				focusOn: 'cancel',
				onConfirm: () => this.run(() => fleetApi.leaveSwarm(true), 'forget'),
			})
		},
		async run(call, kind) {
			this.busy = true
			this.error = ''
			this.canForget = false
			try {
				const res = await call()
				const v = res?.data?.data
				if (v && typeof v === 'object') {
					this.view = v
				} else {
					await this.load()
				}
			} catch (e) {
				this.error = refusalText(e, this.$t, { message: kind === 'forget' })
				// Docker missing or stopped: a leave kept the record, and Forget can drop it. A failed Accept offers nothing
				this.canForget = (kind === 'leave' && e?.response?.status === 503 && this.view?.accepted === true) || (kind === 'forget' && e?.response?.status === 504)
				await this.load()
			} finally {
				this.busy = false
			}
		},
	},
}
</script>
