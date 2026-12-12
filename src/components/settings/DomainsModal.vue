<template>
	<div class="modal-card domains-modal touch-targets">
		<header class="modal-card-head">
			<h3 class="title is-header">
				{{ $t('Domains') }}
			</h3>
		</header>

		<section class="modal-card-body">
			<p class="settings-intro mb-3">
				{{ $t('Open an app by a domain you own, over HTTPS. Point the domain\'s A record to this box\'s public address and let ports 80 and 443 through your router: Let\'s Encrypt issues the certificate, and the box renews it.') }}
			</p>

			<b-message v-if="error" class="mb-3" data-domains-error size="is-small" type="is-danger">
				{{ error }}
			</b-message>

			<template v-if="view">
				<b-message v-if="portsWarning" class="mb-3" data-domains-ports size="is-small" type="is-warning">
					{{ portsWarning }}
				</b-message>

				<!-- the dashboard from the internet (CasaOS#294): closed once there is a domain, unless the owner, from outside, would be cut off -->
				<div v-if="view.domains.length" class="settings-card" data-domains-access>
					<b-field class="mb-1">
						<b-switch :disabled="busy || (view.dashboard_public && !view.caller_local)" :model-value="lockShown" data-domains-lock @update:model-value="setLocked">
							{{ $t('Dashboard on the local network and VPN only') }}
						</b-switch>
					</b-field>
					<p class="is-size-7" data-domains-access-text>
						{{ accessText }}
					</p>
					<p v-if="view.dashboard_public && !view.caller_local" class="is-size-7 has-text-warning mt-1" data-domains-outside>
						{{ $t('You are connected from outside your network: turn this on from home or through your VPN, or it would cut you off.') }}
					</p>
					<p v-if="!view.dashboard_public" class="is-size-7 has-text-grey mt-1">
						{{ $t('Cut off? From the box\'s console, set "dashboard_public": true in /var/lib/casaos/domains/domains.json, then restart casaos.') }}
					</p>
				</div>

				<!-- DNS-01 through the owner's Cloudflare zone (CasaOS#294): a core that says nothing of dns has none -->
				<div v-if="view.dns" class="settings-card" data-domains-cloudflare>
					<p class="has-text-weight-semibold mb-1">
						{{ $t('Cloudflare') }}
					</p>
					<p class="is-size-7 mb-2">
						{{ $t('With an API token of your Cloudflare zone, Let\'s Encrypt checks a domain by a DNS record: the domain may point to a local address, and ports 80 and 443 stay closed on your router.') }}
					</p>
					<b-message v-if="!view.dns.cloudflare.set && usesDNS" class="mb-2" data-cloudflare-missing size="is-small" type="is-warning">
						{{ $t('No Cloudflare token on this box: save it again, or the domains checked through it are not renewed.') }}
					</b-message>
					<p v-if="view.dns.cloudflare.set" class="is-size-7 mb-2" data-cloudflare-zones>
						{{ $t('Token saved. Zones it sees: {zones}', { zones: view.dns.cloudflare.zones.join(', ') }) }}
					</p>
					<!-- saving reads the zones only: Cloudflare offers no way to test DNS Edit without making a record -->
					<p v-if="view.dns.cloudflare.set" class="is-size-7 mb-2" data-cloudflare-rights>
						{{ $t('Its DNS Edit right is checked the first time the box writes a TXT record: a domain says so if it is missing.') }}
					</p>
					<template v-if="!view.dns.cloudflare.set || replacingToken">
						<!-- the token goes over HTTPS only, and is never shown again: the box answers whether one is saved -->
						<b-message v-if="plainHttp" class="mb-2" data-cloudflare-plain size="is-small" type="is-warning">
							{{ $t('This page is open over plain HTTP: the token would cross the network unencrypted. Turn the HTTPS port on (Settings, Web UI port), then save it from there.') }}
						</b-message>
						<b-field :label="$t('Cloudflare API token')">
							<b-input v-model="token" :disabled="locked" autocomplete="off" data-cloudflare-token data-gramm="false" spellcheck="false" type="password" />
						</b-field>
						<p class="is-size-7 mb-2">
							{{ $t('Make it in Cloudflare, My Profile, API Tokens: Zone Read and DNS Edit, on your zone only.') }}
							<a :href="docsDNS" rel="noopener" target="_blank">{{ $t('How') }}</a>
						</p>
						<div class="buttons mb-0">
							<b-button :disabled="locked || !token.trim()" :loading="busy" data-cloudflare-save rounded size="is-small" type="is-primary" @click="saveToken">
								{{ $t('Save') }}
							</b-button>
							<b-button v-if="view.dns.cloudflare.set" rounded size="is-small" @click="closeToken">
								{{ $t('Cancel') }}
							</b-button>
						</div>
					</template>
					<div v-else class="buttons mb-0">
						<b-button :disabled="busy" data-cloudflare-replace rounded size="is-small" @click="replacingToken = true">
							{{ $t('Replace the token') }}
						</b-button>
						<b-button :disabled="busy" data-cloudflare-remove rounded size="is-small" type="is-danger" @click="removeToken">
							{{ $t('Remove the token') }}
						</b-button>
					</div>
				</div>

				<div v-for="d in view.domains" :key="d.host" :data-domain="d.host" class="settings-card">
					<div class="is-flex is-align-items-center">
						<a :href="`https://${d.host}`" class="has-text-weight-semibold is-flex-grow-1" rel="noopener" target="_blank">{{ d.host }}</a>
						<b-tag :type="stateType(d)" data-domain-state rounded>
							{{ stateText(d) }}
						</b-tag>
					</div>
					<p class="is-size-7">
						{{ d.dashboard ? $t('The dashboard\'s own name') : d.port ? $t('{app}, port {port}', { app: titleOf(d.app), port: d.port }) : $t('{app}, its web port', { app: titleOf(d.app) }) }}
					</p>
					<p v-if="d.dashboard" class="is-size-7 has-text-grey" data-domain-passkeys>
						{{ passkeysText }}
					</p>
					<p v-if="d.challenge === 'dns'" class="is-size-7" data-domain-dns>
						{{ $t('Checked by DNS, through Cloudflare') }}
					</p>
					<p v-if="d.wildcard && d.cert !== 'imported'" class="is-size-7" data-domain-wildcard-of>
						{{ $t('Served by the certificate of *.{parent}', { parent: d.wildcard }) }}
					</p>
					<p v-else-if="d.wildcard && view.wildcards?.some(w => w.host === `*.${d.wildcard}`)" class="is-size-7" data-domain-wildcard-of>
						{{ $t('Back to Let\'s Encrypt, the certificate of *.{parent} serves it again', { parent: d.wildcard }) }}
					</p>
					<p v-if="certLine(d)" class="is-size-7" data-domain-cert>
						{{ certLine(d) }}
					</p>
					<p v-if="d.error" class="is-size-7 has-text-danger" data-domain-error>
						{{ d.error }}
					</p>
					<p v-if="d.next_try" class="is-size-7" data-domain-next>
						{{ $t('Let\'s Encrypt is asked again at {time}.', { time: timeOf(d.next_try) }) }}
					</p>
					<!-- a core without the switch says nothing of it: the switch would do nothing there -->
					<b-field v-if="'local_only' in d" class="mt-2 mb-0">
						<!-- keyed by the writes: after one, the switch shows what the box holds, done or not -->
						<b-switch :key="`${d.host}:${switched}`" :disabled="busy || (d.dashboard && !d.local_only && !view.caller_local)" :model-value="d.local_only" data-domain-local size="is-small" @update:model-value="setLocalOnly(d, $event)">
							{{ $t('Local network and VPN only') }}
						</b-switch>
					</b-field>

					<div class="buttons mt-2 mb-0">
						<b-button v-if="d.cert === 'letsencrypt' && (d.error || d.next_try)" :disabled="busy" data-domain-retry rounded size="is-small" @click="retry(d)">
							{{ $t('Try again') }}
						</b-button>
						<b-button v-if="!d.dashboard" :disabled="busy" data-domain-edit rounded size="is-small" @click="startEdit(d)">
							{{ $t('Change the app') }}
						</b-button>
						<b-button :disabled="busy" data-domain-import-open rounded size="is-small" @click="openImport(d)">
							{{ d.cert === 'imported' ? $t('Replace it') : $t('Import a certificate') }}
						</b-button>
						<b-button v-if="d.cert === 'imported'" :disabled="busy" data-domain-letsencrypt rounded size="is-small" @click="useLetsEncrypt(d)">
							{{ $t('Back to Let\'s Encrypt') }}
						</b-button>
						<b-button :disabled="busy" data-domain-remove rounded size="is-small" type="is-danger" @click="remove(d)">
							{{ $t('Remove') }}
						</b-button>
					</div>

					<div v-if="importing === d.host" class="mt-3" data-domain-import-form>
						<!-- the key is only ever sent over HTTPS: over plain HTTP anyone on the network could read it -->
						<b-message v-if="plainHttp" class="mb-3" data-domain-plain size="is-small" type="is-warning">
							{{ $t('This page is open over plain HTTP: the private key would cross the network unencrypted. Turn the HTTPS port on (Settings, Web UI port), then import it from there.') }}
						</b-message>
						<b-field :label="$t('Certificate, then its intermediate certificates (PEM)')">
							<b-input v-model="chain" :disabled="locked" data-domain-chain placeholder="-----BEGIN CERTIFICATE-----" rows="4" type="textarea" />
						</b-field>
						<b-field :label="$t('Private key (PEM, without a passphrase)')">
							<!-- no spell checker or writing extension may read the key: some send the text off the page -->
							<b-input v-model="key" :disabled="locked" autocomplete="off" data-domain-key data-gramm="false" placeholder="-----BEGIN PRIVATE KEY-----" rows="4" spellcheck="false" type="textarea" />
						</b-field>
						<div class="buttons">
							<b-button :disabled="locked || !chain.trim() || !key.trim()" :loading="busy" data-domain-import rounded size="is-small" type="is-primary" @click="importPair(d)">
								{{ $t('Import') }}
							</b-button>
							<b-button rounded size="is-small" @click="closeImport">
								{{ $t('Cancel') }}
							</b-button>
						</div>
					</div>
				</div>

				<!-- one certificate for every name one label under a parent (CasaOS#294): kept with no domain until removed -->
				<div v-for="w in view.wildcards || []" :key="w.host" :data-wildcard="w.host" class="settings-card">
					<div class="is-flex is-align-items-center">
						<span class="has-text-weight-semibold is-flex-grow-1">{{ w.host }}</span>
						<b-tag :type="stateType(w)" data-domain-state rounded>
							{{ stateText(w) }}
						</b-tag>
					</div>
					<p class="is-size-7" data-wildcard-names>
						{{ namesUnder(w).length ? $t('Serves {names}', { names: namesUnder(w).join(', ') }) : $t('Serves no domain now: it is kept, and renewed, until you remove it.') }}
					</p>
					<p v-if="certLine(w)" class="is-size-7">
						{{ certLine(w) }}
					</p>
					<p v-if="w.error" class="is-size-7 has-text-danger" data-domain-error>
						{{ w.error }}
					</p>
					<p v-if="w.next_try" class="is-size-7">
						{{ $t('Let\'s Encrypt is asked again at {time}.', { time: timeOf(w.next_try) }) }}
					</p>
					<div class="buttons mt-2 mb-0">
						<b-button v-if="w.error || w.next_try" :disabled="busy" data-domain-retry rounded size="is-small" @click="retry(w)">
							{{ $t('Try again') }}
						</b-button>
						<b-button v-if="!namesUnder(w).length" :disabled="busy" data-wildcard-remove rounded size="is-small" type="is-danger" @click="removeWildcard(w)">
							{{ $t('Remove') }}
						</b-button>
					</div>
				</div>

				<div class="settings-card" data-domain-form>
					<p class="has-text-weight-semibold mb-2">
						{{ editing ? $t('Change the app of {host}', { host: editing }) : $t('Add a domain') }}
					</p>
					<b-field v-if="!editing" :label="$t('Domain')">
						<b-input v-model="form.host" autocapitalize="off" autocomplete="off" data-domain-host placeholder="app.example.com" spellcheck="false" />
					</b-field>
					<!-- the dashboard's own name, one at most: a core without it says no dashboard_host -->
					<template v-if="!editing && view.dashboard_host === ''">
						<b-field class="mb-1">
							<b-checkbox v-model="form.dashboard" data-domain-dashboard size="is-small">
								{{ $t('Use this name for the dashboard') }}
							</b-checkbox>
						</b-field>
						<template v-if="form.dashboard">
							<p class="is-size-7 mb-1" data-domain-dashboard-hint>
								{{ $t('It opens the dashboard, under the same rule: on your local network and through a VPN only, unless you keep the dashboard open to the internet.') }}
								{{ $t('Pick a name no app has used before.') }}
							</p>
							<p class="is-size-7 mb-2" data-domain-dashboard-passkeys>
								{{ passkeysText }}
							</p>
						</template>
					</template>
					<p v-if="appsFailed && !forDashboard" class="is-size-7 has-text-danger mb-2" data-domain-apps-failed>
						{{ $t('The list of apps could not be read.') }}
						<a href="#" data-domain-apps-retry @click.prevent="loadApps">{{ $t('Try again') }}</a>
					</p>
					<b-field v-if="!forDashboard" :label="$t('App')">
						<b-select v-model="form.app" data-domain-app expanded>
							<option v-for="app in apps" :key="app.name" :value="app.name">
								{{ app.title }}
							</option>
						</b-select>
					</b-field>
					<b-field v-if="!forDashboard" :label="$t('Port of the app')" :message="$t('Leave it empty for the app\'s web port, or give another port the app publishes.')">
						<b-input v-model="form.port" data-domain-port inputmode="numeric" maxlength="5" />
					</b-field>
					<b-field v-if="view.dns && !editingWildcard" :label="$t('How Let\'s Encrypt checks this name')" data-domain-method>
						<b-radio v-model="method" data-domain-method-http native-value="http" size="is-small">
							{{ $t('Port 80') }}
						</b-radio>
						<b-radio v-model="method" :disabled="!view.dns.cloudflare.set" data-domain-method-dns native-value="dns" size="is-small">
							{{ $t('DNS (Cloudflare)') }}
						</b-radio>
					</b-field>
					<p v-if="view.dns && method === 'dns'" class="is-size-7 mb-2" data-domain-method-hint>
						{{ $t('The domain may point to a local address: ports 80 and 443 stay closed on your router.') }}
					</p>
					<p v-else-if="view.dns && !view.dns.cloudflare.set" class="is-size-7 mb-2">
						{{ $t('Save a Cloudflare token first to check it by DNS.') }}
					</p>
					<!-- a wildcard is checked by DNS only; a core that says nothing of wildcards has none -->
					<template v-if="wildcardParent">
						<b-field class="mb-1">
							<b-checkbox v-model="wildcardOn" data-domain-wildcard size="is-small">
								{{ $t('One certificate for every name under {parent}', { parent: wildcardParent }) }}
							</b-checkbox>
						</b-field>
						<p class="is-size-7 mb-2" data-domain-wildcard-hint>
							{{ $t('Let\'s Encrypt issues *.{parent} once, and your names stay out of the public certificate logs. It covers one level: app.{parent}, not a.b.{parent} nor {parent} itself.', { parent: wildcardParent }) }}
						</p>
					</template>
					<b-field v-if="!editing && view.dashboard_host !== undefined" class="mb-2">
						<b-switch v-model="localOnly" :disabled="forDashboard && !view.caller_local" data-domain-form-local size="is-small">
							{{ $t('Local network and VPN only') }}
						</b-switch>
					</b-field>
					<template v-if="!editing">
						<p v-if="!view.domains.length" class="is-size-7 mb-2" data-domain-first>
							{{ view.caller_local
								? $t('Once a domain is set, the dashboard answers on your local network and through a VPN only.')
								: $t('You are connected from outside your network: the dashboard stays open to the internet, and you can close it from home or through your VPN.') }}
						</p>
						<p class="is-size-7 mb-2">
							{{ $t('By adding a domain, you accept the terms of Let\'s Encrypt:') }}
							<a :href="view.tos_url" rel="noopener" target="_blank">{{ view.tos_url }}</a>
						</p>
					</template>
					<div class="buttons">
						<b-button :disabled="busy || (!form.app && !forDashboard) || (!editing && !form.host.trim())" :loading="busy" data-domain-save rounded size="is-small" type="is-primary" @click="save">
							{{ editing ? $t('Save') : $t('Add') }}
						</b-button>
						<b-button v-if="editing" rounded size="is-small" @click="cancelEdit">
							{{ $t('Cancel') }}
						</b-button>
					</div>
				</div>
			</template>
			<b-loading :is-full-page="false" :model-value="!view && !error" />
		</section>

		<footer class="modal-card-foot is-flex is-justify-content-flex-end">
			<b-button :label="$t('Close')" rounded @click="$emit('close')" />
		</footer>
	</div>
</template>

<script>
import escape from 'lodash/escape'
import { ice_i18n } from '@/mixins/base/common-i18n'

// how often the list is read again while Let's Encrypt has not issued a certificate yet
const REFRESH_MS = 5000

// writes under way, whichever dialog started them: one closed during a write leaves it running, and the dialog
// opened next reads the list until a read starts once they are done
let underWay = 0

// a core without the routes: the gateway answers 404, a service with a request validator 400 "no matching operation"
function tooOld(error) {
	return error?.response?.status === 404
		|| (error?.response?.status === 400 && String(error?.response?.data?.message || '').includes('no matching operation'))
}

export default {
	name: 'DomainsModal',
	emits: ['close'],
	data() {
		return { view: null, apps: [], ports: { plain: null, https: null }, form: { host: '', app: '', port: '', challenge: '', wildcard: null, localOnly: null, dashboard: false }, editing: '', importing: '', chain: '', key: '', token: '', replacingToken: false, busy: false, error: '', timer: null, gone: false, appsFailed: false, writes: 0, unsure: false, lockShown: false, switched: 0 }
	},
	computed: {
		plainHttp() {
			return this.$protocol === 'http:'
		},
		locked() {
			return this.busy || this.plainHttp
		},
		docsDNS() {
			return 'https://docs.recasaos.org/security/https-and-domains#without-opening-ports-dns-through-cloudflare'
		},
		usesDNS() {
			return !!this.view?.domains.some(d => d.challenge === 'dns') || !!this.view?.wildcards?.length
		},
		// the parent a wildcard for the new name would cover: a core that knows wildcards, a check by DNS, and a parent
		// that is a zone of the token or under one (app.example.com, not example.com; example.co.uk gives no *.co.uk)
		// the dashboard's own name takes a certificate of its own
		wildcardParent() {
			if (!this.view?.wildcards || this.editing || this.forDashboard || this.method !== 'dns')
				return ''
			const labels = this.form.host.trim().toLowerCase().replace(/\.$/, '').split('.')
			const parent = labels.slice(1).join('.')
			return labels.every(Boolean) && this.view.dns?.cloudflare?.zones?.some(zone => parent === zone || parent.endsWith(`.${zone}`)) ? parent : ''
		},
		// picked for this parent, else on when that wildcard is there already
		wildcardOn: {
			get() {
				const picked = this.form.wildcard
				return picked?.under === this.wildcardParent ? picked.on : this.view.wildcards.some(w => w.host === `*.${this.wildcardParent}`)
			},
			set(on) {
				this.form.wildcard = { under: this.wildcardParent, on }
			},
		},
		// a domain served by a wildcard is checked as the wildcard is, by DNS: its own check is not asked
		editingWildcard() {
			return !!this.view?.domains.find(d => d.host === this.editing)?.wildcard
		},
		// the check of the form: the one picked, else DNS when the saved token sees the name's zone. A new domain
		// is not sent by DNS once the token is gone; an edit keeps what the domain has.
		method: {
			get() {
				const cloudflare = this.view?.dns?.cloudflare
				if (this.form.challenge && (this.form.challenge !== 'dns' || cloudflare?.set || this.editing))
					return this.form.challenge
				const host = this.form.host.trim().toLowerCase().replace(/\.$/, '')
				return cloudflare?.set && cloudflare.zones.some(zone => host === zone || host.endsWith(`.${zone}`)) ? 'dns' : 'http'
			},
			set(value) {
				this.form.challenge = value
			},
		},
		// a new domain is local-only as picked, else when it is checked by DNS: its name may point home only. The
		// dashboard's own name added from outside stays open: the core refuses to cut its caller off
		localOnly: {
			get() {
				if (this.forDashboard && !this.view.caller_local)
					return false
				return this.form.localOnly ?? (this.method === 'dns')
			},
			set(value) {
				this.form.localOnly = value
			},
		},
		forDashboard() {
			return !this.editing && this.form.dashboard && this.view?.dashboard_host === ''
		},
		accessText() {
			const host = this.view.dashboard_host
			if (this.view.dashboard_public) {
				// the name keeps its own switch while the box's address is open
				if (host && this.view.domains.find(d => d.dashboard)?.local_only)
					return this.$t('The dashboard answers from the internet too at the box\'s address, and at {host} on your local network and through a VPN only. Your other domains never serve it.', { host })
				return host
					? this.$t('The dashboard answers from the internet too, at the box\'s address and at {host}. Your other domains never serve it.', { host })
					: this.$t('The dashboard answers from the internet too, at the box\'s address. Your domains never serve it.')
			}
			return host
				? this.$t('The dashboard answers on your local network and through a VPN only, at the box\'s address and at {host}. Your other domains serve their apps, never the dashboard.', { host })
				: this.$t('The dashboard answers on your local network and through a VPN only. Your domains serve their apps, never the dashboard.')
		},
		// passkeys are bound to the name the dashboard is opened by (WebAuthn's RP ID): the new name starts without any
		passkeysText() {
			return this.$t('A passkey works only under the name it was made under. Under this one, sign in with your password and two-factor code, or a recovery code if your account has no password, then add a passkey here.')
		},
		// a domain needs Let's Encrypt to reach port 80, unless it is checked by DNS, and browsers to find HTTPS on 443
		portsWarning() {
			const { plain, https } = this.ports
			if (!plain || !https || !this.view?.domains.length)
				return ''
			if (https === '0')
				return this.$t('The HTTPS port is off, and a domain is served over HTTPS only: turn it on, on port 443 (Settings, Web UI port).')
			const byPort80 = this.view.domains.some(d => d.challenge !== 'dns')
			if (byPort80 && (plain !== '80' || https !== '443'))
				return this.$t('Let\'s Encrypt reaches the box on port 80, and browsers open a domain on port 443: this box uses {plain} and {https}. Change them in Settings, Web UI port.', { plain, https })
			if (https !== '443')
				return this.$t('Browsers open a domain on port 443: this box uses {https}. Change it in Settings, Web UI port.', { https })
			return ''
		},
		// a certificate Let's Encrypt has not issued yet: the box works on it in the background. Or a write whose
		// outcome is not known yet: the list is read until it says.
		waiting() {
			return this.unsure || !!this.view?.domains.some(d => d.cert === 'letsencrypt' && d.state !== 'valid')
				|| !!this.view?.wildcards?.some(w => w.state !== 'valid')
		},
	},
	watch: {
		view() {
			this.lockShown = !this.view?.dashboard_public
			// a name made the dashboard's meanwhile, elsewhere: a draft for the dashboard never turns into an app's domain
			// by itself, its name is typed again, and the next domain gets its own access default
			if (this.form.dashboard && this.view?.dashboard_host) {
				this.form.dashboard = false
				this.form.host = ''
				this.form.localOnly = null
			}
			this.schedule()
		},
	},
	mounted() {
		this.load()
	},
	beforeUnmount() {
		this.gone = true
		clearTimeout(this.timer)
	},
	methods: {
		async load() {
			const settled = underWay === 0
			try {
				const [domains, , plain, https] = await Promise.all([
					this.$api.domains.list(),
					this.loadApps(),
					this.$api.sys.getServerPort().then(res => String(res.data.data || ''), () => null),
					this.$api.sys.getHttpsPort().then(res => String(res.data.data || '443'), () => null),
				])
				this.ports = { plain, https }
				this.unsure = !settled
				this.view = domains.data.data
			} catch (error) {
				this.error = tooOld(error)
					? this.$t('This box is too old for domains: update ReCasaOS.')
					: this.$t('The domains could not be loaded: {error}', { error: this.messageOf(error) })
			}
		},
		// the apps a domain can point at; a list that does not come says so, and can be asked again
		async loadApps() {
			try {
				const grid = await this.$openAPI.appGrid.getAppGrid()
				this.apps = (grid?.data?.data || [])
					.filter(item => item.app_type === 'v2app')
					.map(item => ({ name: item.name, title: (item.title && ice_i18n(item.title)) || item.name }))
					.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }))
				this.appsFailed = false
			} catch {
				this.appsFailed = true
			}
			if (!this.apps.some(app => app.name === this.form.app))
				this.form.app = this.apps[0]?.name || ''
		},
		schedule() {
			clearTimeout(this.timer)
			this.timer = this.waiting && !this.gone ? setTimeout(() => this.refresh(), REFRESH_MS) : null
		},
		// a failed read is tried again at the next tick. A write answers the whole list: a read started before it,
		// or while it runs, is older and is dropped.
		async refresh() {
			const writes = this.writes
			const settled = underWay === 0
			try {
				if (!this.busy) {
					const res = await this.$api.domains.list()
					if (writes === this.writes && !this.busy && !this.gone) {
						this.unsure = !settled
						this.view = res.data.data
					}
				}
			} catch {
			} finally {
				this.schedule()
			}
		},
		titleOf(name) {
			return this.apps.find(app => app.name === name)?.title || name
		},
		dateOf(at) {
			const d = new Date(at)
			return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(this.$i18n?.locale?.replace('_', '-'))
		},
		timeOf(at) {
			const d = new Date(at)
			return Number.isNaN(d.getTime()) ? '' : d.toLocaleString(this.$i18n?.locale?.replace('_', '-'), { dateStyle: 'short', timeStyle: 'short' })
		},
		stateType(d) {
			return { valid: 'is-success', pending: 'is-info', expired: 'is-danger' }[d.state] || (d.error ? 'is-danger' : 'is-light')
		},
		stateText(d) {
			if (d.state === 'pending')
				return this.$t('Asking Let\'s Encrypt')
			if (d.state === 'valid')
				return this.$t('Valid')
			if (d.state === 'expired')
				return this.$t('Expired')
			return d.cert === 'imported' ? this.$t('No certificate') : this.$t('Waiting')
		},
		certLine(d) {
			if (!d.not_after)
				return d.cert === 'imported' ? this.$t('Import the certificate of this domain.') : ''
			const date = this.dateOf(d.not_after)
			if (d.state === 'expired')
				return this.$t('Expired on {date}: browsers warn about it.', { date })
			return d.cert === 'imported'
				? this.$t('Your certificate, valid until {date}', { date })
				: this.$t('Let\'s Encrypt certificate, valid until {date}, renewed by the box', { date })
		},
		save() {
			const port = this.form.port.trim()
			// an older core, which says nothing of dns, is sent no check
			const check = this.view.dns ? [this.method] : []
			if (this.editing) {
				// the check the domain has is not sent again: changing its app needs no token, even after a restore
				const had = this.view.domains.find(d => d.host === this.editing)?.challenge || 'http'
				const changed = check.filter(c => c !== had)
				return this.run(() => this.$api.domains.edit(this.editing, this.form.app, port, ...changed), error => this.$t('The app was not changed: {error}', { error }), () => this.cancelEdit())
			}
			const added = () => {
				this.form.host = ''
				this.form.port = ''
				this.form.challenge = ''
				this.form.wildcard = null
				this.form.localOnly = null
				this.form.dashboard = false
			}
			const failure = error => this.$t('The domain was not added: {error}', { error })
			const wildcard = this.wildcardParent && this.wildcardOn ? [{ wildcard: true }] : []
			// a core with local-only domains is sent the switches, and the dashboard's own name no app
			if (this.view.dashboard_host !== undefined) {
				const dashboard = this.forDashboard
				const switches = { ...wildcard[0], local_only: this.localOnly, dashboard }
				return this.run(() => this.$api.domains.add(this.form.host.trim(), dashboard ? '' : this.form.app, dashboard ? '' : port, check[0], switches), failure, added)
			}
			return this.run(() => this.$api.domains.add(this.form.host.trim(), this.form.app, port, ...check, ...wildcard), failure, added)
		},
		startEdit(d) {
			this.editing = d.host
			this.form.app = d.app
			this.form.port = d.port || ''
			this.form.challenge = d.challenge || 'http'
		},
		cancelEdit() {
			this.editing = ''
			this.form.app = this.apps[0]?.name || ''
			this.form.port = ''
			this.form.challenge = ''
		},
		// a refusal keeps the token in the field to correct it; a call with no answer takes it off the page, as a save does
		saveToken() {
			const send = () => this.$api.domains.setCloudflareToken(this.token).catch((error) => {
				if (!error?.response)
					this.token = ''
				throw error
			})
			return this.run(send, error => this.$t('The token was not saved: {error}', { error }), () => this.closeToken())
		},
		closeToken() {
			this.replacingToken = false
			this.token = ''
		},
		removeToken() {
			this.$buefy.dialog.confirm({
				message: this.$t('Remove the Cloudflare token? To check a domain by DNS again, you will paste a token again.'),
				type: 'is-danger',
				confirmText: this.$t('Remove'),
				cancelText: this.$t('Cancel'),
				onConfirm: () => this.run(() => this.$api.domains.removeCloudflareToken(), error => this.$t('The token was not removed: {error}', { error })),
			})
		},
		// the domains a wildcard serves
		namesUnder(w) {
			// an imported domain keeps its wildcard for later, but is not served by it
			return this.view.domains.filter(d => d.wildcard && d.cert !== 'imported' && `*.${d.wildcard}` === w.host).map(d => d.host)
		},
		removeWildcard(w) {
			this.$buefy.dialog.confirm({
				// shown as HTML: a sentence of ours, and the name escaped
				message: this.$t('Remove {host}? The box stops renewing it, and deletes it and its private key.', { host: escape(w.host) }),
				type: 'is-danger',
				confirmText: this.$t('Remove'),
				cancelText: this.$t('Cancel'),
				onConfirm: () => this.run(() => this.$api.domains.removeWildcard(w.host.replace(/^\*\./, '')), error => this.$t('The certificate was not removed: {error}', { error })),
			})
		},
		retry(d) {
			return this.run(() => this.$api.domains.retry(d.host), error => this.$t('The domain could not be tried again: {error}', { error }))
		},
		openImport(d) {
			this.importing = d.host
			this.chain = this.key = ''
		},
		closeImport() {
			this.importing = ''
			this.chain = this.key = ''
		},
		importPair(d) {
			return this.run(() => this.$api.domains.importCertificate(d.host, this.chain, this.key), error => this.$t('The certificate was not imported: {error}', { error }), () => this.closeImport())
		},
		useLetsEncrypt(d) {
			return this.run(() => this.$api.domains.useLetsEncrypt(d.host), error => this.$t('The setting could not be saved: {error}', { error }))
		},
		remove(d) {
			this.$buefy.dialog.confirm({
				// shown as HTML: a sentence of ours, and the name escaped
				message: d.wildcard && d.cert !== 'imported'
					? this.$t('Remove {host}? The box stops serving it. The certificate of *.{parent} stays, renewed: remove it from its card once no domain uses it.', { host: escape(d.host), parent: escape(d.wildcard) })
					: this.$t('Remove {host}? The box stops serving it, and deletes its certificate and private key.', { host: escape(d.host) }),
				type: 'is-danger',
				confirmText: this.$t('Remove'),
				cancelText: this.$t('Cancel'),
				onConfirm: () => this.run(() => this.$api.domains.remove(d.host), error => this.$t('The domain was not removed: {error}', { error })),
			})
		},
		async setLocalOnly(d, on) {
			await this.run(() => this.$api.domains.setLocalOnly(d.host, on), error => this.$t('The setting could not be saved: {error}', { error }))
			this.switched++
		},
		// the switch shows the click while the box works on it, then what the box holds, done or not
		async setLocked(on) {
			this.lockShown = on
			await this.run(() => this.$api.domains.setDashboardPublic(!on), error => this.$t('The setting could not be saved: {error}', { error }))
			this.lockShown = !this.view.dashboard_public
		},
		// every write answers the whole list; failure turns the core's reason into the sentence shown
		async run(call, failure, done) {
			this.writes++
			underWay++
			this.busy = true
			this.error = ''
			try {
				const res = await call()
				if (res?.data?.data)
					this.view = res.data.data
				done?.()
			} catch (error) {
				this.error = failure(this.messageOf(error))
				// the box may have done it, and only its answer was lost: what is shown is what the box holds
				try {
					this.view = (await this.$api.domains.list()).data.data
				} catch {
					this.unsure = true
					this.schedule()
				}
			} finally {
				underWay--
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
.domains-modal :deep(textarea) {
	min-height: 6rem;
	font-family: monospace;
	font-size: 0.75rem;
}
</style>
