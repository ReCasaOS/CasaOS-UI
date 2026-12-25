<template>
	<!-- on a box that follows a master: whether this box accepts to be a node of the fleet's cluster. Nothing on a core before clusters. -->
	<section v-if="view" :aria-label="$t('Cluster')" class="settings-card swarm-member">
		<p class="has-text-weight-semibold mb-1">{{ $t('Cluster') }}</p>
		<b-message v-if="error" class="mb-2" role="alert" size="is-small" type="is-danger">{{ error }}</b-message>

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
import { fleetApi } from '@/service/fleet'
import { reasonText, refusalText, SWARM_ROLE_WORDS, SWARM_STATE_WORDS } from './swarmData'

export default {
	name: 'SwarmMember',
	data() {
		// GET /v1/fleet/member/swarm: { accepted, accepted_at, joined, manager, state, reason }
		return { view: null, error: '', busy: false }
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
			const state = SWARM_STATE_WORDS[v.state] ? this.$t(SWARM_STATE_WORDS[v.state]) : String(v.state || '')
			return this.$t('In the cluster as a {role} ({state})', { role: role.toLowerCase(), state: state.toLowerCase() })
		},
	},
	mounted() {
		this.load()
	},
	methods: {
		async load() {
			try {
				const res = await fleetApi.memberSwarm()
				const v = res?.data?.data
				this.view = v && typeof v === 'object' ? v : null
			} catch {
				// 404: a core before clusters, 409: no master to follow
				this.view = null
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
				onConfirm: () => this.run(() => fleetApi.acceptSwarm()),
			})
		},
		confirmLeave() {
			this.$buefy.dialog.confirm({
				title: this.$t('Leave the cluster?'),
				message: this.$t('This box leaves the cluster now and withdraws its acceptance. The master has to be asked again before it can join.'),
				type: 'is-danger',
				hasIcon: true,
				confirmText: this.$t('Leave'),
				cancelText: this.$t('Cancel'),
				focusOn: 'cancel',
				onConfirm: () => this.run(() => fleetApi.leaveSwarm()),
			})
		},
		async run(call) {
			this.busy = true
			this.error = ''
			try {
				const res = await call()
				const v = res?.data?.data
				if (v && typeof v === 'object') {
					this.view = v
				} else {
					await this.load()
				}
			} catch (e) {
				this.error = refusalText(e, this.$t)
				await this.load()
			} finally {
				this.busy = false
			}
		},
	},
}
</script>
