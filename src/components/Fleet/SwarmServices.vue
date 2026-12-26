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

		<div v-for="group in groups" :key="group.stack || '-'" class="fleet-list is-cards mb-3">
			<header class="fleet-group-head">
				<h5 class="has-text-weight-semibold">{{ group.stack ? $t('Stack {name}', { name: group.stack }) : $t('Services of no stack') }}</h5>
				<span class="fleet-toolbar-gap"></span>
				<b-button v-if="group.stack" :disabled="!!busy" :loading="busy === `stack:${group.stack}`" outlined rounded size="is-small" type="is-danger" @click="confirmRemoveStack(group.stack)">{{ $t('Remove the stack') }}</b-button>
			</header>

			<div class="fleet-cards">
				<article v-for="service in group.services" :key="service.id" :aria-label="service.name" :class="{ 'is-folded': !isUnfolded(service), 'is-alert': failing(service) }" class="fleet-service fleet-tcard">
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
							<b-button :aria-expanded="String(tasksShown(service))" rounded size="is-small" @click="toggle(service)">{{ $t('Tasks') }} ({{ lines(service).length }})</b-button>
							<b-button rounded size="is-small" @click="openLogs(service)">{{ $t('Logs') }}</b-button>
							<b-button :disabled="!!busy" rounded size="is-small" @click="openChange(service)">{{ $t('Change') }}</b-button>
							<b-button :disabled="!!busy" :loading="busy === `rebalance:${service.id}`" rounded size="is-small" @click="confirmRebalance(service)">{{ $t('Rebalance') }}</b-button>
							<b-button v-if="service.can_rollback" :disabled="!!busy" :loading="busy === `rollback:${service.id}`" rounded size="is-small" @click="confirmRollback(service)">{{ $t('Roll back') }}</b-button>
							<b-button :disabled="!!busy" :loading="busy === `remove:${service.id}`" outlined rounded size="is-small" type="is-danger" @click="confirmRemove(service)">{{ $t('Remove') }}</b-button>
							<button v-if="folds" :aria-expanded="String(isUnfolded(service))" :aria-label="$t('Details of {name}', { name: service.name })" class="fleet-fold" type="button" @click="fold(service)"><fleet-icon :name="isUnfolded(service) ? 'down' : 'right'" /></button>
						</div>
					</div>
					<template v-if="isUnfolded(service)">
						<div class="fleet-tiles">
							<div class="fleet-tile is-low" data-tile="copies">
								<span class="fleet-tile-label">{{ $t('Copies') }}</span>
								<span class="fleet-tile-value">{{ service.running }}/{{ service.replicas }}</span>
								<span class="fleet-tile-sub">{{ word(MODES, service.mode) }}</span>
							</div>
							<div class="fleet-tile is-low" data-tile="ports">
								<span class="fleet-tile-label">{{ $t('Published ports') }}</span>
								<span v-if="service.ports?.length" class="fleet-tile-chips"><b-tag v-for="port in service.ports.map(portText)" :key="port" size="is-small">{{ port }}</b-tag></span>
								<span v-else class="fleet-tile-sub">{{ $t('None') }}</span>
							</div>
							<!-- where it runs; before it runs anywhere, where it is allowed to -->
							<div class="fleet-tile is-low" data-tile="boxes">
								<span class="fleet-tile-label">{{ !service.boxes?.length && service.constraints?.length ? $t('Placement') : $t('Boxes') }}</span>
								<span v-if="service.boxes?.length" class="fleet-tile-value is-small">{{ boxNames(service.boxes, cluster).join(', ') }}</span>
								<span v-else-if="service.constraints?.length" class="fleet-tile-value is-small">{{ service.constraints.join(', ') }}</span>
								<span v-else class="fleet-tile-value is-small has-text-full-03">—</span>
							</div>
							<div class="fleet-tile is-low" data-tile="update">
								<span class="fleet-tile-label">{{ $t('Last update') }}</span>
								<span :class="{ 'has-text-full-03': !service.update_state }" class="fleet-tile-value is-small">{{ service.update_state ? word(UPDATES, service.update_state) : '—' }}</span>
								<span v-if="service.update_message && service.update_state !== 'completed'" class="fleet-tile-sub">{{ service.update_message }}</span>
							</div>
						</div>
						<dl v-if="(service.update_order && service.mode !== 'job') || service.memory_limit || service.cpu_limit || service.health" class="fleet-service-facts is-size-7">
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
						</dl>
					</template>
					<ul v-if="tasksShown(service)" :aria-label="$t('Tasks of {name}', { name: service.name })" class="fleet-service-tasks">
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
		</div>
	</section>
</template>

<script>
import { countText } from '@/components/Apps/containerSummary'
import { createPoller } from '@/components/Stats/poller'
import { fleetApi } from '@/service/fleet'
import FleetIcon from './FleetIcon.vue'
import SwarmLogsDialog from './SwarmLogsDialog.vue'
import { boxChoices, boxNames, gateReason, groupServices, imageName, memoryText, portText, SERVICE_MODE_WORDS, SERVICE_REASON_WORDS, serviceRefusal, TASK_STATE_WORDS, taskLines, taskTone, UPDATE_ORDER_WORDS, UPDATE_STATE_WORDS } from './swarmServiceData'
import SwarmServiceDialog from './SwarmServiceDialog.vue'
import SwarmStackDialog from './SwarmStackDialog.vue'

export default {
	name: 'SwarmServices',
	components: { FleetIcon },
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
			// service id → its card open or folded, once the owner chose; until then one with a failed task arrives open
			unfolded: {},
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
		// two services are read at a glance; more fold to one line each
		folds() {
			return (this.services?.length || 0) > 2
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
				// "1 core", "0.5 cores"; "0,5 cœur" in French
				const { text, one } = countText(service.cpu_limit, this.$i18n?.locale?.replace('_', '-'), 3)
				parts.push(this.$t(one ? '{count} core' : '{count} cores', { count: text }))
			}
			return parts.join(' · ')
		},
		isUnfolded(service) {
			return !this.folds || (this.unfolded[service.id] ?? this.failing(service))
		},
		fold(service) {
			this.unfolded[service.id] = !this.isUnfolded(service)
		},
		// the tasks are part of the open card: a folded card shows none
		tasksShown(service) {
			return !!this.open[service.id] && this.isUnfolded(service)
		},
		// asked for on a folded card, the tasks open it
		toggle(service) {
			const shown = this.tasksShown(service)
			this.open = { ...this.open, [service.id]: !shown }
			if (!shown) {
				this.unfolded[service.id] = true
			}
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
	border: 1px solid var(--casa-border);
	border-radius: 0.875rem;
	background: var(--casa-hover-tint);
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
	margin: 0;

	dt {
		opacity: 0.7;
	}

	dd {
		margin: 0;
		overflow-wrap: anywhere;
	}
}

.fleet-service-tasks {
	margin: 0;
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
