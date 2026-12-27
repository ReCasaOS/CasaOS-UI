<template>
	<div class="modal-card update-complete-modal touch-targets">
		<!-- Modal-Card Header Start -->
		<header class="modal-card-head has-tile">
			<span class="_tile is-ok" aria-hidden="true"><b-icon icon="check-circle-outline" /></span>
			<div class="_text">
				<h3 class="title is-header">{{ $t('Update completed') }}</h3>
			</div>
			<button :aria-label="$t('Close')" class="close-button" type="button" @click="$emit('close')">
				<b-icon icon="close-outline" pack="casa" />
			</button>
		</header>
		<!-- Modal-Card Header End -->
		<!-- Modal-Card Body Start -->
		<section class="modal-card-body ">
			<div class="update-info-container  is-size-14px " v-dompurify-html="markdownToHtml"></div>

			<section class="settings-card has-anatomy mt-3">
				<div class="_head">
					<span class="_tile is-plain" aria-hidden="true"><b-icon icon="share-variant-outline" /></span>
					<div class="_text">
						<h3 class="_name">{{ $t('Let more friends know') }}</h3>
						<div class="_hint">{{ $t('Please share to friends who are concerned about family and data privacy to join and use CasaOS.') }}
						</div>
					</div>
				</div>

				<div class="_foot">
					<div class="buttons is-justify-content-center mb-0 is-flex-grow-1">
						<b-button v-for="site in shareSites" :key="site" :aria-label="$t('Share on {network}', { network: site[0].toUpperCase() + site.slice(1) })"
							:icon-left="site" :type="`is-${site}`" class="ml-3 mr-3" icon-pack="casa" @click="share(site)">
							{{ $t('Share') }}
						</b-button>
					</div>
				</div>
			</section>
		</section>
		<!-- Modal-Card Body End -->
		<footer class="modal-card-foot is-justify-content-flex-end">
			<b-button :label="$t('Close')" rounded @click="$emit('close')" />
		</footer>
	</div>
</template>

<script>
import { marked } from 'marked'
import shareTo from '@/service/share'

export default {
	props: {
		changeLog: {
			type: String,
			default: '',
		},
	},
	data() {
		return {
			timer: 0,
			updateTimer: 0,
			markdown: ``,
			githubUrl: `https://github.com/ReCasaOS/CasaOS`,
			shareTitle: `I'm using CasaOS, a simple, easy-to-use, elegant open-source home cloud system, try it like me.`,
			shareSites: [
				'facebook',
				'twitter',
				'reddit',
			],
		}
	},
	computed: {
		markdownToHtml() {
			return marked.parse(this.changeLog)
		},
	},
	methods: {
		share(site) {
			shareTo(site, {
				url: this.githubUrl,
				title: this.shareTitle,
				hashtags: 'homecloud,opensource',
			})
		},

		/**
		 * @description: Update System Version and check update state
		 * @return {*} void
		 */
		async updateSystem() {
			this.isUpdating = true
			await this.$api.sys.updateCasaOS()
			// this.checkUpdateState();
			this.getUpdateLogs()
		},

		/**
		 * @description: Get update logs
		 * @return {*} void
		 */
		getUpdateLogs() {
			this.updateTimer = setInterval(() => {
				this.$api.file.getContent(`/var/log/casaos/upgrade.log`).then((res) => {
					this.updateLogs = res.data.data
					if (this.updateLogs.includes(`CasaOS upgrade successfully`)) {
						clearInterval(this.updateTimer)
						setTimeout(() => {
							location.reload()
						}, 1000)
					} else if (this.updateLogs.includes(`CasaOS upgrade failed`)) {
						this.$buefy.toast.open({
							message: this.$t(`There seems to be a problem with the upgrade process, please try again!`),
							type: 'is-danger',
						})
						clearInterval(this.updateTimer)
						setTimeout(() => {
							this.isUpdating = false
						}, 1000)
					}
				})
			}, 200)
		},
		/**
		 * @description: check update state if is_need is false then reload page
		 * @return {*} void
		 */
		checkUpdateState() {
			this.timer = setInterval(() => {
				this.$api.sys.getVersion().then((res) => {
					if (res.data.success == 200) {
						if (!res.data.data.is_need) {
							clearInterval(this.timer)
							location.reload()
						}
					}
				})
			}, 3000)
		},
	},
}
</script>

<style lang="scss">
.update-info-container {
	overflow: hidden;
	min-height: 20rem;
	background: var(--casa-surface-sunken);
	border: 1px solid var(--casa-border-subtle);
	border-radius: 0.75rem;
	padding: 1.5rem;

	h1,
	h2,
	h3,
	h4,
	h5,
	h6 {
		font-weight: bold;
		margin-bottom: 0.4rem;
	}

	h1 {
		font-size: 2em;
	}

	h2 {
		font-size: 1.5em;
	}

	h3 {
		font-size: 1.17em;
	}

	h4 {
		font-size: 1em;
	}

	h5 {
		font-size: 0.83em;
	}

	h6 {
		font-size: 0.67em;
	}

	ul {
		margin-bottom: 0.5em;

		li {
			list-style: disc;
			margin-left: 1rem;
		}
	}
}
</style>
