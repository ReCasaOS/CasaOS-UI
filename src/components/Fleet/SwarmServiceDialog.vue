<template>
	<!-- a new service of the cluster, or a change of one: image, variables, ports and copies -->
	<div class="modal-card swarm-service-dialog">
		<header class="modal-card-head">
			<h3 class="title is-header mb-0">{{ service ? $t('Change {name}', { name: service.name }) : $t('Create a service') }}</h3>
		</header>

		<section class="modal-card-body">
			<b-message v-if="error" class="mb-3" role="alert" size="is-small" type="is-danger">{{ error }}</b-message>
			<p v-if="service" class="mb-3 is-size-7 has-text-full-03">{{ $t('A change replaces the tasks one after another. Only what you change is sent.') }}</p>

			<b-field v-if="!service" :label="$t('Name')" :message="fieldText('name')" :type="fieldType('name')">
				<b-input v-model="form.name" maxlength="63" placeholder="web" />
			</b-field>
			<b-field :label="$t('Image')" :message="fieldText('image')" :type="fieldType('image')">
				<b-input v-model="form.image" placeholder="nginx:1.27" />
			</b-field>
			<p class="mb-3 is-size-7 has-text-full-03">{{ $t('An image of a public registry: every box pulls it on its own.') }}</p>

			<b-field v-if="!service" :label="$t('Copies')">
				<b-radio v-model="form.mode" native-value="replicated">{{ $t('A number of copies') }}</b-radio>
				<b-radio v-model="form.mode" native-value="global">{{ $t('One on every box') }}</b-radio>
			</b-field>
			<b-field v-if="replicated" :label="service ? $t('Copies') : ''" :message="fieldText('replicas')" :type="fieldType('replicas')">
				<b-input v-model="form.replicas" :aria-label="$t('Number of copies')" inputmode="numeric" />
			</b-field>

			<template v-if="!service && boxes.length">
				<p class="label">{{ $t('Boxes') }}</p>
				<p class="mb-2 is-size-7 has-text-full-03">{{ $t('None chosen: any box of the cluster. A box that joins the cluster later is not added to a service that names its boxes.') }}</p>
				<div class="swarm-service-boxes mb-3">
					<b-checkbox v-for="box in boxes" :key="box.value" v-model="form.boxes" :native-value="box.value">{{ box.name }}</b-checkbox>
				</div>
			</template>

			<p class="label">{{ $t('Published ports') }}</p>
			<p class="mb-2 is-size-7 has-text-full-03">{{ $t('Published on every box of the cluster. Leave the published port empty and Docker chooses one.') }}</p>
			<div v-for="(row, i) in form.ports" :key="row.id" class="swarm-service-row">
				<b-input v-model="row.published" :aria-label="$t('Published port')" :placeholder="$t('Published')" inputmode="numeric" />
				<b-input v-model="row.target" :aria-label="$t('Port in the container')" :placeholder="$t('Container')" inputmode="numeric" />
				<b-select v-model="row.protocol" :aria-label="$t('Protocol')">
					<option value="tcp">TCP</option>
					<option value="udp">UDP</option>
				</b-select>
				<button :aria-label="$t('Remove')" class="fleet-icon-button" type="button" @click="form.ports.splice(i, 1)">
					<b-icon icon="close-outline" pack="casa" />
				</button>
				<p v-if="rowProblem('ports', i)" class="help is-danger swarm-service-help">{{ rowProblem('ports', i) }}</p>
			</div>
			<b-button class="mb-3" rounded size="is-small" @click="addPort">{{ $t('Add a port') }}</b-button>

			<p class="label">{{ $t('Variables') }}</p>
			<div v-for="(row, i) in form.env" :key="row.id" class="swarm-service-row is-env">
				<b-input v-model="row.key" :aria-label="$t('Variable name')" :placeholder="$t('Name')" />
				<b-input v-model="row.value" :aria-label="$t('Variable value')" :placeholder="$t('Value')" />
				<button :aria-label="$t('Remove')" class="fleet-icon-button" type="button" @click="form.env.splice(i, 1)">
					<b-icon icon="close-outline" pack="casa" />
				</button>
				<p v-if="rowProblem('env', i)" class="help is-danger swarm-service-help">{{ rowProblem('env', i) }}</p>
			</div>
			<b-button class="mb-3" rounded size="is-small" @click="addEnv">{{ $t('Add a variable') }}</b-button>

			<p class="label">{{ $t('Health check') }}</p>
			<div :aria-label="$t('Health check')" class="swarm-service-choices mb-3" role="radiogroup">
				<b-radio v-for="(words, kind) in HEALTH_KINDS" :key="kind" v-model="form.health.kind" :native-value="kind">{{ $t(words) }}</b-radio>
			</div>
			<template v-if="form.health.kind === 'command'">
				<b-field :message="$t('Run in the container by its shell; it fails when it ends with an error.')">
					<b-input v-model="form.health.test" :aria-label="$t('Command of the health check')" placeholder="wget -q --spider http://localhost/" />
				</b-field>
				<div class="swarm-service-health">
					<b-field :label="$t('Every (s)')" custom-class="is-small">
						<b-input v-model="form.health.interval" inputmode="numeric" placeholder="30" />
					</b-field>
					<b-field :label="$t('Wait at most (s)')" custom-class="is-small">
						<b-input v-model="form.health.timeout" inputmode="numeric" placeholder="30" />
					</b-field>
					<b-field :label="$t('Grace at start (s)')" custom-class="is-small">
						<b-input v-model="form.health.start_period" inputmode="numeric" placeholder="0" />
					</b-field>
					<b-field :label="$t('Failures before unhealthy')" custom-class="is-small">
						<b-input v-model="form.health.retries" inputmode="numeric" placeholder="3" />
					</b-field>
				</div>
				<p class="mb-2 is-size-7 has-text-full-03">{{ $t('Empty: Docker\'s default.') }}</p>
			</template>
			<p v-if="fieldText('health')" class="help is-danger mb-2">{{ fieldText('health') }}</p>

			<p class="label mt-3">{{ $t('Limits') }}</p>
			<div class="swarm-service-limits">
				<b-field :label="$t('Memory')" :message="fieldText('memory')" :type="fieldType('memory')" custom-class="is-small">
					<b-input v-model="form.memory" :aria-label="$t('Memory limit')" inputmode="decimal" :placeholder="$t('None')" />
					<b-select v-model="form.memory_unit" :aria-label="$t('Unit')">
						<option value="MB">{{ $t('MB') }}</option>
						<option value="GB">{{ $t('GB') }}</option>
					</b-select>
				</b-field>
				<b-field :label="$t('Cores')" :message="fieldText('cpu')" :type="fieldType('cpu')" custom-class="is-small">
					<b-input v-model="form.cpu" :aria-label="$t('CPU limit in cores')" inputmode="decimal" :placeholder="$t('None')" />
				</b-field>
			</div>
			<p class="mb-3 is-size-7 has-text-full-03">{{ $t('For each task. Empty: no limit. A task that goes past its memory limit is stopped and started again.') }}</p>

			<!-- a job runs to its end: Docker takes no update order for it -->
			<template v-if="service && service.mode !== 'job'">
				<p class="label">{{ $t('Update order') }}</p>
				<div :aria-label="$t('Update order')" class="swarm-service-choices mb-2" role="radiogroup">
					<b-radio v-for="(words, order) in ORDERS" :key="order" v-model="form.order" :native-value="order">{{ $t(words) }}</b-radio>
				</div>
				<p class="is-size-7 has-text-full-03">{{ $t('New task first: the service keeps running while it changes. Without a health check, a new task counts as ready as soon as it has started, so this does not wait for it to work.') }}</p>
			</template>
			<p v-if="unchanged" class="help mt-3">{{ $t('Nothing was changed') }}</p>
		</section>

		<footer class="modal-card-foot is-flex is-justify-content-flex-end">
			<b-button :label="$t('Cancel')" rounded @click="$emit('close')" />
			<b-button :label="service ? $t('Save') : $t('Create')" :loading="busy" rounded type="is-primary" @click="submit" />
		</footer>
	</div>
