<template>
	<div class="modal-card fleet-settings-modal touch-targets remote-access">
		<header class="modal-card-head has-tile">
			<span class="_tile" aria-hidden="true"><b-icon icon="access-point" /></span>
			<div class="_text">
				<h3 class="title is-header">{{ $t('Remote access') }}</h3>
				<p class="is-size-7 _has-text-gray">{{ $t('Reach this box from your phone or PC, from anywhere, through the official Tailscale app. Nothing is opened on the internet.') }}</p>
			</div>
			<span v-if="remote && !remote.error" :class="remote.connected ? 'is-ok' : 'is-warn'" class="_chip">{{ remote.connected ? $t('Connected to the private network') : $t('Not connected to the private network') }}</span>
		</header>

		<section class="modal-card-body">
			<b-message v-if="error" class="mb-3" size="is-small" type="is-danger">{{ error }}</b-message>

			<template v-if="view">
				<!-- on -->
				<template v-if="remote">
					<section class="settings-card has-anatomy">
						<div class="_head">
							<span class="_tile is-plain" aria-hidden="true"><b-icon icon="server-network" /></span>
							<div class="_text">
								<p class="_name">{{ $t('Relay server') }}</p>
								<p class="_hint _mono">{{ remote.relay }}</p>
							</div>
						</div>
						<div v-if="remote.addr || remote.error" class="_body">
							<p v-if="remote.addr" class="_line">
								<span class="_grow">{{ $t('Address of this box') }}: <a class="_mono" :href="boxUrl(remote.addr, true)" target="_blank" rel="noopener noreferrer">{{ boxUrl(remote.addr, true) }}</a></span>
								<b-button rounded size="is-small" :aria-label="$t(`Copy this box's address`)" @click="copyValue(boxUrl(remote.addr, true))">{{ copied === boxUrl(remote.addr, true) ? $t('Copied (one)') : $t('Copy') }}</b-button>
							</p>
							<p v-if="remote.error" class="is-size-7 has-text-danger">{{ $t('Not connected: {error}', { error: remote.error }) }}</p>
						</div>
						<div class="_foot">
							<template v-if="remote.alone">
								<span class="is-flex-grow-1"></span>
								<b-button :disabled="busy" outlined rounded size="is-small" type="is-danger" @click="confirmOff">{{ $t('Turn remote access off') }}</b-button>
							</template>
							<p v-else class="is-size-7 _has-text-gray">{{ $t('Remote access comes with the master role: disabling the master turns it off.') }}</p>
						</div>
					</section>

					<section class="settings-card has-anatomy">
						<div class="_head">
							<span class="_tile" aria-hidden="true"><b-icon icon="cellphone" /></span>
							<div class="_text">
								<p class="_name">{{ $t('Phones and PCs') }}</p>
								<p v-if="devices.length" class="_hint">{{ devices.length === 1 ? $t('{count} device', { count: 1 }) : $t('{count} devices', { count: devices.length }) }} · {{ $t('{online} online', { online: onlineCount }) }}</p>
							</div>
							<b-button :disabled="busy" rounded size="is-small" @click="refresh">{{ $t('Refresh') }}</b-button>
							<b-button v-if="!adding" :disabled="busy" rounded size="is-small" type="is-primary" @click="addDevice">{{ $t('Add a phone or PC') }}</b-button>
						</div>
						<div class="_body">
							<div v-if="adding" class="remote-add">
								<div class="_line">
									<p class="remote-code">{{ adding.code }}</p>
									<b-button class="remote-code-copy" rounded size="is-small" :aria-label="$t('Copy the code')" @click="copyValue(adding.code)">{{ copied === adding.code ? $t('Copied (one)') : $t('Copy') }}</b-button>
									<template v-if="remaining > 0">
										<span class="_chip">{{ $t('valid for {time}', { time: countdown }) }}</span>
										<div class="buttons has-addons mb-0 _platforms">
											<b-button v-for="p in platforms" :key="p.id" size="is-small" :aria-pressed="String(platform === p.id)" :type="platform === p.id ? 'is-primary' : ''" @click="platform = p.id">{{ p.label }}</b-button>
										</div>
									</template>
								</div>
								<template v-if="remaining > 0">
									<ol class="remote-steps">
										<li v-for="(step, i) in steps" :key="platform + i">{{ step }}</li>
									</ol>
									<p class="remote-command">
										<code>{{ platform === 'windows' ? loginCommand : addingRelay }}</code>
										<b-button class="remote-relay-copy" rounded size="is-small" :aria-label="platform === 'windows' ? $t('Copy the command') : $t('Copy the relay address')" @click="copyValue(platform === 'windows' ? loginCommand : addingRelay)">{{ copied === (platform === 'windows' ? loginCommand : addingRelay) ? $t('Copied (one)') : $t('Copy') }}</b-button>
									</p>
									<p class="is-size-7 _has-text-gray">{{ $t('A page then opens in the browser: type the code shown above.') }}</p>
									<p class="is-size-7 _has-text-gray">{{ $t('Already using the Tailscale app for another network? Add an account in the app first: one network is active at a time.') }}</p>
								</template>
								<template v-else>
									<p role="status">{{ $t('This code has expired.') }}</p>
									<div>
										<b-button :disabled="busy" size="is-small" rounded @click="addDevice">{{ $t('New code') }}</b-button>
									</div>
								</template>
								<div class="_line is-justify-content-flex-end">
									<b-button size="is-small" rounded type="is-primary" @click="doneAdding">{{ $t('Done adding') }}</b-button>
								</div>
							</div>
							<p v-if="!devices.length" class="is-size-7 _has-text-gray">{{ $t('No phone or PC yet.') }}</p>
							<ul v-else class="_rows">
								<li v-for="d in devices" :key="d.id" class="_row remote-item">
									<span :class="{ 'is-ok': d.online }" class="_dot" aria-hidden="true"></span>
									<span class="has-text-weight-medium _grow">{{ d.hostname }}</span>
									<span :class="{ 'is-ok': d.online }" class="_chip">{{ d.online ? $t('Online') : $t('Offline') }}</span>
									<span v-if="lastSeen(d)" class="is-size-7 _has-text-gray">{{ $t('last seen {time}', { time: lastSeen(d) }) }}</span>
									<b-button :disabled="busy" size="is-small" type="is-text" @click="confirmRemove(d)">{{ $t('Remove device') }}</b-button>
								</li>
							</ul>
						</div>
					</section>

					<section v-if="boxes.length" class="settings-card has-anatomy">
						<div class="_head">
							<span class="_tile is-plain" aria-hidden="true"><b-icon icon="cube-outline" /></span>
							<div class="_text">
								<p class="_name">{{ $t('Boxes') }}</p>
								<p class="_hint">{{ $t('The boxes of the fleet, at their address on the private network.') }}</p>
							</div>
						</div>
						<div class="_body">
							<ul class="_rows">
								<li v-for="b in boxes" :key="b.id" class="_row remote-item">
									<span :class="{ 'is-ok': b.online }" class="_dot" aria-hidden="true"></span>
									<span class="_box-name">
										<span class="has-text-weight-medium">{{ b.name }}</span>
										<span v-if="b.addr && b.addr === remote.addr" class="is-size-7 _has-text-gray"> · {{ $t('This box') }}</span>
									</span>
									<span v-if="!b.online" class="_chip">{{ $t('Offline') }}</span>
									<template v-if="b.addr">
										<a class="_mono _grow is-size-7" :href="boxUrl(b.addr, b.addr === remote.addr, b.url)" target="_blank" rel="noopener noreferrer">{{ boxUrl(b.addr, b.addr === remote.addr, b.url) }}</a>
										<b-button class="box-copy" rounded size="is-small" :aria-label="$t(`Copy {name}'s address`, { name: b.name })" @click="copyValue(boxUrl(b.addr, b.addr === remote.addr, b.url))">{{ copied === boxUrl(b.addr, b.addr === remote.addr, b.url) ? $t('Copied (one)') : $t('Copy') }}</b-button>
									</template>
									<span v-else class="is-size-7 _has-text-gray _grow">{{ $t('not on the private network') }}</span>
								</li>
							</ul>
						</div>
					</section>
				</template>

				<p v-else-if="view.role === 'member'" class="settings-card">{{ $t("Phones and PCs are added on the master's dashboard.") }}</p>
				<p v-else-if="view.role === 'master' && !view.master?.relay" class="settings-card">{{ $t('The master runs at an address typed by hand: move it onto a relay (Fleet settings) to get remote access.') }}</p>

				<!-- off -->
				<section v-else class="settings-card has-anatomy">
					<div class="_head">
						<span class="_tile is-plain" aria-hidden="true"><b-icon icon="server-network" /></span>
						<div class="_text">
							<p class="_name">{{ $t('Relay server') }}</p>
							<p class="_hint">{{ $t('The relay sees which devices connect and when, never what they exchange.') }}</p>
						</div>
						<span class="_chip">{{ $t('Off (remote access)') }}</span>
					</div>
					<div class="_body">
						<div class="_line">
							<b-input v-model="relay" class="_grow" name="relay" placeholder="https://" type="url" :aria-label="$t('Relay server')" />
							<b-button v-if="notOfficial" size="is-small" type="is-text" @click="relay = officialRelay">{{ $t('Use the official relay') }}</b-button>
							<b-button :disabled="busy" :loading="busy" rounded size="is-small" type="is-primary" @click="enable">{{ $t('Turn remote access on') }}</b-button>
						</div>
					</div>
				</section>

				<share-section />
				<share-guard-section />
			</template>
			<b-loading v-else :active="!error" :is-full-page="false" />
		</section>

		<footer class="modal-card-foot is-flex is-justify-content-flex-end">
			<b-button :label="$t('Close')" rounded @click="$emit('close')" />
		</footer>
	</div>
