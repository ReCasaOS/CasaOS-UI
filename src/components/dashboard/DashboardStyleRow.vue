<template>
	<div class="is-flex is-align-items-center _row _box" :class="{ 'is-out': out }">
		<!-- one choice per account: the new dashboard (the default), Classic or Desktop mode (dashboardChoice.js) -->
		<div class="is-flex is-align-items-center is-flex-grow-1 _is-normal">
			<b-icon class="mr-1 ml-2" custom-size="is-size-5" icon="monitor-dashboard" size="is-20" />
			{{ $t("Dashboard style") }}
		</div>
		<div>
			<b-field>
				<b-select v-model="style" class="set-select" size="is-small">
					<option v-for="choice in choices" :key="choice.value" :value="choice.value">
						{{ $t(choice.label) }}
					</option>
				</b-select>
			</b-field>
		</div>
	</div>
</template>

<script>
import { chooseDashboardStyle, dashboardStyle } from './dashboardChoice'

// the new dashboard shows the modules: an account that reads none has Classic and Desktop mode
const CHOICES = [
	{ value: 'beta', label: 'New dashboard', needsAModule: true },
	{ value: 'classic', label: 'Classic dashboard' },
	{ value: 'desktop', label: 'Desktop mode' },
]

export default {
	name: 'DashboardStyleRow',
	props: {
		barData: { type: Object, required: true },
		readsAModule: { type: Boolean, default: false },
		out: { type: Boolean, default: false }, // hidden while a search of the settings does not match it (settings/search.js: dashboardStyle)
	},
	emits: ['save'],
	computed: {
		choices() {
			return CHOICES.filter(choice => this.readsAModule || !choice.needsAModule)
		},
		style: {
			get() {
				const style = dashboardStyle(this.barData)
				return this.choices.some(choice => choice.value === style) ? style : 'classic'
			},
			set(value) {
				// the top bar's settings object, saved as it saves the others
				chooseDashboardStyle(this.barData, value)
				this.$emit('save')
			},
		},
	},
}
</script>
