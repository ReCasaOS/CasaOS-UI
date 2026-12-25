<template>
	<!-- the services of the cluster, under the Cluster card while it is on; this box's AppManagement runs them -->
	<section :aria-label="$t('Services')" class="fleet-cluster fleet-services">
		<header class="fleet-cluster-head">
			<h4>{{ $t('Services') }}</h4>
			<b-tag v-if="services" size="is-small">{{ services.length }}</b-tag>
			<span class="fleet-toolbar-gap"></span>
			<template v-if="services">
				<b-button :disabled="!!busy" rounded size="is-small" type="is-primary" @click="openCreate">{{ $t('Create a service') }}</b-button>
				<b-button :disabled="!!busy" rounded size="is-small" @click="openStack">{{ $t('Deploy a stack') }}</b-button>
			</template>
		</header>

		<p v-if="gate" class="mb-2 has-text-warning">{{ $t(REASONS[gate]) }}</p>
		<p v-else-if="older" class="mb-2 has-text-warning">{{ $t('Update ReCasaOS on this box to manage the services of the cluster') }}</p>
		<b-message v-if="error || readError" class="mb-3" role="alert" size="is-small" type="is-danger">{{ error || readError }}</b-message>
		<b-message v-if="notice" :title="notice.title" class="mb-3 fleet-services-notice" closable size="is-small" type="is-warning" @close="notice = null">
			<ul>
				<li v-for="(line, i) in notice.lines" :key="i">{{ line }}</li>
			</ul>
		</b-message>

		<b-loading :active="!services && !gate && !older && !readError" :is-full-page="false" />
		<p v-if="services && !services.length" class="has-text-full-03">{{ $t('No service in the cluster yet') }}</p>

		<div v-for="group in groups" :key="group.stack || '-'" class="fleet-list mb-3">
			<header class="fleet-group-head">
				<h5 class="has-text-weight-semibold">{{ group.stack ? $t('Stack {name}', { name: group.stack }) : $t('Services of no stack') }}</h5>
				<span class="fleet-toolbar-gap"></span>
				<b-button v-if="group.stack" :disabled="!!busy" :loading="busy === `stack:${group.stack}`" outlined rounded size="is-small" type="is-danger" @click="confirmRemoveStack(group.stack)">{{ $t('Remove the stack') }}</b-button>
			</header>

			<article v-for="service in group.services" :key="service.id" :aria-label="service.name" class="fleet-service">
				<div class="fleet-row">
					<div class="fleet-row-title">
						{{ service.name }}
						<div class="is-size-7 has-text-weight-normal has-text-full-03 fleet-service-image" :title="service.image">{{ imageName(service.image) }}</div>
					</div>
					<span class="fleet-row-tags">
						<b-tag size="is-small">{{ word(MODES, service.mode) }}</b-tag>
						<b-tag :type="service.running >= service.replicas && service.replicas ? 'is-success' : (service.replicas ? 'is-warning' : '')" size="is-small">{{ $t('{running} of {wanted} running', { running: service.running, wanted: service.replicas }) }}</b-tag>
						<b-tag v-if="service.update_state" :type="service.update_state.includes('paused') ? 'is-warning' : ''" size="is-small">{{ word(UPDATES, service.update_state) }}</b-tag>
						<b-tag v-if="failing(service)" size="is-small" type="is-danger">{{ $t('A task failed') }}</b-tag>
					</span>
					<div class="fleet-row-actions">
						<b-button :aria-expanded="String(!!open[service.id])" rounded size="is-small" @click="toggle(service.id)">{{ $t('Tasks') }} ({{ lines(service).length }})</b-button>
						<b-button rounded size="is-small" @click="openLogs(service)">{{ $t('Logs') }}</b-button>
						<b-button :disabled="!!busy" rounded size="is-small" @click="openChange(service)">{{ $t('Change') }}</b-button>
						<b-button :disabled="!!busy" :loading="busy === `rebalance:${service.id}`" rounded size="is-small" @click="confirmRebalance(service)">{{ $t('Rebalance') }}</b-button>
						<b-button v-if="service.can_rollback" :disabled="!!busy" :loading="busy === `rollback:${service.id}`" rounded size="is-small" @click="confirmRollback(service)">{{ $t('Roll back') }}</b-button>
						<b-button :disabled="!!busy" :loading="busy === `remove:${service.id}`" outlined rounded size="is-small" type="is-danger" @click="confirmRemove(service)">{{ $t('Remove') }}</b-button>
					</div>
				</div>
				<dl class="fleet-service-facts is-size-7">
					<template v-if="service.ports?.length">
						<dt>{{ $t('Published ports') }}</dt>
						<dd>{{ service.ports.map(portText).join(', ') }}</dd>
					</template>
					<template v-if="service.boxes?.length">
						<dt>{{ $t('Boxes') }}</dt>
						<dd>{{ boxNames(service.boxes, cluster).join(', ') }}</dd>
					</template>
					<template v-else-if="service.constraints?.length">
						<dt>{{ $t('Placement') }}</dt>
						<dd>{{ service.constraints.join(', ') }}</dd>
					</template>
					<template v-if="service.update_order && service.mode !== 'job'">
						<dt>{{ $t('Update order') }}</dt>
						<dd>{{ word(ORDERS, service.update_order) }}</dd>
					</template>
					<template v-if="service.memory_limit || service.cpu_limit">
						<dt>{{ $t('Limits') }}</dt>
						<dd>{{ limitText(service) }}</dd>
					</template>
					<template v-if="service.health">
						<dt>{{ $t('Health check') }}</dt>
						<dd :class="{ 'fleet-service-health': service.health.test !== 'NONE' }">{{ service.health.test === 'NONE' ? $t('Turned off for this service') : service.health.test }}</dd>
					</template>
					<template v-if="service.update_message && service.update_state !== 'completed'">
						<dt>{{ $t('Last update') }}</dt>
						<dd>{{ service.update_message }}</dd>
					</template>
				</dl>
				<ul v-if="open[service.id]" :aria-label="$t('Tasks of {name}', { name: service.name })" class="fleet-service-tasks">
					<li v-if="!lines(service).length" class="has-text-full-03">{{ $t('No task yet') }}</li>
					<li v-for="task in lines(service)" :key="task.id" :class="{ 'is-past': !task.current }">
						<span class="fleet-task-where">{{ task.where || $t('Not placed yet') }}</span>
						<b-tag :type="tone(task.state)" size="is-small">{{ word(STATES, task.state) }}</b-tag>
						<span v-if="!task.current" class="has-text-full-03">{{ $t('Earlier task') }}</span>
						<span :class="{ 'has-text-danger': task.error }" class="fleet-task-text">{{ task.error || (task.message !== task.state ? task.message : '') }}</span>
					</li>
				</ul>
			</article>
		</div>
	</section>
