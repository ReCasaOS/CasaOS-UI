<template>
	<section class="modal-card-body env-editor">
		<!-- read-only, the panel above says why and there is nothing to explain -->
		<template v-if="!readonly">
			<p class="has-text-full-03 is-size-7 mb-2">
				{{ $t('Edit the .env file of this app. Applying an empty file deletes it.') }}
			</p>

			<b-message class="mb-3 code-words" size="is-small" type="is-info">
				<ul>
					<li v-for="hint in hints" :key="hint">
						<template v-for="(part, i) in codeParts(hint)" :key="i">
							<code v-if="i % 2">{{ part }}</code><template v-else>{{ part }}</template>
						</template>
					</li>
				</ul>
			</b-message>
		</template>

		<div class="is-flex is-align-items-center is-justify-content-flex-end is-flex-wrap-wrap is-gap-1 mb-2">
			<b-button :aria-pressed="String(!masked)"
				:icon-left="masked ? 'eye-outline' : 'eye-off-outline'"
				data-env-mask
				rounded
				size="is-small"
				@click="masked = !masked">
				{{ masked ? $t('Show values') : $t('Hide values') }}
			</b-button>
			<template v-if="!readonly">
				<b-button :disabled="isApplying" data-env-import icon-left="file-upload-outline" rounded size="is-small" @click="$refs.file.click()">
					{{ $t('Import .env file') }}
				</b-button>
				<input ref="file" accept=".env,text/plain" class="is-hidden" tabindex="-1" type="file" @change="importFile">
			</template>
		</div>

		<!-- one variable without knowing the KEY=VALUE syntax: it only edits the draft, Apply saves it -->
		<template v-if="!readonly">
			<div class="is-flex is-align-items-center is-flex-wrap-wrap is-gap-1 mb-2">
				<b-input ref="name"
					v-model="newName"
					:aria-describedby="nameError ? 'env-add-error' : null"
					:aria-invalid="String(nameError)"
					:aria-label="$t('Variable name')"
					:placeholder="$t('Name')"
					autocapitalize="off"
					autocomplete="off"
					autocorrect="off"
					class="env-editor__name"
					data-env-name
					size="is-small"
					spellcheck="false"
					@update:model-value="nameError = false" />
				<!-- new-password: a browser must not fill the sign-in password into a hidden value -->
				<b-input v-model="newValue"
					:aria-label="$t('Variable value')"
					autocomplete="new-password"
					:placeholder="$t('Value')"
					:type="masked ? 'password' : 'text'"
					autocapitalize="off"
					autocorrect="off"
					class="env-editor__value"
					data-env-value
					size="is-small"
					spellcheck="false"
					@keydown.enter.prevent="addVariable" />
				<b-button :disabled="isApplying" data-env-add icon-left="plus" rounded size="is-small" @click="addVariable">
					{{ $t('Add') }}
				</b-button>
			</div>
			<p v-if="nameError" id="env-add-error" class="help is-danger mt-0 mb-2" role="alert">
				{{ $t('Use letters, digits and _, not starting with a digit.') }}
			</p>
		</template>

		<!-- hidden values: a read-only copy where every value is dots; the editor comes back with "Show values" -->
		<pre v-if="masked" :aria-label="$t('Values hidden')" class="env-editor__masked" data-env-masked>{{ maskedDraft }}</pre>
		<Codemirror v-else
			:options="cmOptions"
			:value="draft"
			class="env-editor__area"
			@input="onInput" />

		<b-message v-if="localError" class="mt-3 mb-0" size="is-small" type="is-danger">
			{{ localError }}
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
import Codemirror from '@/components/basicComponents/CodeMirror.vue'
import { codeParts } from './codeWords'
import { ENV_KEY, setVariable } from './envLines'

// What a line must start with to be worth sending: the server's dotenv parser
// is authoritative for everything after the `=`.
// What compose-go's dotenv parser takes as a key line: `KEY=`, `KEY:`, or a
// bare `KEY` inheriting the environment; names may carry `.`, `-`, `[`, `]`.
const ASSIGNMENT = /^(?:export\s+)?[\w.[\]-]+\s*(?:[=:]|$)/
// the key part of an assignment line, kept when its value is hidden
const KEY_PART = /^(\s*(?:export\s+)?[\w.[\]-]+\s*[=:])(.+)$/
// a bare KEY inherits its value: nothing to hide
const BARE_KEY = /^\s*(?:export\s+)?[\w.[\]-]+\s*$/
// a .env is a few lines: a bigger file is not one, and would only freeze the editor
const MAX_IMPORT_BYTES = 256 * 1024

