<template>
	<div class="modal-card monitors-modal touch-targets">
		<header class="modal-card-head">
			<h3 class="title is-header">
				{{ $t('Address monitoring') }}
			</h3>
		</header>

		<section class="modal-card-body">
			<p class="settings-intro mb-3">
				{{ $t('The box asks each address every minute, this page open or not. After three failed reads in a row, an alert is sent, and another when the address answers again. An app of this box is watched by the address of the box on the network, not by localhost.') }}
			</p>

			<b-message v-if="error" class="mb-3" data-monitors-error size="is-small" type="is-danger">
				{{ error }}
			</b-message>

			<template v-if="loaded">
				<p v-if="!rows.length && !editing" class="is-size-7 mb-3" data-monitors-none>
					{{ $t('No address is watched yet.') }}
				</p>
				<!-- a name and an address are text someone typed: text only, never markup -->
				<div v-for="row in rows" :key="row.id" :data-monitor="row.id" class="settings-card is-flex is-flex-wrap-wrap is-align-items-center is-gap-1">
					<div class="monitor-text is-flex-grow-1">
						<div class="has-text-weight-semibold" data-monitor-name>
							{{ row.name }}
						</div>
						<div class="is-size-7 _has-text-gray monitor-url" data-monitor-url>
							{{ row.url }}
						</div>
						<div :class="{ 'has-text-danger': row.reading.level === 'danger' || row.reading.level === 'warning', 'has-text-success': row.reading.level === 'ok' }" class="is-size-7" data-monitor-reading>
							{{ row.reading.text }}<template v-if="row.error && row.reading.level !== 'ok'"> ({{ row.error }})</template>
						</div>
					</div>
					<div class="is-flex is-flex-wrap-wrap is-gap-1">
						<b-button :aria-label="$t('Edit {name}', { name: row.name })" :disabled="busy" data-monitor-edit rounded size="is-small" @click="edit(row)">
							{{ $t('Edit') }}
						</b-button>
						<b-button :aria-label="$t('Delete {name}', { name: row.name })" :disabled="busy" data-monitor-delete rounded size="is-small" type="is-danger" @click="remove(row)">
							{{ $t('Delete') }}
						</b-button>
					</div>
				</div>

				<form v-if="editing" class="settings-card" data-monitors-form @submit.prevent="save">
					<b-field :label="$t('Name')" :message="tried && !nameOk ? $t('Give the address a name.') : ''" :type="tried && !nameOk ? 'is-danger' : ''">
						<b-input v-model="editing.name" :disabled="busy" autocomplete="off" data-monitors-name maxlength="60" placeholder="Immich" />
					</b-field>
					<b-field :label="$t('Address to watch')" :message="tried && !urlOk ? $t('An address starts with http:// or https://') : ''" :type="tried && !urlOk ? 'is-danger' : ''">
						<b-input v-model="editing.url" :disabled="busy" autocomplete="off" data-monitors-url placeholder="http://192.168.1.20:2283" spellcheck="false" />
					</b-field>
					<b-field>
						<b-checkbox v-model="editing.insecure_tls" :disabled="busy" data-monitors-insecure>
							{{ $t('Accept a self-signed certificate') }}
						</b-checkbox>
					</b-field>
					<div class="is-flex is-flex-wrap-wrap is-gap-1">
						<b-button :disabled="busy" :label="$t('Save')" :loading="busy" data-monitors-save native-type="submit" rounded type="is-primary" />
						<b-button :disabled="busy" :label="$t('Cancel')" data-monitors-cancel rounded @click="editing = null" />
					</div>
				</form>
				<template v-else>
					<b-button v-if="rows.length < max" :disabled="busy" class="mt-3" data-monitors-add rounded type="is-primary" @click="edit(null)">
						{{ $t('Add an address') }}
					</b-button>
					<p v-else class="is-size-7 mt-3" data-monitors-full>
						{{ $t('{count} addresses at most.', { count: max }) }}
					</p>
				</template>
			</template>
			<b-loading :is-full-page="false" :model-value="!loaded && !error" />
		</section>

		<footer class="modal-card-foot is-flex is-justify-content-flex-end">
			<b-button :label="$t('Close')" rounded @click="$emit('close')" />
		</footer>
	</div>
</template>

<script>
import escape from 'lodash/escape'
import { monitorReading } from '@/components/dashboard/healthTiles'
import events from '@/events/events'
import { createMonitor, deleteMonitor, listMonitors, updateMonitor } from '@/service/monitors'
import { readMark, share } from '@/service/monitorsStatus'

// the list is read again while the window is open: a new address is read by the box within seconds
const EVERY_MS = 10 * 1000

export default {
	name: 'MonitorsModal',
	emits: ['close'],
	data() {
		// editing: null, or { id, name, url, insecure_tls } while the form is open (id '' for a new address)
		return { loaded: false, list: [], editing: null, tried: false, busy: false, error: '', timer: 0, max: 20 }
	},
	computed: {
		rows() {
			return this.list.map(monitor => ({ ...monitor, reading: monitorReading(monitor, this.$t) }))
		},
		nameOk() {
			return this.editing.name.trim() !== ''
		},
		urlOk() {
			return /^https?:\/\/[^\s/]/i.test(this.editing.url.trim())
		},
	},
	mounted() {
		this.load()
		this.timer = setInterval(() => document.hidden || this.busy || this.load(), EVERY_MS)
	},
	beforeUnmount() {
		clearInterval(this.timer)
	},
	methods: {
		async load() {
			try {
				const mark = readMark()
				this.list = await listMonitors()
				share(this.list, mark)
				this.loaded = true
			} catch (error) {
				this.error = this.$t('The addresses could not be loaded: {error}', { error: error.message })
			}
		},
		edit(row) {
			this.tried = false
			this.error = ''
			this.editing = row ? { id: row.id, name: row.name, url: row.url, insecure_tls: row.insecure_tls === true } : { id: '', name: '', url: '', insecure_tls: false }
		},
		save() {
			this.tried = true
			if (!this.nameOk || !this.urlOk)
				return
			const { id, ...monitor } = this.editing
			this.apply(async () => {
				await (id ? updateMonitor(id, monitor) : createMonitor(monitor))
				this.editing = null
			})
		},
		remove(row) {
			this.$buefy.dialog.confirm({
				// shown as HTML: a sentence of ours, and the name escaped
				message: this.$t('Stop watching {name}?', { name: escape(row.name) }),
				type: 'is-danger',
				confirmText: this.$t('Delete'),
				cancelText: this.$t('Cancel'),
				onConfirm: () => this.apply(() => deleteMonitor(row.id)),
			})
		},
		async apply(change) {
			this.busy = true
			this.error = ''
			try {
				await change()
			} catch (error) {
				// the box says what it refuses, in its own words
				this.error = this.$t('The change could not be saved: {error}', { error: error.message })
				this.busy = false
				return
			}
			this.busy = false
			await this.load()
			this.$EventBus?.$emit?.(events.MONITORS_CHANGED)
		},
	},
}
</script>

<style lang="scss" scoped>
.monitor-text {
	min-width: 0;
}

// an address is long and has no space: it wraps inside its card
.monitor-url {
	font-family: monospace;
	overflow-wrap: anywhere;
}
</style>