</template>

<script>
import { createPoller } from '@/components/Stats/poller'
import { fleetApi } from '@/service/fleet'
import SwarmLogsDialog from './SwarmLogsDialog.vue'
import { boxChoices, boxNames, gateReason, groupServices, imageName, memoryText, portText, SERVICE_MODE_WORDS, SERVICE_REASON_WORDS, serviceRefusal, TASK_STATE_WORDS, taskLines, taskTone, UPDATE_ORDER_WORDS, UPDATE_STATE_WORDS } from './swarmServiceData'
import SwarmServiceDialog from './SwarmServiceDialog.vue'
import SwarmStackDialog from './SwarmStackDialog.vue'

export default {
	name: 'SwarmServices',
	props: {
		// GET /v1/fleet/swarm as the Cluster card last read it: the boxes a service can be placed on
		cluster: { type: Object, required: true },
	},
	data() {
		return {
			// GET /swarm/services, or null: unread, or refused
			services: null,
			// a reason why this box cannot manage the services (podman, no_cluster, not_manager, docker_missing)
			gate: '',
			// an AppManagement without these routes
			older: false,
			// what runs now: `remove:${id}`, `rollback:${id}`, `rebalance:${id}`, `stack:${name}`
			busy: '',
			error: '',
			readError: '',
			// what an action left to say: { title, lines }
			notice: null,
			// service id → its tasks unfolded
			open: {},
			// counts the writes: a read that started before one is stale
			generation: 0,
			REASONS: SERVICE_REASON_WORDS,
			MODES: SERVICE_MODE_WORDS,
			STATES: TASK_STATE_WORDS,
			UPDATES: UPDATE_STATE_WORDS,
			ORDERS: UPDATE_ORDER_WORDS,
		}
	},
	computed: {
		groups() {
			return groupServices(this.services)
		},
	},
	created() {
		this.poller = createPoller({ run: () => this.load(), intervalMs: 10000 })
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
		portText,
		imageName,
		boxNames,
		tone: taskTone,
		lines: taskLines,
		onVisibility() {
			this.poller.visibilityChanged()
		},
		word(words, key) {
			return words[key] ? this.$t(words[key]) : String(key ?? '')
		},
		failing(service) {
			return taskLines(service).some(t => t.error)
		},
		// "512 MB · 0.5 cores"
		limitText(service) {
			const parts = []
			if (service.memory_limit) {
				parts.push(memoryText(service.memory_limit, this.$t))
			}
			if (service.cpu_limit) {
				parts.push(this.$t('{n} cores', { n: +service.cpu_limit.toFixed(3) }))
			}
			return parts.join(' · ')
		},
		toggle(id) {
			this.open = { ...this.open, [id]: !this.open[id] }
		},
		async load() {
			const generation = this.generation
			try {
				const res = await fleetApi.swarmServices()
				const list = res?.data?.data?.services
				if (generation !== this.generation) {
					return
				}
				this.services = Array.isArray(list) ? list : []
				this.gate = ''
				this.older = false
				this.readError = ''
			} catch (e) {
				if (generation !== this.generation) {
					return
				}
				const gate = gateReason(e)
				const status = e?.response?.status
				// an AppManagement before the cluster's services answers an unknown route with 400 or 404, without a reason
				const older = !gate && (status === 400 || status === 404 || status === 405) && !e?.response?.data?.data?.reason
				if (gate || older) {
					this.services = null
					this.gate = gate
					this.older = older
					this.readError = ''
					this.error = ''
					this.notice = null
				} else {
					this.readError = serviceRefusal(e, this.$t)
				}
			}
		},
		// one write; the list is read again after it, refused or not
		async write(key, call, notice) {
			if (this.busy) {
				return
			}
			this.busy = key
			this.error = ''
			try {
				const res = await call()
				this.generation++
				const lines = notice?.pick(res?.data?.data) || []
				this.notice = lines.length ? { title: notice.title, lines } : null
			} catch (e) {
				this.error = serviceRefusal(e, this.$t)
			} finally {
				this.busy = ''
				this.poller.now()
			}
		},
		confirmRemove(service) {
			this.$buefy.dialog.confirm({
				title: this.$t('Remove the service {name}?', { name: service.name }),
				message: this.$t('Its tasks stop on every box and are removed. Its volumes are kept.'),
				confirmText: this.$t('Remove'),
				type: 'is-danger',
				hasIcon: true,
				cancelText: this.$t('Cancel'),
				focusOn: 'cancel',
				onConfirm: () => this.write(`remove:${service.id}`, () => fleetApi.removeSwarmService(service.id), { title: this.$t('The service is removed, but these could not be cleaned up'), pick: data => data?.left }),
			})
		},
		confirmRemoveStack(name) {
			this.$buefy.dialog.confirm({
				title: this.$t('Remove the stack {name}?', { name }),
				message: this.$t('Every service of the stack stops and is removed, with its networks, secrets and configs. Its volumes are kept.'),
				confirmText: this.$t('Remove'),
				type: 'is-danger',
				hasIcon: true,
				cancelText: this.$t('Cancel'),
				focusOn: 'cancel',
				onConfirm: () => this.write(`stack:${name}`, () => fleetApi.removeSwarmStack(name), { title: this.$t('The stack is removed, but these could not be removed'), pick: data => data?.left }),
			})
		},
		confirmRollback(service) {
			this.$buefy.dialog.confirm({
				title: this.$t('Roll back {name}?', { name: service.name }),
				message: this.$t('The service goes back to the version it had before its last change, its number of copies included. Its tasks are replaced one after another.'),
				confirmText: this.$t('Roll back'),
				type: 'is-primary',
				hasIcon: true,
				cancelText: this.$t('Cancel'),
				focusOn: 'cancel',
				onConfirm: () => this.write(`rollback:${service.id}`, () => fleetApi.rollbackSwarmService(service.id), { title: this.$t('Docker says'), pick: data => data?.warnings }),
			})
		},
		confirmRebalance(service) {
			this.$buefy.dialog.confirm({
				title: this.$t('Rebalance {name}?', { name: service.name }),
				message: this.$t('Its tasks restart, one after another, and are placed again on the boxes the cluster has now.'),
				confirmText: this.$t('Rebalance'),
				type: 'is-primary',
				hasIcon: true,
				cancelText: this.$t('Cancel'),
				focusOn: 'cancel',
				onConfirm: () => this.write(`rebalance:${service.id}`, () => fleetApi.rebalanceSwarmService(service.id), { title: this.$t('Docker says'), pick: data => data?.warnings }),
			})
		},
		openLogs(service) {
			this.openDialog(SwarmLogsDialog, { service })
		},
		// a dialog's call: the list is read again after it, and its warnings shown
		dialogDone(data) {
			this.generation++
			this.notice = data?.warnings?.length ? { title: this.$t('Docker says'), lines: data.warnings } : null
			this.poller.now()
		},
		openDialog(component, props) {
			this.$buefy.modal.open({ component, hasModalCard: true, trapFocus: true, props })
		},
		openCreate() {
			this.openDialog(SwarmServiceDialog, {
				boxes: boxChoices(this.cluster),
				save: async (body) => {
					const res = await fleetApi.createSwarmService(body)
					this.dialogDone(res?.data?.data)
				},
			})
		},
		openChange(service) {
			this.openDialog(SwarmServiceDialog, {
				service,
				save: async (body) => {
					try {
						const res = await fleetApi.updateSwarmService(service.id, body)
						this.dialogDone(res?.data?.data)
					} catch (e) {
						// changed meanwhile, or gone: what the list says now
						this.poller.now()
						throw e
					}
				},
			})
		},
		openStack() {
			this.openDialog(SwarmStackDialog, {
				deploy: async (name, file) => {
					const res = await fleetApi.deploySwarmStack(name, file)
					this.generation++
					this.poller.now()
					return res?.data?.data
				},
			})
		},
	},
}
</script>

