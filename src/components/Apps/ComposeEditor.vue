<template>
	<section class="modal-card-body compose-editor">
		<p class="has-text-full-03 is-size-7 mb-2">
			{{ $t('Edit the Docker Compose file of this app directly. Changes are validated before being applied.') }}
		</p>

		<b-message class="mb-3 code-words" size="is-small" type="is-warning">
			<template v-for="(part, i) in codeParts(hint)" :key="i">
				<code v-if="i % 2">{{ part }}</code><template v-else>{{ part }}</template>
			</template>
		</b-message>

		<div class="is-flex is-align-items-center is-flex-wrap-wrap is-gap-1 mb-2">
			<b-button :loading="isChecking"
				:disabled="isApplying"
				data-compose-validate
				icon-left="check"
				rounded
				size="is-small"
				@click="check">
				{{ $t('Validate') }}
			</b-button>
			<b-button data-compose-copy icon-left="content-copy" rounded size="is-small" @click="copyDraft">
				{{ $t('Copy') }}
			</b-button>
			<span v-if="checked && !localError && !serverError" class="ml-auto is-size-7 has-text-success" data-compose-valid role="status">
				{{ $t('The Compose file is valid.') }}
			</span>
		</div>

		<Codemirror ref="editor"
			:options="cmOptions"
			:value="draft"
			class="compose-editor__area"
			@input="onInput" />

		<b-message v-if="localError" class="mt-3 mb-0" data-compose-error size="is-small" type="is-danger">
			{{ localError }}
			<!-- a syntax error: the line at fault, quoted, and a way to reach it -->
			<template v-if="syntaxAt">
				<span class="is-block mt-1">
					{{ $t('Line {line}, column {column}: {reason}', syntaxAt) }}
					<a class="ml-1" data-compose-goto href="#" @click.prevent="goToLine(syntaxAt.line)">{{ $t('Go to line {line}', syntaxAt) }}</a>
				</span>
				<pre v-if="syntaxAt.snippet" class="compose-editor__snippet mt-2">{{ syntaxAt.snippet }}</pre>
				<span class="is-block mt-2">{{ $t('YAML counts spaces: indent with spaces, never tabs, and start the items of one list at the same column.') }}</span>
			</template>
		</b-message>

		<b-message v-else-if="serverError" class="mt-3 mb-0" size="is-small" type="is-danger">
			{{ serverError }}
		</b-message>

		<div v-if="isDirty && !localError && !serverError" class="mt-3 has-text-full-03 is-size-7">
			{{ $t('Unsaved changes.') }}
			<a href="#" @click.prevent="reset">{{ $t('Discard') }}</a>
		</div>
	</section>
</template>

<script>
import copy from 'clipboard-copy'
import { toRaw } from 'vue'
import Codemirror from '@/components/basicComponents/CodeMirror.vue'
import { codeParts } from './codeWords'
import { locateYAMLError, validateComposeYAML } from './composeValidation'

// Validation codes from composeValidation.js mapped to translatable messages.
const MESSAGES = {
	'empty': 'The Compose file is empty.',
	'syntax': 'This is not valid YAML.',
	'not-a-mapping': 'A Compose file must be a mapping, starting with keys such as "name" and "services".',
	'no-services': 'This Compose file declares no services.',
	'name-changed': 'The app name cannot be changed here: the server matches this file against the installed app "{name}". Reinstall the app to give it another name.',
}

