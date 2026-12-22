<template>
	<div id="app" :class="{ 'is-dark-bg': $route.meta.showBackground }" class="is-flex is-flex-direction-column" :style="{ '--vh': vh }">
		<component :is="demoBanner" v-if="demoBanner" />
		<template v-if="$route.meta.showBackground">
			<!-- Background Layer Start -->
			<casa-wallpaper v-show="!ownGround" :animate="isWelcome ? initAni : noneAni"></casa-wallpaper>
			<!-- Background Layer End -->

			<div v-if="!ownGround" class="base-bar is-flex"
				style="background: linear-gradient(180deg, rgba(0, 0, 0, 0) 0%, var(--casa-under-wallpaper) 100%);">
				<!-- the footer bars give way to Desktop mode's taskbar, which shows them under About -->
				<!-- BrandBar Start -->
				<brand-bar v-if="!$store.state.isMobile && $route.path === '/' && $store.state.dashboardStyle !== 'desktop'"
					v-animate-css="brandAni"></brand-bar>
				<!-- BrandBar End -->
				<!-- the owner's footer headlines (CasaOS#180): no call at all in another account's session -->
				<feed-ticker v-if="!$store.state.isMobile && $route.path === '/' && $store.getters.isAdmin && $store.state.dashboardStyle !== 'desktop'" />
				<!-- ContactBar Start -->
				<contact-bar v-if="!$store.state.isMobile && $route.path === '/' && $store.state.dashboardStyle !== 'desktop'"
					v-animate-css="contactAni"></contact-bar>
				<!-- ContactBar End -->
			</div>

		</template>

		<!-- Router View Start -->
		<router-view />
		<!-- Router View End -->

		<app-launcher-check v-if="appLauncher"
			:app-detail="appLauncher" />
		<app-iframe v-if="appIframe"
			:app-name="appIframe.name"
			:url="appIframe.url"
			@close="closeAppFrame" />

	</div>
</template>

<script>
import { defineAsyncComponent } from 'vue'
import events from '@/events/events'
import { knownLanguage } from '@/plugins/language'
import AppIframe from './components/Apps/AppIframe.vue'
import BrandBar from './components/BrandBar.vue'
import ContactBar from './components/ContactBar.vue'
import FeedTicker from './components/FeedTicker.vue'
import CasaWallpaper from './components/wallpaper/CasaWallpaper.vue'
import { mixin } from './mixins/mixin'
import AppLauncherCheck from './views/AppLauncherCheck.vue'

const customIconConfig = {
	customIconPacks: {
		casa: {
			sizes: {
				'default': 'is-size-4',
				'is-20': 'is-size-5',
				'is-small': '',
				'is-medium': 'is-size-3',
				'is-large': 'is-size-1',
			},
			iconPrefix: 'casa-',
			internalIcons: {
				'check': 'checkmark',
				'information': 'information',
				'check-circle': 'checkmark-circle-outline',
				'alert': 'alert',
				'alert-circle': 'alert',
				'arrow-up': 'arrow-up',
				'chevron-right': 'arrow-right',
				'chevron-left': 'arrow-back',
				'chevron-down': 'arrow-down',
				'eye': 'eye',
				'eye-off': 'eye-off',
				'menu-down': 'arrow-dropdown',
				'menu-up': 'arrow-dropup',
				'close-circle': 'close-circle-outline',
			},
		},
	},
}

// only the demo build carries the banner (CasaOS#362)
const DemoBanner = import.meta.env.VUE_APP_DEMO === '1' ? defineAsyncComponent(() => import('./components/Demo/DemoBanner.vue')) : null

export default {
	components: {
		BrandBar,
		ContactBar,
		FeedTicker,
		CasaWallpaper,
		AppIframe,
		AppLauncherCheck,
	},
	mixins: [mixin],
	data() {
		return {
			// isLoading: true,
			steps: [],
			noneAni: {
				classes: 'fadeIn',
				duration: 500,
			},
			initAni: {
				classes: 'zoomOutIn',
				duration: 2500,
			},
			brandAni: {
				classes: 'fadeInLeft',
				duration: 700,
			},
			contactAni: {
				classes: 'fadeInRight',
				duration: 700,
			},
			vh: '0px',
			// this page runs in a frame of a desktop window (never in a tab, nor in another site's frame)
			inDesktopWindow: Boolean(window.frameElement?.closest('.dk-win')),
			appIframe: null,
			appLauncher: null,
		}
	},

	computed: {
		demoBanner() {
			return DemoBanner
		},
		isLoading() {
			return this.$store.state.siteLoading
		},
		// where the dashboard's wallpaper and footer would only flash (CasaOS#342): a page in a desktop
		// window, and an account on Desktop mode's scene before the desktop is up. Sign-in pages keep theirs.
		ownGround() {
			return (this.inDesktopWindow || this.$store.getters.ownGround) && !['Login', 'Welcome'].includes(this.$route.name)
		},
		isWelcome() {
			return this.$store.state.needInitialization
		},
	},

	created() {
		console.log(`%c
 _____     _____             _____ _____
| __  |___|     |___ ___ ___|     |   __|
|    -| -_|   --| .'|_ -| .'|  |  |__   |
|__|__|___|_____|__,|___|__,|_____|_____|
-- ReCasaOS, built on CasaOS by IceWhale --
`, `font-family: monospace`)

		this.$buefy.config.setOptions(customIconConfig)
	},
	mounted() {
		this.setInitLang()
		window.addEventListener('resize', this.onWindowResize)
		this.onWindowResize()
		const vh = window.innerHeight * 0.01
		this.vh = `${vh}px`
		this.$EventBus.$on(events.OPEN_APP_IFRAME, this.openAppIframe)
		this.$EventBus.$on(events.OPEN_APP_LAUNCHER, this.openAppLauncher)
		this.$EventBus.$on(events.CLOSE_APP_IFRAME, this.closeAppFrame)
	},
	beforeUnmount() {
		window.removeEventListener('resize', this.onWindowResize)
		this.$EventBus.$off(events.OPEN_APP_IFRAME, this.openAppIframe)
		this.$EventBus.$off(events.OPEN_APP_LAUNCHER, this.openAppLauncher)
		this.$EventBus.$off(events.CLOSE_APP_IFRAME, this.closeAppFrame)
	},
	methods: {
		openAppIframe(appData) {
			this.appLauncher = null
			this.appIframe = appData
		},
		openAppLauncher(appData) {
			this.appIframe = null
			this.appLauncher = appData
		},
		closeAppFrame() {
			this.appIframe = null
			this.appLauncher = null
		},
		/**
		 * @description: Get and Set default language
		 * @return {*} void
		 */
		setInitLang() {
			this.setLang(knownLanguage(localStorage.getItem('lang') || this.getLangFromBrowser()))
		},
		/**
		 * @description: Handle on Window reize
		 * @return {*}
		 */
		onWindowResize() {
			const isMobile = document.body.clientWidth < 480
			this.$store.commit('SET_IS_MOBILE', isMobile)
		},
	},
	sockets: {
		connect() {
			console.log('socket connected')
		},

	},
}
</script>

<style lang="scss" scoped>
#app {
	width: 100vw;
	height: 100dvh;
	font-weight: 400;
	font-size: 0.875rem;
	-webkit-font-smoothing: antialiased;
	-moz-osx-font-smoothing: grayscale;
	color: var(--casa-text-body);
	overflow-y: hidden;

	&.is-dark-bg {
		background-color: var(--casa-under-wallpaper);
	}

	& .base-bar {
		position: fixed;
		bottom: 0;
		z-index: 10;
	}
}
</style>
