// What the dashboard's home page (views/Home.vue) needs for Desktop mode, kept here so the page holds
// only a tag, a mixin and an import of ours: which dashboard the account sees, switching it, and the
// desktop itself, loaded only by an account that uses it.
import { defineAsyncComponent } from 'vue'
import { chooseDashboardStyle, dashboardStyle } from '@/components/dashboard/dashboardChoice'
import { setDesk } from '@/mixins/app/themePreference'
import { readsAModule } from '@/store/confirmRole'
import { signedInAs } from './signedIn'

export const desktopHome = {
	components: {
		DesktopRoot: defineAsyncComponent(() => import('./DesktopRoot.vue')),
	},
	computed: {
		isDesktop() {
			// only for a signed-in account: at sign-out the user is cleared while this page is still
			// up, and a desktop mounted then would read the box and keep a copy for nobody
			return Boolean(this.$store.state.user?.username) && dashboardStyle(this.barData) === 'desktop'
		},
		// the settings are read and say another dashboard: barData is empty until then
		leftDesktop() {
			return Object.keys(this.barData).length > 0 && dashboardStyle(this.barData) !== 'desktop'
		},
	},
	watch: {
		// its wallpaper comes back from the next load too (DesktopRoot says when the scene shows), and
		// the windows take the device's theme again
		leftDesktop(left) {
			if (left) {
				this.$store.commit('SET_DESKTOP_SCENE', false)
				setDesk(null)
			}
		},
		// the footer bars of App.vue give way to the desktop's taskbar
		isDesktop: {
			immediate: true,
			handler(value, before) {
				this.$store.commit('SET_DASHBOARD_STYLE', value ? 'desktop' : 'classic')
				// the Classic widgets' 10 s reading of the load is not needed beside the desktop's own:
				// decided again when the style changes (Home's followUtilization)
				if (before !== undefined)
					this.followUtilization?.()
			},
		},
	},
	methods: {
		// out of Desktop mode: to the new dashboard, or Classic for an account that reads no module
		leaveDesktop() {
			return this.setDashboardStyle(readsAModule(this.$store.getters) ? 'beta' : 'classic')
		},
		// the dashboard style, saved with the account's other settings
		async setDashboardStyle(value) {
			const sent = chooseDashboardStyle({ ...this.barData }, value)
			this.barData = sent
			// the settings are written for the account the browser is signed in as: another tab's sign-in
			// as someone else would make them that account's (the page shows the change all the same)
			if (!signedInAs(this.$store?.state?.user?.username))
				return
			try {
				const saveRes = await this.$api.users.setCustomStorage('system', sent)
				// a style chosen since (Settings changes these settings in place) is not undone by this answer
				if (saveRes.data.success === 200 && this.barData === sent && dashboardStyle(sent) === value)
					this.barData = saveRes.data.data
			} catch {
				// the box did not answer: the dashboard is shown as chosen, and asked again at the next change
			}
		},
	},
}
