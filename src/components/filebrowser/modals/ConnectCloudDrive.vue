<template>
	<!-- connecting Google Drive, Dropbox or OneDrive to Files with the box's own sign-in (CasaOS#176): the same rclone authorize the backup destinations use -->
	<div class="modal-card">
		<header class="modal-card-head has-tile">
			<span class="_tile" aria-hidden="true"><b-image v-if="icon" :src="icon" class="is-24x24" /><b-icon v-else icon="cloud-outline" /></span>
			<div class="_text">
				<h3 class="title is-header">{{ $t(`Connect ${name}`) }}</h3>
			</div>
			<button :aria-label="$t('Close')" class="close-button" type="button" @click="$emit('close')">
				<b-icon icon="close-outline" pack="casa" />
			</button>
		</header>

		<section class="modal-card-body">
			<section class="settings-card">
				<p class="mb-3">{{ $t('Sign in to {name} in a new tab. The drive then appears in Files, under its account name.', { name }) }}</p>
				<!-- Google limits the app rclone shares between all its users, and is retiring it: an app of one's own is faster and keeps working (CasaOS#176) -->
				<div v-if="backend === 'drive' && !url" class="mb-3">
					<p class="_has-text-gray is-size-7 mb-2">
						{{ $t('Recommended: use a Google app of your own. The app rclone shares with all its users is slowed down by Google, and is being retired.') }}
						<a href="https://rclone.org/drive/#making-your-own-client-id" rel="noopener noreferrer" target="_blank">{{ $t('How to make one') }}</a>
					</p>
					<b-field :label="$t('Client ID')" label-position="on-border">
						<b-input v-model="clientId" autocomplete="off" expanded size="is-small" />
					</b-field>
					<b-field :label="$t('Client secret')" label-position="on-border">
						<b-input v-model="clientSecret" autocomplete="new-password" expanded password-reveal size="is-small" type="password" />
					</b-field>
				</div>
				<!-- once started, the link is opened again as it is: starting again would end the sign-in waiting on the box -->
				<a v-if="url" :href="url" rel="noopener noreferrer" target="_blank">{{ $t('Open the sign-in page again') }}</a>
				<b-button v-else :disabled="Boolean(clientId.trim()) !== Boolean(clientSecret.trim())" :loading="busy === 'start'" rounded type="is-primary" @click="start">{{ $t('Sign in') }}</b-button>

				<template v-if="url">
					<p class="_has-text-gray is-size-7 mt-4 mb-2">
						{{ $t('When you are done, your browser shows a page that does not load ({address}). That is expected: copy the whole address of that page from the address bar and paste it below.', { address: landing }) }}
					</p>
					<b-input v-model="redirected" :placeholder="$t('Address of the page that did not load')" autocomplete="off" expanded />
				</template>
			</section>
		</section>

		<footer class="modal-card-foot is-flex is-align-items-center">
			<div class="is-flex-grow-1"></div>
			<b-button :disabled="!redirected" :loading="busy === 'finish'" rounded type="is-primary" @click="finish">
				{{ $t('Connect') }}
			</b-button>
		</footer>
	</div>
</template>

<script>
import escape from 'lodash/escape'
import events from '@/events/events'

export default {
	name: 'ConnectCloudDrive',
	props: {
		// rclone's name of the drive: drive, dropbox or onedrive
		backend: {
			type: String,
			required: true,
		},
		name: {
			type: String,
			required: true,
		},
		icon: {
			type: String,
			default: '',
		},
	},
	emits: ['close'],
	data() {
		return { url: '', redirected: '', busy: '', clientId: '', clientSecret: '' }
	},
	computed: {
		// both or nothing: the app of the person's own the token is made for
		client() {
			const id = this.clientId.trim()
			const secret = this.clientSecret.trim()
			return id && secret ? { client_id: id, client_secret: secret } : {}
		},
		// where the provider sends the browser back, as the sign-in link names it: Microsoft's is localhost, Google's and Dropbox's 127.0.0.1
		landing() {
			try {
				return new URL(new URL(this.url).searchParams.get('redirect_uri')).host
			} catch {
				return '127.0.0.1:53682'
			}
		},
	},
	methods: {
		async start() {
			this.busy = 'start'
			try {
				const url = (await this.$api.backup.signIn(this.backend, this.client)).data.data.url
				// it ends up in an href: nothing but a web address belongs there
				if (!/^https:\/\//.test(url)) {
					throw new Error('unexpected sign-in address')
				}
				this.url = url
				this.redirected = ''
				window.open(url, '_blank', 'noopener,noreferrer')
			} catch (error) {
				this.fail(error)
			} finally {
				this.busy = ''
			}
		},

		async finish() {
			this.busy = 'finish'
			try {
				const { token, parameters } = (await this.$api.backup.signInFinish(this.redirected.trim())).data.data
				const res = await this.$api.cloud.add({ backend: this.backend, token, parameters, ...this.client })
				const again = Boolean(res.data.data && res.data.data.again)
				this.$buefy.toast.open({
					message: escape(again ? this.$t('This account was already connected: it is mounted again.') : this.$t('{name} is connected.', { name: this.name })),
					type: again ? 'is-warning' : 'is-success',
				})
				this.$EventBus.$emit(events.RELOAD_MOUNT_LIST)
				this.$emit('close')
			} catch (error) {
				this.fail(error)
			} finally {
				this.busy = ''
			}
		},

		fail(error) {
			const data = error.response && error.response.data
			this.$buefy.toast.open({ message: escape((data && data.message) || error.message), type: 'is-danger', duration: 6000 })
		},
	},
}
</script>
