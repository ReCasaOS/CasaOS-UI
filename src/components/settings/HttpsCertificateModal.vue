<template>
	<div class="modal-card https-certificate-modal touch-targets">
		<header class="modal-card-head">
			<h3 class="title is-header">
				{{ $t('HTTPS certificate') }}
			</h3>
		</header>

		<section class="modal-card-body">
			<p class="settings-intro mb-3">
				{{ $t('The HTTPS port serves your certificate to browsers that open the box by a name or address it covers. Other names and addresses keep the box\'s own certificate, which browsers warn about.') }}
			</p>

			<b-message v-if="error" class="mb-3" data-cert-error size="is-small" type="is-danger">
				{{ error }}
			</b-message>

			<template v-if="loaded">
				<div v-if="certificate" class="settings-card" data-cert-current>
					<p class="has-text-weight-semibold" data-cert-names>
						{{ certificate.names.join(', ') }}
					</p>
					<p class="is-size-7">
						{{ $t('Issued by {issuer}', { issuer: certificate.issuer }) }}
					</p>
					<p :class="{ 'has-text-danger': certificate.expired, 'has-text-warning': !certificate.expired && expiresSoon }" class="is-size-7" data-cert-end>
						{{ certificate.expired ? $t('Expired on {date}: browsers warn about it. Import a new one.', { date: endDate }) : $t('Valid until {date}', { date: endDate }) }}
					</p>
					<b-button :disabled="busy" class="mt-2" data-cert-remove rounded size="is-small" @click="remove">
						{{ $t('Remove') }}
					</b-button>
				</div>

				<div class="settings-card">
					<p class="has-text-weight-semibold mb-2">
						{{ certificate ? $t('Replace it') : $t('Import a certificate') }}
					</p>
					<!-- the key is only ever sent over HTTPS: over plain HTTP anyone on the network could read it -->
					<b-message v-if="plainHttp" class="mb-3" data-cert-plain size="is-small" type="is-warning">
						<template v-if="httpsUrl">
							{{ $t('This page is open over plain HTTP: the private key would cross the network unencrypted. Import it from the HTTPS port:') }}
							<a :href="httpsUrl" data-cert-https>{{ httpsUrl }}</a>
						</template>
						<template v-else>
							{{ $t('This page is open over plain HTTP: the private key would cross the network unencrypted. Turn the HTTPS port on (Settings, Web UI port), then import it from there.') }}
						</template>
					</b-message>
					<b-field :label="$t('Certificate, then its intermediate certificates (PEM)')">
						<b-input v-model="chain" :disabled="locked" data-cert-chain placeholder="-----BEGIN CERTIFICATE-----" rows="4" type="textarea" />
					</b-field>
					<b-button :disabled="locked" class="mb-3" icon-left="file-upload-outline" rounded size="is-small" @click="$refs.chainFile.click()">
						{{ $t('Choose a file') }}
					</b-button>
					<input ref="chainFile" accept=".pem,.crt,.cer,.txt" class="is-hidden" data-cert-chain-file tabindex="-1" type="file" @change="readFile($event, 'chain')">

					<b-field :label="$t('Private key (PEM, without a passphrase)')">
						<!-- no spell checker or writing extension may read the key: some send the text off the page -->
						<b-input v-model="key" :disabled="locked" autocomplete="off" data-cert-key data-gramm="false" placeholder="-----BEGIN PRIVATE KEY-----" rows="4" spellcheck="false" type="textarea" />
					</b-field>
					<b-button :disabled="locked" icon-left="file-upload-outline" rounded size="is-small" @click="$refs.keyFile.click()">
						{{ $t('Choose a file') }}
					</b-button>
					<input ref="keyFile" accept=".pem,.key,.txt" class="is-hidden" data-cert-key-file tabindex="-1" type="file" @change="readFile($event, 'key')">
				</div>

				<div class="settings-card">
					<b-field class="mb-1">
						<!-- turning it off stays possible once the certificate has expired or gone -->
						<b-switch v-model="redirect" :disabled="busy || (!redirect && (!certificate || certificate.expired))" data-cert-redirect @update:model-value="setRedirect">
							{{ $t('Send browsers to HTTPS') }}
						</b-switch>
					</b-field>
					<p class="is-size-7">
						{{ $t('A browser that opens the dashboard over HTTP by a name or address this certificate covers is sent to the HTTPS port. Other names and addresses, apps and API clients stay on HTTP.') }}
					</p>
				</div>
			</template>
			<b-loading :is-full-page="false" :model-value="!loaded && !error" />
		</section>

		<footer class="modal-card-foot is-flex is-justify-content-flex-end">
			<b-button :label="$t('Close')" rounded @click="$emit('close')" />
			<b-button :disabled="!loaded || locked || !chain.trim() || !key.trim()" :label="$t('Import')" :loading="busy" data-cert-import rounded type="is-primary" @click="importPair" />
		</footer>
	</div>
</template>

<script>
// a chain of a few certificates is a few KiB; the gateway refuses more than 64 KiB a field
const MAX_FILE_BYTES = 64 * 1024
const SOON_MS = 30 * 24 * 3600 * 1000

