<template>
	<div class="modal-card global-variables-modal touch-targets">
		<header class="modal-card-head">
			<h3 class="title is-header">
				{{ $t('Global variables') }}
			</h3>
		</header>

		<section class="modal-card-body">
			<p class="settings-intro mb-3">
				{{ $t('Variables given to every app of this box, an API key for example. An app that sets a variable of the same name keeps its own.') }}
			</p>

			<b-message v-if="error" class="mb-3" data-globals-error size="is-small" type="is-danger">
				{{ error }}
			</b-message>

			<template v-if="loaded">
				<p v-if="!rows.length && !editing" class="is-size-7 mb-3" data-globals-none>
					{{ $t('No variable yet.') }}
				</p>
				<!-- a name and a value are text someone typed: text only, never markup -->
				<div v-for="row in rows" :key="row.key" :data-global="row.key" class="settings-card is-flex is-flex-wrap-wrap is-align-items-center is-gap-1">
					<div class="global-text is-flex-grow-1">
						<div class="has-text-weight-semibold global-mono" data-global-name>
							{{ row.key }}
						</div>
						<div class="is-size-7 _has-text-gray global-mono" data-global-value>
							{{ shown[row.key] ? row.value : '••••••••' }}
						</div>
					</div>
					<div class="is-flex is-flex-wrap-wrap is-gap-1">
						<b-button :aria-label="$t(shown[row.key] ? 'Hide the value of {name}' : 'Show the value of {name}', { name: row.key })" :aria-pressed="shown[row.key] ? 'true' : 'false'"
							data-global-reveal rounded size="is-small" @click="shown[row.key] = !shown[row.key]">
							{{ $t(shown[row.key] ? 'Hide' : 'Show') }}
						</b-button>
						<b-button :aria-label="$t('Edit {name}', { name: row.key })" :disabled="busy" data-global-edit rounded size="is-small" @click="edit(row)">
							{{ $t('Edit') }}
						</b-button>
						<b-button :aria-label="$t('Delete {name}', { name: row.key })" :disabled="busy" data-global-delete rounded size="is-small" type="is-danger" @click="remove(row)">
							{{ $t('Delete') }}
						</b-button>
					</div>
				</div>

				<form v-if="editing" class="settings-card" data-globals-form @submit.prevent="save">
					<b-field :label="$t('Name')" :message="nameMessage" :type="nameMessage ? 'is-danger' : ''">
						<!-- the name of a variable that exists is its address: it is deleted and added again, not renamed -->
						<b-input v-model="editing.key" :disabled="busy || !editing.isNew" autocomplete="off" data-globals-key placeholder="OPENAI_API_KEY" spellcheck="false" />
					</b-field>
					<b-field :label="$t('Value')">
						<b-input v-model="editing.value" :disabled="busy" autocomplete="off" data-globals-value password-reveal spellcheck="false" type="password" />
					</b-field>
					<div class="is-flex is-flex-wrap-wrap is-gap-1">
						<b-button :disabled="busy" :label="$t('Save')" :loading="busy" data-globals-save native-type="submit" rounded type="is-primary" />
						<b-button :disabled="busy" :label="$t('Cancel')" data-globals-cancel rounded @click="editing = null" />
					</div>
				</form>
				<b-button v-else :disabled="busy" class="mt-3" data-globals-add rounded type="is-primary" @click="edit(null)">
					{{ $t('Add a variable') }}
				</b-button>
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
import { deleteGlobal, GLOBAL_NAME, listGlobals, setGlobal } from '@/service/globals'

export default {
	name: 'GlobalVariablesModal',
	emits: ['close'],
	data() {
		// editing: null, or { key, value, isNew } while the form is open; shown: the names whose value is in clear
		return { loaded: false, rows: [], shown: {}, editing: null, tried: false, busy: false, error: '' }
	},
	computed: {
		// said once Save was pressed, not while the name is being typed
		nameMessage() {
			if (!this.editing?.isNew || !this.tried)
				return ''
			if (!GLOBAL_NAME.test(this.editing.key))
				return this.$t('Letters, digits and _ only, and no digit first.')
			if (this.rows.some(row => row.key === this.editing.key))
				return this.$t('A variable of this name exists already: edit it.')
			return ''
		},
	},
	mounted() {
		this.load()
	},
	methods: {
		async load() {
			try {
				this.rows = await listGlobals()
				this.loaded = true
			} catch (error) {
				this.error = this.$t('The variables could not be loaded: {error}', { error: this.messageOf(error) })
			}
		},
		edit(row) {
			this.tried = false
			this.error = ''
			this.editing = row ? { key: row.key, value: row.value, isNew: false } : { key: '', value: '', isNew: true }
		},
		save() {
			this.tried = true
			if (this.nameMessage)
				return
			const { key, value } = this.editing
			this.ask(null, 'is-primary', this.$t('Save'), async () => {
				await setGlobal(key, value)
				this.editing = null
			})
		},
		remove(row) {
			this.ask(row.key, 'is-danger', this.$t('Delete'), () => deleteGlobal(row.key))
		},
		// A change brings every running app up again: said before it is made, with how many they are. `name` is the variable to delete,
		// null for a save. No app running and nothing to delete: no question.
		async ask(name, type, confirmText, change) {
			this.busy = true
			const running = await this.runningApps()
			if (name === null && running === 0)
				return this.apply(change, false)
			this.busy = false
			this.$buefy.dialog.confirm({
				// shown as HTML: sentences of ours, and the name escaped
				message: (name === null ? '' : this.$t('Delete the variable {name}?', { name: escape(name) }) + (running === 0 ? '' : ' '))
					+ (running < 0
						? this.$t('The apps that run restart to take the change.')
						: running === 0
							? ''
							: running === 1
								? this.$t('1 running app restarts to take the change.')
								: this.$t('{count} running apps restart to take the change.', { count: escape(String(running)) })),
				type,
				confirmText,
				cancelText: this.$t('Cancel'),
				onConfirm: () => this.apply(change, running !== 0),
			})
		},
		// how many apps run, -1 when they could not be counted: the count is a courtesy, and the warning is then said without a number
		async runningApps() {
			try {
				const grid = (await this.$openAPI.appGrid.getAppGrid()).data.data || []
				return grid.filter(item => item.app_type === 'v2app' && item.status === 'running').length
			} catch {
				return -1
			}
		},
		async apply(change, restarts) {
			this.busy = true
			this.error = ''
			try {
				await change()
				this.$buefy.toast.open({ message: restarts ? this.$t('Saved. The apps restart in the background.') : this.$t('Saved.'), type: 'is-success' })
			} catch (error) {
				this.error = this.$t('The change could not be saved: {error}', { error: this.messageOf(error) })
				this.busy = false
				return
			}
			// the change is made: a list that cannot be read again is said as that, not as a change to make again
			try {
				this.rows = await listGlobals()
			} catch (error) {
				this.error = this.$t('The variables could not be loaded: {error}', { error: this.messageOf(error) })
			} finally {
				this.busy = false
			}
		},
		messageOf(error) {
			return error?.response?.data?.message || error?.message || ''
		},
	},
}
</script>

<style lang="scss" scoped>
.global-text {
	min-width: 0;
}

// a key is long and has no space: it wraps inside its card
.global-mono {
	font-family: monospace;
	overflow-wrap: anywhere;
}
</style>
