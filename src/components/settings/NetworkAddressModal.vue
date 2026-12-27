<template>
	<div class="modal-card network-address touch-targets">
		<header class="modal-card-head has-tile">
			<span class="_tile is-plain" aria-hidden="true"><b-icon icon="web" /></span>
			<div class="_text">
				<h3 class="title is-header">{{ $t('IP address') }}</h3>
			</div>
			<button :aria-label="$t('Close')" class="close-button" type="button" @click="$emit('close')">
				<b-icon icon="close-outline" pack="casa" />
			</button>
		</header>

		<section class="modal-card-body">
			<b-message v-if="error || loadError" class="mb-3" data-na-error size="is-small" type="is-danger">
				{{ error || loadError }}
			</b-message>
			<b-message v-if="bannerText" class="mb-3" data-na-banner size="is-small" type="is-warning">
				{{ bannerText }}
			</b-message>

			<p v-if="loading" class="is-size-7 _has-text-gray">
				{{ $t('Reading the network cards…') }}
			</p>

			<template v-if="view">
				<p v-if="!view.interfaces.length" class="is-size-7" data-na-none>
					{{ $t('No physical Ethernet card was found on this box.') }}
				</p>

				<!-- a change started elsewhere, or before this window was closed: its code is not kept, only the way back is -->
				<div v-else-if="view.trial && !trial" class="settings-card" data-na-open>
					<p>{{ $t('A change of address is waiting for confirmation: {old} to {new}.', { old: settingText(view.trial.old), new: settingText(view.trial.new) }) }}</p>
					<p class="is-size-7 mt-1">
						{{ $t('Confirm it from the link you were given, or go back to the old address.') }}
					</p>
					<b-button class="mt-2" data-na-revert rounded size="is-small" @click="goBack">
						{{ $t('Go back now') }}
					</b-button>
				</div>

				<!-- after the apply: the countdown, then the way to confirm -->
				<div v-else-if="trial" class="settings-card" data-na-trial>
					<p class="has-text-weight-semibold">
						{{ $t('{old} to {new}', { old: settingText(trial.old), new: settingText(trial.new) }) }}
					</p>
					<p class="is-size-4 mt-1" aria-hidden="true" data-na-countdown>
						{{ clock }}
					</p>
					<!-- read out every 30 seconds, not every second -->
					<p aria-live="polite" class="is-sr-only" data-na-announce role="status">
						{{ announced }}
					</p>
					<p v-if="expired" class="mt-1" data-na-expired>
						{{ $t('Time is up. The box goes back to {address} by itself, which takes a few seconds.', { address: trial.old.address || oldAddress }) }}
					</p>
					<template v-else>
						<p v-if="trial.mode === 'moved'" class="mt-1">
							{{ trial.byOldAddress
								? $t('The box answers at {address} now. You are being taken there to confirm.', { address: trial.new.address })
								: $t('The new address is {address}. This page reaches the box another way: open it from the link, or confirm here.', { address: trial.new.address }) }}
							<a :href="trial.link" data-na-link>{{ $t('Open the new address') }}</a>
						</p>
						<b-button v-if="trial.mode === 'moved' && !trial.byOldAddress" class="mt-2" data-na-keep rounded type="is-primary" @click="keepHere">
							{{ $t('Keep this setting') }}
						</b-button>
						<template v-else-if="trial.mode !== 'moved'">
							<p v-if="trial.mode === 'dhcp'" class="mt-1" data-na-dhcp>
								{{ $t('The new address is given by your router, so it is not known yet.') }}
								<span v-if="view.mdns"><a :href="trial.link" data-na-link>{{ $t('Try {name}', { name: view.mdns }) }}</a>.</span>
								{{ $t('Otherwise look for the box in your Internet box, then open its address followed by:') }}
								<code data-na-fragment>{{ trial.fragment }}</code>
							</p>
							<p v-else class="mt-1">
								{{ $t('The address stays the same: confirm here.') }}
							</p>
							<b-button class="mt-2" data-na-keep rounded type="is-primary" @click="keepHere">
								{{ $t('Keep this setting') }}
							</b-button>
						</template>
					</template>
					<p v-if="trial.checked === false" class="is-size-7 mt-2" data-na-unchecked>
						{{ $t('The box could not check that nobody else uses this address, as it is outside the card\'s network.') }}
					</p>
					<p v-if="trial.mode === 'moved' && secure" class="is-size-7 mt-2">
						{{ $t('The browser will show a certificate warning on the new address first: go on past it to confirm.') }}
					</p>
					<b-button v-if="!expired" class="mt-2 ml-2" data-na-revert rounded size="is-small" @click="goBack">
						{{ $t('Go back now') }}
					</b-button>
				</div>

				<div v-else-if="outcome" class="settings-card" data-na-outcome>
					<p>{{ outcome }}</p>
				</div>

				<!-- the confirmation -->
				<div v-else-if="stage === 'confirm'" class="settings-card" data-na-confirm>
					<p class="has-text-weight-semibold">
						{{ $t('{old} to {new}', { old: currentText, new: newText }) }}
					</p>
					<p class="mt-2">
						{{ $t('The box goes back to the old address by itself if nobody confirms within 2 minutes.') }}
					</p>
					<ul class="mt-2" data-na-warnings>
						<li v-for="w in warnings" :key="w.key" class="is-size-7 mb-1">
							{{ $t(w.key, w.params) }}
						</li>
					</ul>
					<b-checkbox v-model="understood" class="mt-2" data-na-understood>
						{{ $t('I understand') }}
					</b-checkbox>
				</div>

				<!-- the form -->
				<template v-else>
					<div class="field">
						<label class="label" for="na-card">{{ $t('Network card') }}</label>
						<div class="select">
							<select id="na-card" v-model="ifaceName" data-na-card @change="resetForm">
								<option v-for="i in view.interfaces" :key="i.name" :value="i.name">
									{{ i.default ? `${i.name} (${$t('default route')})` : i.name }}
								</option>
							</select>
						</div>
					</div>

					<dl v-if="iface" class="is-size-7 mb-3" data-na-state>
						<div><dt class="is-inline has-text-weight-semibold">{{ $t('Current setting') }}: </dt><dd class="is-inline">{{ nowText }}</dd></div>
						<div><dt class="is-inline has-text-weight-semibold">{{ $t('Gateway') }}: </dt><dd class="is-inline">{{ iface.gateway || $t('unknown') }}</dd></div>
						<div><dt class="is-inline has-text-weight-semibold">DNS: </dt><dd class="is-inline">{{ iface.dns && iface.dns.length ? iface.dns.join(', ') : $t('unknown') }}</dd></div>
						<div><dt class="is-inline has-text-weight-semibold">{{ $t('Managed by') }}: </dt><dd class="is-inline">{{ managerText }}</dd></div>
					</dl>

					<b-message v-if="iface && !iface.editable" data-na-reason size="is-small" type="is-warning">
						{{ $t(reasonKey(iface.reason), { name: iface.name }) }}
					</b-message>

					<template v-else-if="iface">
						<b-message v-if="iface.cloud_init" data-na-cloud-init size="is-small" type="is-info">
							{{ $t('cloud-init set this card up. ReCasaOS saves its own setting beside it and leaves cloud-init alone.') }}
						</b-message>

						<fieldset class="field">
							<legend class="label">{{ $t('Method') }}</legend>
							<label class="radio mr-3">
								<input v-model="form.method" data-na-dhcp-radio :disabled="iface.can_dhcp === false" type="radio" value="dhcp">
								{{ $t('Automatic (DHCP)') }}
							</label>
							<label class="radio">
								<input v-model="form.method" data-na-static-radio type="radio" value="static">
								{{ $t('Fixed address') }}
							</label>
							<p v-if="iface.can_dhcp === false" class="help">
								{{ iface.manager === 'ifupdown'
									? $t('This box has no DHCP client, so this card cannot go back to DHCP.')
									: $t('This card cannot go back to DHCP from here: its fixed setting is in a file that ReCasaOS does not own.') }}
							</p>
						</fieldset>

						<template v-if="form.method === 'static'">
							<b-button class="mb-3" data-na-use-current rounded size="is-small" @click="fillCurrent">
								{{ $t('Use the current address') }}
							</b-button>

							<div class="field">
								<label class="label" for="na-address">{{ $t('IPv4 address') }}</label>
								<input id="na-address" v-model="form.address" :aria-describedby="errors.address ? 'na-address-err' : null" :aria-invalid="!!errors.address" autocomplete="off" class="input" :class="{ 'is-danger': errors.address }" data-na-address inputmode="decimal">
								<p v-if="errors.address" id="na-address-err" class="help is-danger">{{ text(errors.address) }}</p>
							</div>
							<div class="field">
								<label class="label" for="na-prefix">{{ $t('Mask') }}</label>
								<input id="na-prefix" v-model="form.prefix" :aria-describedby="errors.prefix ? 'na-prefix-err' : 'na-prefix-hint'" :aria-invalid="!!errors.prefix" autocomplete="off" class="input" :class="{ 'is-danger': errors.prefix }" data-na-prefix>
								<p id="na-prefix-hint" class="help">{{ $t('24 or 255.255.255.0') }}</p>
								<p v-if="errors.prefix" id="na-prefix-err" class="help is-danger">{{ text(errors.prefix) }}</p>
							</div>
							<div class="field">
								<label class="label" for="na-gateway">{{ $t('Gateway') }}</label>
								<input id="na-gateway" v-model="form.gateway" :aria-describedby="errors.gateway ? 'na-gateway-err' : null" :aria-invalid="!!errors.gateway" autocomplete="off" class="input" :class="{ 'is-danger': errors.gateway }" data-na-gateway inputmode="decimal">
								<p v-if="errors.gateway" id="na-gateway-err" class="help is-danger">{{ text(errors.gateway) }}</p>
							</div>
							<div class="field">
								<label class="label" for="na-dns-0">{{ $t('DNS servers') }}</label>
								<div class="is-flex is-flex-wrap-wrap is-gap-1">
									<input v-for="n in 3" :id="`na-dns-${n - 1}`" :key="n" v-model="form.dns[n - 1]" :aria-describedby="errors.dns ? 'na-dns-err' : null" :aria-invalid="!!errors.dns" :aria-label="$t('DNS server {n}', { n })" autocomplete="off" class="input" :class="{ 'is-danger': errors.dns }" :data-na-dns="n - 1" inputmode="decimal" style="width: 11rem">
								</div>
								<p v-if="errors.dns" id="na-dns-err" class="help is-danger">{{ text(errors.dns) }}</p>
							</div>
						</template>
					</template>
				</template>
			</template>
		</section>

		<footer class="modal-card-foot is-flex is-justify-content-flex-end">
			<template v-if="stage === 'confirm' && !trial && !outcome">
				<b-button :label="$t('Back')" data-na-back rounded @click="stage = 'form'" />
				<b-button :disabled="!understood || busy" :label="$t('Change the address')" data-na-go rounded type="is-primary" @click="doApply" />
			</template>
			<template v-else>
				<b-button :label="$t('Close')" rounded @click="$emit('close')" />
				<b-button v-if="canApply" :disabled="busy" :label="$t('Apply')" data-na-apply rounded type="is-primary" @click="review" />
			</template>
		</footer>
		<b-loading v-model="busy" :is-full-page="false" />
	</div>
