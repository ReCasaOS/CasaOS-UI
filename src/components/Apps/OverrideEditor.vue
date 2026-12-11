<template>
	<section class="modal-card-body override-editor is-relative">
		<b-loading v-if="loading" :is-full-page="false" :model-value="true" />

		<b-message v-else-if="loadError" size="is-small" type="is-danger">
			{{ loadError }}
		</b-message>

		<template v-else-if="view">
			<p class="has-text-full-03 is-size-7 mb-2">
				{{ $t('Your own changes to this app, kept out of its repository in {file}: Git updates keep it, and every deployment reads it after the repository\'s compose file. Applying an empty file deletes it.', { file: view.path }) }}
			</p>

			<b-message v-if="view.tracked" class="mb-3" data-override-tracked size="is-small" type="is-info">
				{{ $t('The repository has its own {file}, so it cannot be edited here: an edit would modify a tracked file and block every later deployment.', { file: view.path }) }}
			</b-message>
			<b-message v-if="view.upstream" class="mb-3" data-override-upstream size="is-small" type="is-warning">
				{{ $t('The repository now adds its own {file}, and updates stop on yours. Move your changes aside, delete this file, then update.', { file: view.path }) }}
			</b-message>
			<b-message v-if="view.ignored" class="mb-3" data-override-ignored size="is-small" type="is-warning">
				{{ $t('COMPOSE_FILE in this app\'s .env names the compose files, and not {file}: add it there, or it is ignored.', { file: view.path }) }}
			</b-message>
			<b-message v-if="sensitiveLines.length" class="mb-3" data-override-sensitive size="is-small" type="is-warning">
				<p>{{ $t('These services reach beyond their own container:') }}</p>
				<p v-for="line in sensitiveLines" :key="line">
					{{ line }}
				</p>
			</b-message>

			<!-- the repository's own file: shown, never editable here -->
			<pre v-if="view.tracked" class="override-editor__tracked" data-override-readonly>{{ draft }}</pre>
			<Codemirror v-else
				:options="cmOptions"
				:value="draft"
				class="override-editor__area"
				@input="onInput" />

			<b-message v-if="serverError" class="mt-3 mb-0" size="is-small" type="is-danger">
				{{ serverError }}
			</b-message>

			<div v-else-if="isDirty" class="mt-3 has-text-full-03 is-size-7">
				{{ $t('Unsaved changes.') }}
				<a href="#" @click.prevent="reset">{{ $t('Discard') }}</a>
			</div>
		</template>
	</section>
</template>

<script>
import escape from 'lodash/escape'
import Codemirror from '@/components/basicComponents/CodeMirror.vue'
import { sensitiveLabel } from './gitApps'

// What a new override starts from: every line a comment, so nothing is applied as it is.
export const OVERRIDE_EXAMPLE = `# Your own changes, merged over the repository's compose file.
# Uncomment and adapt, with the service names of this app.
#
# services:
#   app:
#     volumes:
#       - /DATA/Media/Music:/music
#     environment:
#       TZ: Europe/Paris
# x-casaos:
#   icon: https://example.com/icon.png
#   title:
#     en_us: My app
`