<style lang="scss" scoped>
.fleet-services {
	position: relative;
	min-height: 6rem;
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

.fleet-service-health {
	font-family: monospace;
	overflow-wrap: anywhere;
}

.fleet-service + .fleet-service {
	border-top: 1px solid rgba(255, 255, 255, 0.08);
}

.fleet-service .fleet-row {
	border-top: 0;
}

.fleet-group-head h5 {
	margin: 0;
}

.fleet-service-image {
	overflow-wrap: anywhere;
}

.fleet-row-tags {
	flex: 0 1 auto;
}

.fleet-row-actions {
	flex-wrap: wrap;
}

.fleet-service-facts {
	display: grid;
	grid-template-columns: max-content 1fr;
	gap: 0.125rem 0.75rem;
	margin: 0 1rem 0.5rem 0.75rem;

	dt {
		opacity: 0.7;
	}

	dd {
		margin: 0;
		overflow-wrap: anywhere;
	}
}

.fleet-service-tasks {
	margin: 0 1rem 0.75rem 0.75rem;
	padding: 0.5rem 0.75rem;
	border-radius: 0.625rem;
	background: rgba(0, 0, 0, 0.18);
	font-size: 0.8125rem;

	li {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 0.5rem;
		align-items: center;
		padding: 0.25rem 0;

		&.is-past {
			opacity: 0.85;
		}
	}
}

.fleet-task-where {
	min-width: 6rem;
	font-weight: 600;
}

.fleet-task-text {
	flex: 1 1 12rem;
	min-width: 0;
	overflow-wrap: anywhere;
}

.fleet-services-notice ul {
	margin: 0;
	padding-left: 1rem;
	list-style: disc;
}
</style>