</template>

<script>
import copy from 'clipboard-copy'
import escape from 'lodash/escape'
import ShareGuardSection from '@/components/PublicShare/ShareGuardSection.vue'
import ShareSection from '@/components/PublicShare/ShareSection.vue'
import { fleetApi, OFFICIAL_RELAY } from '@/service/fleet'
import { readLeaveWarning } from '@/service/publicShare'

const HTTPS = /^https:\/\/.+/i

export default {
	name: 'RemoteAccessModal',
	components: { ShareGuardSection, ShareSection },
	emits: ['close'],
	data() {
		return {
			// GET /v1/fleet: role, master, member, default_relay, and remote: { relay, addr, connected, error, alone } when on
			view: null,
			error: '',
			relay: OFFICIAL_RELAY,
			busy: false,
			copied: '',
			// GET /v1/fleet/remote: devices, and boxes on a master; the relay is asked only on open, refresh and removal
			list: null,
			// the code being shown: { code, expires_at }; the countdown only reads the clock, never the network
			adding: null,
			now: Date.now(),
			platform: 'ios',
			addRequest: 0,
		}
	},
	computed: {
		remote() {
			return this.view?.remote || null
		},
		devices() {
			return this.list?.devices || []
		},
		onlineCount() {
			return this.devices.filter(d => d.online).length
		},
		boxes() {
			return this.list?.boxes || []
		},
		addingRelay() {
			return this.remote?.relay || ''
		},
		remaining() {
			const end = this.adding ? new Date(this.adding.expires_at).getTime() : 0
			return Number.isNaN(end) ? 0 : Math.max(0, Math.ceil((end - this.now) / 1000))
		},
		countdown() {
			const m = String(Math.floor(this.remaining / 60)).padStart(2, '0')
			return `${m}:${String(this.remaining % 60).padStart(2, '0')}`
		},
		platforms() {
			return [
				{ id: 'ios', label: this.$t('iPhone / iPad') },
				{ id: 'android', label: 'Android' },
				{ id: 'windows', label: 'Windows' },
				{ id: 'mac', label: 'Mac' },
			]
		},
		loginCommand() {
			return `tailscale login --login-server=${this.addingRelay}`
		},
		steps() {
			const relay = this.addingRelay
			const steps = {
				ios: [
					this.$t('Open the Tailscale app, then the menu at the top right.'),
					this.$t('Choose "Use a custom coordination server".'),
					this.$t('Type the relay address: {relay}', { relay }),
					this.$t('Choose "Log in".'),
				],
				android: [
					this.$t('Open the Tailscale app, then its settings.'),
					this.$t('Choose "Accounts", then open the "⋮" menu.'),
					this.$t('Choose "Use an alternate server".'),
					this.$t('Type the relay address: {relay}', { relay }),
					this.$t('Choose "Log in".'),
				],
				windows: [
					this.$t('The app has no field for this: open a terminal and run this command.'),
				],
				mac: [
					this.$t('Option+click the Tailscale icon in the menu bar.'),
					this.$t('Choose "Debug", then "Custom Login Server", then "Add Account".'),
					this.$t('Type the relay address: {relay}', { relay }),
				],
			}
			return steps[this.platform]
		},
		officialRelay() {
			return this.view?.default_relay || OFFICIAL_RELAY
		},
		notOfficial() {
			return this.relay.trim().replace(/\/+$/, '') !== this.officialRelay.replace(/\/+$/, '')
		},
	},
	mounted() {
		this.load().then(() => this.remote && this.loadList())
	},
	beforeUnmount() {
		clearTimeout(this.copyTimer)
		this.addRequest++
		this.stopTicker()
	},
	methods: {
		load() {
			return fleetApi.status().then((res) => {
				const view = res?.data?.data
				this.view = view && typeof view === 'object' ? view : { role: 'none' }
				this.relay = this.view.default_relay || OFFICIAL_RELAY
			}).catch(() => {
				this.view = null
				this.error = this.$t('The fleet could not be read.')
			})
		},
		// an error here leaves the rest of the window and the last list in place
		async loadList() {
			try {
				const res = await fleetApi.remote()
				this.list = res?.data?.data || null
				this.error = ''
			} catch (e) {
				this.error = this.readable(e)
			}
		},
		refresh() {
			this.busy = true
			return this.loadList().finally(() => (this.busy = false))
		},
		lastSeen(d) {
			const t = d.last_seen ? new Date(d.last_seen) : null
			return t && !Number.isNaN(t.getTime()) ? t.toLocaleString(this.$i18n.locale.replace('_', '-')) : ''
		},
		confirmRemove(d) {
			this.$buefy.dialog.confirm({
				title: this.$t('Remove this device?'),
				message: this.$t('{name} will no longer reach this box.', { name: escape(d.hostname) }),
				type: 'is-danger',
				hasIcon: true,
				confirmText: this.$t('Remove device'),
				cancelText: this.$t('Cancel'),
				focusOn: 'cancel',
				onConfirm: async () => {
					this.busy = true
					this.error = ''
					try {
						await fleetApi.removeDevice(d.id)
						await this.loadList()
					} catch (e) {
						this.error = this.readable(e)
					} finally {
						this.busy = false
					}
				},
			})
		},
		async run(call) {
			this.busy = true
			this.error = ''
			try {
				await call()
				await this.load()
			} catch (e) {
				this.error = this.readable(e)
			} finally {
				this.busy = false
			}
		},
		// the core's refusal, in the owner's language; shown as text, never as HTML
		readable(e) {
			const status = e?.response?.status
			const message = e?.response?.data?.message
			const text = typeof message === 'string' ? message : ''
			if (status === 404 || status === 405) {
				return this.$t('This box\'s system is too old for remote access: update it first')
			}
			if (status === 429) {
				return this.$t('The relay is busy, try again later')
			}
			if (status === 502) {
				return this.$t('Relay unreachable')
			}
			const known = [
				[/relay is full/i, 'The relay is full: try again later, or use another relay'],
				[/another private network/i, 'This box is already in another private network'],
				[/limit of boxes/i, 'The relay refused: the fleet is full'],
				[/no longer knows this fleet/i, 'The relay no longer knows this fleet: change the relay (the same one will do) in the Fleet settings, then give each box a new code.'],
				[/does not offer remote access yet/i, 'This relay does not offer remote access yet'],
				[/no longer knows this box's network/i, 'The relay no longer knows this box\'s network: turn remote access off and on again'],
				[/too many codes not used yet/i, 'Too many codes are not used yet: use or wait for them to expire'],
				[/is a member of a fleet/i, 'This box is a member of a fleet: it has no remote access of its own'],
				[/typed by hand/i, 'The master runs at an address typed by hand: move it onto a relay (Fleet settings) to get remote access.'],
				[/loopback only/i, 'The gateway only listens on this box: set its address to 0.0.0.0 (or leave it empty) in the gateway settings'],
				[/already runs over another relay/i, 'Remote access already runs over another relay: turn it off first'],
			]
			// the core's texts are matched whatever the status: it answers 400 for some and 409 for others
			const hit = known.find(([re]) => re.test(text))
			if (hit) {
				return this.$t(hit[1])
			}
			return text || e?.message || this.$t('Could not be read')
		},
		enable() {
			const relay = this.relay.trim()
			if (!HTTPS.test(relay)) {
				this.error = this.$t('The relay must start with https://')
				return
			}
			this.run(() => fleetApi.setRemote({ enabled: true, relay }))
		},
		async confirmOff() {
			if (this.busy) {
				return
			}
			this.busy = true
			const warning = await readLeaveWarning(this.$t)
			this.busy = false
			this.$buefy.dialog.confirm({
				title: this.$t('Turn remote access off?'),
				message: this.$t('Your phones and PCs lose access to this box. To come back, you will have to add them again.') + (warning ? ` ${escape(warning)}` : ''),
				type: 'is-danger',
				hasIcon: true,
				confirmText: this.$t('Turn off'),
				cancelText: this.$t('Cancel'),
				focusOn: 'cancel',
				onConfirm: async () => {
					await this.run(() => fleetApi.setRemote({ enabled: false }))
					// only once the box answered that it is off
					if (!this.remote) {
						this.list = null
					}
				},
			})
		},
		// a box of the list: the master sends its dashboard URL (scheme and port of its own gateway), kept only if it is a bare http(s) origin
		// otherwise this box is served by its own gateway: the page's protocol and port are the right ones
		// shortcut: a box of an older core sends no url, so it gets plain http on the default port (its gateway port is unknown here); gone once every core is updated
		boxUrl(addr, self, url) {
			if (typeof url === 'string' && /^https?:\/\/[^\s/@]+$/.test(url)) {
				return url
			}
			const { protocol, port } = window.location
			return self ? `${protocol}//${addr}${port ? `:${port}` : ''}` : `http://${addr}`
		},
		async addDevice() {
			const request = ++this.addRequest
			this.busy = true
			this.error = ''
			this.stopTicker()
			try {
				const res = await fleetApi.addDevice()
				// closed, or Done pressed, while the code was being fetched
				if (request !== this.addRequest) {
					return
				}
				this.adding = res.data.data
				this.now = Date.now()
				this.ticker = setInterval(() => {
					this.now = Date.now()
					if (this.remaining <= 0) {
						this.stopTicker()
					}
				}, 1000)
			} catch (e) {
				if (request === this.addRequest) {
					this.adding = null
					this.error = this.readable(e)
				}
			} finally {
				this.busy = false
			}
		},
		doneAdding() {
			this.addRequest++
			this.stopTicker()
			this.adding = null
			return this.loadList()
		},
		stopTicker() {
			clearInterval(this.ticker)
			this.ticker = null
		},
		async copyValue(text, key = text) {
			try {
				await copy(text)
				this.copied = key
				clearTimeout(this.copyTimer)
				this.copyTimer = setTimeout(() => (this.copied = ''), 2000)
			} catch {
				this.error = this.$t('This could not be copied')
			}
		},
	},
}
</script>

