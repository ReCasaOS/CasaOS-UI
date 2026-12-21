<template>
	<div class="modal-card vm-page touch-targets">
		<header class="modal-card-head has-tile">
			<span class="_tile" aria-hidden="true"><b-icon icon="monitor" /></span>
			<div class="is-flex is-align-items-center is-flex-grow-1">
				<h3 class="title is-header mb-0 mr-2">{{ $t('Multipass') }}</h3>
			</div>
			<span v-if="status.ready" class="_chip is-ok">{{ status.version || $t('Ready') }}</span>
			<button :aria-label="$t('Close')" class="close-button ml-2" type="button" @click="$emit('close')">
				<b-icon icon="close-outline" pack="casa" />
			</button>
		</header>

		<section class="modal-card-body">
			<b-loading :active="loading && !instances.length" :is-full-page="false"></b-loading>

			<section v-if="!loading && !status.ready" class="settings-card has-anatomy vm-empty">
				<div class="_head">
					<span class="_tile is-plain" aria-hidden="true"><b-icon icon="monitor" /></span>
					<div class="_text">
						<p class="_name">{{ emptyTitle }}</p>
						<p class="_hint">{{ emptyHint }}</p>
						<p v-if="status.install?.log" class="_hint">{{ status.install.log }}</p>
					</div>
					<b-button v-if="canInstall" rounded type="is-primary" :loading="installing" @click="install">
						{{ $t('Install Multipass') }}
					</b-button>
				</div>
			</section>

			<template v-else-if="status.ready">
				<section class="settings-card mb-4">
					<p class="_name mb-3">{{ $t('New instance') }}</p>
					<div class="columns is-multiline">
						<div class="column is-3">
							<b-field :label="$t('Name')">
								<b-input v-model="form.name" maxlength="63" />
							</b-field>
						</div>
						<div class="column is-3">
							<b-field :label="$t('Image')">
								<b-select v-model="form.image" expanded>
									<option v-for="image in images" :key="image.name" :value="image.name">
										{{ image.description || image.name }}
									</option>
								</b-select>
							</b-field>
						</div>
						<div class="column is-2">
							<b-field :label="$t('CPUs')">
								<b-input v-model.number="form.cpus" type="number" min="1" max="32" />
							</b-field>
						</div>
						<div class="column is-2">
							<b-field :label="$t('Memory')">
								<b-input v-model="form.memory" />
							</b-field>
						</div>
						<div class="column is-2">
							<b-field :label="$t('Disk')">
								<b-input v-model="form.disk" />
							</b-field>
						</div>
					</div>
					<b-button rounded type="is-primary" :loading="launching" @click="launch">{{ $t('Launch') }}</b-button>
					<p v-if="status.launch?.state === 'running'" class="_hint mt-2">{{ $t('Launching {name}…', { name: status.launch.name }) }}</p>
					<p v-if="error" class="help is-danger">{{ error }}</p>
				</section>

				<section v-if="!instances.length" class="settings-card has-anatomy vm-empty">
					<div class="_head">
						<span class="_tile is-plain" aria-hidden="true"><b-icon icon="monitor" /></span>
						<div class="_text">
							<p class="_name">{{ $t('No Multipass instances yet') }}</p>
							<p class="_hint">{{ $t('Launch an Ubuntu image. The guest is reached at its IP address.') }}</p>
						</div>
					</div>
				</section>

				<table v-else class="table is-fullwidth">
					<thead>
						<tr>
							<th>{{ $t('Name') }}</th>
							<th>{{ $t('State') }}</th>
							<th>{{ $t('IPv4') }}</th>
							<th>{{ $t('Release') }}</th>
							<th></th>
						</tr>
					</thead>
					<tbody>
						<tr v-for="item in instances" :key="item.name">
							<td>{{ item.name }}</td>
							<td>{{ item.state }}</td>
							<td>{{ (item.ipv4 || []).join(', ') || '—' }}</td>
							<td>{{ item.release }}</td>
							<td class="has-text-right">
								<b-button v-if="item.state !== 'Running'" size="is-small" @click="act(item, 'start')">{{ $t('Start') }}</b-button>
								<b-button v-if="item.state === 'Running'" size="is-small" @click="act(item, 'stop')">{{ $t('Stop') }}</b-button>
								<b-button size="is-small" @click="act(item, 'restart')">{{ $t('Restart') }}</b-button>
								<b-button size="is-small" type="is-danger" @click="remove(item)">{{ $t('Delete') }}</b-button>
							</td>
						</tr>
					</tbody>
				</table>
			</template>
		</section>
	</div>