</template>

<script>
import { applyBody, applyProblem, checkForm, confirmUrl, LAST_REASONS, parsePrefix, reasonKey, settingText } from './networkAddress.js'

const CONFIRM_WINDOW_MS = 3000
const MANAGERS = { networkmanager: 'NetworkManager', netplan: 'netplan', ifupdown: 'ifupdown', networkd: 'systemd-networkd' }

export default {
	name: 'NetworkAddressModal',
	emits: ['close'],
	data() {
		return {
			view: null,
			last: null,
			loading: true,
			error: '',
			// the last read of the cards failed; the next one that works clears it
			loadError: '',
			busy: false,
			ifaceName: '',
			form: { method: 'static', address: '', prefix: '24', gateway: '', dns: ['', '', ''] },
			submitted: false,
			serverErrors: {},
			stage: 'form',
			understood: false,
			hasDomains: false,
			// the open trial of this window; its code lives here and nowhere else
			trial: null,
			seconds: 0,
			announced: '',
			outcome: '',
			timer: null,
			openTimer: null,
			// seconds spent after the time is up, waiting for the box to say it went back
			waited: 0,
		}
	},
	computed: {
		iface() {
			return this.view?.interfaces.find(i => i.name === this.ifaceName)
		},
		canApply() {
			return !!this.iface?.editable && !this.view.trial && !this.trial && !this.outcome && this.stage === 'form'
		},
		errors() {
			return { ...(this.submitted ? checkForm(this.form) : {}), ...this.serverErrors }
		},
		expired() {
			return !!this.trial && this.seconds <= 0
		},
		clock() {
			return `${Math.floor(this.seconds / 60)}:${String(this.seconds % 60).padStart(2, '0')}`
		},
		secure() {
			return window.location.protocol === 'https:'
		},
		oldAddress() {
			return this.iface?.address || ''
		},
		currentText() {
			const i = this.iface
			if (!i?.address) {
				return this.$t('unknown')
			}
			return i.method === 'dhcp' ? `${i.address}/${i.prefix} (DHCP)` : `${i.address}/${i.prefix}`
		},
		nowText() {
			const i = this.iface
			const method = i.method === 'dhcp' ? this.$t('Automatic (DHCP)') : i.method === 'static' ? this.$t('Fixed address') : this.$t('unknown')
			return i.address ? `${method}, ${i.address}/${i.prefix}` : method
		},
		managerText() {
			const m = this.iface.manager
			return MANAGERS[m] ?? (m === 'several' ? this.$t('several tools') : this.$t('none known'))
		},
		newText() {
			return this.form.method === 'dhcp' ? this.$t('DHCP (automatic)') : `${this.form.address.trim()}/${parsePrefix(this.form.prefix)}`
		},
		// the address changes: another one, or one given by the router
		moves() {
			return this.form.method === 'static' ? this.form.address.trim() !== this.oldAddress : this.iface?.method !== 'dhcp'
		},
		warnings() {
			const old = this.oldAddress
			const list = []
			if (this.iface.cloud_init) {
				list.push({ key: 'cloud-init set this card up. ReCasaOS saves its own setting beside it and leaves cloud-init alone.' })
			}
			if (this.iface.manager === 'ifupdown') {
				list.push({ key: 'The network card is off for a few seconds during the change, IPv6 included.' })
			}
			if (this.moves) {
				if (this.hasDomains) {
					list.push(old
						? { key: 'If your router forwards ports to {address}, change it too, or your domains will stop answering.', params: { address: old } }
						: { key: 'If your router forwards ports to this box, change it too, or your domains will stop answering.' })
				}
				list.push(old
					? { key: 'Apps that kept {address} in their own settings (Pi-hole, AdGuard, Home Assistant…) need it changed there too.', params: { address: old } }
					: { key: 'Apps that kept the old address in their own settings (Pi-hole, AdGuard, Home Assistant…) need it changed there too.' })
				list.push(old
					? { key: 'Network drives mounted by {address} on your computers must be mounted again.', params: { address: old } }
					: { key: 'Network drives mounted by the old address on your computers must be mounted again.' })
				if (this.form.method === 'dhcp') {
					list.push(this.view.mdns
						? { key: 'The new address is given by your router, so it is not known yet. The box answers at {name} if your computer finds it, or look in your Internet box.', params: { name: this.view.mdns } }
						: { key: 'The new address is given by your router, so it is not known yet: look in your Internet box.' })
				} else if (this.secure) {
					list.push({ key: 'This page is open over HTTPS: on the new address the browser will first show a certificate warning. Go on past it to confirm.' })
				}
			}
			return list
		},
		bannerText() {
			const l = this.last
			if (!l || l.state !== 'reverted' || this.trial || this.view?.trial) {
				return ''
			}
			const time = new Date(l.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
			return this.$t('The address of {iface} went back to {address} at {time}: {reason}', {
				iface: l.iface,
				address: l.old?.address || '',
				time,
				reason: this.$t(LAST_REASONS[l.reason] ?? LAST_REASONS.timeout),
			})
		},
	},
	watch: {
		form: {
			deep: true,
			handler() {
				this.serverErrors = {}
			},
		},
	},
	mounted() {
		this.load()
		// the box has domains: the router may send ports to the old address
		this.$api.domains?.list().then((res) => {
			this.hasDomains = !!res.data?.data?.domains?.length
		}).catch(() => {})
	},
	unmounted() {
		this.gone = true
		this.stopTimers()
	},
	methods: {
		reasonKey,
		settingText(setting) {
			return settingText(setting, (key, params) => this.$t(key, params))
		},
		// a message of the form's check is an English key; one of the box's answer comes with its values
		text(message) {
			return typeof message === 'string' ? this.$t(message) : this.$t(message.key, message.params)
		},
		stopTimers() {
			clearInterval(this.timer)
			clearTimeout(this.openTimer)
			this.timer = this.openTimer = null
		},
		async load() {
			try {
				const [list, last] = await Promise.all([this.$api.networkAddress.list(), this.$api.networkAddress.last().catch(() => null)])
				this.view = list.data.data
				this.last = last?.data?.data ?? null
				this.loadError = ''
				if (!this.view.interfaces.some(i => i.name === this.ifaceName)) {
					this.ifaceName = (this.view.interfaces.find(i => i.default) ?? this.view.interfaces[0])?.name ?? ''
					this.resetForm()
				}
				return true
			} catch (err) {
				this.loadError = err?.response?.status === 404
					? this.$t('This system manages its own network, so the address cannot be set from here.')
					: this.$t('The network cards could not be read.')
				return false
			} finally {
				this.loading = false
			}
		},
		// the fixed setting a card has is the starting point to edit; otherwise a blank form
		resetForm() {
			this.submitted = false
			this.serverErrors = {}
			this.stage = 'form'
			const i = this.iface
			this.form = { method: i?.method === 'dhcp' && i.can_dhcp !== false ? 'dhcp' : 'static', address: '', prefix: '24', gateway: '', dns: ['', '', ''] }
			if (i?.method === 'static') {
				this.fillCurrent()
			}
		},
		fillCurrent() {
			const i = this.iface
			this.form = {
				method: 'static',
				address: i.address || '',
				prefix: i.prefix ? String(i.prefix) : '24',
				gateway: i.gateway || '',
				dns: [0, 1, 2].map(n => i.dns?.[n] ?? ''),
			}
		},
		review() {
			this.submitted = true
			if (Object.keys(this.errors).length) {
				this.$nextTick(() => document.querySelector('.network-address input.is-danger')?.focus?.())
				return
			}
			this.understood = false
			this.stage = 'confirm'
		},
		async doApply() {
			this.busy = true
			this.error = ''
			try {
				const res = await this.$api.networkAddress.apply(this.iface.name, applyBody(this.form))
				if (this.gone) {
					return
				}
				this.begin(res.data?.data ?? res.data)
			} catch (err) {
				const problem = applyProblem(err)
				this.stage = 'form'
				if (problem.field && problem.field !== 'body') {
					this.serverErrors = { [problem.field]: { key: problem.key, params: problem.params } }
				} else {
					this.error = this.$t(problem.key, problem.params)
				}
				this.load()
			} finally {
				this.busy = false
			}
		},
		// the apply was accepted: count down, and send the person where the box answers
		begin(done) {
			const loc = window.location
			const old = done.old?.address ? done.old : { ...done.old, address: this.oldAddress }
			const next = done.new ?? {}
			const trial = { id: done.id, code: done.code, old, new: next, checked: done.address_checked, mode: 'here', link: '', fragment: '', byOldAddress: false }
			if (next.method === 'dhcp') {
				trial.mode = 'dhcp'
				trial.fragment = `#/network-confirm?id=${encodeURIComponent(done.id)}&code=${encodeURIComponent(done.code)}`
				trial.link = this.view.mdns ? confirmUrl(this.view.mdns, loc, done.id, done.code) : ''
			} else if (next.address && next.address !== old.address) {
				trial.mode = 'moved'
				trial.link = confirmUrl(next.address, loc, done.id, done.code)
				// a page reached by a name, a relay or a VPN keeps its way to the box: the link and the button stay, nothing opens by itself
				trial.byOldAddress = loc.hostname === old.address
				if (trial.byOldAddress) {
					this.openTimer = setTimeout(() => window.open(trial.link, '_self'), CONFIRM_WINDOW_MS)
				}
			}
			this.trial = trial
			this.seconds = done.seconds ?? 120
			this.announce()
			this.timer = setInterval(this.tick, 1000)
		},
		announce() {
			this.announced = this.$t('{time} left to confirm the new address.', { time: this.clock })
		},
		tick() {
			this.seconds = Math.max(0, this.seconds - 1)
			if (this.seconds > 0 && this.seconds % 30 === 0) {
				this.announce()
			}
			// the time is up: the box goes back by itself; read what it did once it answers
			if (this.seconds === 0) {
				if (this.waited === 0) {
					this.announced = this.$t('Time is up. The box goes back to the old address.')
				}
				this.waited++
				if (this.waited % 5 === 0) {
					this.settle()
				}
			}
		},
		async settle() {
			if (await this.load() && !this.view.trial) {
				this.finish('')
			}
		},
		finish(outcome) {
			this.stopTimers()
			this.trial = null
			this.waited = 0
			this.error = ''
			this.outcome = outcome
			this.stage = 'form'
		},
		async keepHere() {
			const { id, code } = this.trial
			try {
				await this.$api.networkAddress.keep(id, code)
				this.finish(this.$t('The new setting is kept.'))
				this.load()
			} catch (err) {
				const status = err?.response?.status
				if (status === 409) {
					this.finish(this.$t('Too late: the box already went back to the old address.'))
					this.load()
				} else if (status === 404) {
					this.finish(this.$t('This change is no longer waiting for confirmation.'))
					this.load()
				} else {
					this.error = status === 429
						? this.$t('Too many tries. Wait a moment and try again.')
						: this.$t('The box did not answer. Check that it is reachable and try again.')
				}
			}
		},
		async goBack() {
			// only the jump to the new address is cancelled: the countdown goes on if the box does not answer
			clearTimeout(this.openTimer)
			try {
				await this.$api.networkAddress.revert()
				this.finish(this.$t('The box is going back to the old address.'))
			} catch (err) {
				if (err?.response?.status === 409) {
					this.finish(this.$t('There is nothing to go back from: the change was already kept or undone.'))
				} else {
					this.error = this.$t('The box did not answer. Check that it is reachable and try again.')
				}
			}
			this.load()
		},
	},
}
</script>