<style lang="scss" scoped>
.remote-access {
	._line {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem 0.75rem;
	}

	// the code being shown and how to use it: the one block of the window to act on now
	.remote-add {
		display: flex;
		flex-direction: column;
		gap: 0.625rem;
		padding: 0.875rem;
		border: 1px solid var(--casa-accent);
		border-radius: 0.75rem;
		background: rgb(var(--casa-accent-rgb) / 0.06);
	}

	.remote-code {
		font-family: ui-monospace, sfmono-regular, menlo, consolas, monospace;
		font-size: 1.875rem;
		font-weight: 700;
		line-height: 1.2;
		letter-spacing: 0.1em;
		color: var(--casa-text-strong);
	}

	.remote-command {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;

		code {
			flex: 1 1 12rem;
			padding: 0.5rem 0.75rem;
			border: 1px solid var(--casa-divider-soft);
			border-radius: 0.625rem;
			background: var(--casa-hover-tint);
			color: inherit;
			overflow-wrap: anywhere;
		}
	}

	.remote-steps {
		list-style: decimal;
		padding-left: 1.25rem;
	}

	// the device picker sits at the right of the code's line, under it when there is no room
	._platforms {
		margin-left: auto;
	}

	._box-name {
		flex: 0 0 10rem;
	}
}
</style>
