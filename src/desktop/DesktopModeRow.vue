<template>
	<div class="is-flex is-align-items-center _row _box" :class="{ 'is-out': out }">
		<!-- Desktop mode Switch: every account, its own choice (src/desktop) -->
		<div class="is-flex is-align-items-center is-flex-grow-1 _is-normal">
			<b-icon class="mr-1 ml-2" custom-size="is-size-5" icon="monitor-dashboard" size="is-20" />
			{{ $t("Desktop mode") }}
		</div>
		<div>
			<b-field>
				<b-switch v-model="on" class="is-flex-direction-row-reverse mr-0 _small" type="is-dark" />
			</b-field>
		</div>
	</div>
</template>

<script>
// The "Desktop mode" row of the dashboard's settings menu, kept here so the top bar holds one tag of
// ours: Classic or Desktop, saved with the account's other settings (barData, TopBar.saveData).
import { dashboardStyle } from './mode'

export default {
	name: 'DesktopModeRow',
	props: {
		barData: { type: Object, required: true },
		out: { type: Boolean, default: false }, // hidden while a search of the settings does not match it (settings/search.js: desktopMode)
	},
	emits: ['save'],
	computed: {
		on: {
			get() {
				return dashboardStyle(this.barData) === 'desktop'
			},
			set(value) {
				// eslint-disable-next-line vue/no-mutating-props -- the top bar's settings object, saved as it saves the others
				this.barData.dashboard_style = value ? 'desktop' : 'classic'
				this.$emit('save')
			},
		},
	},
}
</script>