export default {
	name: 'ComposeEditor',
	components: { Codemirror },
	props: {
		appId: { type: String, required: true },
		value: { type: String, default: '' },
	},
	emits: ['applied', 'state'],
	data() {
		return {
			draft: this.value,
			isApplying: false,
			isChecking: false,
			// the draft passed Validate, local checks and the server's dry run, and was not edited since
			checked: false,
			serverError: '',
			// where the syntax error of the draft is, when it has one (js-yaml, loaded on demand)
			syntaxAt: null,
			cmOptions: {
				mode: 'text/x-yaml',
				theme: 'monokai',
				lineNumbers: true,
				lineWrapping: true,
				styleActiveLine: true,
				// the editor marks the line at fault as you type
				lint: true,
				tabSize: 2,
				indentUnit: 2,
				indentWithTabs: false,
			},
		}
	},
	computed: {
		hint() {
			// eslint-disable-next-line no-template-curly-in-string -- the literal text the hint shows
			return this.$t('Values defined in the app\'s .env are kept as {ref}; other environment values are shown resolved.', { ref: '${VAR}' })
		},

		validation() {
			return validateComposeYAML(this.draft, this.appId)
		},

		localError() {
			if (this.validation.ok)
				return ''

			const message = this.$t(MESSAGES[this.validation.code] || MESSAGES.syntax, { name: this.appId })
			// the located error below says it better than the parser's own detail
			return this.validation.detail && !this.syntaxAt ? `${message} ${this.validation.detail}` : message
		},

		isDirty() {
			return this.draft !== this.value
		},

		canApply() {
			return this.validation.ok && this.isDirty && !this.isApplying
		},
	},
	watch: {
		value(next) {
			// The panel reloaded the app: drop the draft rather than silently keeping
			// edits made against a version that no longer exists.
			this.draft = next
			this.serverError = ''
			this.checked = false
		},
		draft: { handler: 'locateSyntaxError', immediate: true },
		canApply: 'emitState',
		isApplying: 'emitState',
		isDirty: 'emitState',
	},
	mounted() {
		this.emitState()
	},
	methods: {
		codeParts,

		async locateSyntaxError() {
			if (this.validation.code !== 'syntax') {
				this.syntaxAt = null
				return
			}
			const draft = this.draft
			const found = await locateYAMLError(draft)
			// a later keystroke asked again
			if (draft === this.draft)
				this.syntaxAt = found
		},

		goToLine(line) {
			// the view itself, not Vue's proxy of it: CodeMirror's private fields refuse a proxy
			const view = this.$refs.editor && toRaw(this.$refs.editor.view)
			if (!view)
				return
			const target = view.state.doc.line(Math.min(line, view.state.doc.lines))
			view.dispatch({ selection: { anchor: target.from }, scrollIntoView: true })
			view.focus()
		},

		emitState() {
			this.$emit('state', {
				canApply: this.canApply,
				isApplying: this.isApplying,
				isDirty: this.isDirty,
			})
		},

		onInput(code) {
			this.draft = code
			this.serverError = ''
			this.checked = false
		},

		// A browser may refuse the clipboard (a box served over plain http): say so.
		copyDraft() {
			Promise.resolve(copy(this.draft)).then(
				() => this.$buefy.toast.open({ message: this.$t('Copied to clipboard'), type: 'is-success' }),
				() => this.$buefy.toast.open({ message: this.$t('The text could not be copied.'), type: 'is-danger' }),
			)
		},

		// The server's dry run: port conflicts and Compose Specification errors the browser cannot see.
		async dryRun() {
			try {
				await this.$openAPI.appManagement.compose.applyComposeAppSettings(this.appId, this.draft, true, true)
				return true
			} catch (error) {
				this.serverError = this.readServerError(error)
				return false
			}
		},

		// Validate without applying: the local checks first (already shown), then the dry run.
		async check() {
			this.checked = false
			if (this.localError || this.isChecking)
				return

			this.isChecking = true
			this.serverError = ''
			const draft = this.draft
			const ok = await this.dryRun()
			this.isChecking = false
			// an edit made while the server answered is not what was checked: its answer, good or bad, is dropped
			if (draft !== this.draft) {
				this.serverError = ''
				return
			}
			this.checked = ok
		},

		/**
		 * Validate server-side with dry_run, then apply for real. The dry run is what
		 * surfaces port conflicts and Compose Specification errors that cannot be
		 * detected in the browser.
		 */
		async apply() {
			if (!this.canApply)
				return

			this.isApplying = true
			this.serverError = ''
			if (!await this.dryRun()) {
				this.isApplying = false
				return
			}

			try {
				await this.$openAPI.appManagement.compose.applyComposeAppSettings(this.appId, this.draft, false, true)
				this.$buefy.toast.open({
					message: this.$t('Changes are being applied.'),
					type: 'is-success',
				})
				this.$emit('applied', this.draft)
			} catch (error) {
				this.serverError = this.readServerError(error)
			} finally {
				this.isApplying = false
			}
		},

		/**
		 * `ports_in_use` is the only structured error the compose PUT returns, and the
		 * bare message ("there are ports in use") names none of them. Append them.
		 */
		portsInUse(data) {
			const inUse = data && data.data && data.data.ports_in_use
			if (!inUse)
				return ''

			return [].concat(inUse.TCP || [], inUse.UDP || []).join(', ')
		},

		readServerError(error) {
			const data = error && error.response && error.response.data
			if (data && data.message) {
				const ports = this.portsInUse(data)
				return ports ? `${data.message}: ${ports}` : data.message
			}

			if (typeof data === 'string' && data)
				return data

			if (error && error.message)
				return error.message

			return this.$t('The server rejected this Compose file.')
		},

		reset() {
			this.draft = this.value
			this.serverError = ''
			this.checked = false
		},
	},
}
</script>

<style lang="scss" scoped>
.compose-editor {
  .code-words code {
    padding: 0 0.25rem;
    border-radius: 0.25rem;
    background: var(--casa-hover-tint);
    color: inherit;
    font-size: 0.75rem;
  }

  &__snippet {
    margin: 0;
    background: rgba(0, 0, 0, 0.2);
    color: inherit;
    padding: 0.5rem 0.75rem;
    border-radius: 0.375rem;
    font-size: 0.75rem;
    line-height: 1.35;
    white-space: pre;
    overflow-x: auto;
  }

  // the editor takes the height the window leaves, the messages around it stay in view
  display: flex;
  flex-direction: column;

  > * {
    flex-shrink: 0;
  }

  // the class lands on the editor's own root (CodeMirror 6 wrapper): a descendant rule never matched
  &__area {
    flex: 1 1 0;
    min-height: 12rem;
    overflow: hidden;
    border-radius: 0.5rem;
    font-size: 0.8125rem;
  }
}
</style>
