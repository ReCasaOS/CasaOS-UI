<template>
	<div class="modal-card backup-links touch-targets">
		<header class="modal-card-head">
			<h3 class="title is-header">{{ $t('Linked apps') }}</h3>
		</header>
		<section class="modal-card-body">
			<p class="mb-3">
				{{ $t('Apps that use another one, such as a Redis, log errors while it is stopped for its copy. Say which apps to stop along with it: they stop before it and start again after it.') }}
			</p>
			<p class="_has-text-gray is-size-7 mb-4">
				{{ $t('This holds for the whole box, whichever schedule or click starts the copy, as long as the copy stops the app. An app that answers DNS is never stopped.') }}
			</p>

			<b-message v-if="error" class="mb-3" size="is-small" type="is-danger">{{ error }}</b-message>

			<!-- nothing can be chosen until the links have loaded: saving over some that failed to load would drop them -->
			<template v-if="links">
				<b-field :label="$t('While this app is copied')" label-position="on-border">
					<b-select v-model="copied" :placeholder="$t('Choose an app')" expanded size="is-small">
						<option v-for="app in choices" :key="app.name" :value="app.name">
							{{ app.title }}{{ chosenFor(app.name).length ? ` (${chosenFor(app.name).length})` : '' }}
						</option>
					</b-select>
				</b-field>

				<fieldset v-if="copied" class="mt-4">
					<legend class="has-text-weight-semibold mb-2">{{ $t('Also stop') }}</legend>
					<div class="_grid">
						<b-checkbox v-for="app in choices.filter(app => app.name !== copied)" :key="app.name" :model-value="chosenFor(copied)"
							:native-value="app.name" size="is-small" @update:model-value="names => (links[copied] = names)">
							{{ app.title }}
						</b-checkbox>
					</div>
					<p v-if="took" class="_has-text-gray is-size-7 mt-3">
						{{ $t('The last copy that stopped {app} took {duration}: the linked apps are off a little longer than that.', { app: titleOf(copied), duration: took }) }}
					</p>
					<b-message v-if="gateways" class="mt-3 mb-0" size="is-small" type="is-warning">
						{{ $t('{apps}: what is reached through it, this dashboard from outside included, is cut off for as long as it is stopped.', { apps: gateways }) }}
					</b-message>
				</fieldset>
			</template>
		</section>
		<footer class="modal-card-foot is-flex is-justify-content-flex-end">
			<b-button rounded @click="$emit('close')">{{ $t('Cancel') }}</b-button>
			<b-button :disabled="!links" :loading="busy" rounded type="is-primary" @click="save">{{ $t('Save') }}</b-button>
		</footer>
	</div>
</template>

<script>
import { isGateway, lastStop, linkChoices, withoutEmpty } from './backupLinks.js'
import { durationText } from './backupScheduleGroups.js'

export default {
	name: 'backup-links-modal',
	props: {
		// { name, title } of the installed compose apps
		apps: { type: Array, required: true },
		// the run log, newest first
		runs: { type: Array, default: () => [] },
	},
	emits: ['close'],
	data() {
		return {
			// by app, the apps stopped with it; null until the box has answered
			links: null,
			// every app to show, those a link names and that are gone included
			choices: [],
			copied: null,
			busy: false,
			error: '',
		}
	},
	computed: {
		took() {
			const ms = lastStop(this.runs, this.copied)

			return ms === null ? '' : durationText(ms)
		},
		gateways() {
			return this.chosenFor(this.copied).filter(isGateway).map(this.titleOf).join(', ')
		},
	},
	async mounted() {
		try {
			const res = await this.$api.backup.getStopWith()
			const links = res.data && res.data.data && res.data.data.links
			if (!links) {
				throw new TypeError(this.$t('This box did not answer with a list.'))
			}
			this.choices = linkChoices(this.apps, links)
			this.copied = Object.keys(links)[0] || null
			this.links = links
		} catch (error) {
			this.error = this.$t('The linked apps could not be loaded: {error}', { error: this.messageOf(error) })
		}
	},
	methods: {
		chosenFor(name) {
			return (this.links && this.links[name]) || []
		},

		titleOf(name) {
			const app = this.choices.find(app => app.name === name)

			return app ? app.title : name
		},

		async save() {
			this.busy = true
			this.error = ''
			try {
				await this.$api.backup.saveStopWith(withoutEmpty(this.links))
				this.$buefy.toast.open({ message: this.$t('Saved'), type: 'is-success' })
				this.$emit('close')
			} catch (error) {
				this.error = this.messageOf(error)
			} finally {
				this.busy = false
			}
		},

		messageOf(error) {
			const data = error.response && error.response.data

			return (data && data.message) || error.message || String(error)
		},
	},
}
</script>

<style lang="scss" scoped>
.backup-links {
	max-width: 38rem;
	margin: 0 auto;
}

._grid {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(11rem, 1fr));
	gap: 0.5rem;

	.b-checkbox {
		min-width: 0;
		margin: 0;
	}

	:deep(.control-label) {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
}
</style>