</template>

<script>
import multipassApi from './api'

export default {
	name: 'MultipassPage',
	emits: ['close'],
	data() {
		return {
			loading: true,
			installing: false,
			launching: false,
			error: '',
			status: {},
			images: [],
			instances: [],
			form: { name: '', image: 'lts', cpus: 1, memory: '1G', disk: '5G' },
			timer: null,
		}
	},
	computed: {
		canInstall() {
			return this.status.supported && !this.status.installed && this.status.install?.state !== 'running'
		},
		emptyTitle() {
			if (this.status.reason === 'kvm') {
				return this.$t('This machine has no KVM.')
			}
			if (this.status.reason === 'linux') {
				return this.$t('Multipass runs on Linux.')
			}
			return this.$t('Multipass is not installed.')
		},
		emptyHint() {
			if (!this.status.supported) {
				return this.$t('Multipass needs a Linux host with /dev/kvm.')
			}
			return this.$t('Install Multipass to create Ubuntu virtual machines from the dashboard.')
		},
	},
	mounted() {
		this.refresh()
		this.timer = setInterval(() => this.refresh({ quiet: true }), 4000)
	},
	beforeUnmount() {
		clearInterval(this.timer)
	},
	methods: {
		async refresh({ quiet } = {}) {
			if (!quiet) {
				this.loading = true
			}
			try {
				const status = (await multipassApi.status()).data.data || {}
				this.status = status
				if (status.ready) {
					const [images, instances] = await Promise.all([multipassApi.images(), multipassApi.instances()])
					this.images = images.data.data?.images || []
					this.instances = instances.data.data?.instances || []
					if (!this.form.image && this.images[0]) {
						this.form.image = this.images[0].name
					}
				} else {
					this.images = []
					this.instances = []
				}
				this.error = ''
			} catch (e) {
				this.error = e.response?.data?.message || e.message
			} finally {
				this.loading = false
				this.installing = this.status.install?.state === 'running'
				this.launching = this.status.launch?.state === 'running'
			}
		},
		async install() {
			this.installing = true
			try {
				await multipassApi.install()
				await this.refresh()
			} catch (e) {
				this.error = e.response?.data?.message || e.message
				this.installing = false
			}
		},
		async launch() {
			this.launching = true
			this.error = ''
			try {
				await multipassApi.launch({
					name: this.form.name,
					image: this.form.image,
					cpus: Number(this.form.cpus) || 1,
					memory: this.form.memory,
					disk: this.form.disk,
				})
				await this.refresh()
			} catch (e) {
				this.error = e.response?.data?.message || e.message
				this.launching = false
			}
		},
		async act(item, action) {
			try {
				await multipassApi.action(item.name, action)
				await this.refresh({ quiet: true })
			} catch (e) {
				this.error = e.response?.data?.message || e.message
			}
		},
		remove(item) {
			this.$buefy.dialog.confirm({
				title: this.$t('Attention'),
				message: this.$t('Delete {name}? The disk is removed.', { name: item.name }),
				type: 'is-dark',
				confirmText: this.$t('Delete'),
				cancelText: this.$t('Cancel'),
				onConfirm: async () => {
					try {
						await multipassApi.remove(item.name)
						await this.refresh({ quiet: true })
					} catch (e) {
						this.error = e.response?.data?.message || e.message
					}
				},
			})
		},
	},
}
</script>
