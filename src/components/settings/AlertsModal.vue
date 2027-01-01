<template>
	<div class="modal-card alerts-modal touch-targets">
		<header class="modal-card-head">
			<h3 class="title is-header mb-0">
				{{ $t('Alerts') }}
			</h3>
			<DocsButton class="ml-auto" page="alerts/alerts" />
		</header>

		<section class="modal-card-body">
			<p class="settings-intro mb-3">
				{{ $t('Be told on your phone or by e-mail when something needs you: a backup that failed, a disk failing or full, an app that stopped, an update that paused.') }}
			</p>

			<b-message v-if="error" class="mb-3" size="is-small" type="is-danger">
				{{ error }}
			</b-message>

			<template v-if="view">
				<b-message v-if="view.last_failure" class="mb-3" size="is-small" type="is-warning">
					{{ $t('The last alert to {channel} could not be sent ({date}): {error}', {
						channel: channelName(view.last_failure.channel),
						date: new Date(view.last_failure.at).toLocaleString(),
						error: view.last_failure.error,
					}) }}
				</b-message>

				<h4 class="has-text-weight-bold mb-2">
					{{ $t('Channels') }}
				</h4>
				<p v-if="!view.channels.length" class="is-size-7 mb-3">
					{{ $t('No channel yet: nothing is sent. Add one below.') }}
				</p>
				<div v-for="channel in view.channels" :key="channel.id" class="channel settings-card is-flex is-flex-wrap-wrap is-align-items-center is-gap-1">
					<div class="is-flex-grow-1">
						<div class="has-text-weight-semibold">
							{{ channel.name }}
						</div>
						<div class="is-size-7 _has-text-gray">
							{{ channelDetail(channel) }}
						</div>
						<div v-if="tested[channel.id]" class="is-size-7">
							{{ tested[channel.id] }}
						</div>
					</div>
					<div class="is-flex is-flex-wrap-wrap is-gap-1">
						<!-- a channel not saved yet has no id: a test without one would go to every channel -->
						<b-button :disabled="!channel.id || saving" :loading="busy === channel.id" rounded size="is-small" @click="test(channel)">
							{{ $t('Test') }}
						</b-button>
						<b-button :disabled="saving" rounded size="is-small" @click="rename(channel)">
							{{ $t('Rename') }}
						</b-button>
						<b-button :disabled="saving" rounded size="is-small" type="is-danger" @click="remove(channel)">
							{{ $t('Remove') }}
						</b-button>
					</div>
				</div>
				<p class="is-size-7 _has-text-gray mb-3">
					{{ $t('A channel\'s address and its secrets stay on this box and are never shown again: to change them, remove the channel and add it again.') }}
				</p>

				<div class="settings-card">
					<h4 class="has-text-weight-bold mb-3">
						{{ $t('Add a channel') }}
					</h4>
					<b-field :label="$t('Name')" label-position="on-border">
						<b-input v-model="draft.name" :placeholder="$t('Phone')" expanded size="is-small" />
					</b-field>
					<b-field :label="$t('Service')" label-position="on-border">
						<b-select :model-value="draft.kind" expanded size="is-small" @update:model-value="pick">
							<option v-for="option in kinds" :key="option.id" :value="option.id">
								{{ $t(option.label) }}
							</option>
						</b-select>
					</b-field>
					<p class="is-size-7 _has-text-gray mb-3">
						{{ $t(kind.help) }}
					</p>
					<b-field v-for="field in kind.fields" :key="field.key" :label="$t(field.label)" label-position="on-border">
						<!-- new-password: the browser must not fill the dashboard's own login in here -->
						<b-input v-model="draft.values[field.key]"
							:autocomplete="field.secret ? 'new-password' : 'off'"
							:password-reveal="field.secret"
							:placeholder="field.placeholder"
							:type="field.secret ? 'password' : 'text'"
							expanded
							size="is-small" />
					</b-field>
					<div class="is-flex is-justify-content-flex-end">
						<b-button :disabled="!draft.name.trim() || !draftURL || saving"
							rounded
							size="is-small"
							type="is-primary"
							@click="add">
							{{ $t('Add channel') }}
						</b-button>
					</div>

				</div>

				<div class="settings-card">
					<h4 class="has-text-weight-bold mb-3">
						{{ $t('What to send') }}
					</h4>
					<b-field v-for="category in shownCategories" :key="category.key" class="mb-2">
						<b-checkbox :disabled="saving"
							:model-value="view.categories[category.key]"
							size="is-small"
							@update:model-value="save({ categories: { ...view.categories, [category.key]: $event } })">
							{{ $t(category.label) }}
						</b-checkbox>
					</b-field>
					<div class="is-flex is-align-items-center is-size-7">
						{{ $t('A disk counts as full above') }}
						<b-select :disabled="saving"
							:model-value="view.disk_threshold"
							class="ml-2"
							size="is-small"
							@update:model-value="save({ disk_threshold: $event })">
							<option v-for="percent in thresholds" :key="percent" :value="percent">
								{{ percent }} %
							</option>
						</b-select>
					</div>
					<!-- an older core sends no temperature thresholds and would ignore them -->
					<div v-for="temp in shownTemps" :key="temp.key" class="is-flex is-align-items-center is-size-7 mt-2">
						{{ $t(temp.label) }}
						<b-select :aria-label="$t(temp.label)"
							:disabled="saving"
							:model-value="view[temp.key]"
							class="ml-2"
							size="is-small"
							@update:model-value="save({ [temp.key]: $event })">
							<option v-for="degrees in temp.range" :key="degrees" :value="degrees">
								{{ degrees }} °C
							</option>
						</b-select>
					</div>
				</div>

				<!-- an older core sends no dashboard_url and would ignore it -->
				<div v-if="'dashboard_url' in view" class="settings-card">
					<h4 class="has-text-weight-bold mb-3">
						{{ $t('Link in the messages') }}
					</h4>
					<p class="is-size-7 _has-text-gray mb-3">
						{{ $t('Messages end with a link to this dashboard. Leave empty for the address the box picks, or type the one to use: an IP address, a host name or an https address.') }}
					</p>
					<b-field>
						<b-input v-model="address"
							:aria-label="$t('Link in the messages')"
							autocomplete="off"
							expanded
							placeholder="https://nas.example.com"
							size="is-small"
							@keyup.enter="saveAddress" />
						<p class="control">
							<b-button :disabled="saving || address.trim() === view.dashboard_url"
								rounded
								size="is-small"
								type="is-primary"
								@click="saveAddress">
								{{ $t('Save') }}
							</b-button>
						</p>
					</b-field>
				</div>
			</template>
			<b-loading :is-full-page="false" :model-value="!view && !error" />
		</section>

		<footer class="modal-card-foot is-flex is-justify-content-flex-end">
			<b-button :label="$t('Close')" rounded @click="$emit('close')" />
		</footer>
	</div>