</template>

<script>
import { checkServiceForm, cpuForm, envRows, HEALTH_KIND_WORDS, healthForm, imageName, memoryForm, portRows, serviceChanges, serviceRefusal, UPDATE_ORDER_WORDS } from './swarmServiceData'

let next = 0
const withId = rows => rows.map(row => ({ id: next++, ...row }))

export default {
	name: 'SwarmServiceDialog',
	props: {
		// the service to change; none: a new one
		service: { type: Object, default: null },
		// where a new service may run: [{ value, name }]
		boxes: { type: Array, default: () => [] },
		// (body) => Promise: the call, which the section owns
		save: { type: Function, required: true },
	},
	emits: ['close'],
	data() {
		const s = this.service
		return {
			form: {
				name: '',
				image: imageName(s?.image),
				mode: 'replicated',
				replicas: String(s ? s.replicas : 1),
				boxes: [],
				ports: withId(portRows(s?.ports)),
				env: withId(envRows(s?.env)),
				health: healthForm(s?.health),
				...memoryForm(s?.memory_limit),
				cpu: cpuForm(s?.cpu_limit),
				// a job has none to send
				order: s?.mode === 'job' ? '' : (s?.update_order || 'stop-first'),
			},
			HEALTH_KINDS: HEALTH_KIND_WORDS,
			ORDERS: UPDATE_ORDER_WORDS,
			problem: null,
			unchanged: false,
			error: '',
			busy: false,
		}
	},
	computed: {
		replicated() {
			return this.service ? this.service.mode === 'replicated' : this.form.mode === 'replicated'
		},
	},
	methods: {
		fieldText(field) {
			return this.problem?.field === field ? this.$t(this.problem.text) : ''
		},
		fieldType(field) {
			return this.problem?.field === field ? 'is-danger' : ''
		},
		rowProblem(field, index) {
			return this.problem?.field === field && this.problem.index === index ? this.$t(this.problem.text) : ''
		},
		addPort() {
			this.form.ports.push({ id: next++, published: '', target: '', protocol: 'tcp', mode: 'ingress' })
		},
		addEnv() {
			this.form.env.push({ id: next++, key: '', value: '' })
		},
		async submit() {
			// Buefy's loading does not disable the button: a second Enter would send twice
			if (this.busy) {
				return
			}
			const checked = this.service ? serviceChanges(this.service, this.form) : checkServiceForm(this.form)
			this.problem = checked.problem || null
			this.unchanged = !checked.problem && !Object.keys(checked.body).length
			if (checked.problem || this.unchanged) {
				return
			}
			this.busy = true
			this.error = ''
			try {
				await this.save(checked.body)
				this.$emit('close')
			} catch (e) {
				this.error = serviceRefusal(e, this.$t, { create: !this.service })
			} finally {
				this.busy = false
			}
		},
	},
}
</script>

<style lang="scss" scoped>
.swarm-service-dialog .label {
	margin-bottom: 0.25rem;
}

.swarm-service-row {
	display: grid;
	grid-template-columns: 1fr 1fr auto auto;
	gap: 0.5rem;
	align-items: start;
	margin-bottom: 0.5rem;

	&.is-env {
		grid-template-columns: 1fr 1fr auto;
	}
}

.swarm-service-help {
	grid-column: 1 / -1;
	margin-top: -0.25rem;
}

.swarm-service-choices {
	display: flex;
	flex-wrap: wrap;
	gap: 0.25rem 0;

	// each choice keeps its words on one line and goes under the other when they do not fit
	.b-radio {
		flex: 0 1 auto;
		white-space: nowrap;
	}
}

.swarm-service-health,
.swarm-service-limits {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(9rem, 1fr));
	gap: 0 0.75rem;
}

.swarm-service-limits {
	grid-template-columns: repeat(auto-fill, minmax(11rem, 1fr));
}

.swarm-service-boxes {
	display: flex;
	flex-wrap: wrap;
	gap: 0.5rem 1rem;
}
</style>
