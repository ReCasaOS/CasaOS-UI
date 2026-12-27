<template>
	<div v-if="canManage" class="settings-card mb-4 merge-settings">
		<div class="is-flex is-align-items-center is-flex-wrap-wrap is-gap-2 mb-3">
			<span class="_tile"><b-icon icon="tune-variant" /></span>
			<div class="is-flex-grow-1">
				<p class="has-text-weight-semibold">{{ $t('Advanced Settings') }}</p>
				<p class="is-size-7 _has-text-gray">{{ pool.mount_point }}</p>
			</div>
			<b-button :title="$t('Read the live and saved values again.')" rounded size="is-small" :disabled="busy" @click="load">{{ $t('Refresh') }}</b-button>
		</div>
		<p v-if="loading" class="is-size-7">{{ $t('Loading...') }}</p>
		<p v-else-if="!settings" class="is-size-7 _has-text-gray">
			{{ $t('MergerFS settings could not be loaded. An updated storage service may be required.') }}
		</p>
		<template v-else>
			<p class="has-text-weight-semibold mb-1">{{ $t('Minimum free space') }}</p>
			<p class="is-size-7 _has-text-gray mb-3">
				{{ $t('Disks below this threshold are skipped when creating new files. If all eligible disks are below it, file creation fails. Existing files can still grow. This is not a guaranteed space reservation.') }}
			</p>
			<div class="is-size-7 mb-3">
				<p>{{ $t('Effective value') }}: <strong>{{ settings.effective_bytes === null ? $t('Unavailable') : formatBytes(settings.effective_bytes) }}</strong></p>
				<p>{{ $t('Saved value') }}: <strong>{{ formatBytes(settings.persisted_bytes) }}</strong></p>
			</div>
			<b-message v-if="!settings.runtime_available" type="is-warning" size="is-small">
				{{ $t('The pool is unavailable or this MergerFS version does not expose the runtime setting.') }}
			</b-message>
			<b-message v-else-if="settings.effective_bytes !== settings.persisted_bytes" type="is-warning" size="is-small">
				{{ $t('The effective and saved values differ. Applying a value updates both.') }}
			</b-message>
			<template v-if="canManage">
				<b-field :label="$t('Minimum free space')" :label-for="`minimum-preset-${pool.id}`">
					<b-select :id="`minimum-preset-${pool.id}`" v-model="preset" expanded :disabled="disabled">
						<option v-for="option in presets" :key="option.value" :value="option.value">{{ option.label }}</option>
						<option value="custom">{{ $t('Custom value') }}</option>
					</b-select>
				</b-field>
				<div v-if="preset === 'custom'" class="is-flex is-flex-wrap-wrap is-gap-2 mb-2">
					<b-field class="is-flex-grow-1" :label="$t('Amount')">
						<b-input v-model="amount" inputmode="numeric" :disabled="disabled" />
					</b-field>
					<b-field :label="$t('Unit')">
						<b-select v-model="unit" :disabled="disabled">
							<option v-for="name in Object.keys(units)" :key="name" :value="name">{{ name }}</option>
						</b-select>
					</b-field>
				</div>
				<p v-if="bytes === null" class="has-text-danger is-size-7 mb-2">
					{{ $t('Enter a non-negative whole number within the supported size range.') }}
				</p>
				<div class="is-flex is-flex-wrap-wrap is-gap-2">
					<b-button :title="$t('Select the default threshold, then apply to save it.')" rounded size="is-small" :disabled="disabled" @click="reset">{{ $t('Reset to default') }}</b-button>
					<b-button rounded size="is-small" type="is-link" :disabled="disabled || bytes === null" :loading="saving" @click="save(bytes)">{{ $t('Apply') }}</b-button>
				</div>
			</template>
		</template>
		<p v-if="error" role="alert" class="has-text-danger is-size-7 mt-2">{{ error }}</p>
		<p v-if="saved" role="status" class="has-text-success is-size-7 mt-2">{{ $t('MergerFS setting applied and saved.') }}</p>
	</div>
</template>