export default {
	name: 'OverrideEditor',
	components: { Codemirror },
	props: {
		// the git app's name
		app: { type: String, required: true },
	},
	emits: ['applied', 'state'],
	data() {
		return {
			loading: true,
			loadError: '',
			view: null,
			// what the editor starts from: the file, or the example when there is none
			base: '',
			draft: '',
			isApplying: false,
			serverError: '',
		}
	},
	computed: {
		cmOptions() {
			return {
				mode: 'text/x-yaml',
				theme: 'monokai',
				lineNumbers: true,
				lineWrapping: true,
				styleActiveLine: true,
			}
		},

		sensitiveLines() {
			return sensitiveLinesOf((this.view && this.view.sensitive) || {}, this.$t)
		},

		isDirty() {
			return this.draft !== this.base
		},

		canApply() {
			return Boolean(this.view) && !this.view.tracked && this.isDirty && !this.isApplying
		},
	},
	watch: {
		canApply: 'emitState',
		isApplying: 'emitState',
		isDirty: 'emitState',
	},
	mounted() {
		this.emitState()
		this.load()
	},
	beforeUnmount() {
		// a tab left while a save waits for its check: the save stops there
		this.unmounted = true
	},
	methods: {
		async load() {
			this.loading = true
			this.loadError = ''
			try {
				const res = await this.$api.gitApps.override(this.app)
				this.view = res.data.data
				this.base = this.view.content === null ? OVERRIDE_EXAMPLE : this.view.content
				this.draft = this.base
			} catch (error) {
				this.loadError = this.readServerError(error)
			} finally {
				this.loading = false
			}
		},

		emitState() {
			this.$emit('state', { canApply: this.canApply, isApplying: this.isApplying, isDirty: this.isDirty })
		},

		onInput(text) {
			this.draft = text
			this.serverError = ''
		},

		// Checked first, which says what the files with it reach beyond the container: the
		// owner confirms that before anything is written and the app starts again.
		async apply() {
			if (!this.canApply)
				return

			// what was checked, confirmed and written is the same text, whatever is typed meanwhile
			const content = this.draft
			this.isApplying = true
			this.serverError = ''
			try {
				const checked = await this.$api.gitApps.setOverride(this.app, content, true)
				const lines = sensitiveLinesOf(checked.data.data.sensitive || {}, this.$t)
				if (this.unmounted || (lines.length && !(await this.confirmSensitive(lines))) || this.unmounted)
					return

				const res = await this.$api.gitApps.setOverride(this.app, content, false)
				this.view = res.data.data
				this.base = this.view.content === null ? OVERRIDE_EXAMPLE : this.view.content
				// typed while it was written: kept, and still unsaved
				if (this.draft === content)
					this.draft = this.base
				this.$buefy.toast.open({
					message: this.view.restarted ? this.$t('Saved: the app started again with it.') : this.$t('Saved: the next deployment reads it.'),
					type: 'is-success',
				})
				// whether edits typed during the write are still unsaved
				this.$emit('applied', { dirty: this.isDirty })
			} catch (error) {
				this.serverError = this.readServerError(error)
			} finally {
				this.isApplying = false
			}
		},

		confirmSensitive(lines) {
			return new Promise((resolve) => {
				this.$buefy.dialog.confirm({
					title: this.$t('These services reach beyond their own container:'),
					message: lines.map(line => `<p>${escape(line)}</p>`).join(''),
					confirmText: this.$t('Apply'),
					cancelText: this.$t('Cancel'),
					type: 'is-warning',
					onConfirm: () => resolve(true),
					onCancel: () => resolve(false),
				})
			})
		},

		readServerError(error) {
			const data = error && error.response && error.response.data
			if (data && data.message)
				return data.message
			return (error && error.message) || this.$t('The server rejected this override.')
		},

		reset() {
			this.draft = this.base
			this.serverError = ''
		},
	},
}

// `service: option, option` per service, in the order of the names
function sensitiveLinesOf(sensitive, t) {
	return Object.keys(sensitive).sort().map(name => `${name}: ${sensitive[name].map(option => t(sensitiveLabel(option))).join(', ')}`)
}
</script>

<style lang="scss" scoped>
.override-editor {
  // the editor takes the height the window leaves, the messages around it stay in view
  display: flex;
  flex-direction: column;
  min-height: 10rem;

  > * {
    flex-shrink: 0;
  }

  &__tracked {
    min-height: 12rem;
    margin: 0;
    padding: 0.5rem 0.75rem;
    overflow: auto;
    border-radius: 0.5rem;
    font-size: 0.8125rem;
    white-space: pre-wrap;
  }

  &__area {
    flex: 1 1 0;
    min-height: 12rem;
    overflow: hidden;
    border-radius: 0.5rem;
    font-size: 0.8125rem;
  }
}
</style>
