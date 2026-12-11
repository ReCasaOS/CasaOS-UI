// What the dashboard's home page (views/Home.vue) needs for Desktop mode, kept here so the page holds
// only a tag, a mixin and an import of ours: which dashboard the account sees, switching it, and the
// desktop itself, loaded only by an account that uses it.
import { defineAsyncComponent } from 'vue'
import { dashboardStyle } from './mode'

export const desktopHome = {
	components: {
		DesktopRoot: defineAsyncComponent(() => import('./DesktopRoot.vue')),
	},
	computed: {
		isDesktop() {
			return dashboardStyle(this.barData) === 'desktop'
		},
	},
	watch: {
		// the footer bars of App.vue give way to the desktop's taskbar
		isDesktop: {
			immediate: true,
			handler(value) {
				this.$store.commit('SET_DASHBOARD_STYLE', value ? 'desktop' : 'classic')
			},
		},
	},
	methods: {
		// Classic or Desktop mode, saved with the account's other settings
		async setDashboardStyle(value) {
			this.barData = { ...this.barData, dashboard_style: value }
			try {
				const saveRes = await this.$api.users.setCustomStorage('system', this.barData)
				if (saveRes.data.success === 200)
					this.barData = saveRes.data.data
			} catch {
				// the box did not answer: the dashboard is shown as chosen, and asked again at the next change
			}
		},
	},
}