<script>
const units = { B: 1, KiB: 1024, MiB: 1024 ** 2, GiB: 1024 ** 3, TiB: 1024 ** 4, PiB: 1024 ** 5 }
const presets = [
	{ label: '1 MiB', value: units.MiB },
	...([4, 10, 20, 50].map(n => ({ label: `${n} GiB`, value: n * units.GiB }))),
]

export function customBytes(amount, unit) {
	if (!/^\d+$/.test(amount) || !Object.hasOwn(units, unit))
		return null
	const value = Number(amount) * units[unit]
	return Number.isSafeInteger(value) && value >= 0 ? value : null
}

export function formatBytes(bytes) {
	for (const unit of Object.keys(units).reverse()) {
		if (bytes >= units[unit] && bytes % units[unit] === 0)
			return `${bytes / units[unit]} ${unit}`
	}
	return `${bytes} B`
}

export default {
	name: 'MergeSettingsPanel',
	props: {
		pool: { type: Object, required: true },
	},
	data() {
		return { units, presets, settings: null, preset: units.MiB, amount: '1', unit: 'MiB', loading: false, saving: false, error: '', saved: false }
	},
	computed: {
		canManage() {
			return this.$store?.getters.isAdmin === true && this.$store.state.roleConfirmed !== false
		},
		busy() {
			return this.loading || this.saving
		},
		disabled() {
			return this.busy || !this.settings?.runtime_available
		},
		bytes() {
			return this.preset === 'custom' ? customBytes(this.amount, this.unit) : this.preset
		},
	},
	watch: {
		canManage: {
			immediate: true,
			handler(allowed) {
				if (allowed)
					this.load()
			},
		},
	},
	methods: {
		formatBytes,
		setSettings(settings) {
			if (!settings || !Number.isSafeInteger(settings.persisted_bytes) || settings.persisted_bytes < 0
				|| !Number.isSafeInteger(settings.default_bytes) || typeof settings.runtime_available !== 'boolean'
				|| (settings.effective_bytes !== null && !Number.isSafeInteger(settings.effective_bytes))) {
				throw new Error('Invalid merge settings response')
			}
			this.settings = settings
			const bytes = settings.persisted_bytes
			this.preset = presets.some(option => option.value === bytes) ? bytes : 'custom'
			const [amount, unit] = formatBytes(bytes).split(' ')
			this.amount = amount
			this.unit = unit
		},
		async load() {
			if (!this.canManage || this.busy)
				return
			this.loading = true
			this.error = ''
			this.saved = false
			try {
				const response = await this.$api.local_storage.getMergeSettings(this.pool.id)
				this.setSettings(response.data)
			} catch {
				this.settings = null
			} finally {
				this.loading = false
			}
		},
		reset() {
			this.preset = this.settings.default_bytes
		},
		async save(bytes) {
			if (!this.canManage || this.disabled || !Number.isSafeInteger(bytes) || bytes < 0)
				return
			this.saving = true
			this.saved = false
			this.error = ''
			try {
				const response = await this.$api.local_storage.setMergeSettings(this.pool.id, bytes)
				this.setSettings(response.data)
				this.saved = true
			} catch (error) {
				// Re-read after failure so an unsuccessful rollback or a lost response is visible.
				try {
					const response = await this.$api.local_storage.getMergeSettings(this.pool.id)
					this.setSettings(response.data)
				} catch {
					this.settings = null
				}
				this.error = this.$t('Could not apply MergerFS settings. Check the effective and saved values.')
				if (error.response?.data?.message)
					this.error += ` ${error.response.data.message}`
			} finally {
				this.saving = false
			}
		},
	},
}
</script>

<style scoped>
.merge-settings {
	overflow-wrap: anywhere;
}
.merge-settings ._tile {
	display: flex;
	align-items: center;
	justify-content: center;
	flex-shrink: 0;
	width: 2.5rem;
	height: 2.5rem;
	border-radius: 0.75rem;
	background: var(--casa-hover-tint);
	color: var(--casa-text-hint);
}
.merge-settings :deep(.field) {
	min-width: 0;
}
</style>
