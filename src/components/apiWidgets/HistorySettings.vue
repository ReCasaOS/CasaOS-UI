<template>
	<div v-if="config" class="history-settings">
		<p>{{ $t('Record selected numeric readings on this box. Background requests may wake disks. Use the original application history if available.') }}</p>
		<p v-if="insecure" role="status">{{ $t('This widget accepts a self-signed certificate.') }}</p>
		<p v-if="error" role="alert">{{ error }}</p>
		<p v-if="config.health && config.health !== 'ok'" role="status">{{ $t('Recording status') }} · {{ $t(statusLabel) }}</p>
		<div v-for="candidate in config.candidates" :key="candidate.row" class="history-field">
			<label><input :checked="Boolean(selection[candidate.fieldRef])" :disabled="busy || !candidate.eligible || (!selection[candidate.fieldRef] && selected.length >= 4)" type="checkbox" @change="pick(candidate.fieldRef, $event.target.checked)"> {{ candidate.label }} {{ candidate.unit }}</label>
			<select v-if="selection[candidate.fieldRef]" v-model="selection[candidate.fieldRef]" :aria-label="$t('Measurement type')" :disabled="busy">
				<option value="gauge">{{ $t('Measurement') }}</option>
				<option value="counter">{{ $t('Counter reading') }}</option>
			</select>
			<small v-else-if="!candidate.eligible">{{ $t('This field cannot be recorded.') }}</small>
		</div>
		<div class="history-field">
			<label>{{ $t('Recording interval (seconds)') }} <input v-model.number="interval" :min="refresh" max="3600" type="number" :disabled="busy"></label>
			<label>{{ $t('Keep recordings for') }} <select v-model.number="retention" :disabled="busy"><option :value="1">{{ $t('1 day') }}</option><option :value="7">{{ $t('7 days') }}</option></select></label>
		</div>
		<div class="history-field">
			<button :disabled="!valid || busy" type="button" @click="save('active')">{{ config.state === 'active' ? $t('Save recording settings') : $t('Start recording') }}</button>
			<button v-if="config.state === 'active'" :disabled="busy" type="button" @click="save('paused')">{{ $t('Pause recording') }}</button>
			<button v-if="config.series?.length" :disabled="busy" type="button" @click="confirmDelete = true">{{ $t('Delete recordings') }}</button>
		</div>
		<div v-if="confirmDelete" role="alert">
			<p>{{ $t('Stop recording and delete all recorded series for this widget?') }}</p>
			<div class="history-field"><button :disabled="busy" type="button" @click="remove">{{ $t('Delete') }}</button><button type="button" @click="confirmDelete = false">{{ $t('Cancel') }}</button></div>
		</div>
	</div>
	<p v-else-if="error" role="alert">{{ error }}</p>
</template>

<script>
import { deleteHistory, saveHistoryConfig } from '@/service/widgetHistory'
import { configFor, historySession, invalidateHistory } from './historyPreferences'

export default {
	props: {
		id: { type: String, required: true },
		insecure: Boolean,
		refresh: { type: Number, default: 300 },
	},
	emits: ['changed'],
	data: () => ({ config: null, etag: '', selection: {}, interval: 300, retention: 7, busy: false, error: '', confirmDelete: false, serial: 0 }),
	computed: {
		selected() { return Object.entries(this.selection).map(([fieldRef, kind]) => ({ fieldRef, kind })) },
		valid() { return this.selected.length > 0 && this.selected.length <= 4 && Number.isInteger(this.interval) && this.interval >= this.refresh && this.interval <= 3600 && [1, 7].includes(this.retention) && this.etag },
		statusLabel() {
			return {
				waiting: 'Waiting for first observation',
				unavailable: 'Source unavailable',
				clock: 'System clock changed',
				full: 'Recording storage full',
				blocked: 'Recording blocked',
			}[this.config.health] || 'Recording blocked'
		},
	},
	watch: { id: 'load' },
	mounted() { this.load() },
	beforeUnmount() { this.serial++ },
	methods: {
		pick(field, enabled) {
			if (enabled)
				this.selection[field] = 'gauge'
			else
				delete this.selection[field]
		},
		draw({ data, etag }) {
			this.config = data
			this.etag = etag
			this.selection = Object.fromEntries((data.series || []).filter(s => !s.closed && data.candidates.some(c => c.eligible && c.fieldRef === s.fieldRef)).map(s => [s.fieldRef, s.kind]))
			this.interval = Math.max(this.refresh, data.intervalSec || 300)
			this.retention = data.retentionDays || 7
		},
		async load() {
			const serial = ++this.serial
			try {
				const scope = historySession(this.$store)
				const config = await configFor(scope, this.id)
				if (serial === this.serial && scope === historySession(this.$store))
					this.draw(config)
			} catch {
				if (serial === this.serial)
					this.error = this.$t('Historical readings could not be loaded.')
			}
		},
		async change(call) {
			const scope = historySession(this.$store)
			if (!scope || !this.etag)
				return
			const serial = ++this.serial
			this.busy = true
			this.error = ''
			try {
				await call()
				if (serial !== this.serial || scope !== historySession(this.$store))
					return
				invalidateHistory(this.id)
				this.$emit('changed')
				await this.load()
			} catch (error) {
				if (serial === this.serial) {
					this.error = [409, 412, 428].includes(error.status) ? this.$t('Recording settings changed or quota reached. Review the current settings.') : this.$t('Recording settings could not be saved.')
					invalidateHistory(this.id)
					await this.load()
				}
			} finally {
				this.busy = false
			}
		},
		save(state) {
			if (!this.valid)
				return
			return this.change(() => saveHistoryConfig(this.id, this.etag, { state, intervalSec: this.interval, retentionDays: this.retention, selection: this.selected }))
		},
		remove() {
			this.confirmDelete = false
			return this.change(() => deleteHistory(this.id, this.etag))
		},
	},
}
</script>

<style scoped>
.history-settings { padding: .5rem; border: 1px solid currentColor; border-radius: .5rem; }
.history-field { display: flex; align-items: center; flex-wrap: wrap; gap: .5rem; margin-block: .4rem; }
.history-field :is(button, input[type=number], select) { color: inherit; background: var(--color-background, transparent); min-height: 44px; padding: 5px; border: 1px solid currentColor; border-radius: 6px; }
.history-field input[type=number] { width: 7em; }
</style>