export default {
	name: 'HttpsCertificateModal',
	emits: ['close'],
	data() {
		// reads counts the file reads of each field: only the last one chosen fills it, and none started before an import
		return { loaded: false, certificate: null, redirect: false, httpsPort: null, chain: '', key: '', busy: false, error: '', reads: { chain: 0, key: 0 } }
	},
	computed: {
		plainHttp() {
			return this.$protocol === 'http:'
		},
		locked() {
			return this.busy || this.plainHttp
		},
		// where this same dashboard answers over HTTPS; empty when the HTTPS port is off or unknown
		httpsUrl() {
			if (!this.httpsPort || this.httpsPort === '0')
				return ''
			return `https://${this.$baseIp}${this.httpsPort === '443' ? '' : `:${this.httpsPort}`}`
		},
		endDate() {
			const d = new Date(this.certificate?.not_after)
			return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(this.$i18n?.locale?.replace('_', '-'))
		},
		expiresSoon() {
			return new Date(this.certificate?.not_after).getTime() - Date.now() < SOON_MS
		},
	},
	mounted() {
		this.load()
	},
	methods: {
		async load() {
			const [certificate, redirect, httpsPort] = await Promise.allSettled([
				this.$api.sys.getCertificate(),
				this.$api.sys.getHttpsRedirect(),
				this.$api.sys.getHttpsPort(),
			])
			// a gateway that does not know the redirect has none of this: no form
			if (redirect.status === 'rejected') {
				this.error = this.$t('The certificate could not be loaded: {error}', { error: this.messageOf(redirect.reason) })
				return
			}
			this.redirect = redirect.value.data.data === true
			// a certificate that does not read still leaves a redirect to turn off and a new one to import
			if (certificate.status === 'fulfilled')
				this.certificate = certificate.value.data.data || null
			else
				this.error = this.$t('The certificate could not be loaded: {error}', { error: this.messageOf(certificate.reason) })
			this.httpsPort = httpsPort.status === 'fulfilled' ? httpsPort.value.data.data || '443' : null
			this.loaded = true
		},
		// what the gateway holds now, after a call that failed: it may have gone through all the same
		// returns whether the redirect was read: only the switch has an old value to put back
		async refresh() {
			const [certificate, redirect] = await Promise.allSettled([this.$api.sys.getCertificate(), this.$api.sys.getHttpsRedirect()])
			if (certificate.status === 'fulfilled')
				this.certificate = certificate.value.data.data || null
			if (redirect.status === 'fulfilled')
				this.redirect = redirect.value.data.data === true
			return redirect.status === 'fulfilled'
		},
		async readFile(event, field) {
			const file = event.target.files?.[0]
			event.target.value = ''
			if (!file)
				return
			const read = ++this.reads[field]
			if (file.size > MAX_FILE_BYTES) {
				this.error = this.$t('This file is too large to be a certificate or a key.')
				return
			}
			try {
				const text = await file.text()
				if (read === this.reads[field]) {
					this[field] = text
					this.error = ''
				}
			} catch {
				if (read === this.reads[field])
					this.error = this.$t('This file could not be read.')
			}
		},
		async importPair() {
			this.reads.chain++
			this.reads.key++
			await this.run(async () => {
				const res = await this.$api.sys.importCertificate({ certificate: this.chain, key: this.key }).catch((error) => {
					// no answer: the key may already be in service, so it does not stay on the page
					if (!error?.response)
						this.key = ''
					throw error
				})
				this.certificate = res.data.data
				this.chain = this.key = ''
			}, error => this.$t('The certificate was not imported: {error}', { error }))
		},
		remove() {
			this.$buefy.dialog.confirm({
				message: this.$t('Remove this certificate? The HTTPS port serves the box\'s own again, browsers are no longer sent to HTTPS, and its private key is deleted from the box.'),
				type: 'is-danger',
				confirmText: this.$t('Remove'),
				cancelText: this.$t('Cancel'),
				onConfirm: () => this.run(async () => {
					await this.$api.sys.removeCertificate()
					this.certificate = null
					this.redirect = false
				}, error => this.$t('The certificate was not removed: {error}', { error })),
			})
		},
		async setRedirect(enabled) {
			await this.run(() => this.$api.sys.setHttpsRedirect(enabled), error => this.$t('The setting could not be saved: {error}', { error }), () => {
				this.redirect = !enabled
			})
		},
		// failure turns the gateway's refusal into the sentence shown; with no answer at all the call may have
		// gone through. Either way the state shown is read back, and undo runs only when the redirect does not read
		async run(call, failure, undo) {
			this.busy = true
			this.error = ''
			try {
				await call()
			} catch (error) {
				this.error = error?.response ? failure(this.messageOf(error)) : this.$t('The gateway did not answer: it may have done it all the same. What it holds now is shown.')
				if (!(await this.refresh()))
					undo?.()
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
// a PEM text is a few dozen lines: room to see that it is the whole of it
.https-certificate-modal :deep(textarea) {
	min-height: 6rem;
	font-family: monospace;
	font-size: 0.75rem;
}
</style>