</template>

<script>
import escape from 'lodash/escape'
import DocsButton from '@/components/basicComponents/DocsButton.vue'
import { ALERT_KINDS, blankValues, channelURL } from './alertChannels'

// The core names a channel's service by its URL's scheme: the two the forms build read as the forms name them.
const SERVICE_LABELS = { smtp: 'E-mail', telegram: 'Telegram' }

const blankDraft = kind => ({ name: '', kind, values: blankValues(kind) })

export default {
	name: 'AlertsModal',
	components: { DocsButton },
	emits: ['close'],
	data() {
		return {
			// GET /v1/sys/alerts: { channels: [{ id, name, service, host }], categories,
			// disk_threshold, dashboard_url, last_failure }. null until the core answers.
			view: null,
			// the dashboard address as typed: the core's at the first load and after it is saved
			address: '',
			error: '',
			saving: false,
			// the channel id a test is running for
			busy: '',
			// channel id -> what its last test said
			tested: {},
			kinds: ALERT_KINDS,
			draft: blankDraft('ntfy'),
			categories: [
				{ key: 'backups', label: 'A backup or a restore fails' },
				{ key: 'disks', label: 'A disk is failing, missing or full, or a RAID array lacks a disk' },
				{ key: 'updates', label: 'An update fails or pauses, or a new release is out' },
				{ key: 'apps', label: 'An app operation fails, or an app stops or keeps restarting' },
				{ key: 'resources', label: 'A container or a virtual machine uses too much processor or memory, or a virtual machine crashes' },
				{ key: 'fleet', label: 'Fleet' },
				{ key: 'app-updates', label: 'The night\'s automatic updates, and newer versions of images pinned to one' },
				{ key: 'cleanup', label: 'What the weekly cleanup freed, or why it failed' },
				{ key: 'vulnerabilities', label: 'A critical vulnerability, or one that attackers already exploit, in an app that has an update' },
				{ key: 'monitors', label: 'An address the box watches stops answering' },
			],
			// the core's bounds
			thresholds: Array.from({ length: 50 }, (_, i) => 50 + i),
			temps: [
				{ key: 'disk_temp_hdd', label: 'A hard disk is too hot from', range: Array.from({ length: 36 }, (_, i) => 35 + i) },
				{ key: 'disk_temp_ssd', label: 'An SSD or NVMe drive is too hot from', range: Array.from({ length: 51 }, (_, i) => 40 + i) },
				{ key: 'cpu_temp', label: 'The processor is too hot from (sent with the processor and memory alerts)', range: Array.from({ length: 46 }, (_, i) => 60 + i) },
			],
		}
	},
	computed: {
		// A core older than a category sends no such key: a box for it would be a switch that does nothing.
		shownCategories() {
			return this.categories.filter(category => !['resources', 'fleet', 'app-updates', 'cleanup', 'vulnerabilities', 'monitors'].includes(category.key) || Object.prototype.hasOwnProperty.call(this.view?.categories || {}, category.key))
		},
		shownTemps() {
			return this.temps.filter(temp => temp.key in (this.view || {}))
		},
		kind() {
			return ALERT_KINDS.find(kind => kind.id === this.draft.kind)
		},
		draftURL() {
			return channelURL(this.draft.kind, this.draft.values)
		},
	},
	mounted() {
		this.load()
	},
	methods: {
		async load() {
			try {
				const res = await this.$api.sys.getAlerts()
				const first = !this.view
				// Go writes an empty list as null
				this.view = { ...res.data.data, channels: res.data.data.channels || [] }
				// only at the first load: saving another setting must not wipe an address being typed
				if (first)
					this.address = this.view.dashboard_url || ''
			} catch (error) {
				this.error = this.$t('Alerts could not be loaded: {error}', { error: this.messageOf(error) })
			}
		},

		// change: any of { channels, categories, disk_threshold, dashboard_url }. The dialog moves at
		// once and ends where the core says it is: a refused PUT puts it back. Channels
		// are sent as PUT reads them: an id keeps its stored URL, a new one brings its url.
		async save(change) {
			const before = this.view
			this.view = { ...before, ...change }
			this.saving = true
			this.error = ''
			try {
				const body = change.channels
					? { ...change, channels: change.channels.map(({ id, name, url }) => ({ id, name, url })) }
					: change
				await this.$api.sys.setAlerts(body)
			} catch (error) {
				this.view = before
				this.error = this.messageOf(error)
				return false
			} finally {
				this.saving = false
			}
			await this.load()
			return true
		},

		// The core checks the address and answers it as a URL: the field then shows it so.
		async saveAddress() {
			// Enter is not stopped by the disabled button
			if (this.saving)
				return
			const typed = this.address
			// what was typed meanwhile is kept
			if (await this.save({ dashboard_url: typed.trim() }) && this.address === typed)
				this.address = this.view.dashboard_url || ''
		},

		pick(kind) {
			this.draft = { ...blankDraft(kind), name: this.draft.name }
		},

		// The URL goes to the core and is not kept here once it has it.
		async add() {
			const channels = [...this.view.channels, { name: this.draft.name.trim(), url: this.draftURL }]
			if (await this.save({ channels }))
				this.draft = blankDraft(this.draft.kind)
		},

		rename(channel) {
			this.$buefy.dialog.prompt({
				message: escape(this.$t('New name for {name}', { name: channel.name })),
				inputAttrs: { value: channel.name, required: true },
				confirmText: this.$t('Save'),
				cancelText: this.$t('Cancel'),
				trapFocus: true,
				onConfirm: name => this.save({
					channels: this.view.channels.map(other => (other.id === channel.id ? { ...other, name: name.trim() } : other)),
				}),
			})
		},

		remove(channel) {
			this.$buefy.dialog.confirm({
				message: escape(this.$t('Remove {name}? Alerts are no longer sent there.', { name: channel.name })),
				confirmText: this.$t('Remove'),
				cancelText: this.$t('Cancel'),
				type: 'is-danger',
				onConfirm: () => this.save({ channels: this.view.channels.filter(other => other.id !== channel.id) }),
			})
		},

		async test(channel) {
			this.busy = channel.id
			let said
			try {
				const res = await this.$api.sys.testAlerts({ channel_id: channel.id })
				const result = (res.data.data || []).find(one => one.id === channel.id) || {}
				said = result.ok ? this.$t('Sent') : this.$t('Not sent: {error}', { error: result.error })
			} catch (error) {
				said = this.$t('Not sent: {error}', { error: this.messageOf(error) })
			} finally {
				this.busy = ''
			}
			this.tested = { ...this.tested, [channel.id]: said }
		},

		// "E-mail · smtp.example.com"; telegram's host is "telegram", said once
		channelDetail({ service, host }) {
			const label = SERVICE_LABELS[service] ? this.$t(SERVICE_LABELS[service]) : service
			return [label, host !== service && host].filter(Boolean).join(' · ')
		},

		// the last failure names its channel (by name, or by id for an older core);
		// one that no longer matches is shown as the core wrote it
		channelName(id) {
			const channel = this.view.channels.find(one => one.id === id)
			return channel ? channel.name : id
		},

		messageOf(error) {
			const data = error.response && error.response.data

			return (data && data.message) || error.message || String(error)
		},
	},
}
</script>
