<template>
	<div aria-labelledby="update-blocked-title" aria-modal="true" class="modal-card update-blocked" role="dialog">
		<header class="modal-card-head has-tile">
			<span class="_tile is-warn" aria-hidden="true"><i class="mdi mdi-24px mdi-shield-alert-outline"></i></span>
			<div class="_text">
				<h3 id="update-blocked-title" class="title is-header">{{ $t('Update of {name} blocked', { name: title }) }}</h3>
				<p class="is-size-7 _has-text-gray">{{ sentence }}</p>
			</div>
		</header>

		<section class="modal-card-body">
			<b-message v-if="error" class="mb-2" size="is-small" type="is-danger">
				<p>{{ $t('Unable to update at the moment!') }}</p>
				<p class="is-size-7">{{ error }}</p>
			</b-message>

			<!-- everything below comes from the box's scan: text only, never markup -->
			<section v-if="shown.length" class="settings-card has-anatomy">
				<div class="_body _vulns">
					<div v-for="(vuln, index) in shown" :key="index" class="vuln-line is-size-7">
						<p>
							<a v-if="safeUrl(vuln.url)" :href="safeUrl(vuln.url)" rel="noopener noreferrer" target="_blank">{{ vuln.id }}</a>
							<span v-else>{{ vuln.id }}</span>
							<span v-if="vuln.package"> · {{ vuln.package }}</span>
							<span v-if="vuln.fixed"> · {{ $t('fixed in {version}', { version: vuln.fixed }) }}</span>
						</p>
						<p v-if="vuln.title" class="_has-text-gray">{{ vuln.title }}</p>
					</div>
				</div>
				<div v-if="hidden" class="_foot">
					<p class="is-size-7 _has-text-gray">{{ $t('and {count} more', { count: hidden }) }}</p>
				</div>
			</section>

			<p class="is-size-7 _has-text-gray mt-3">{{ $t('The app stays on the version it had. Nothing was changed.') }}</p>
		</section>

		<footer class="modal-card-foot is-flex is-justify-content-flex-end">
			<b-button ref="keep" :disabled="busy" rounded @click="$emit('close')">{{ $t('Keep the installed version') }}</b-button>
			<b-button v-if="canOverride" :disabled="busy" :loading="busy" rounded type="is-danger" @click="updateAnyway">
				{{ $t('Update anyway') }}
			</b-button>
		</footer>
	</div>
</template>

<script>
import { moreCritical, safeUrl } from './updateBlocked'

// at most this many vulnerabilities are listed; the rest are counted
const SHOWN = 20

// The box pulled the new version, found it carries more critical vulnerabilities
// than the installed one, and put the installed one back. This says so, and lets
// the owner update anyway, without the scan.
export default {
	name: 'update-blocked-modal',
	props: {
		name: { type: String, required: true },
		title: { type: String, required: true },
		images: { type: Array, default: () => [] },
		canOverride: { type: Boolean, default: false },
		// the update the box blocked went without a copy of the app's data, on the owner's word
		withoutCopy: { type: Boolean, default: false },
	},
	emits: ['close'],
	data() {
		return { busy: false, error: '' }
	},
	computed: {
		sentence() {
			const count = moreCritical(this.images)
			if (count === 1)
				return this.$t('The new version has one more critical vulnerability than the installed one.')
			if (count > 1)
				return this.$t('The new version has {count} more critical vulnerabilities than the installed one.', { count })
			return this.$t('The new version has more critical vulnerabilities than the installed one.')
		},
		added() {
			// parseBlockedImages already cleans the list; this holds for any other caller
			return this.images.flatMap(image => (Array.isArray(image.added) ? image.added : []))
				.filter(vuln => vuln !== null && typeof vuln === 'object')
		},
		shown() {
			return this.added.slice(0, SHOWN)
		},
		hidden() {
			return Math.max(this.added.length - SHOWN, 0)
		},
	},
	mounted() {
		// the safe choice has the focus, not the destructive one
		this.$refs.keep?.$el?.focus?.()
	},
	methods: {
		safeUrl,

		async updateAnyway() {
			this.busy = true
			this.error = ''
			try {
				await this.$openAPI.appManagement.compose.updateComposeApp(this.name, true, { params: this.withoutCopy ? { skip_scan: true, without_copy: true } : { skip_scan: true } })
				this.$emit('close')
			} catch (error) {
				this.error = error?.response?.data?.message || error?.message || ''
			} finally {
				this.busy = false
			}
		},
	},
}
</script>

<style lang="scss" scoped>
// one vulnerability per line, the card's rule between them
._vulns {
	gap: 0;
	padding-top: 0.25rem;
	padding-bottom: 0.25rem;
}

.vuln-line {
	padding: 0.5rem 0;
	overflow-wrap: anywhere;

	& + .vuln-line {
		border-top: 1px solid var(--casa-divider-soft);
	}
}
</style>