export default {
	name: 'EnvEditor',
	components: { Codemirror },
	props: {
		appId: { type: String, required: true },
		value: { type: String, default: '' },
		// A git app whose repository tracks .env: an edit would modify a tracked file.
		readonly: { type: Boolean, default: false },
	},
	emits: ['applied', 'state'],
	data() {
		return {
			draft: this.value,
			isApplying: false,
			masked: false,
			newName: '',
			newValue: '',
			nameError: false,
			serverError: '',
			cmOptions: {
				mode: 'text/x-sh',
				theme: 'monokai',
				lineNumbers: true,
				lineWrapping: true,
				styleActiveLine: true,
				readOnly: this.readonly,
			},
		}
	},
	computed: {
		hints() {
			return [
				this.$t('One KEY=VALUE per line; a line starting with # is a comment.'),
				this.$t('Quote values as in a Docker Compose .env file.'),
				// eslint-disable-next-line no-template-curly-in-string -- the literal text the hint shows
				this.$t('Reference a key from the Compose file as {ref}.', { ref: '${KEY}' }),
				this.$t('Keys set by CasaOS (TZ, PUID, PGID) cannot be overridden here.'),
			]
		},

		maskedDraft() {
			// any other line (the rest of a quoted value over several lines) is hidden whole
			return this.draft.split(/\r?\n/).map((line) => {
				if (!line.trim() || line.trim().startsWith('#') || BARE_KEY.test(line))
					return line
				return KEY_PART.test(line) ? line.replace(KEY_PART, '$1••••••') : '••••••'
			}).join('\n')
		},

		// 1-based number of the first line that is neither blank, a comment nor an
		// assignment; 0 when there is none. An empty draft is valid: it deletes the file.
		badLine() {
			return 1 + this.draft.split('\n').findIndex((line) => {
				const text = line.trim()
				return text && !text.startsWith('#') && !ASSIGNMENT.test(text)
			})
		},

		localError() {
			return this.badLine ? this.$t('Line {n}: expected KEY=VALUE, a # comment or a blank line.', { n: this.badLine }) : ''
		},

		isDirty() {
			return this.draft !== this.value
		},

		canApply() {
			return !this.readonly && !this.localError && this.isDirty && !this.isApplying
		},
	},
	watch: {
		value(next) {
			// The panel reloaded the file: drop the draft rather than silently keeping
			// edits made against a version that no longer exists.
			this.draft = next
			this.serverError = ''
		},
		canApply: 'emitState',
		isApplying: 'emitState',
		isDirty: 'emitState',
	},
	mounted() {
		this.emitState()
	},
	methods: {
		codeParts,

		addVariable(event) {
			// an Enter that only confirms an input method's composition is not an "add"
			if (event?.isComposing || this.isApplying)
				return

			const name = this.newName.trim()
			this.nameError = !ENV_KEY.test(name)
			if (!this.nameError) {
				this.onInput(setVariable(this.draft, name, this.newValue))
				this.newName = ''
				this.newValue = ''
			}
			this.$refs.name.focus()
		},

		async importFile(event) {
			const file = event.target.files[0]
			event.target.value = ''
			if (!file)
				return

			if (file.size > MAX_IMPORT_BYTES) {
				this.$buefy.toast.open({ message: this.$t('This file is too large to be a .env file.'), type: 'is-danger' })
				return
			}
			// replaces the draft: nothing is applied, and Discard brings the file on the box back
			this.draft = (await file.text()).replace(/\r\n?/g, '\n')
			this.serverError = ''
		},

		emitState() {
			this.$emit('state', {
				canApply: this.canApply,
				isApplying: this.isApplying,
				isDirty: this.isDirty,
			})
		},

		onInput(text) {
			this.draft = text
			this.serverError = ''
		},

		/**
		 * Validate server-side with dry_run, then apply for real. The dry run is what
		 * surfaces dotenv syntax errors and keys CasaOS reserves.
		 */
		async apply() {
			if (!this.canApply)
				return

			this.isApplying = true
			this.serverError = ''

			try {
				await this.$api.container.applyComposeEnv(this.appId, this.draft, true)
				await this.$api.container.applyComposeEnv(this.appId, this.draft, false)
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

		readServerError(error) {
			const data = error && error.response && error.response.data
			if (data && data.message)
				return data.message

			if (typeof data === 'string' && data)
				return data

			return (error && error.message) || this.$t('The server rejected this .env file.')
		},

		reset() {
			this.draft = this.value
			this.serverError = ''
		},
	},
}
</script>

<style lang="scss" scoped>
.env-editor {
  .code-words code {
    padding: 0 0.25rem;
    border-radius: 0.25rem;
    background: var(--casa-hover-tint);
    color: inherit;
    font-size: 0.75rem;
  }

  &__name {
    flex: 1 1 8rem;
  }

  &__value {
    flex: 2 1 12rem;
  }

  &__masked {
    flex: 1 1 0;
    min-height: 12rem;
    margin: 0;
    padding: 0.5rem 0.75rem;
    overflow: auto;
    border-radius: 0.5rem;
    font-size: 0.8125rem;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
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
